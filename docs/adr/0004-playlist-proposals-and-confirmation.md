# ADR-0004: Playlist proposals and confirmed creation

- **Date:** 2026-11-26
- **Requirements:** FR-06, FR-07, FR-08, FR-09, FR-10, FR-11, FR-12, FR-13, FR-14, NFR-01, NFR-02, NFR-03, NFR-06
- **Issue / PR:** `docs/design-config-and-playlist-flow`
- **Related ADRs:** ADR-0002 (sign-in and write scope), ADR-0003 (app folder and `proposals/`)
- **Diagram:** [Confirmed playlist sequence](../design/confirmed-playlist-sequence.md)

## Context

Creating a playlist changes the user's account, so the SRS puts a saved proposal and an explicit confirmation in front of it (FR-06 to FR-09). The SRS fixes the rules: proposals are saved locally for 30 minutes, are single-use and are marked used before creation starts. Creation runs only on an accepted MCP Elicitation form answer. The playlist is private and keeps the proposal's order. Partial failures are reported and the playlist is never deleted. SRS §3.5 says a proposal shows its ID, title, applied constraints, ordered videos, per-video duration and total duration, and §5 says the saved file holds rules, video IDs and the expiry time, and no account data.

What the research adds (see the cited notes):

- The elicitation form is flat. It cannot hold a list of videos, so the exact proposal has to be written into the `message` text. The schema itself stays small.
- The server cannot verify who answered the form. `decline` and `cancel` both carry no data.
- Two MCP spec revisions exist. Form mode behaves the same in both, but the wire mechanics differ.
- One playlist costs about `50 + 50 × videos + 2` units, which is 802 for 15 videos. Every video is a separate write call, so partial failure is normal.
- `channels.list` with `mine=true` costs 1 unit. Its result for an account with no channel is not documented.

**Where this differs from the SRS.** Appendix A.4 asks for confirmation before the channel check and the video re-check, and marks the proposal used after them. This ADR runs both checks first, then asks, then claims. FR-08 and FR-09 allow this order (both only say "before creating"), but the diagram is different, so the team should accept it explicitly (open items). A.4 also shows sign-in inside the create flow. Here sign-in stays a separate command, as decided in ADR-0002.

## Decision

1. **Two tools, and creation takes only an ID.**
   - `propose_playlist` is read-only (FR-06, FR-07). It builds the ordered list under the user's rules and saves a proposal.
   - `create_playlist` takes **only the proposal ID**. The caller cannot supply or edit videos, title or privacy. Whatever the confirmation shows is read back from the saved proposal. Tool names are provisional until Lane A fixes the tool list.

2. **The proposal ID is untrusted input.** It comes from the model, which may have read hostile video text (NFR-03).
   - An ID is a random UUID (`crypto.randomUUID`). Before any file access it must match the UUID pattern `^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$`. Anything else, for example `../token`, is answered with "proposal not found, expired or already used" and the disk is not touched.
   - File names are built only as `<uuid>.json`, `<uuid>.used` or `<uuid>.tmp` inside `proposals/`. Reading, sweeping and deleting touch only files with those names in that folder. Token and config files are never reachable from a proposal ID.

3. **Saved proposal.**
   - One JSON file per proposal, `proposals/<uuid>.json`, mode `0600`, written atomically (write `<uuid>.tmp`, then rename).
   - Fields: `id`, `title`, `createdAt`, `expiresAt` (30 minutes later), the rules used, the ordered videos (video ID, sanitised title, length in seconds) and the total length.
   - **No account data:** no channel ID, user ID, playlist ID or token. Only public video details and the user's own rules (NFR-01, NFR-02).
   - **Sanitising.** Video titles and the playlist title are untrusted text. When the proposal is built, remove all Unicode "other" characters (categories Cc, Cf, Cs, Co, which include control characters, bidirectional overrides and zero-width characters), normalise whitespace and cap the length (100 characters, provisional). The text is only ever displayed, never read as instructions.
   - How the playlist title is generated is left to the proposal tool (Lane B). It is sanitised the same way, because it may be derived from video text.
   - Every read validates the file against a schema. A file that fails validation is removed, by the rules in point 2 only.

4. **Order of checks in `create_playlist`.** Cheapest and most likely to fail first. Nothing is spent until the earlier checks pass:
   1. ID matches the pattern, the file exists, is valid and `expiresAt` is in the future. An expired file is deleted here and refused. (No quota.)
   2. Sign-in token present and write scope granted (ADR-0002), otherwise tell the user to run `auth login --write`. (No quota.)
   3. The client declared **form-mode elicitation**, otherwise refuse and say why. (No quota.)
   4. Estimate the cost (`50 + 50 × n + 2`) and **reserve** it in the local general budget (FR-11). Refuse if it does not fit. The reservation stops two concurrent calls from both passing the check, and the unused part is released at the end. (No quota.)
   5. `channels.list mine=true`. Only an **empty result** (or the specific reason confirmed by the live test, for example `youtubeSignupRequired`) means "no channel": stop and tell the user to create one (FR-09). Any other error (sign-in, quota, timeout, API failure) stops the workflow and is reported under its own category (FR-13). (1 unit.)
   6. `videos.list` once to re-check availability. Videos no longer available are dropped. If none remain, stop (FR-09). (1 unit.)
   7. **Confirm** (point 5), showing the list as it will be created, including which videos were dropped.
   8. On `accept` with `confirm: true`: check again that `expiresAt` is still in the future (the form may have been open for a long time). If it has expired, delete the file and refuse. Otherwise **claim** the proposal (point 6), then create (point 7).

   Re-checking before the question means the user normally confirms the real list. A video can still disappear between the re-check and the inserts. That case is a per-video failure (point 7).

5. **Confirmation.**
   - Elicitation form mode with one boolean field `confirm` that has **no default** (clients pre-fill defaults, and a default of `true` would turn a bare "accept" into a yes). The `message` is built from the stored, validated proposal: proposal ID, playlist title, rules used, a numbered list (title and length of each video), the total length, and "This creates a **private** playlist on your YouTube account."
   - Proceed **only** if the action is `accept` **and** `content.confirm` is the boolean `true`. `decline`, `cancel`, a missing or false value, a schema mismatch, a timeout and any error mean nothing is created.
   - The result states that the server cannot prove who answered (SRS §2.2).
   - After `decline` or `cancel` the proposal stays open until it expires, so the user can ask again.

6. **Single use through an atomic claim, and cleanup.**
   - Claiming first creates `<uuid>.claim` with exclusive create (`wx`), which succeeds for exactly one caller, also on Windows. The winner then renames `<uuid>.json` to `<uuid>.used`. A rename alone is not enough: on Windows it is a replacing move, so two concurrent renames can both succeed (defect [#20](https://github.com/Sushmit-Biswas/SE-Project/issues/20)). The claim happens **before the first write call** (FR-08).
   - Only an existing lock (`EEXIST`) or a missing proposal file (`ENOENT`) means "not found, expired or already used". Any other error (for example a Windows sharing violation) is reported as a real error, nothing is created, and the proposal is left as it was. Every way out of `claim` except success deletes the lock again. The read handle from step 1 is closed before the rename.
   - The `.used` and `.claim` files are deleted when the workflow ends, whether it succeeded or failed. If the process dies after the claim, the proposal is gone on purpose and the user must propose again. The error text says so.
   - **Cleanup is best effort, with no background process.** Expired files and leftover `.used`, `.claim` or `.tmp` files are deleted when the server starts, before each propose or create call, and whenever an expired file is read. A `.used`, `.claim` or `.tmp` file younger than one minute is kept, because another server process may still be using it (refined during implementation). A failed delete never fails the call. NFR-01 ("removed when expired or used") is therefore met at the next server activity. The files hold no account data, which limits what a leftover file can expose.

7. **Creation and partial failure.**
   - `playlists.insert` with `privacyStatus: private`, then one `playlistItems.insert` per video, **sequentially, in proposal order**.
   - A per-video error continues the loop only if it is on a short allow-list (`videoNotFound`, `videoAlreadyInAnotherSeriesPlaylist`). Any other error stops the loop, including quota, sign-in, network, `playlistContainsMaximumNumberOfVideos`, `playlistItemsNotAccessible`, `playlistForbidden` and `playlistNotFound`.
   - If `playlists.insert` itself fails or times out, the playlist may or may not exist. The result says "outcome unknown, check your YouTube account", and nothing is retried.
   - **Never retry a write automatically** and **never delete the playlist**, even when it is empty or half built.
   - The result carries the playlist link (when known) and, per video, `inserted`, `skipped` (dropped at the re-check), `failed` with a reason, or `not attempted` after a stop. `skipped` and `not attempted` extend the SRS §3.5 wording of inserted, skipped or failed. If the process dies after `playlists.insert`, the playlist ID is lost to the user. This is accepted.

8. **Quota (FR-11).** The cost is computed from the number of items, not requests. Every call, including each of these, also goes through the local tracker. `search.list` has its own budget (100 a day) and each workflow may make at most two search calls, which applies to `propose_playlist`. All other calls use the general budget (10,000 a day). Calls that fail still count as spent.

9. **Spec revision: target 2025-11-25 for now,** the revision the SRS cites. A small `Confirmer` interface isolates the elicitation wire call. It does **not** make the 2026-07-28 mechanism a drop-in. In that revision the form comes back inside an input-required result and the client retries the whole request, so steps 1 to 6 would run again. Supporting it needs a re-entrant workflow with pending state keyed by proposal ID. This is a proposal for the team (open items).

10. **Testable by design.** A fake client answers `accept`, `accept` with `confirm: false`, `decline`, `cancel`, an invalid schema, a timeout, and also appears with no elicitation capability. The YouTube provider is a fake. Required tests:
    - no creation unless accept and true, and none without the capability;
    - expired proposal, including one that expires **while the form is open**;
    - replayed proposal, and two concurrent confirmations creating one playlist;
    - the claim happens before the first write;
    - an ID such as `../token` or `../config` leaves `token.json` and `config.json` untouched;
    - an expired file is removed on read, and an invalid file is removed only inside `proposals/`;
    - no channel (empty result) versus a failing `channels.list` (reported as its own error);
    - all videos unavailable, and quota too low;
    - a `videoNotFound` continues, any other error stops, and `playlists.insert` failure reports outcome unknown;
    - no automatic retry, and the playlist is never deleted;
    - titles with control characters, bidirectional overrides (U+202E) or instruction-like text stay data;
    - proposal files contain no account data.

## Options considered

| Option | Pros | Cons |
| --- | --- | --- |
| **`create_playlist` takes only a saved proposal ID (chosen)** | What was confirmed is what is created. Injected text in a video title cannot change the list. Matches FR-08. | Needs a proposal store with expiry, cleanup and ID validation. |
| `create_playlist` takes a full video list from the caller | No storage. | The caller, or text it read from a video, can change the list after the user saw it. Breaks NFR-03. |
| Proposals only in memory | No files to protect. | Lost on restart, and the SRS says saved locally for 30 minutes. |
| **Exclusive-create lock file, then rename (chosen)** | Safe against two concurrent confirms, even from two processes and on Windows. No lock library. | One more file per claim. Exclusive create is not guaranteed on network file systems. |
| Claim by rename alone (first version) | One step. | A rename can succeed twice on Windows (defect #20). |
| In-process flag or lock | Simple. | Does not protect against two server processes. |
| **Run the checks before the confirmation (chosen)** | The user confirms the real list. | Spends 2 units even if the user declines. Differs from SRS Appendix A.4. |
| Confirm first, check afterwards (as in A.4) | Spends nothing if the user declines. | The user may confirm a list that then shrinks, or be told "no channel" after saying yes. |
| Store full video details in the proposal (chosen) | The confirmation shows exactly what was proposed. | Stores titles and lengths, more than SRS §5 lists. Touches FR-12. |
| Store only video IDs and rules | Matches SRS §5 exactly. Titles and lengths come fresh from the re-check. | The text shown at confirmation can differ slightly from the proposal the user saw earlier. |
| Delete the playlist if a video fails | Clean state. | Forbidden by FR-09 and loses user-visible work. |

## Consequences

- The demo client must support form-mode elicitation and show a long `message` for review, or `create_playlist` cannot run (SRS §9 open decision, owner Member 3). A client check is a prerequisite for the demo.
- A live write test with 8 videos costs about 452 units for `create_playlist` (`50 + 8 × 50 + 2`), plus the reads made while proposing. It fits PR-04's 500-unit budget only if those reads stay under about 48 units. Nine videos already cost 502 and do not fit. A 15-video playlist costs 802, so live write tests must use few videos.
- The confirmation message and the result need a readable text layout. Lane A's tool-output ADR must allow this.
- The error-model ADR (Lane A) needs these types: proposal not found or expired, write scope missing (from ADR-0002), confirmation unavailable, confirmation declined, no channel, quota too low, outcome unknown, partial failure.
- Two concurrent confirmations each spend 2 units and each show a form. Only one creates a playlist. This is acceptable.

## Open items

- **Team decision:** accept the check order in this ADR instead of the SRS Appendix A.4 order, or change the ADR to match A.4. If the SRS diagram must stay as submitted, treat this as a scope-change proposal (AGENTS.md rule 2).
- **Team decision:** target 2025-11-25 or 2026-07-28 for elicitation, and check what the chosen MCP TypeScript SDK version supports. Update SRS §1.4 if the target moves.
- **Team decision:** is it right that `decline` and `cancel` keep the proposal open until expiry? The alternative is to delete it.
- **Team decision:** store full video details in the proposal, or only IDs and rules (see options)? FR-12 limits how long public video details may be kept. Confirm that 30 minutes of titles and lengths is within YouTube's current rules.
- Does best-effort cleanup (no background process) satisfy NFR-01's "removed when expired or used"? If not, add a timer inside the server.
- ~~What request timeout does the MCP SDK apply to the elicitation?~~ Answered in the [demo client check](../design/demo-client-check.md): SDK 1.32.2 waits 60 seconds unless a `timeout` option is passed, so `create_playlist` passes an explicit one and reports a timeout as "no answer, nothing created". The same check defines the capability test: `form` declared, or an empty `elicitation` object; `url` only is refused.
- The Claude Code docs say a question is cancelled in non-interactive runs (`claude -p`, Agent SDK). This affects how the FR-08 end-to-end tests are run (see the elicitation note).
- Is `privacyStatus: private` accepted by `playlists.insert`? Where does `youtubeSignupRequired` appear? What does `channels.list mine=true` return for an account with no channel? All three need a live test (see the playlist write API note).
- How long a `message` does the demo client display and let the user review? Test with a 15-video list.
- How is the playlist title generated, and what length cap does YouTube enforce? Lane B (proposal tool) decides, after checking the API docs.

## Implementation notes

Decided while writing `src/playlist/` (`proposal-service.ts`, `confirmer.ts`, `create-workflow.ts`). They fill gaps in the points above and do not change them.

- **Refusal or result.** A refusal before the claim throws (`PlaylistError`, `AuthError` or `ProviderFailure`, each with its own category). After the claim the outcome is always a `CreateResult`, so partial progress is never lost in an exception.
- **Declined, cancelled, no answer.** Decline and cancel both give `CONFIRMATION_DECLINED`. A timeout or an error gives `CONFIRMATION_UNAVAILABLE`. In all three the proposal stays open, as point 5 says.
- **The claim is the second expiry check.** `claim` refuses an expired proposal, so a proposal that expired while the form was open is refused before any write.
- **Quota.** The whole cost is reserved with the tracker, and the same reservation is passed to every provider call, so each call consumes from it. What a dropped video did not use is released at the end. The availability re-check bypasses the provider cache.
- **When `playlists.insert` fails.** A failure that came with an HTTP answer (invalid input, missing, auth, quota, rate limit) means the playlist was not created (`not_created`). A timeout, a transport failure or any other error means `outcome_unknown`. Both use up the proposal and are never retried.
- **Per-video result.** `inserted`, `skipped` (dropped at the re-check), `failed` (with YouTube's short `reason`, or the failure category) and `not_attempted` (after a stop). The status is `partial` when any video failed or was not attempted, and `created` otherwise.
- **Capability test.** Form support means `form` is declared, or the `elicitation` object is empty. `url` alone is refused. The adapter passes an explicit 5-minute timeout, because the SDK default is 60 seconds.
- **Source video proposals** use Lane B's similar-videos discovery with its limit of 25. Topic proposals use at most two `search.list` pages of 50, then `videos.list`. A search hit that `videos.list` does not return counts as `unavailable`.

## Brain notes cited (SB-3)

- [MCP Elicitation (form mode) and client support](../../brain/inbox/mcp-elicitation-form-mode.md)
- [YouTube playlist write API, channel check and quota cost](../../brain/inbox/youtube-playlist-write-api.md)
- [YouTube OAuth scopes, incremental consent and Testing-mode token expiry](../../brain/inbox/oauth-scopes-and-testing-mode.md)

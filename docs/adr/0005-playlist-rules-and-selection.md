# ADR-0005: Playlist rules and video selection

- **Date:** 2026-11-27
- **Amended:** 2026-11-29 after the first live proposals: a minimum video length, and videos with no stated language are kept and flagged (points 3, 5 and 10); 2026-12-01 after issue #37 research: a bounded language-name fallback for short topic searches (points 2 and 10)
- **Requirements:** FR-06, FR-07, FR-11, FR-13, NFR-03, NFR-04
- **Issue / PR:** `docs/design-config-and-playlist-flow`
- **Related ADRs:** ADR-0004 (saving and confirming the proposal), Lane B's provider, similarity and quota ADRs
- **Diagram:** [Lane C components and playlist selection](../design/lane-c-components.md)

## Context

`propose_playlist` is read-only. It takes a topic or a source video, a target length and optional limits, and returns an ordered list of videos (FR-06, FR-07). ADR-0004 covers what happens after the list exists. Nothing yet says how the list is chosen, and the SRS leaves several points open:

- A target length has no stated tolerance. Can the total go over the target?
- What happens to a video whose language or length is unknown?
- Does a playlist built from a source video include that video?
- Where does the playlist title come from?

Fixed by the SRS: exactly one of topic or source video; a target of 1 to 180 minutes; an optional maximum video length and a two-letter ISO 639-1 language; at most 15 videos; no live or upcoming videos; a shorter playlist, never ignored rules, when too few videos match; the result shows rules, ordered videos, each length and the total, and says if it is short or empty; at most two `search.list` calls per workflow.

## Decision

1. **Input checks, before any API call (FR-06, FR-13).**
   - Exactly one of `topic` and `sourceVideo`. Neither or both is an invalid-input error.
   - `topic`: trimmed, 1 to 200 characters, control characters removed.
   - `sourceVideo`: parsed by Lane B's input parser (ID or supported link).
   - `targetMinutes`: an integer from 1 to 180.
   - `maxVideoMinutes` (optional): an integer of at least 1.
   - `language` (optional): lower-case, two letters, and a known ISO 639-1 code.
   - Unknown fields are rejected.

2. **Candidates.** Selection runs on a list of candidate videos with details already loaded, in the order Lane B returns them.
   - *Topic:* `search.list` (type video), one page of up to 50. If the selection is short, a second call is made when possible (at most two searches, FR-11). Without a language request, it fetches the next page when one exists. With a language request, it searches the topic plus the language's English display name (for example, `F1 Hindi`) instead. The original search results stay first; duplicate IDs from the second call are ignored. Both calls pass `relevanceLanguage` when requested. YouTube treats that parameter as a hint, not a filter, so the language rule in point 3 still checks every video. The hint adds no call; the fallback uses the existing second-call allowance. Results keep search order, then `videos.list` loads details (at most 50 per call).
   - *Source video:* Lane B's similar-video pipeline ([discovery design](../design/lane-b-discovery.md)), up to 25 results. The source video itself is **not** in the playlist, matching FR-02. Playlists from a source video may therefore be shorter.
   - All reads go through the provider and the quota tracker. No account data is read.

3. **Hard rules (FR-07).** A candidate is dropped, and counted under its reason, if any of these hold. They are never relaxed to fill the playlist. Each dropped candidate is counted once, under the first reason that applies, and `duplicate` is checked first (a repeated video ID is `duplicate` even if its first copy was dropped for another reason).

   - **Minimum video length.** A fixed 120 seconds, not a user input, so the tool schema does not change. It is lowered to the user's own target or `maxVideoMinutes` when either is smaller (`min(120 s, target, maxVideoMinutes)`), so a 1-minute target or a 1-minute maximum can still be met and the fixed rule never contradicts the user's. `too_short` is checked after `unknown_duration` and before `too_long`.
   - **Unknown language.** The language rule drops a video only when the video states a different language. A video with no language metadata cannot be shown to break the rule, so it is kept, and the result says the rule could not be checked for it (point 5). This is a deliberate reading of FR-07 ("shall not include videos that break the user's ... language choice") and it is a team decision, see the open items. It replaces the first version of this ADR, which dropped such videos: almost every video lacks the field, so a language request such as `hi` returned nothing. A language that is stated but wrong in the metadata cannot be detected by any rule. The confirmation dialog repeats the warning so the user can decline.

   | Reason | Rule |
   | --- | --- |
   | `unavailable` | The provider reports it as unavailable or private. |
   | `live_or_upcoming` | Live state is live or upcoming, or is unknown, or the duration is zero. |
   | `unknown_duration` | No duration. Lengths are needed to enforce the limits. |
   | `too_short` | Shorter than the minimum video length (below). Keeps Shorts and clips out of playlists. |
   | `too_long` | Longer than `maxVideoMinutes`. |
   | `language_mismatch` | A language was requested and the video **states** a language (audio language first, then default language, primary subtag only) that is different. A video that states no language is not dropped, see below. |
   | `duplicate` | The video ID is already in the candidates. |

4. **Selection: greedy in rank order, target is a ceiling.** Walk the eligible candidates in order. Add a video if the running total plus its length does not exceed the target. Otherwise skip it and carry on, because a later, shorter video may still fit. Stop at 15 videos or when the total equals the target. The playlist keeps the candidate order. Skipped videos are counted as `did_not_fit` and, after 15, as `over_limit`.

5. **Result (FR-06, SRS §3.5).** The result holds the proposal ID and expiry, the title, the rules used, the ordered videos (ID, title, length in seconds), the total, the shortfall against the target, and the counts of dropped videos by reason. It adds plain-language notes: "shorter than requested by N minutes" when the shortfall is above zero, "no matching videos" when the list is empty, and, when a language was requested, "N videos state no language, so the language rule could not be checked for them" for the chosen videos that state none. The confirmation dialog shows the language rule with a fixed reminder that videos stating no language may be included. The stored proposal is unchanged, so it does not carry the count. **An empty result saves no proposal**, so there is nothing to confirm or create. The tool never changes the account.

6. **Title.** Built by the server, not typed by the user: the topic, or the source video's title with a "Like:" prefix, followed by the target in minutes. It goes through the sanitising rules in ADR-0004, with a length cap of 100 characters (provisional). The user cannot rename it in the first version.

7. **Proposal limits.** Every call creates a new proposal. At most 20 open proposal files are kept. When a new one would exceed that, the oldest are deleted first.

8. **Pure core.** Steps 1, 3, 4 and 6 are pure functions with no I/O, so every rule can be tested with plain data. Lane B calls and the proposal store sit around that core.

9. **Quota.** A topic proposal uses at most 2 search calls and 1 or 2 `videos.list` calls. A source-video proposal follows Lane B's [discovery design](../design/lane-b-discovery.md). Both are checked through Lane B's tracker before each call.

10. **Required tests.**
    - Boundaries: target 1 and 180, 0 and 181 rejected, exactly 15 videos, 16 candidates.
    - Both or neither of topic and source video, a bad language code, a bad maximum length.
    - A live, upcoming and zero-length video, an unknown duration and an unavailable video are all dropped.
    - Minimum length: 35 s and 119 s dropped as `too_short`, exactly 120 s kept, and the minimum lowered by a 1-minute target or maximum.
    - Language: a stated different language is dropped, a video that states none is kept and counted in the note (singular and plural), and no note appears when no language was requested.
    - The greedy skip: a long video skipped while a later short one fits.
    - The total never exceeds the target, no hard rule is relaxed to fill the list, and the order is the candidate order.
    - A shorter result is flagged with the right shortfall. An empty result saves no proposal.
    - Duplicates, and the source video is not included.
    - The same input gives the same output.
    - Topic search: a short language-aware result triggers one language-name query; duplicate IDs are ignored, a full first-page selection does not trigger it, and the workflow stays within two search calls.
    - Titles with control characters, bidirectional overrides or instruction-like text stay data (NFR-03).
    - At most 2 searches, and the 20-proposal cap.

## Options considered

| Option | Pros | Cons |
| --- | --- | --- |
| **Greedy in rank order, target as ceiling (chosen)** | Simple, deterministic, keeps relevance order. Easy to explain and test. | May end a little short of the target. |
| Best fit to the target (subset-sum search) | Closest total to the target. | Breaks relevance order. More code and harder to explain. |
| Stop at the first video that does not fit | Simplest. | Leaves large gaps when one long video ranks high. |
| Allow the last video to overshoot the target | Fills the target. | The target stops being a limit. The SRS wording does not say overshoot is allowed. |
| **Append the requested language's English name to one short-result query (chosen)** | Small, bounded query expansion; keeps the original ranking first and reuses the second search allowance. | A heuristic only; YouTube ranking and metadata cannot guarantee a match. |
| **Unknown language is kept and flagged (chosen, since 2026-11-29)** | Language requests return results. The user is told which rule could not be checked and can decline. | A video in the wrong language can appear when its metadata is empty or wrong. |
| Unknown language is dropped (first version) | The language rule is always honoured. | Most videos have no language field, so a language request often returned nothing. |
| No minimum video length (first version) | Simplest. | Shorts of 5 to 35 seconds padded playlists. |
| **Fixed 120 second minimum, lowered by the user's limits (chosen)** | No new input. Never contradicts the user's target or maximum. | The value is a judgement, not an SRS number. |
| User-set minimum length | The user decides. | A new input in Lane A's tool schema. Most users would not set it. |

## Consequences

- Lane B's similar-video pipeline and provider must return the language, live state and duration fields this ADR needs. Missing fields stay absent, as Lane B's provider design says.
- Lane A's tool-schema ADR takes the input and output shapes from [the component doc](../design/lane-c-components.md).
- Results can be shorter than requested. That is allowed by FR-07 and reported honestly.
- A topic proposal always spends search quota, which is the scarcer budget (100 a day).

## Open items

- **Team decision:** is the target a ceiling (this ADR), or may the last video overshoot?
- **Team decision:** should a playlist from a source video include the source video? FR-02 leaves it out of similar results. The SRS does not say for playlists.
- **Team decision:** keeping videos that state no language is a reading of FR-07 that the team should confirm. If it is rejected, restore the strict rule: one line in `rules.ts` and the tests named in point 10.
- Is 120 seconds the right minimum? It is a constant (`MIN_VIDEO_SECONDS`), so it is a one-line change.
- Should a small shortfall (for example under a minute) still be reported as "shorter than requested"? The SRS only says to say if the playlist is shorter.
- **Shorts use up the candidate slots.** In live checks 76 to 83 of 100 candidates for a broad topic (a cooking topic) were under 2 minutes, and about half for a news topic. They are dropped correctly, but a playlist can end up short or empty. A `videoDuration` search filter could help, but it takes only one range per search (4 to 20 minutes, or over 20), so it would change the candidate order. Not decided.
- A language-neutral topic such as a short name or number ("F1") may still return few or no videos even with `relevanceLanguage`. If the first page leaves a shortfall, the second search now appends the requested language's English name; this is a simple heuristic, not a guarantee. A topic written in that language, or a language-specific topic, may work better.
- What title length does YouTube accept for a playlist? (UNVERIFIED) Lane B or Lane C checks the API reference.
- Which language field is most reliable in practice, `defaultAudioLanguage` or `defaultLanguage`? Test with fixtures from real responses.

## Brain notes cited (SB-3)

- [YouTube playlist write API, channel check and quota cost](../../brain/inbox/youtube-playlist-write-api.md)
- [MCP Elicitation (form mode) and client support](../../brain/inbox/mcp-elicitation-form-mode.md)

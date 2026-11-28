# ADR-0005: Playlist rules and video selection

- **Date:** 2026-11-27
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
   - *Topic:* `search.list` (type video), one page of up to 50. A second page is fetched only if the selection is still short and a next page exists (at most two searches, FR-11). Results keep YouTube's search order, then `videos.list` loads details (at most 50 per call).
   - *Source video:* Lane B's similar-video pipeline ([discovery design](../design/lane-b-discovery.md)), up to 25 results. The source video itself is **not** in the playlist, matching FR-02. Playlists from a source video may therefore be shorter.
   - All reads go through the provider and the quota tracker. No account data is read.

3. **Hard rules (FR-07).** A candidate is dropped, and counted under its reason, if any of these hold. They are never relaxed to fill the playlist. Each dropped candidate is counted once, under the first reason that applies, and `duplicate` is checked first (a repeated video ID is `duplicate` even if its first copy was dropped for another reason).

   | Reason | Rule |
   | --- | --- |
   | `unavailable` | The provider reports it as unavailable or private. |
   | `live_or_upcoming` | Live state is live or upcoming, or is unknown, or the duration is zero. |
   | `unknown_duration` | No duration. Lengths are needed to enforce the limits. |
   | `too_long` | Longer than `maxVideoMinutes`. |
   | `language_mismatch` | A language was requested and the video's language (audio language first, then default language, primary subtag only) is different **or unknown**. |
   | `duplicate` | The video ID is already in the candidates. |

4. **Selection: greedy in rank order, target is a ceiling.** Walk the eligible candidates in order. Add a video if the running total plus its length does not exceed the target. Otherwise skip it and carry on, because a later, shorter video may still fit. Stop at 15 videos or when the total equals the target. The playlist keeps the candidate order. Skipped videos are counted as `did_not_fit` and, after 15, as `over_limit`.

5. **Result (FR-06, SRS §3.5).** The result holds the proposal ID and expiry, the title, the rules used, the ordered videos (ID, title, length in seconds), the total, the shortfall against the target, and the counts of dropped videos by reason. It adds plain-language notes: "shorter than requested by N minutes" when the shortfall is above zero, and "no matching videos" when the list is empty. **An empty result saves no proposal**, so there is nothing to confirm or create. The tool never changes the account.

6. **Title.** Built by the server, not typed by the user: the topic, or the source video's title with a "Like:" prefix, followed by the target in minutes. It goes through the sanitising rules in ADR-0004, with a length cap of 100 characters (provisional). The user cannot rename it in the first version.

7. **Proposal limits.** Every call creates a new proposal. At most 20 open proposal files are kept. When a new one would exceed that, the oldest are deleted first.

8. **Pure core.** Steps 1, 3, 4 and 6 are pure functions with no I/O, so every rule can be tested with plain data. Lane B calls and the proposal store sit around that core.

9. **Quota.** A topic proposal uses at most 2 search calls and 1 or 2 `videos.list` calls. A source-video proposal follows Lane B's [discovery design](../design/lane-b-discovery.md). Both are checked through Lane B's tracker before each call.

10. **Required tests.**
    - Boundaries: target 1 and 180, 0 and 181 rejected, exactly 15 videos, 16 candidates.
    - Both or neither of topic and source video, a bad language code, a bad maximum length.
    - A live, upcoming and zero-length video, an unknown duration, an unknown language and an unavailable video are all dropped.
    - The greedy skip: a long video skipped while a later short one fits.
    - The total never exceeds the target, no hard rule is relaxed to fill the list, and the order is the candidate order.
    - A shorter result is flagged with the right shortfall. An empty result saves no proposal.
    - Duplicates, and the source video is not included.
    - The same input gives the same output.
    - Titles with control characters, bidirectional overrides or instruction-like text stay data (NFR-03).
    - At most 2 searches, and the 20-proposal cap.

## Options considered

| Option | Pros | Cons |
| --- | --- | --- |
| **Greedy in rank order, target as ceiling (chosen)** | Simple, deterministic, keeps relevance order. Easy to explain and test. | May end a little short of the target. |
| Best fit to the target (subset-sum search) | Closest total to the target. | Breaks relevance order. More code and harder to explain. |
| Stop at the first video that does not fit | Simplest. | Leaves large gaps when one long video ranks high. |
| Allow the last video to overshoot the target | Fills the target. | The target stops being a limit. The SRS wording does not say overshoot is allowed. |
| Unknown language counts as a match | Longer playlists. | Cannot show the language rule was met (FR-07). |
| **Unknown language is dropped (chosen)** | The language rule is always honoured. | Fewer matches when metadata is missing. |

## Consequences

- Lane B's similar-video pipeline and provider must return the language, live state and duration fields this ADR needs. Missing fields stay absent, as Lane B's provider design says.
- Lane A's tool-schema ADR takes the input and output shapes from [the component doc](../design/lane-c-components.md).
- Results can be shorter than requested. That is allowed by FR-07 and reported honestly.
- A topic proposal always spends search quota, which is the scarcer budget (100 a day).

## Open items

- **Team decision:** is the target a ceiling (this ADR), or may the last video overshoot?
- **Team decision:** should a playlist from a source video include the source video? FR-02 leaves it out of similar results. The SRS does not say for playlists.
- **Team decision:** is dropping videos with an unknown language right when the user asked for a language?
- Should a small shortfall (for example under a minute) still be reported as "shorter than requested"? The SRS only says to say if the playlist is shorter.
- What title length does YouTube accept for a playlist? (UNVERIFIED) Lane B or Lane C checks the API reference.
- Which language field is most reliable in practice, `defaultAudioLanguage` or `defaultLanguage`? Test with fixtures from real responses.

## Brain notes cited (SB-3)

- [YouTube playlist write API, channel check and quota cost](../../brain/inbox/youtube-playlist-write-api.md)
- [MCP Elicitation (form mode) and client support](../../brain/inbox/mcp-elicitation-form-mode.md)

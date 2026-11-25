---
title: YouTube playlist write API, channel check and quota cost
type: research
author: Het Chavadia
created: 2026-11-25
tags: [research, youtube-api, playlist, quota, errors]
status: inbox
sources:
  - url: https://developers.google.com/youtube/v3/docs/playlists/insert
    accessed: 2026-11-25
  - url: https://developers.google.com/youtube/v3/docs/playlistItems/insert
    accessed: 2026-11-25
  - url: https://developers.google.com/youtube/v3/docs/channels/list
    accessed: 2026-11-25
  - url: https://developers.google.com/youtube/v3/determine_quota_cost
    accessed: 2026-11-25
requirements: [FR-08, FR-09, FR-11, NFR-04, NFR-06]
---

# YouTube playlist write API, channel check and quota cost

## Summary

Creating a playlist takes one `playlists.insert` call and then **one `playlistItems.insert` call per video**, each costing **50 quota units**. A 15-video playlist therefore costs about **802 units**, which is large next to the 10,000-unit daily budget and **larger than the 500-unit budget the SRS gives each live-API CI run** (PR-04). Partial failure is a normal case, because every video is a separate call.

## Key points

**`playlists.insert`**

- `POST /youtube/v3/playlists?part=snippet,status`. Required body field: `snippet.title`. Optional: `snippet.description`, `status.privacyStatus`, `snippet.defaultLanguage`.
- Scope: any one of `youtubepartner`, `youtube`, `youtube.force-ssl`.
- Cost: **50 units**.
- Listed errors include `maxPlaylistExceeded` ("the channel already has the maximum number of playlists allowed"), `playlistForbidden`, `playlistTitleRequired` and `invalidPlaylistSnippet`.
- The accepted `privacyStatus` values are not on the page. We expect `private`, `unlisted` and `public` from general knowledge, so the SRS requirement of a private playlist should be verified in a live test. (UNVERIFIED)

**`playlistItems.insert`**

- `POST /youtube/v3/playlistItems?part=snippet`. Required: `snippet.playlistId` and `snippet.resourceId` (a `youtube#video` resource with the video ID). Optional: `snippet.position`.
- Scope: the same three scopes. Cost: **50 units**.
- One resource per call. The page describes no batch form (this is a reading of the page, not an explicit statement).
- Listed errors include `videoNotFound` (404), `playlistContainsMaximumNumberOfVideos` (403), `playlistItemsNotAccessible` (403), `playlistNotFound` (404) and `videoAlreadyInAnotherSeriesPlaylist`. Duplicate handling is not described.

**`channels.list` with `mine=true`**

- Cost: **1 unit**. "Can only be used in a properly authorized request." Combining `mine` with `id` gives `invalidCriteria`.
- The page does **not** say what an account with no YouTube channel gets back (empty `items` or an error). FR-09 must handle both.

**Quota facts** (Google quota page)

- Default: "100 `search.list` calls, 100 `videos.insert` calls, and 10,000 units per day combined for all other endpoints." `search.list` has its own bucket. This confirms SRS §2.2.
- List calls (`videos`, `channels`, `playlists`, `playlistItems`) cost 1 unit each. Inserts into playlists and playlist items cost 50 each.
- "All API requests, including invalid requests, incur a quota cost of at least one point." This backs FR-11 (failed calls still use quota).
- Quotas reset at midnight Pacific Time.

**Cost of one 15-video playlist** (our calculation from the figures above)

| Call | Count | Units |
| --- | --- | --- |
| `playlists.insert` | 1 | 50 |
| `playlistItems.insert` | 15 | 750 |
| `channels.list` (mine) | 1 | 1 |
| `videos.list` (re-check availability) | 1 | 1 |
| **Total** | | **802** |

About 12 such playlists fit in one day (12 × 802 = 9,624).

## Relevance to the project

- **[FR-09](../../docs/srs/SRS.md#fr-09--check-before-creating)**: the order is `channels.list` to check the channel, then `videos.list` to re-check the videos, then create. If no channel comes back, stop and tell the user to create one. Do not rely on a particular error.
- **[FR-11](../../docs/srs/SRS.md#fr-11--quota)** and TQ-6: the create workflow must compute its cost **before the first call** and refuse if the general budget cannot cover it. With 50 units per video, the check needs to count items, not requests.
- **PR-04 conflict to raise with the team**: the live-API CI budget is 500 general units per run, but one 15-video playlist needs 802. A live write test with at most 8 videos (50 + 8 × 50 = 450, plus reads) fits. This does not break the SRS, but it constrains how the scheduled live tests are written. Raise it when the CI plan is made.
- **Partial failures** ([FR-09](../../docs/srs/SRS.md#fr-09--check-before-creating), NFR-06): report inserted, skipped and failed video IDs, never delete the playlist automatically and never retry a write automatically. Calls are sequential, so a quota or network failure can leave a half-built playlist.
- **Limits worth handling:** `maxPlaylistExceeded`, `playlistContainsMaximumNumberOfVideos` (our cap is 15, so unlikely) and `videoNotFound` for videos removed after the proposal.
- **Project statement** also lists `youtubeSignupRequired` as a negative test (TQ-4). It is **not on the insert page**, so we have to confirm where it is returned (probably at the first write call for an account without a channel).

## Open questions / to verify

- What exactly does `channels.list mine=true` return for an account with no channel? Test with a real channel-less account.
- Is `privacyStatus: private` accepted and respected for new playlists?
- What are the real maximums for playlists per channel and videos per playlist?
- Does adding a duplicate video succeed or fail?
- Where does `youtubeSignupRequired` appear in practice?

## Related

- [[oauth-scopes-and-testing-mode]]
- [[mcp-elicitation-form-mode]]
- [[stage-1-requirements]]

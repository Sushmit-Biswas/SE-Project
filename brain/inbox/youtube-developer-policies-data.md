---
title: YouTube API Services developer policies on caching, retention, and user data
type: research
author: Sushmit Biswas
created: 2026-11-26
tags: [research, youtube-api, privacy, caching, compliance, srs-open-decision]
status: inbox
sources:
  - url: https://developers.google.com/youtube/terms/developer-policies
    accessed: 2026-11-26
    section: "III.D Revocation; III.E.4 Refreshing, Storing, and Displaying API Data"
  - url: https://developers.google.com/youtube/terms/derived-metrics-policy
    accessed: 2026-11-26
    section: "Additional policies for derived metrics and data storage (Data Storage)"
requirements: [FR-12, NFR-01, NFR-02]
---

# YouTube API Services developer policies on caching, retention, and user data

## Summary

Section `III.E.4` of the YouTube API Services Developer Policies restricts how long third-party applications may store or cache data fetched from the YouTube Data API v3. In general, non-authorized public metadata (`III.E.4.d`) and non-statistical authorized metadata (`III.E.4.c`) cannot be retained longer than **30 calendar days** without refreshing or deleting it, and user-authorized data must be deleted within **7 calendar days** on a user deletion request (`III.E.4.g`) or direct revocation (`III.D`), or within **30 calendar days** if OAuth access is revoked externally or expires (`III.D` / `III.E.4`). Under the June 1, 2026 derived-metrics amendment, YouTube-accepted Analytics & Reporting clients receive an extended **36-calendar-month** exception on `III.E.4.b`, `III.E.4.c`, and `III.E.4.d` for statistical and derived metrics only. Our SRS goes further on personal account data by prohibiting saving likes, subscriptions, or playlist contents at all ([NFR-02](../../docs/srs/SRS.md#nfr-02--privacy)), while permitting short-lived caching of public video details ([FR-12](../../docs/srs/SRS.md#fr-12--data-use)).

## Key points

**Caching, deletion, and retention limits (`III.D` & `III.E.4`)**

- **30-calendar-day ceiling (`III.E.4.c`, `III.E.4.d`)**: Cached public/non-authorized API data (such as video titles, durations, tags, descriptions, and view/like counts retrieved with an API key) and non-statistical authorized data cannot be stored for more than **30 calendar days** before either being deleted or refreshed from the live API.
- **User deletion requests (`III.E.4.g`)**: API clients that access or use user data must provide a way for users to request deletion of stored data related to them (making clear this does not delete data on YouTube) and complete the deletion as soon as possible and within **7 calendar days** of a deletion request or account removal.
- **Revocation and token expiry (`III.D`, `III.E.4`)**: Direct revocation inside the client requires deleting all stored authorized data as soon as possible and within **7 calendar days**; external revocation via Google Security Settings requires periodic token verification and deletion within **30 calendar days** when tokens expire or cannot be refreshed.
- **Freshness and consistency (`III.E.4.e`, `III.E.4.f`)**: Clients must take reasonable steps to keep stored metadata consistent with live YouTube API Services and display the most updated data available (historical data may only be shown if accurately placed in time context).
- **Derived metrics restriction (`III.E.4.h`)**: By default, clients must not replace API Data with independently calculated numbers or use API Data to compute new or derived metrics (and any non-YouTube metrics shown alongside API Data require clear and prominent disclosure).
- **36-month statistical & derived-metrics exception (`III.E.4.b`, `III.E.4.c`, `III.E.4.d` amendment)**: Starting June 1, 2026, the *Additional policies for derived metrics and data storage* amend `III.E.4.b`, `III.E.4.c`, and `III.E.4.d` only for **API clients whose Analytics & Reporting use case YouTube has accepted** under the amendment. Accepted clients may store statistical metrics (views, likes, subscriber counts, comment counts) and permitted derived metrics (e.g., custom channel scores or sentiment analysis) for up to **36 calendar months**. Even for accepted clients, **video titles, creator names, descriptions, and comment text still follow the 30-day refresh-or-delete rule**, and unapproved clients (including ours) remain bound by the standard 30-day ceiling.

**Mapping policy rules to our SRS rules**

- **Public video/channel cache ([FR-12](../../docs/srs/SRS.md#fr-12--data-use))**: Caching public video/channel details locally saves quota, provided every cached record stores a `fetchedAt` timestamp and uses a TTL well below 30 days (e.g., in-memory or short TTL of hours/days, and never shipped inside the Git repo or fixtures).
- **Zero retention for account data ([NFR-02](../../docs/srs/SRS.md#nfr-02--privacy))**: Likes, subscriptions, and playlist items fetched for `FR-04` (`get_recommendations`) and `FR-05` (`analyse_engagement`) live in memory only for the active tool call, are never written to disk or logs, and are immediately discarded, exceeding YouTube's 7-day deletion and revocation rules (with `auth logout` deleting the local refresh token file).
- **Playlist proposals ([FR-08](../../docs/srs/SRS.md#fr-08--confirm-before-creating), [NFR-01](../../docs/srs/SRS.md#nfr-01--keep-keys-and-local-data-safe))**: Saved locally in the user's app-data folder with a strict **30-minute** TTL, containing no account data, and deleted once expired or used; `create_playlist` (`FR-09`) also re-checks video availability live before creating the playlist.
- **Official API only (`SRS §2.2`)**: Scraping or unofficial endpoints violate YouTube Terms of Service (`III.E.6`) regardless of caching rules.

## Relevance to the project

- **Addresses SRS §9 open decision** (metadata-retention rules, coordinated with Lane B's quota/caching ADR): Any Stage-2 cache design must enforce an explicit TTL <= 30 days (ideally much shorter, e.g., 24 hours for public video metadata) and include unit tests verifying expired cache entries are purged/refetched.
- **[FR-12](../../docs/srs/SRS.md#fr-12--data-use) & [FR-11](../../docs/srs/SRS.md#fr-11--quota)**: Confirms a cache hit within the valid TTL saves API quota without violating YouTube policy, while failed/stale checks re-query `videos.list`.
- **[NFR-02](../../docs/srs/SRS.md#nfr-02--privacy) & Security testing**: Gives clear pass/fail criteria for privacy tests, asserting no disk files, test outputs, or `stderr` logs ever retain liked videos, subscriptions, or private playlist items.

## Open questions / to verify

- Confirm with Sasipreetam what cache TTL (e.g., 1 hour vs. 24 hours, stored in memory vs. app-data JSON) gives enough quota protection under the 10,000-unit daily cap while staying conservative under `III.E.4.d`.

## Related

- [[stage-1-requirements]]
- [[second-brain-method]]
- [[oauth-scopes-and-testing-mode]]
- [[youtube-playlist-write-api]]
- [[testing-mcp-servers]]

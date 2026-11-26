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
    section: "III.E.4 Refreshing, Storing, and Displaying API Data"
requirements: [FR-12, NFR-01, NFR-02]
---

# YouTube API Services developer policies on caching, retention, and user data

## Summary

Section `III.E.4` of the YouTube API Services Developer Policies restricts how long third-party applications may store or cache data fetched from the YouTube Data API v3. In general, non-authorized public metadata cannot be retained longer than **30 calendar days** without refreshing or deleting it, and user-authorized data must be deleted promptly (within 30 days at most) if OAuth access is revoked or expires. Our SRS goes even further on personal account data by prohibiting saving likes, subscriptions, or playlist contents at all ([NFR-02](../../docs/srs/SRS.md#nfr-02--privacy)), while permitting short-lived caching of public video details ([FR-12](../../docs/srs/SRS.md#fr-12--data-use)).

## Key points

**Caching and 30-day retention limits (`III.E.4`)**

- **30-calendar-day ceiling**: Cached public/non-authorized API data (such as video titles, durations, tags, descriptions, and view/like counts retrieved with an API key) cannot be stored for more than **30 calendar days** before either being deleted or refreshed from the live API.
- **Revocation and deletion**: Authorized user data must be deleted as soon as possible—and no later than **30 calendar days**—when a user revokes authorization or a token expires and cannot be refreshed.
- **Freshness and consistency**: Clients must take reasonable steps to ensure displayed metadata stays consistent with live YouTube API Services rather than serving indefinitely stale caches.
- **Derived metrics restriction (`III.E.4.h`)**: Standard terms restrict using stored API data to compute long-term independent analytics or standalone comparative scores without explicit compliance exceptions/audits (longer retention up to 36 months requires formal Google approval).

**Mapping policy rules to our SRS rules**

- **Public video/channel cache ([FR-12](../../docs/srs/SRS.md#fr-12--data-use))**: Caching public video/channel details locally saves quota, provided every cached record stores a `fetchedAt` timestamp and uses a TTL well below 30 days (e.g., in-memory or short TTL of hours/days, and never shipped inside the Git repo or fixtures).
- **Zero retention for account data ([NFR-02](../../docs/srs/SRS.md#nfr-02--privacy))**: Likes, subscriptions, and playlist items fetched for `FR-04` (`get_recommendations`) and `FR-05` (`analyse_engagement`) live in memory only for the active tool call, are never written to disk or logs, and are immediately discarded—exceeding YouTube's deletion rule.
- **Playlist proposals ([FR-08](../../docs/srs/SRS.md#fr-08--confirm-before-creating), [NFR-01](../../docs/srs/SRS.md#nfr-01--keep-keys-and-local-data-safe))**: Saved locally in the user's app-data folder with a strict **30-minute** TTL, containing no account data, and deleted once expired or used; `create_playlist` (`FR-09`) also re-checks video availability live before creating the playlist.
- **Official API only (`SRS §2.2`)**: Scraping or unofficial endpoints violate YouTube Terms of Service regardless of caching rules.

## Relevance to the project

- **Addresses SRS §9 open decision** (metadata-retention rules, coordinated with Lane B's quota/caching ADR): Any Stage-2 cache design must enforce an explicit TTL ≤ 30 days (ideally much shorter, e.g., 24 hours for public video metadata) and include unit tests verifying expired cache entries are purged/refetched.
- **[FR-12](../../docs/srs/SRS.md#fr-12--data-use) & [FR-11](../../docs/srs/SRS.md#fr-11--quota)**: Confirms a cache hit within the valid TTL saves API quota without violating YouTube policy, while failed/stale checks re-query `videos.list`.
- **[NFR-02](../../docs/srs/SRS.md#nfr-02--privacy) & Security testing**: Gives clear pass/fail criteria for privacy tests—asserting no disk files, test outputs, or `stderr` logs ever retain liked videos, subscriptions, or private playlist items.

## Open questions / to verify

- Check the exact live clauses of `III.E.4.a`–`III.E.4.j` on the official YouTube Developer Policies page before finalizing Sasipreetam's Stage-2 caching ADR (specific clause letters other than `III.E.4` general summary should be verified against live Google text; `III.E.4.h` derived-metrics restriction is noted as needing live verification: UNVERIFIED verbatim wording).
- Confirm with Sasipreetam what cache TTL (e.g., 1 hour vs. 24 hours, stored in memory vs. app-data JSON) gives enough quota protection under the 10,000-unit daily cap while staying conservative under `III.E.4`.

## Related

- [[stage-1-requirements]]
- [[second-brain-method]]
- [[oauth-scopes-and-testing-mode]]
- [[youtube-playlist-write-api]]
- [[testing-mcp-servers]]

# ADR-0009: Public metadata caching and retention

- **Date:** 2026-11-27
- **Requirements:** FR-12, NFR-01, NFR-02, NFR-03, FR-09
- **Issue / PR:** [#8](https://github.com/Sushmit-Biswas/SE-Project/pull/8)

## Context

Repeated public video/channel lookups increase latency and spend general quota (FR-11, NFR-04), but stale metadata can invalidate playlist checks (FR-09). FR-12 and NFR-01/02 constrain retention and separation of account data. The project is a local server, so a short, bounded memory cache reduces repeated calls without introducing persistent user-data storage or a database.

## Decision

Use bounded in-memory cache for API-key public video/channel metadata only, maximum 500 entries and 15-minute TTL. Cache key is resource type, canonical ID and projection version. Do not cache search results, account data, OAuth responses, error responses or ranking profiles. Expired entries are removed and refetched; evict least recently used on capacity; process exit clears all. No persistent metadata cache in first version. A cache hit costs zero; missing or expired entry uses normal provider quota. Playlist availability checks bypass cache even if a fresh entry exists. Avoid mixing account-authorized and public results.

Developer Policies III.E.4.d limits non-authorized data to necessary storage no longer than 30 calendar days; the chosen TTL is much shorter. Reflect updates promptly and provide cache-clear operation locally; coordinate user-data deletion/revocation with Lane C. No audio/video storage, scraping, or logs of personal data. Untrusted titles and descriptions remain data.

## Options considered

| Option | Pros | Cons |
| --- | --- | --- |
| Bounded memory-only cache with 15-minute TTL (chosen) | Reduces repeat calls and retention exposure; cleared on process exit | Cold starts miss cache; public metadata may be temporarily stale |
| No cache | Always requests fresh data; simplest retention model | Repeated lookups spend quota and add latency |
| Persistent disk cache | Reuses data across restarts | Requires retention cleanup, permissions and deletion handling; unnecessary for the initial local server |

## Consequences

Test TTL boundaries, eviction, projection separation, private-data exclusion, fresh availability check and quota-free hits.

## Brain notes cited (SB-3)

- [youtube-api-read-methods](../../brain/inbox/youtube-api-read-methods.md)
- [Quota costs](../../brain/inbox/youtube-quota-costs.md)
- [Input and errors](../../brain/inbox/youtube-ids-and-errors.md)

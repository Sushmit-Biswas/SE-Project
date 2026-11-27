# ADR-0104: Public metadata caching and retention

- **Date:** 2026-11-27
- **Requirements:** FR-12, NFR-01, NFR-02, NFR-03, FR-09
- **Issue / PR:** Pending assignment (Lane B design PR)

## Context

The SRS and development plan require Lane B to document this decision before implementation. This is a proposed design for team review; ADR number is provisional to avoid conflicting with parallel work.

## Decision

Use bounded in-memory cache for API-key public video/channel metadata only, proposed maximum 500 entries and 15-minute TTL. Cache key is resource type, canonical ID and projection version. Do not cache search results, account data, OAuth responses, error responses or ranking profiles. Expired entries are removed and refetched; evict least recently used on capacity; process exit clears all. No persistent metadata cache in first version. A cache hit costs zero; missing or expired entry uses normal provider quota. Playlist availability checks bypass cache even if a fresh entry exists. Avoid mixing account-authorized and public results.

Developer Policies III.E.4.d limits non-authorized data to necessary storage no longer than 30 calendar days; our proposed TTL is much shorter. Reflect updates promptly and provide cache-clear operation locally; coordinate user-data deletion/revocation with Lane C. No audio/video storage, scraping, or logs of personal data. Untrusted titles and descriptions remain data.

## Options considered

| Option | Pros | Cons |
| --- | --- | --- |
| Proposed design | Bounded, testable, traceable | Requires integration and review |
| Persistent disk cache|Survives restart|More retention and deletion complexity |

## Consequences

Test TTL boundaries, eviction, projection separation, private-data exclusion, fresh availability check and quota-free hits.

## Brain notes cited (SB-3)

- [youtube-api-read-methods](../../brain/inbox/youtube-api-read-methods.md)
- [Quota costs](../../brain/inbox/youtube-quota-costs.md)
- [Input and errors](../../brain/inbox/youtube-ids-and-errors.md)

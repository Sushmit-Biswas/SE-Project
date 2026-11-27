---
title: "YouTube API quota costs and separate budgets"
type: research
author: Sasipreetam Sajja
created: 2026-11-27
tags: [research, lane-b]
status: inbox
sources:
  - url: https://developers.google.com/youtube/data/determine_quota_cost
    accessed: 2026-11-27
  - url: https://developers.google.com/youtube/data/guides/quota_and_compliance_audits
    accessed: 2026-11-27
requirements: [FR-11, PR-04, NFR-04]
---

# YouTube API quota costs and separate budgets

## Summary

Google documents separate daily allowances for search, upload, and other operations. The project only needs search and general quotas. Local counters can avoid unnecessary requests but cannot observe other applications using the same Cloud project.

## Key points

| Method | Bucket | Cost per request |
| --- | --- | --- |
| search.list | Search | 1 |
| videos.list, channels.list, playlistItems.list | General | 1 each |
| subscriptions.list, playlists.list | General | 1 each |
| playlists.insert, playlistItems.insert | General | 50 each |

- Defaults: 100 search requests/day; 10,000 general units/day. The separate upload bucket is outside scope.
- Reset at midnight Pacific time; use America/Los_Angeles, not local machine midnight or fixed UTC offset.
- Additional pages and invalid requests incur cost. Reserve before dispatch; retain debit after attempted failure.
- Example: one source lookup, two searches and one batched lookup consume 2 search calls plus 2 general units; cache hits consume neither.
- A 15-item playlist creation uses 800 general units for writes alone (50 + 15 × 50), or 802 including one channel check and one batched video availability check. Reserve all `50 + 50 * videoCount + 2` units before the first confirmed workflow API call; consume from that handle and release only undispatched units at exit.

## Relevance to the project

[FR-11](../../docs/srs/SRS.md#fr-11--quota), [PR-04](../../docs/srs/SRS.md#6-project-skills-and-engineering-deliverables), [NFR-04](../../docs/srs/SRS.md#nfr-04--limit-requests)

- FR-11: two searches per workflow, local estimate disclosure, pre-call budget check.
- PR-04: separate live CI run at most 5 searches and 500 general units; never live calls on PR CI.

## Open questions / to verify

- Actual Cloud Console quota settings remain unverified; project owner must check them before implementation.

## Related

- [[stage-1-requirements]]
- [[similarity-tfidf-cosine]]

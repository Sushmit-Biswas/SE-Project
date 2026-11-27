# ADR-0103: Quota tracker and workflow budget

- **Date:** 2026-11-27
- **Requirements:** FR-11, FR-13, PR-04, NFR-04
- **Issue / PR:** Pending assignment (Lane B design PR)

## Context

The SRS and development plan require Lane B to document this decision before implementation. This is a proposed design for team review; ADR number is provisional to avoid conflicting with parallel work.

## Decision

Use separate search and general counters (default 100 and 10000), configurable downward or to verified project allowance. Search cost 1 in its own bucket; all required list methods cost 1 general; playlist writes cost 50 general each. Upload out of scope. Share workflow context across nested calls: at most two search dispatches, including failed calls and additional pages. Before dispatch, atomically check and reserve relevant bucket plus workflow search count. Reject without mutation when insufficient. Once reserved for an attempted call, do not refund on timeout/API failure. Cache hits bypass reservation. Validate locally before reserving.

Persist only day key and counters in protected local app data, not credentials or account data. Reset by America/Los_Angeles calendar date; atomic file replace and exclusive locking across processes (or reject concurrent process startup). On unreadable state, fail closed until recovered. Expose estimated used/remaining/reset for both buckets; other consumers may exhaust project quota first. On upstream quota error report reason, do not retry. Live CI separate configurable limits 5 search/500 general; PR CI fixtures only.

Lane C must estimate write budget and recheck before each write; a 15-item playlist requires 800 general write units, plus checks. No automatic retries.

## Options considered

| Option | Pros | Cons |
| --- | --- | --- |
| Proposed design | Bounded, testable, traceable | Requires integration and review |
| Single counter|Simpler|Incorrect for separate buckets |

## Consequences

Test boundary, parallel reservations, Pacific midnight/DST, failures, cache hit, restart and separate CI cap.

## Brain notes cited (SB-3)

- [youtube-quota-costs](../../brain/inbox/youtube-quota-costs.md)
- [Quota costs](../../brain/inbox/youtube-quota-costs.md)
- [Input and errors](../../brain/inbox/youtube-ids-and-errors.md)

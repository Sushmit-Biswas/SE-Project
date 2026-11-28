# ADR-0012: Quota tracker and workflow budget

- **Date:** 2026-11-27
- **Requirements:** FR-11, FR-13, PR-04, NFR-04
- **Issue / PR:** [#8](https://github.com/Sushmit-Biswas/SE-Project/pull/8)

## Context

FR-11 requires quota checks before requests and at most two searches per workflow. Separate search and general allowances cannot be represented accurately by a single balance. Lane C may need 802 general units before starting a 15-video save, and concurrent workflows or processes could otherwise spend the same remaining quota. Failed calls may cost quota, while undispatched calls should not consume a reservation. PR-04 requires a separate, smaller live-CI budget.

## Decision

Use separate search and general counters (default 100 and 10000), configurable downward or to verified project allowance. Search cost 1 in its own bucket; all required list methods cost 1 general; playlist writes cost 50 general each. Upload out of scope. Share workflow context across nested calls: at most two search dispatches, including failed calls and additional pages. Validate locally before reserving. Atomically reserve explicit units against the relevant bucket (and workflow search limit); reject without mutation when insufficient. A reservation is an opaque, workflow-scoped handle with bucket, day, remaining units and ownership. Cache hits bypass reservation. `reserve(bucket, units, workflow)` holds capacity, `consume(reservation, method)` debits the method cost from the handle immediately before dispatch, and `release(reservation)` returns only the remaining undispatched units. The daily used balance includes both consumed and held units; held counters are a subset. Consuming reduces the held counter and converts a hold to spent without increasing the daily used counter. Releasing unused units decreases both the held and used counters. Attempted requests, including errors and timeouts, are never refunded. Search reservations count against the two-attempt workflow cap; releasing an unused search hold restores only the unused slot.

Persist day key and aggregate charged/held counters in `quota.json` in the same per-user app-data folder as OAuth token and config files (see [ADR-0002](0002-oauth-flow-and-token-storage.md)). The quota file contains no credentials, resource IDs or account data. On POSIX use directory mode `0700` and files `0600`; on Windows follow ADR-0003: use the resolved per-user application directory and its inherited ACL as a best effort. Reject non-directories and symbolic links; if an optional stricter ACL verifier is supplied, fail closed when it rejects the folder. This is not an independent ACL audit. Acquire an exclusive cross-process lock (atomic creation of `quota.lock` in that folder) before reading, rolling the day, reserving, consuming or releasing; under the lock, reread state, check/update counters and atomically replace the file using a same-directory temporary file. Release the lock in a `finally` block, never hold it across network calls. A busy lock has a bounded wait; stale lock or unreadable state fails closed pending safe recovery. Reset by the America/Los_Angeles calendar date. Reservation handles are process-local, single-owner and cannot release twice; after a crash, outstanding holds remain charged until reset rather than guessing whether a request was sent. A handle from a previous day is invalid: do not refund it against the new day; reserve the remaining cost on the new day before further dispatch or stop with a typed quota failure. Expose estimated used/remaining/reset for both buckets; other consumers may exhaust project quota first. On upstream quota error report reason, do not retry. Live CI separate configurable limits 5 search/500 general; PR CI fixtures only.

After confirmation and local input/auth validation, Lane C must reserve the whole general cost once, before the first API call: `50 + 50 * videoCount + 2` (one channel check, one batched availability check, one playlist create and one insert per video). For 15 videos this is 802 general units, including 800 write units; a 500-unit live CI run can fit at most eight videos (452 units). Provider calls consume their method costs from this same reservation; do not reserve again or recheck the global balance for each write. On early exit, partial failure or skipped items, call `release` in `finally` for the undispatched units only. Any extra calls beyond the reserved plan require a separate reservation before dispatch. No automatic retries.

## Options considered

| Option | Pros | Cons |
| --- | --- | --- |
| Separate buckets with atomic workflow reservations (chosen) | Accounts for both limits, protects a whole playlist workflow and releases unused capacity | Needs persistent locking, rollover handling and reservation bookkeeping |
| Per-call check without an advance workflow reservation | Simple and does not hold unused budget | A playlist may be partially created because concurrent calls spend the remaining allowance |
| One combined counter | Minimal state | Incorrect for independent search and general allowances |

## Consequences

Test all-or-nothing 802-unit reservation, insufficient budget with no API calls, no double charge, release of skipped/undispatched items, idempotent release, attempted failure retention, concurrent processes, crash/stale-lock behavior, Pacific midnight/DST, cache hits, restart and separate CI cap.

## Brain notes cited (SB-3)

- [youtube-quota-costs](../../brain/inbox/youtube-quota-costs.md)
- [Input and errors](../../brain/inbox/youtube-ids-and-errors.md)

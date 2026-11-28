---
title: AI session — proposal claim fix (issue #20)
type: ai-session
author: Het Chavadia
created: 2026-11-28
tags: [ai-session, stage-3, fix]
tool: Claude Code (Claude Sonnet 5.5)
related: [FR-08, NFR-06]
---

# AI session — proposal claim fix (issue #20)

## Goal
Fix the defect Sasipreetam reported: two concurrent proposal-claim tests fail on Windows, where several claims succeed instead of one.

## What was done
- The assistant explained the likely cause and the proposed fix. The human approved opening the issue and the fix PR.
- The cause is likely, not confirmed: `claim` relied on a rename being a single-winner operation, and on Windows a rename is a replacing move. The two tests passed on Linux in 5 of 5 runs, so the defect could not be reproduced here.
- A regression test replaces `rename` with one that also succeeds when the target exists. It failed on the old code with the same symptom (several claims succeed), and passes on the fix.
- The fix: `claim` first creates `<id>.claim` with exclusive create, which succeeds for exactly one caller, then renames the proposal to `.used`. `release` and the sweep handle the lock file. ADR-0004 point 6 and its options row are updated.
- The new and old concurrency tests passed 25 of 25 runs on Linux.

## What worked
- Writing the regression test first and running it against the old code, so the test is known to catch the defect.

## What failed or was changed
- The simulated rename is a model of the suspected Windows behaviour, not a reproduction of it.

## Not covered
- A run on Windows. Sasipreetam is asked to re-run `tests/playlist/proposal-store.test.ts` on the fix branch before it is trusted there.
- Exclusive create on Windows (`CREATE_NEW`) is the standard primitive, but no source confirming it was found in the search.

## Human review
Pending: the fix pull request. Fixes issue #20.

## Related
- [[2026-11-28-lane-c-config-playlist-core]]

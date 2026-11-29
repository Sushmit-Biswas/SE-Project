---
title: AI session — second sign-in broke the token (#29)
type: ai-session
author: Het Chavadia
created: 2026-11-29
tags: [ai-session, stage-3, lane-c, defect]
tool: Claude Code (Claude Sonnet 5.5)
related: [FR-10, FR-08, FR-09, ADR-0002]
---

# AI session — second sign-in broke the token (#29)

## Goal
Find out why `create_playlist` failed in the first live write test with "Required YouTube authorization is unavailable", and make sure it cannot come back.

## What was done
- The human had run `auth login`, then `auth login --write`. `auth status` showed read and write access, but `create_playlist` failed, and afterwards `auth status` said "not signed in".
- Reading the code showed two things. The refresh path deletes the token file on `invalid_grant`, and `LiveProvider` reports every failure of the token lookup as one generic message.
- Likely cause: `login` revoked the previous refresh token, and the new token then failed. After a fresh login with nothing to revoke, the token refreshed correctly twice. The cause is consistent with the evidence but was not reproduced against Google on purpose.
- Fix: `login` no longer revokes the previous token (only `logout` does). `LiveProvider` passes an `AuthError` or `ConfigError` on unchanged.
- Regression tests (TQ-8): a fake endpoint that, like Google appears to, invalidates the whole grant when one token is revoked. A read sign-in followed by a write sign-in must leave a token that refreshes. Both new tests failed before the fix. A mutation that removed the pass-through was caught.
- Issue #29 opened with the defect template.

## What worked
- Running the token refresh by hand, printing only success or failure, separated "the sign-in is broken" from "the server is broken" in one step.

## What failed or was changed
- The first design (revoke old tokens to stay under Google's cap) came from reading the documentation, not from a live test. The fake endpoint in the original tests could not show the problem, because it did not copy Google's behaviour.

## Not covered
- Whether Google invalidates the new token every time or only in some cases. The fix does not depend on the answer.
- The real playlist write after the fix. It needs one more run by the human.

## Human review
Pending: the pull request.

## Related
- [[2026-11-28-lane-c-auth-core]]

---
title: AI session — Lane C OAuth core
type: ai-session
author: Het Chavadia
created: 2026-11-28
tags: [ai-session, stage-3, implementation, oauth]
tool: Claude Code (Claude Sonnet 5.5)
related: [FR-10, FR-13, NFR-01, NFR-02, NFR-05]
---

# AI session — Lane C OAuth core

## Goal
Implement the OAuth core from ADR-0002 without waiting for Lane A's CLI layout: PKCE, the loopback listener, the token store, the Google endpoints behind a port, and `AuthService`.

## What was done
- The human approved this item from a list of next steps. An earlier note said OAuth waited for the CLI layout. That was too cautious: only the `auth` command wiring needs it.
- Code in `src/auth/`: `pkce.ts`, `token-store.ts`, `loopback.ts`, `endpoints.ts` (port plus the live Google adapter), `open-browser.ts` and `auth-service.ts`.
- Tests in `tests/auth/` for the tests ADR-0002 lists as required. The real local listener is tested with real loopback requests. The Google endpoints are a fake, and the live adapter is tested with a replaced `fetch`. Nothing reaches Google.
- Three mutations (state check removed, token kept after `invalid_grant`, redirects followed) were each caught by a test, then reverted.

## What worked
- A pretend browser that follows the redirect to the real listener, so the whole sign-in runs in a test.
- One test that collects every message, error and status result across the flows and checks that no code, state, verifier, token, client secret or authorization URL appears.

## What failed or was changed
- The first lint run flagged a `let` that should be `const` and an error thrown without its cause. Both fixed.
- ADR-0002 says the authorization URL must not be logged, so a computer without a browser cannot sign in. This is recorded as an open item in ADR-0002 instead of printing the URL.

## Not covered
- No real Google sign-in. ADR-0002's open items (client secret optional, refresh token on every first sign-in, `youtube.readonly` sufficient) need a real account.
- `open-browser.ts` is not unit tested, because it needs a desktop session.
- Windows file permissions are the default ACL, as ADR-0002 allows, and the mode tests skip there.
- No independent AI review of this code yet.

## Human review
Pending: the pull request for `feat/lane-c-auth-service`. Sushmit's extra security review is required for OAuth and token code (development plan, Reviews).

## Related
- [[oauth-pkce-loopback]]
- [[oauth-scopes-and-testing-mode]]
- [[2026-11-28-lane-c-config-playlist-core]]

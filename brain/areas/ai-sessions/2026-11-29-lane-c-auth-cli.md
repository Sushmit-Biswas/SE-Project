---
title: AI session — Lane C auth commands
type: ai-session
author: Het Chavadia
created: 2026-11-29
tags: [ai-session, stage-3, lane-c]
tool: Claude Code (Claude Sonnet 5.5)
related: [FR-10, NFR-01, ADR-0002]
---

# AI session — Lane C auth commands

## Goal
Make the sign-in logic usable. `AuthService` existed, but nothing called it, so a real sign-in, the write-access test and the ADR-0002 open item could not be run.

## What was done
- The human had put the Google credentials in their own config file. The session checked only the file's folder and permissions, never its contents, and moved the file into the app folder with mode 0600. A public-API smoke check passed (1 search, 2 general units, no sign-in).
- `src/auth/cli.ts` adds `login`, `login --write`, `status` and `logout` on top of `AuthService`, run as `npm run auth -- <command>`. Output is fixed text and set/missing states. An unexpected error is never printed raw.
- The sign-in link goes to stderr only when no browser can be opened (the `--print-url` question from ADR-0002). A browser that opens prints nothing.
- 19 tests with a fake `AuthService`. One test uses the real `ConfigLoader` with fake secrets and checks that `status` never prints a value. Mutation check: printing the link on stdout was caught.
- `auth status` was run once against the real config: all three settings set, not signed in.

## What worked
- Keeping the wiring in `createAuthCliDeps` and the logic in `runAuthCli` made the commands testable without a browser, a network or the real config.

## What failed or was changed
- The first version of the credentials move left the file world-readable (mode 0644) because the commands were pasted into a shell that did not run the `chmod`. The permissions were set afterwards and checked.

## Not covered
- The real browser sign-in (`auth login`, then `auth login --write`) and the ADR-0002 open item (does a Desktop client work without a client secret). Both need the human at the browser.

## Human review
Pending: the pull request.

## Related
- [[2026-11-28-lane-c-auth-core]]
- [[2026-11-28-lane-c-playlist-workflow]]

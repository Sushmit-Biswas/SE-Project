# ADR-0002: OAuth sign-in flow and token storage

- **Date:** 2026-11-25
- **Requirements:** FR-10, FR-13, NFR-01, NFR-02, FR-09 (write scope)
- **Issue / PR:** `docs/adr-oauth-flow-and-token-storage`
- **Related ADRs:** ADR-0003 (config and secrets, to be written) decides where the OAuth client ID and secret come from.
- **Diagram:** [OAuth sign-in sequence](../design/oauth-signin-sequence.md)

## Context

Account tools (recommendations, engagement analysis, playlist creation) need the user's Google authorization (FR-10). The SRS fixes some points: Google's installed-app flow with PKCE, a temporary local listener while signing in, MCP staying on stdio, tokens stored outside the project, and write access requested as a separate step (SRS §3.3, NFR-01).

Research findings that shape the decision (see the cited notes):

- Desktop apps must use the loopback redirect on a random free port. Custom URI schemes and copy-and-paste codes are not supported.
- **Incremental authorization is not supported for installed apps.** A separate write step is therefore a second, full sign-in listing every scope again.
- While our Google Cloud project is in Testing status, refresh tokens expire after 7 days, and an account can hold at most 100 refresh tokens per client ID.
- An MCP tool running over stdio can't reliably block while a browser round trip finishes, and stdout must carry only MCP messages.

## Decision

1. **Sign-in is a command of the server binary, not an MCP tool.** The user runs:
   - `auth login` for read access (`youtube.readonly`),
   - `auth login --write` for read and write access (`youtube.readonly` and `youtube.force-ssl`),
   - `auth status` to show whether a token exists and which scopes it grants (never the token itself),
   - `auth logout` to revoke and delete the token.

   Tools that need sign-in fail with a clear message naming the exact command to run (FR-10, FR-13). The command name is provisional until the project's CLI layout is fixed.

2. **Two sign-ins, least privilege.** Normal use asks for `youtube.readonly` only. `auth login --write` runs a new full authorization with both scopes and prints, before opening the browser, what write access allows ("manage your YouTube account, including creating playlists"). The new token replaces the old one in the token file. The previous refresh token is **not** revoked (changed 2026-11-29, #29): in the first live write test the new token stopped working right after the old one was revoked, so every call failed with `invalid_grant` and the refresh path deleted the token file. Old tokens expire on their own (7 days in Testing status), and the 100-token cap is far away at this scale. Only `auth logout` revokes.

3. **Flow details.**
   - Authorization code with PKCE, method `S256`, a fresh random `code_verifier` (43 to 128 characters) and a random `state` per attempt.
   - A temporary HTTP listener bound to `127.0.0.1` on a random free port. The redirect URI is built from that port.
   - It accepts exactly one callback, checks `state`, exchanges the code, answers with a short "you can close this tab" page, and closes. It also closes after a 120-second timeout or on an error, and a second request is rejected.
   - The listener carries no MCP traffic. Messages for the user go to stderr, never stdout.

4. **Token storage.**
   - One JSON file in the user's application-data folder, outside the project (for example `~/.config/<app>/` on Linux, `~/Library/Application Support/<app>/` on macOS, `%APPDATA%\<app>\` on Windows). Exact path helper to be fixed in ADR-0003.
   - File mode `0600` and folder mode `0700` on Linux and macOS. On Windows the default per-user ACL is used, as a best effort ("where possible", NFR-01). The file is written atomically (write a temporary file, then rename).
   - It holds the refresh token, the granted scopes and the sign-in time. **Access tokens stay in memory** and are refreshed on demand using `expires_in` from the response.
   - No account data (likes, subscriptions, playlists) is ever stored here (NFR-02).

5. **Distinct failure states** (names to be aligned with the error-model ADR owned by Lane A):
   - *No token*: tell the user to run `auth login`.
   - *Expired or revoked* (`invalid_grant` on refresh, which Testing mode will cause every 7 days): delete the stored token and tell the user to run `auth login` again. Never retry automatically.
   - *Scope missing* (a write tool called with a read-only token): tell the user to run `auth login --write`.
   - The granted scopes are read from the token response and stored, so the scope check happens before any API call.

6. **Nothing sensitive is logged or returned.** No authorization code, `state`, `code_verifier`, tokens, or authorization URL appears in logs, errors, tool results, test output or fixtures (NFR-01, NFR-02).

7. **Testable by design.** The Google token, revoke and authorization endpoints sit behind the provider interface, so tests use a fake. Required tests: single-use callback, `state` mismatch, listener closes after success and after timeout, loopback-only binding, `invalid_grant` handling, scope-missing handling, file permissions, and no secrets in logs.

## Options considered

| Option | Pros | Cons |
| --- | --- | --- |
| **Sign-in as server subcommands (chosen)** | Browser round trip is outside the stdio session. Simple to test and to explain. Matches how most CLI tools sign in. | The user runs a command outside the AI client. |
| MCP `sign_in` tool | Everything happens in the client. | A tool call must block during the browser round trip. Clients may time out. Hard to test. |
| One sign-in with both scopes | One consent screen. | Write access granted for read-only use. Needs an SRS §3.3 wording change. |
| **Two sign-ins (chosen)** | Least privilege. Matches the SRS. | A second consent screen, and a replaced token. |
| OS keychain for tokens | Stronger protection at rest. | Needs a native dependency that complicates cross-platform CI. Can be revisited later. |
| **Owner-only file in app-data folder (chosen)** | Simple, portable, meets NFR-01 and the SRS. | Protection depends on file permissions. |
| Manual copy/paste or custom URI scheme | None. | Not supported by Google for desktop apps. |

## Consequences

- Users must run `auth login` once, and again about every 7 days while the project is in Testing mode. The demo plan must include a fresh sign-in shortly before each demo.
- The write step shows Google's consent screen a second time. The explanation text before it is a required part of the command.
- Every account tool has a pre-check for "token present and scope sufficient" before spending quota.
- The error-model ADR (Lane A) must include these three auth errors.
- ADR-0003 must decide how the OAuth client ID and secret are supplied (team project, local config, never committed).

## Open items

- Does a Google Desktop client work without `client_secret` at the token endpoint? The docs call it optional. Test with a real client. (UNVERIFIED)
- Confirm the refresh token is returned on every first sign-in, and what happens after a re-consent.
- Confirm `youtube.readonly` is enough for liked videos, subscriptions and playlists.
- The SRS asks the server to "explain how to sign in, allow playlist creation, and sign out" (§3.3). Confirm the team accepts that this is done through the commands and error messages above.

- **Implementation note (2026-11-29, `src/auth/cli.ts`):** the commands are built as `npm run auth -- <login|login --write|status|logout>`; a later server CLI can call `runAuthCli` unchanged. The authorization URL is printed, on stderr, only when no browser can be opened, so the user can open it by hand on the same computer. Nothing else about point 6 changes: the URL is never logged, and a browser that opens means nothing is printed. This answers the earlier `--print-url` question without a new option. `status` shows each setting as set or missing with its source, and the access held, never a value. The listener also refuses a request whose Host header is not the loopback address, and two sign-in problems that are not about a stored token (`SIGN_IN_FAILED`, `AUTH_UNAVAILABLE`) are added next to the three in point 5 for Lane A's error model.
- **Provider error (#29):** a failed token lookup used to reach the user only as "Required YouTube authorization is unavailable". `LiveProvider` now passes an `AuthError` or `ConfigError` on unchanged, so the user sees the fixed message with the command to run. Any other failure keeps the generic message.

## Brain notes cited (SB-3)

- [Google OAuth 2.0 for desktop apps (PKCE and loopback redirect)](../../brain/inbox/oauth-pkce-loopback.md)
- [YouTube OAuth scopes, incremental consent and Testing-mode token expiry](../../brain/inbox/oauth-scopes-and-testing-mode.md)

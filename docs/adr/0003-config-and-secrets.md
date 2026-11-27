# ADR-0003: Configuration and secrets

- **Date:** 2026-11-26
- **Requirements:** NFR-01, NFR-02, FR-10, FR-13, FR-14
- **Issue / PR:** `docs/design-config-and-playlist-flow`
- **Diagram:** [Configuration resolution](../design/config-resolution.md)

## Context

The server needs three secrets or settings: a YouTube API key for public data, and an OAuth client ID and (possibly) client secret for sign-in (SRS §3.3). The SRS says keys and tokens live on the user's computer, never in project files, logs or tool results (NFR-01). ADR-0002 left two points open: where the OAuth client comes from, and the exact folder for the token file.

What the research shows (see the cited note):

- MCP clients can pass environment variables to a stdio server, but those values then sit in the client's own config. A project-scoped `.mcp.json` is meant to be shared and committed, so a literal key there would leak.
- If a `${VAR}` reference is unset, Claude Code still starts the server and passes the literal text `${VAR}`.
- Some client settings start stdio servers with a reduced environment, so shell variables may not arrive.
- XDG defines `~/.config` as the Linux default for per-user configuration.

## Decision

1. **App name and folder.** The application folder is called `youtube-mcp` (provisional name). Its location per platform:
   - Linux: `$XDG_CONFIG_HOME/youtube-mcp/`, falling back to `~/.config/youtube-mcp/`.
   - macOS: `~/Library/Application Support/youtube-mcp/`.
   - Windows: `%LOCALAPPDATA%\youtube-mcp\`. SRS §3.3 says "local application data", and `%APPDATA%` is the roaming profile, which can sync to other machines. This refines the `%APPDATA%` example in ADR-0002.

   `YOUTUBE_MCP_HOME` overrides the whole folder. Tests use it to point at a temporary directory. One small path helper returns the folder, and nothing else builds these paths.

2. **What lives in the folder.** `config.json` (this ADR), `token.json` (ADR-0002) and `proposals/` (ADR-0004). If the quota tracker from Lane B persists its counters (PR #8), `quota.json` goes here too, with the same permissions. Folder mode `0700`, files `0600` on Linux and macOS. The code sets these modes explicitly with `chmod`, because the process umask can weaken a plain `mkdir`. Windows uses the default per-user ACL as a best effort, as in ADR-0002. Nothing in this folder is ever inside the repository.

3. **Settings.**

   | Setting | Env variable | `config.json` key | Needed for |
   | --- | --- | --- | --- |
   | API key | `YOUTUBE_API_KEY` | `apiKey` | Public tools (FR-01 to FR-03, FR-06) |
   | OAuth client ID | `YOUTUBE_OAUTH_CLIENT_ID` | `oauthClientId` | `auth login` |
   | OAuth client secret | `YOUTUBE_OAUTH_CLIENT_SECRET` | `oauthClientSecret` | `auth login` only if Google requires it (open item in ADR-0002) |
   | App folder | `YOUTUBE_MCP_HOME` | not applicable | All |

   Test mode (FR-14) is chosen by a switch named in the test-mode design. It needs none of these settings, and **in test mode the server does not read the environment variables or `config.json` for them at all**, so a test run can never pick up a real key.

4. **Resolution order.** Environment variable first, then `config.json`, then "missing". There are **no built-in defaults for any secret**. A value is treated as missing if it is empty, only whitespace, or still looks like an unexpanded `${...}` reference.

5. **One team Google Cloud project.** The team creates one project with the YouTube Data API v3 enabled, one restricted API key and one Desktop OAuth client. Each member copies their own values into their local `config.json`. The values are shared through a private channel agreed in the team, never through the repository, chat history, an issue or an AI prompt (AGENTS.md rule 6). **Nothing is committed**, so the repository has no `.env.example`. A "how to get credentials" guide is a separate follow-up document that contains no real values.

6. **Missing or bad configuration gives a specific error** (FR-13). The message names the setting and both ways to set it, for example "No API key. Set `YOUTUBE_API_KEY` or `apiKey` in `<config path>`". It never prints a value, not even part of one. Public tools need only the API key. `auth login` needs the client ID. Tools that need neither do not fail because of the other.

7. **`auth status` also reports configuration.** For each setting it shows "set" or "missing" and where the value came from (environment or file), never the value. On Linux and macOS it warns if `config.json` or the folder is readable by other users.

8. **Nothing sensitive leaves the process.** Logs go to stderr and a redaction step removes any known setting value before a message is written. The step masks each value in its plain form **and** its URL-encoded form (`encodeURIComponent`), because an encoded secret can appear in query or body strings. Two cases value matching cannot catch are handled separately:
   - A `config.json` that is missing, unreadable or not valid JSON is its own configuration error. The message says only "config.json is not valid JSON" or "cannot read config.json" and never includes a snippet of the file, because `JSON.parse` errors can quote part of the text, including a key.
   - The API key travels in the request URL (`?key=`). Errors that carry a URL have the query string removed before they are logged or returned. Errors, tool results, test output and fixtures never contain a real key or secret. Fixtures use obvious fakes, for example `test-api-key-not-real`. CI runs gitleaks (AGENTS.md rule 6).

9. **Recommended order for users:** the config file first. Environment variables are for tests, CI and quick trials. The setup guide must warn that putting a literal key in a shared `.mcp.json` publishes it.

## Options considered

| Option | Pros | Cons |
| --- | --- | --- |
| **Config file in app folder, env variables override (chosen)** | Works with every client. Keys stay outside the project. Same folder and permissions as the token. | The user edits a file by hand. Two places to set a value, so the source must be reported. |
| Environment variables only | No file to manage. | Values land in the client's config, which may be shared. Some clients scrub the environment. |
| `.env` file in the project | Familiar to developers. | Breaks NFR-01 (keys in the project folder). One accidental commit leaks the key. |
| OS keychain for all secrets | Strong protection at rest. | Native dependency, hard for cross-platform CI. Revisit later, as in ADR-0002. |
| Built-in team key in the binary | Zero setup. | Publishes a shared key and shares its quota. Not acceptable. |

## Consequences

- Every member must create their own `config.json` before running real calls. CI never needs credentials (TQ-5).
- Implementation needs one config loader, one path helper and one redaction helper, all behind the provider boundary so tests can swap them.
- Required tests: a secret is masked in plain and URL-encoded form, a malformed `config.json` error carries no snippet, an unexpanded `${...}` value counts as missing, the API key is stripped from a logged URL, and test mode never reads real settings.
- The error-model ADR (Lane A) must include "missing configuration" as an error type next to the auth errors from ADR-0002.
- All members share the quota of the one Google Cloud project (10,000 units a day, `search.list` counted separately), and OAuth-based calls count against it too. A per-process local tracker cannot see other members' use, which is why FR-11 labels its numbers as estimates. Live tests and demos have to be scheduled so one member does not exhaust it. This is a team coordination point, not a code change.
- The API key restriction (YouTube Data API v3 only) is a manual setup step and goes into the credentials guide.

## Open items

- App name `youtube-mcp` is provisional. It also becomes the package and binary name, so confirm with the team.
- Confirm the exact per-user paths on macOS and Windows, or choose a small path library. (UNVERIFIED)
- Do other MCP clients forward `env` like Claude Code? Check against the demo client chosen in SRS §9.
- Does one shared Google Cloud project hold up while it is in Testing mode? Test users must be added by name, and the 7-day token expiry from ADR-0002 applies (see the [Testing-mode note](../../brain/inbox/oauth-scopes-and-testing-mode.md)).
- Should the credentials guide live in `docs/` or in the README? Lane A (documentation) decides.

## Brain notes cited (SB-3)

- [MCP server configuration, environment variables and local config folders](../../brain/inbox/mcp-server-config-and-secrets.md)
- [Google OAuth 2.0 for desktop apps (PKCE and loopback redirect)](../../brain/inbox/oauth-pkce-loopback.md)
- [YouTube OAuth scopes, incremental consent and Testing-mode token expiry](../../brain/inbox/oauth-scopes-and-testing-mode.md)

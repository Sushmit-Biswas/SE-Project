# ADR-0006: Test strategy, dependency injection, and fixture policy

- **Date:** 2026-11-27
- **Requirements:** FR-08, FR-13, FR-14, NFR-01, NFR-02, NFR-03, NFR-05, NFR-06, TQ-1, TQ-2, TQ-3, TQ-4, TQ-5, TQ-8
- **Issue / PR:** [#12](https://github.com/Sushmit-Biswas/SE-Project/pull/12) (`docs/adr-test-strategy-and-fixtures`)
- **Related ADRs:** [ADR-0002](0002-oauth-flow-and-token-storage.md) (OAuth provider seam and auth failure states), [ADR-0003](0003-config-and-secrets.md) (`YOUTUBE_MCP_HOME` temp override), [ADR-0004](0004-playlist-proposals-and-confirmation.md) (proposal store and elicitation checks), [ADR-0010](0010-provider-interface.md) (`YouTubeProvider` and fixture boundary), ADR-0007 (live-API CI separation and quota cap)

## Context

The SRS requires unit, integration, negative, security, and end-to-end MCP tests while keeping pull-request CI completely offline with zero live YouTube Data API v3 calls ([SRS §7.1](../srs/SRS.md#71-required-tests), TQ-5). It also requires a `--test-mode` for manual and `local-check` verification (FR-14, SK-01), strict separation between MCP JSON-RPC frames on `stdout` and diagnostic logs on `stderr` (§3.1), and protection against indirect prompt injection and account-data leakage (NFR-01, NFR-02, NFR-03).

Without an explicit dependency-injection seam and fixture boundary settled during Stage 2 Design, server startup code could bind directly to `StdioServerTransport`, live HTTP clients, or real user app-data paths, making automated MCP and security testing brittle or impossible offline.

## Decision

1. **Server factory seam (`createServer(deps)`).**
   - The MCP server module exports a `createServer(deps)` factory rather than connecting `StdioServerTransport` at module load time.
   - `deps` injects at minimum:
     - `youtubeProvider`: the shared YouTube Data API v3 interface (`SE-6`, NFR-05),
     - `authProvider`: OAuth client/token endpoints (`ADR-0002`),
     - `proposalStore` and `cacheStore` (pointing to temp directories in tests, aligned with `YOUTUBE_MCP_HOME`),
     - `configLoader` and `confirmer` (so `--test-mode` can be verified not to read real settings or `config.json`),
     - `quotaTracker` and `clock` (`() => number` for deterministic 30-minute proposal expiry and cache TTL tests).
   - The CLI entrypoint (`src/index.ts`) wires production dependencies and `StdioServerTransport` (or `FixtureYouTubeProvider` when `--test-mode` is set).

2. **In-process MCP end-to-end harness (`InMemoryTransport`).**
   - Vitest runs in the `node` environment.
   - E2E tests (TQ-3) instantiate a real MCP `Client` and a fresh `createServer(deps)` connected via `InMemoryTransport.createLinkedPair()` in `beforeEach`, closing both in `afterEach`.
   - At least one compiled child-process smoke test spawns `node dist/index.js --test-mode` over real `stdio` pipes to verify binary startup, `tools/list`, and clean shutdown.

3. **Five required test layers (`tests/`) plus repo tooling checks.**
   - **Unit (`TQ-1`):** Input parsing and limits (`§3.2`, NFR-04), similarity scoring (`FR-02`, `FR-03`), playlist rules (`FR-07`), quota pre-checks and failed-call accounting (`FR-11`, `TQ-6`), cache TTL expiry (`FR-12`), and OAuth/PKCE helpers (`ADR-0002`).
   - **Integration (`TQ-2`):** Full multi-step workflows against a mock `YouTubeProvider`, including `propose_playlist` -> persistence across server restart -> `create_playlist` with partial `playlistItems.insert` failures (`FR-09`), expired/reused proposal rejection (`FR-08`), and 30-day cache bounds.
   - **MCP E2E (`TQ-3`):** All five project workflows (`FR-02`..`FR-09`) plus `summarise_video` (`FR-01`) and MCP resources exercised via `client.callTool` and `client.readResource`.
   - **Negative & Error (`TQ-4`, `FR-13`):** Bad IDs/URLs, missing videos, empty account data, bad date ranges, `quotaExceeded`, `youtubeSignupRequired`, expired/revoked OAuth tokens (`invalid_grant`), insufficient write scope, HTTP timeouts, and missing API key.
   - **Security & Stdio Isolation (`NFR-01`, `NFR-02`, `NFR-03`):**
     - `vi.spyOn(process.stdout, "write")` / `process.stderr.write` asserting `stdout` emits only valid JSON-RPC frames and logs stay on `stderr`.
     - Fake MCP `Client` handlers testing `elicitation/create` `accept` (yes and no), `decline`, `cancel`, and a client without the `elicitation` capability (`FR-08`).
     - Adversarial titles, descriptions, tags, and channel names injected into mock fixtures to verify user playlist limits are unchanged and `create_playlist` never runs without a valid stored `proposalId` + `accept` (`NFR-03`).
     - Proposal store and playlist workflow invariants (`ADR-0003`, `ADR-0004`): invalid/malformed `proposalId` rejected before any file access (path traversal defense), two concurrent `create_playlist` calls where only one may win (atomic claim), proposal expiry re-checked at claim time, and partial failure continuing only on `videoNotFound` and `videoAlreadyInAnotherSeriesPlaylist`.
     - Secret masking and `--test-mode` isolation (`ADR-0003`, `NFR-01`, `NFR-02`): secrets masked in both plain and URL-encoded forms across logs/errors, `--test-mode` never reads real settings or `config.json`, and no temp files, tool responses, or `stderr` output contain API keys, tokens, liked videos, subscriptions, or playlist contents.
   - **Tooling & coverage gate:** Add unit tests covering `scripts/lib/markdown.mjs` (`validate-brain` / `validate-skills`) against synthetic temp vaults so cross-platform regressions are caught early, and enforce a Vitest coverage threshold (target >= 85% lines/branches via `@vitest/coverage-v8`) once `src/` modules land in Stage 3.

4. **Synthetic and scrubbed fixtures (`tests/fixtures/`).**
   - All fixture JSON files contain synthetic or scrubbed public metadata only.
   - Fixtures must never contain API keys, OAuth client secrets, refresh/access tokens, or real user likes, subscriptions, or private playlists (`NFR-01`, `NFR-02`).
   - Fixture datasets are shared with `--test-mode` (`FR-14`) so `local-check` (`SK-01`) and Vitest run against consistent sample data.

5. **Regression rule (`TQ-8`).**
   - Every significant defect logged as a GitHub Issue must include a failing regression test before or alongside the fix PR.

## Options considered

| Option | Pros | Cons |
| --- | --- | --- |
| **`createServer(deps)` + `InMemoryTransport` (chosen)** | Tests real MCP JSON-RPC framing, schemas, and elicitation deterministically in milliseconds; shares mock provider with `--test-mode`. | Requires keeping transport setup out of server module top-level code. |
| Spawn child process over stdio for every E2E test | Exercises OS process startup every time. | Slow, harder to inject clocks/mock providers or inspect in-memory auth state; covered better by one dedicated smoke test. |
| Record/replay live HTTP responses automatically in PR CI | Reflects exact Google HTTP payloads. | Risk of leaking real account data or auth headers into fixtures; `PR-04` and `NFR-02` forbid real account data in fixtures. |

## Consequences

- **Lane A (Muawiyah)** must expose `createServer(deps)` in the server core and keep `StdioServerTransport` in the CLI entrypoint only.
- **Lane B (Sasipreetam)** must place all YouTube HTTP calls behind the `YouTubeProvider` interface (`NFR-05`, `SE-6`) and supply a deterministic `FixtureYouTubeProvider` for `--test-mode` and tests.
- **Lane C (Het)** must keep Google token/revoke endpoints behind an interface and align the 3 auth error states with the Lane A error model (`ADR-0002`).
- Stage 3 test files can be written cleanly per module while reusing one shared fixture and E2E helper setup.

## Brain notes cited (SB-3, at least one required)

- [Testing MCP servers with Vitest, mock providers, and InMemoryTransport](../../brain/inbox/testing-mcp-servers.md)
- [Indirect prompt injection through untrusted MCP tool output and confirmation bypass](../../brain/inbox/prompt-injection-tool-output.md)
- [YouTube API Services developer policies on caching, retention, and user data](../../brain/inbox/youtube-developer-policies-data.md)

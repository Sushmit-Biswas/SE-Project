---
title: Testing MCP servers with Vitest, mock providers, and InMemoryTransport
type: research
author: Sushmit Biswas
created: 2026-11-26
tags: [research, testing, vitest, mcp, fixtures]
status: inbox
sources:
  - url: https://vitest.dev/guide/
    accessed: 2026-11-26
    section: "Test environment and mocking"
  - url: https://github.com/modelcontextprotocol/typescript-sdk
    accessed: 2026-11-26
    section: "InMemoryTransport and Client/Server testing"
  - url: https://modelcontextprotocol.io/specification
    accessed: 2026-11-26
requirements: [FR-14, NFR-05]
---

# Testing MCP servers with Vitest, mock providers, and InMemoryTransport

## Summary

The SRS requires unit, integration, negative, and end-to-end tests through the MCP interface using recorded fixtures or mocks—never the live YouTube Data API during PR CI ([SRS §7.1](../../docs/srs/SRS.md#71-required-tests)). In the MCP TypeScript SDK, `InMemoryTransport.createLinkedPair()` lets a Vitest test wire a real `Client` directly to a fresh `createServer()` instance in-memory over JSON-RPC without spawning child processes or opening network ports. Combining this factory pattern with a provider interface ([NFR-05](../../docs/srs/SRS.md#nfr-05--easy-testing)) and Vitest stream spies lets us validate tool schemas, `stdio` isolation, error cases, and elicitation flows fast and deterministically.

## Key points

**In-process MCP end-to-end testing (`InMemoryTransport`)**

- Export a `createServer(deps)` factory rather than binding `StdioServerTransport` at module load time, so each Vitest test can inject a mock YouTube provider, fake clock, and temporary local storage directory.
- `InMemoryTransport.createLinkedPair()` returns `[clientTransport, serverTransport]`. Connecting `client.connect(clientTransport)` and `server.connect(serverTransport)` concurrently runs full MCP JSON-RPC capability negotiation, `listTools()`, `callTool()`, and `readResource()` inside Vitest.
- Always instantiate a fresh client/server pair in `beforeEach` and close both in `afterEach` (`await client.close(); await server.close();`) to prevent cross-test state leaks and hanging open handles.
- Exact SDK package import path (`@modelcontextprotocol/sdk/inMemory.js` in v1 vs. split `@modelcontextprotocol/client` / `@modelcontextprotocol/server` in v2) depends on the SDK version Muawiyah selects in Stage 2 (UNVERIFIED until `package.json` installs the SDK).

**Stream isolation & CLI testing (`stdio`)**

- Vitest defaults to the `node` environment (`process.stdin`, `process.stdout`, `process.stderr` available). Keep that default in `vitest.config.ts` or mark `// @vitest-environment node` on `stdio` test files.
- Spy on `process.stdout.write` and `process.stderr.write` with `vi.spyOn(...)` (restoring mocks in `afterEach`) to assert that logs go strictly to `stderr` and `stdout` carries only valid MCP JSON-RPC frames ([SRS §3.1](../../docs/srs/SRS.md#31-mcp-tools-and-resources)).

**Mock providers, recorded fixtures, and fake elicitation**

- Put all YouTube Data API v3 calls behind a shared TypeScript provider interface (`SE-6`, [NFR-05](../../docs/srs/SRS.md#nfr-05--easy-testing)), with a fixture-backed mock provider for CI and `test mode` ([FR-14](../../docs/srs/SRS.md#fr-14--mcp-and-test-mode)).
- Fixtures must contain only synthetic or scrubbed public/sample data—never real account likes, subscriptions, tokens, or API keys ([NFR-01](../../docs/srs/SRS.md#nfr-01--keep-keys-and-local-data-safe), [NFR-02](../../docs/srs/SRS.md#nfr-02--privacy)).
- Negative fixtures should explicitly model malformed IDs, unavailable/private videos, missing tags, `quotaExceeded`, `youtubeSignupRequired` (no YouTube channel on `channels.list mine=true`), expired tokens (`invalid_grant`), and timeouts.
- For `FR-08` E2E tests, the test `Client` needs configurable elicitation handlers returning `accept` (with yes/no), `decline`, `cancel`, and a second client instance omitting the `elicitation` capability altogether.

## Relevance to the project

- **Guides Stage 2 Test Strategy ADR**: Defines the `createServer(provider, store, clock)` dependency-injection seam required from Muawiyah's server core and Sasipreetam's provider interface before implementation begins.
- **[FR-14](../../docs/srs/SRS.md#fr-14--mcp-and-test-mode) & [NFR-05](../../docs/srs/SRS.md#nfr-05--easy-testing)**: Establishes how `test mode` and Vitest share the same fixture-provider abstraction so PR CI stays 100% offline (`TQ-5`).
- **[SRS §7.1](../../docs/srs/SRS.md#71-required-tests)**: Gives a concrete pattern for `TQ-3` (all 5 project workflows through MCP) and `TQ-4` (negative/error cases) plus `stdout`/`stderr` separation checks.

## Open questions / to verify

- Which MCP TypeScript SDK major version (v1 monolithic `@modelcontextprotocol/sdk` vs. v2 split packages) will Muawiyah's Stage-2 ADR adopt, and how does it register `elicitation/create` request handlers on the test `Client`? (UNVERIFIED)
- Should we also add one smoke test spawning the compiled `dist/index.js` child process over real `stdio` pipes to verify `bin` startup and clean exit?

## Related

- [[stage-1-requirements]]
- [[second-brain-method]]
- [[mcp-elicitation-form-mode]]
- [[prompt-injection-tool-output]]
- [[ci-secret-scanning]]

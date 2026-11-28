# ADR-0008: MCP SDK, stdio transport, and server error model

- **Date:** 2026-11-28
- **Status:** Proposed
- **Requirements:** FR-13, FR-14, NFR-01, NFR-02, NFR-03, NFR-05, NFR-06
- **Issue / PR:** Lane A follow-up PR (to be assigned)
- **Lane:** A — Muawiyah Surve
- **Prerequisites:** Lane B provider contract; Lane C confirmation and OAuth contracts

## Context

The SRS requires a local Node.js 22 server communicating with an MCP client over `stdio` ([SRS §3.1](../srs/SRS.md#31-mcp-tools-and-resources)). Standard output shall contain only MCP protocol frames; diagnostics shall go to standard error (FR-14). The server shall share and check tool definitions through MCP and provide test mode using sample data rather than real sign-in or YouTube API calls (FR-14).

The SRS also requires tool failures to identify what failed, why it failed and, when known, what the user can do next. Failures shall distinguish invalid input, missing data, sign-in problems, quota limits, timeouts and API errors, and shall not hide API failures by returning an empty successful result (FR-13). It requires test replacement of live YouTube API calls (NFR-05), protection for keys and account data (NFR-01, NFR-02), safe handling of untrusted video text (NFR-03), and reliable behavior when bugs and provider failures occur (NFR-06).

The official MCP TypeScript SDK can provide server/client protocol implementations, transports and helpers. The Lane A research notes identify `@modelcontextprotocol/sdk` as the SDK v1 maintenance line and the split `@modelcontextprotocol/server` and `/stdio` packages as the SDK v2 line. The SRS and existing playlist-confirmation ADR reference the 2025-11-25 elicitation specification, so SDK selection must be compatible with elicitation form mode and the demo MCP client rather than based only on package recency.

No MCP SDK dependency or server implementation currently exists. `src/index.ts` is intentionally empty and the Lane B and Lane C implementations remain partial. ADR-0010 already defines the shared typed provider contract and normalized provider failures. ADR-0006 already defines `createServer(deps)`, `InMemoryTransport`, a production `StdioServerTransport`, and an offline MCP test strategy.

## Decision

1. **Use the official MCP TypeScript SDK v1 maintenance line.**
   - Package: `@modelcontextprotocol/sdk`.
   - The existing work targets the 2025-11-25 elicitation specification.
   - The SDK v2 split packages and the 2026-07-28 revision should not be adopted until elicitation and client compatibility are confirmed.
   - The exact SDK version remains compatibility-gated and is not selected here.

2. **Use `StdioServerTransport` for production.**
   - Start the server from `src/index.ts`.
   - Never write application diagnostics to `stdout`.
   - Keep protocol transport setup in the entrypoint rather than in domain modules.

3. **Split server composition from transport setup.**
   - Export a testable server factory, such as `createServer(dependencies)`.
   - Register tools and read-only resources within the factory.
   - Inject provider, auth, configuration, proposal store, quota, clock and confirmer dependencies.
   - Production dependencies should be connected only by `src/index.ts`.

4. **Use `InMemoryTransport` for MCP integration tests.**
   - This follows ADR-0006 and allows real MCP protocol tests without live YouTube calls.
   - Retain one child-process stdio smoke test to verify startup and protocol isolation.

5. **Adopt a two-layer error model.**

   **MCP/protocol errors**
   - Invalid MCP requests or protocol-level initialization failures return MCP/JSON-RPC protocol errors.
   - Unknown or malformed tool calls do not expose provider details or credentials.

   **Tool/application errors**
   - Normalize failures into typed categories:
     - `invalid_input`
     - `missing_data`
     - `missing_configuration`
     - `auth_required`
     - `insufficient_scope`
     - `quota_exceeded`
     - `rate_limited`
     - `timeout`
     - `upstream`
     - `confirmation_required`
     - `confirmation_declined`
     - `proposal_not_found_or_expired`
     - `internal`
   - Tool responses should distinguish failure from success and include an actionable, sanitized message.
   - Provider failures should retain a safe upstream reason such as `videoNotFound` or `youtubeSignupRequired` without returning raw bodies, URLs, credentials or tokens.

6. **Internal and domain errors shall remain mapped and sanitized.**
   - Domain modules may throw typed errors.
   - MCP handlers translate them into stable tool error responses.
   - Secrets and account data must never reach logs or tool output.
   - Failures must not masquerade as successful empty results.
   - Write operations must not automatically retry.

7. **Tool registration shall implement server-side enforcement.**
   - Input schemas validate before providers or account operations are called.
   - Read-only tools receive truthful read-only annotations.
   - `create_playlist` remains blocked unless server-side confirmation and proposal invariants pass.
   - MCP annotations remain hints, never substitutes for authorization or confirmation checks.

## Options considered

| Option | Pros | Cons |
| --- | --- | --- |
| SDK v1 maintenance line with `StdioServerTransport` (proposed) | Official SDK, supports stdio, and aligns with the SRS citation of the 2025-11-25 elicitation specification | Exact SDK version and API signatures remain to be confirmed; package use may change |
| SDK v2 split packages immediately | Uses split packages and the newer SDK line | Elicitation compatibility is uncertain; the SRS and Lane C still target 2025-11-25 |
| Hand-implement MCP JSON-RPC | Avoids external SDK package dependencies | Unnecessary protocol risk and inconsistent lifecycle behavior |
| Production server directly imports provider and OAuth implementations | Minimal wrapper and quick initial integration | Coupled transport and Lane B/C code; contrary to ADR-0010 and NFR-05 |
| Provider-specific errors escape MCP handlers | Preserves raw provider detail | Can leak secrets, URLs or inconsistent user-facing behavior |
| Stdio with application logs on `stdout` | Easier to inspect during debugging | Corrupts MCP protocol frames and violates the SRS |
| Rely only on client elicitation or tool annotations | Reduces server-side implementation | Confirmation and write safety must be enforced server-side |

## Consequences

- Lane A must create the server factory and CLI composition root.
- Lane B must continue to conform to the typed provider error contract in ADR-0010.
- Lane C must align confirmation, OAuth, missing-scope and proposal-expiration errors with Lane A's normalized categories.
- A tool-schema ADR will still be needed; this ADR separates SDK, transport and error concerns from detailed schemas.
- Test coverage must include protocol isolation, MCP result framing, provider error mapping, secret redaction and missing-configuration paths.
- Logging, timeout, shutdown and redaction behavior become Lane A implementation requirements.
- The demo may not implement full elicitation until the MCP client and SDK revision are verified.

## Open items

- Exact compatible SDK package version and Node 22 API signatures.
- Confirm SDK support for elicitation and structured tool outputs.
- Target MCP client and its advertised capabilities.
- Final tool and resource names and output shapes.
- Whether MCP tool errors should use SDK `isError`/structured content or thrown MCP protocol errors.
- Timeout behavior for elicitation and transport shutdown.
- How HTTP timeout and provider transport failures map into the proposed categories.
- Lane C confirmation action semantics: accept, decline, cancel, timeout and missing capability.
- Lane B upstream provider reason mapping and retry policy.
- Whether `createServer(dependencies)` dependencies need additional Lane C interfaces beyond those identified in ADR-0006.

## Brain notes cited (SB-3)

- [MCP TypeScript SDK and stdio transport](../../brain/inbox/mcp-typescript-sdk-stdio.md)
- [MCP architecture and primitives](../../brain/inbox/mcp-architecture.md)

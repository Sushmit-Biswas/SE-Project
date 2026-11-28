---
title: MCP TypeScript SDK and stdio transport
type: research
author: Muawiyah Surve
created: 2026-11-28
tags: [research, mcp, typescript, transport]
status: inbox
sources:
  - url: "https://ts.sdk.modelcontextprotocol.io/"
    accessed: 2026-11-28
  - url: "https://github.com/modelcontextprotocol/typescript-sdk"
    accessed: 2026-11-28
requirements: [FR-14, NFR-05]
---

# MCP TypeScript SDK and stdio transport

## Summary
The official TypeScript SDK supplies server/client protocol implementations, transports and helpers, so this project should use the SDK rather than hand-implement MCP messages. The v1 maintenance line is the `@modelcontextprotocol/sdk` package and documents support through the 2025-11-25 specification; the current v2 stable line uses split packages such as `@modelcontextprotocol/server` and implements the 2026-07-28 specification. Because this SRS references the 2025-11-25 elicitation specification, SDK selection must be based on feature compatibility with the project's required elicitation flow, not simply on whichever package is newest. stdio is the local process transport and requires protocol messages to remain on stdout.

## Key points
- Use the official SDK's server and transport abstractions; avoid implementing JSON-RPC/MCP lifecycle manually.
- stdio is appropriate for a local MCP server started by the host process.
- **stdout is protocol output only**. Debug messages, warnings and diagnostics must go to stderr; ordinary console logging can corrupt the protocol stream.
- The server should have one composition/startup entry point, connect a transport, and register tools/resources/prompts before accepting requests.
- Keep service functions independent of the transport and inject dependencies so tests can use mock providers.
- SDK v1: `@modelcontextprotocol/sdk`; SDK v2: split packages, including `@modelcontextprotocol/server` and `/stdio` exports. Confirm package APIs and client compatibility before implementation.

## Relevance to the project
- [FR-14](../../docs/srs/SRS.md#fr-14--mcp-and-test-mode): MCP and test mode.
- [NFR-05](../../docs/srs/SRS.md#nfr-05--easy-testing): mockable server composition.
- [NFR-06](../../docs/srs/SRS.md#nfr-06--reliability): clear protocol and operational failures.
- Lane A owns SDK/transport selection, startup, registration and stdio logging.

## Open questions / to verify
- Confirm the exact SDK version, API signatures, elicitation form-mode support and target client compatibility before adding dependencies.
- Determine whether the project needs MCP resources/prompts immediately or only tools and resources required by SRS.
- Define how graceful shutdown and transport errors are handled in Node 22.

## Related
- [[mcp-architecture]]
- [[mcp-tool-annotations]]
- [[testing-mcp-servers]]

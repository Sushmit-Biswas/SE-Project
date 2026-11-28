---
title: MCP tool annotations and schemas
type: research
author: Muawiyah Surve
created: 2026-11-28
tags: [research, mcp, schemas, safety]
status: inbox
sources:
  - url: "https://modelcontextprotocol.io/specification/2025-11-25/server/tools"
    accessed: 2026-11-28
  - url: "https://blog.modelcontextprotocol.io/posts/2026-03-16-tool-annotations/"
    accessed: 2026-11-28
requirements: [FR-14, FR-13, NFR-03]
---

# MCP tool annotations and schemas

## Summary
MCP tools are server-provided operations discovered and invoked by clients. A tool definition includes a name, description and input schema; an output schema can be supplied where supported. Annotations such as `readOnlyHint`, `destructiveHint`, `idempotentHint` and `openWorldHint` describe intended behavior, but they are hints rather than enforcement or proof of safety. The project should provide precise schemas and truthful annotations, while enforcing validation, authorization, confirmation and quota rules in server code.

## Key points
- Tool names and descriptions should be clear and stable; inputs should be represented by explicit schema fields and constraints.
- Input validation belongs at the server boundary, before provider/API calls.
- Read-only tools should be annotated `readOnlyHint: true`; annotations must not replace security checks.
- `destructiveHint` describes destructive effects, while additive actions may use false; `idempotentHint` describes safe repeat behavior; `openWorldHint` indicates interaction with external entities.
- The MCP specification treats annotations as descriptive hints; clients should not rely on them from untrusted servers.
- Playlist creation is a write action and requires explicit server workflow safeguards, even if the client offers confirmation UI.
- Avoid leaking credentials, account data or provider details in tool output and errors.

## Relevance to the project
- [FR-14](../../docs/srs/SRS.md#fr-14--mcp-and-test-mode): tool definitions and MCP interface.
- [FR-13](../../docs/srs/SRS.md#fr-13--errors): predictable failures.
- [NFR-03](../../docs/srs/SRS.md#nfr-03--treat-video-details-as-data): metadata is untrusted data, not instructions.
- This note informs Lane A's schema and error-model ADRs and Lane C's create-playlist safety.

## Open questions / to verify
- Confirm the SDK's supported input/output schema API and runtime validation behavior.
- Decide the stable response shape and how structured content is supported by the chosen client.
- Confirm the chosen client displays annotations and elicitation confirmation as expected; do not depend on client behavior for enforcement.

## Related
- [[mcp-architecture]]
- [[mcp-typescript-sdk-stdio]]
- [[prompt-injection-tool-output]]
- [[mcp-elicitation-form-mode]]

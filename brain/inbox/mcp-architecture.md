---
title: MCP architecture and primitives
type: research
author: Muawiyah Surve
created: 2026-11-28
tags: [research, mcp, architecture]
status: inbox
sources:
  - url: "https://modelcontextprotocol.io/docs/learn/architecture"
    accessed: 2026-11-28
requirements: [FR-14, NFR-05]
---

# MCP architecture and primitives

## Summary
Model Context Protocol (MCP) standardizes how an AI host connects to external capabilities and context. The host is the AI application; it manages the model and MCP client connections, while an MCP server advertises capabilities and responds to protocol requests. This project is a local server that exposes YouTube-specific functionality to a compatible host, so it should keep protocol plumbing separate from YouTube logic. The architecture is useful for defining a small, testable boundary before implementation.


## Key points
- Host applications create/manage MCP client connections to servers; servers do not control the model.
- MCP uses capability negotiation during initialization so clients and servers agree on supported features.
- **Tools** are callable operations; **resources** expose data/context; **prompts** are reusable prompt templates.
- A transport carries protocol messages; stdio is suited to a local process launched by an MCP host.
- The server's domain code should not depend on transport details; test it behind interfaces.
- Tool calls can have side effects. The client UI and human confirmation are not substitutes for server-side rules and validation.

## Relevance to the project
- [FR-14](../../docs/srs/SRS.md#fr-14--mcp-and-test-mode): MCP interface, test mode and discoverability.
- [NFR-05](../../docs/srs/SRS.md#nfr-05--easy-testing): isolate provider and use deterministic tests.
- Supports the Lane A design: one server composition root, tool registration, read-only resources and transport adapter.

## Open questions / to verify
- Which protocol revision and SDK version will be pinned? The SRS uses the 2025-11-25 elicitation reference; verify client compatibility before choosing.
- Which MCP clients will be used for the demonstration, and which resources/elicitation features they actually support?
- Do resource contents need to be static, request-scoped or generated from injected services?

## Related
- [[mcp-typescript-sdk-stdio]]
- [[mcp-tool-annotations]]
- [[agent-skills-format]]
- [[testing-mcp-servers]]

---
title: MCP Elicitation (form mode) and client support
type: research
author: Het Chavadia
created: 2026-11-25
tags: [research, mcp, elicitation, playlist, confirmation]
status: inbox
sources:
  - url: https://modelcontextprotocol.io/specification/2025-11-25/client/elicitation
    accessed: 2026-11-25
  - url: https://modelcontextprotocol.io/specification/2026-07-28/client/elicitation
    accessed: 2026-11-25
  - url: https://code.claude.com/docs/en/mcp
    accessed: 2026-11-25
    section: "Respond to MCP elicitation requests"
requirements: [FR-08, FR-14, NFR-03]
---

# MCP Elicitation (form mode) and client support

## Summary

Elicitation lets an MCP **server** ask the **user** a question through the client in the middle of a tool call. Form mode asks for structured data defined by a small JSON schema. The user answers with one of three actions: `accept` (with data), `decline`, or `cancel`. FR-08 needs exactly this to confirm a playlist before `create_playlist` changes the account. The spec states plainly that the server **cannot verify who answered**, which matches the limitation already written into SRS §2.2 and §7.2.

## Key points

**Capability (the client must advertise it)**

- A client that supports elicitation declares an `elicitation` capability. An empty `elicitation: {}` means form mode only. A server must not send a mode the client did not declare.
- Our server therefore has to check the declared capability before asking, and refuse to create a playlist if form mode is missing (FR-08 requires this).

**Request shape (form mode)**

- Params: `mode` (optional, defaults to `"form"`), `message` (human-readable text), `requestedSchema` (JSON Schema).
- The schema is **flat**: only string, number, integer, boolean and enum properties. Multi-select enums are the only arrays allowed. No nested objects.
- Defaults are allowed and clients should pre-fill them.

**Response shape**

- `accept`: the user submitted. `content` holds the data matching the schema.
- `decline`: the user explicitly said no. `cancel`: the user dismissed it (closed the dialog, pressed Escape). Neither carries data.
- FR-08 maps cleanly: create only on `accept` **and** a clear yes in `content`. Both `decline` and `cancel` mean do nothing.

**Security rules in the spec**

- Servers **must not** ask for passwords, API keys or tokens through form mode. (We never would. Sign-in goes through the OAuth browser flow in [FR-10](../../docs/srs/SRS.md#fr-10--sign-in).)
- Clients must show which server is asking, offer clear decline and cancel, and let the user review the answer before sending.
- Servers should validate what comes back against the schema.
- Servers "must not rely on client-provided user identification without server verification, as this can be forged." This is why the SRS says the confirmation cannot prove who answered.

**Two spec revisions exist, and they differ in how the request travels**

| Item | 2025-11-25 (cited in SRS §1.4) | 2026-07-28 |
| --- | --- | --- |
| Capability declared | once, in `initialize` | on **every request**, in `_meta["io.modelcontextprotocol/clientCapabilities"]` |
| Form request | plain `elicitation/create` request | returned inside `InputRequiredResult.inputRequests`; the client replies with `inputResponses` on a retried request |
| `accept` / `decline` / `cancel`, `content` | same | same |
| Form schema limits | flat, primitives only | same in substance |
| Server state | "most practical uses require the server to keep state" | no state needed with the multi round-trip mechanism |

So the **form-mode contract is the same**, but the wire mechanics are not. Which revision we target is a design decision for Stage 2 (see open questions).

**Client support**

- **Claude Code**: documented as supporting both form and URL modes, with a dialog in the terminal. It declares `elicitation: {form: {}, url: {}}` for stdio servers on both revisions. No setup is needed. Source: Claude Code MCP docs, "Respond to MCP elicitation requests". *Part of the research was read in summarised chunks, so confirm by testing.*
- **Other clients**: VS Code Copilot, Cursor, Claude Desktop, ChatGPT, Gemini CLI and MCP Inspector were **not confirmed** from official docs. A search found no client feature matrix. A blog source called form mode "close to universal"; treat that as **UNVERIFIED**.

## Relevance to the project

- **[FR-08](../../docs/srs/SRS.md#fr-08--confirm-before-creating)** depends entirely on this. If the demo client has no form mode, `create_playlist` must refuse to run. So the choice of demo client (SRS §9 open decision, owner Member 3) is a hard prerequisite for the demo, not a nicety.
- **Showing "the exact proposal"**: the schema cannot hold a list, so the proposal (title, ordered videos, per-video length, total length) has to be rendered into the `message` string. The schema itself would be small, for example one boolean `confirm`. Worth checking how long a message a client displays for a 15-video playlist.
- **[NFR-03](../../docs/srs/SRS.md#nfr-03--treat-video-details-as-data)**: video titles are untrusted text and end up inside the `message`. They must be sanitised and length-capped, and the confirmation text must come from our validated proposal, never from raw metadata.
- **Bind the answer to one proposal**: put the proposal ID in the message and check it again server side. Together with the single-use, 30-minute rule in FR-08, a stale or replayed confirmation can't create anything.
- **[FR-14](../../docs/srs/SRS.md#fr-14--mcp-and-test-mode)** (test mode): tests need a fake client that answers `accept`, `decline`, `cancel`, and one that lacks the capability.

## Open questions / to verify

- Which spec revision do we target: 2025-11-25 (as the SRS cites) or 2026-07-28? What does our MCP TypeScript SDK version support? Decide in a Stage 2 ADR, and update SRS §1.4 if we move.
- Does the demo client we pick render a long `message`, and does it let the user review it before sending?
- Do VS Code Copilot, Cursor, Claude Desktop and MCP Inspector support form mode? Check each client's own docs, or test with a small server.
- Claude Code: the docs say a task's question is cancelled in non-interactive runs (`claude -p`, Agent SDK). Does this affect how we run automated end-to-end tests of FR-08?
- Is `pattern` still allowed in string schemas in the 2026 revision? (Its example leaves it out.)

## Related

- [[stage-1-requirements]]
- [[second-brain-method]]
- [[youtube-playlist-write-api]]
- [[oauth-pkce-loopback]]

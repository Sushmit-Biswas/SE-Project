---
title: AI session — demo MCP client check
type: ai-session
author: Het Chavadia
created: 2026-11-28
tags: [ai-session, stage-2, mcp, elicitation]
tool: Claude Code (Claude Sonnet 5.5)
related: [FR-08, FR-14, NFR-03]
---

# AI session — demo MCP client check

## Goal
Test form-mode elicitation against real clients and settle the SRS §9 open decision about the demo client, as far as it can be done without a person answering a dialog.

## What was done
- The human approved this item from a list of next steps.
- The assistant built a throwaway demo server and a programmatic test client outside the repository, in the session scratch folder, using the MCP TypeScript SDK 1.32.2. The server asks one boolean `confirm` question with a synthetic 15-video message.
- It ran the programmatic client through accept (true, false, no content), decline, cancel, no capability and a slow answer. It also ran headless Claude Code against the server.
- It read the SDK source for the default request timeout and confirmed it with a test.
- Result: `docs/design/demo-client-check.md`, plus a closed open item in ADR-0004.

## What worked
- A small server that reports what the client declared and answered. Every finding in the document comes from an observed result.

## What failed or was changed
- The first draft said both clients received the 15-video message whole. Headless Claude Code was run with 3 videos and cancelled without showing it, so the sentence was corrected.

## Not covered
- The interactive Claude Code dialog and any second client need a person. The document says so and lists the steps. The decision is provisional until then.
- Whether the client has its own tool-call time limit was not checked.

## Human review
Pending: the pull request for `docs/demo-client-check`.

## Related
- [[mcp-elicitation-form-mode]]
- [[2026-11-26-stage-2-config-and-playlist-design]]

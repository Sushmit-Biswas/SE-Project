---
title: AI session — client test in GitHub Copilot (VS Code)
type: ai-session
author: Het Chavadia
created: 2026-12-01
tags: [ai-session, stage-4, client-test, docs]
tool: Claude Code (Claude Sonnet 5.5)
related: [FR-08, FR-13, FR-14, NFR-03]
---

# AI session — client test in GitHub Copilot (VS Code)

## Goal
Run the whole flow through a real MCP client, record the result, and write a setup and run guide.

## What was done
- Registered the built server in VS Code (user-level `mcp.json`, no keys in it) and drove it from Copilot Chat in Agent mode. The human ran the prompts. The assistant kept the record and ran two scripts that printed counts only.
- Passed: tool list, quota resource, summary, similar videos, recommendations, engagement analysis, proposals, the confirmation dialog, a real private playlist (checked in YouTube), and refusal to re-use a proposal.
- Found one defect: `find_similar_channels` returned an empty list with no explanation (#34). Fixed in #35 and verified live.
- A Hindi proposal returned nothing. The counts showed the rules were right: the search is not told the language. Written down as an open item.
- Wrote the client test record (`docs/client-test-copilot-vscode.md`) and a setup and run guide (`docs/setup-and-run-guide.md`). Added the record to the FR-01 to FR-10 rows of the traceability matrix, and a troubleshooting row to the credentials guide.

## What worked
- Counting dropped candidates by reason showed in one run that the empty Hindi result was honest.
- Keeping the human on the client and the assistant on the record kept account data out of the repository.

## What failed or was changed
- The first test of the quota resource failed because Copilot's model cannot read resources by itself. It has to be attached by hand. That is a client behaviour.

## Not covered
- The 5-minute timeout, the dialog readability details, a "skip the dialog" attempt, the sign-in problem message and the server's Output panel. They are listed as not yet recorded and the human will add them later.
- Claude Desktop, Cursor and the MCP Inspector, and any operating system other than Linux.
- `docs/development-plan.md` still shows the status of 2026-11-28 and was not updated here.

## Human review
Pending: the pull request.

## Related
- [[2026-12-01-similar-channels-empty-result]]

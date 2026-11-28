---
title: "AI session: Stage 1 SRS formatting, Lane A split, and research notes"
type: ai-session
author: Sushmit Biswas
created: 2026-11-26
tags: [ai-session, stage-1, research, testing, security]
tool: "Antigravity"
related: [PR-01, PR-02, PR-03, PR-04, FR-08, FR-12, FR-14, NFR-01, NFR-02, NFR-03, NFR-05]
---

# AI session: Stage 1 SRS formatting, Lane A split, and research notes

## Goal

Complete Sushmit's Stage 1 deliverables on GitHub through reviewed PRs without writing product code or committing any secrets.

## What was done

- Reviewed PR #2 (`docs/adr-oauth-flow-and-token-storage`) and fixed `docs/srs/SRS.md` formatting in PR #3 (`docs/srs-formatting`).
- Updated `docs/development-plan.md` and `brain/projects/stage-1-requirements.md` in PR #4 (`docs/update-lane-a-split`) so Sushmit owns Testing, Security, Quality, CI, and `local-check` while Muawiyah owns core MCP server/schemas/error model and `brain-*` skills.
- Authored four Stage 1 research notes in PR #5 (`brain/sushmit-stage1-research-notes`): [[testing-mcp-servers]], [[prompt-injection-tool-output]], [[youtube-developer-policies-data]], and [[ci-secret-scanning]].
- Set up local Node 22 (`v22.23.5`) and GitHub CLI (`gh`) tooling, and verified `build`, `lint`, `format:check`, and `test`.
- Addressed Het's review feedback on PR #5 by fetching the live Google YouTube Developer Policies and Derived Metrics pages, correcting the 36-month exception clauses (`III.E.4.b`, `III.E.4.c`, `III.E.4.d` under the June 1, 2026 amendment), adding the 7-calendar-day user deletion rule (`III.E.4.g`, `III.D`), and removing the stale `UNVERIFIED` flag.

## What worked

- Using `gh` + direct fetch against official Google Developers policy URLs caught the exact clause letters and June 1, 2026 amendment details before locking any Stage 2 ADRs.
- Keeping Stage 1 PRs separated (SRS formatting, role swap, research notes) made peer review straightforward.

## What failed or was changed

- `npm run validate:brain` and `npm run validate:skills` initially failed locally on Windows because `scripts/lib/markdown.mjs` used `new URL(import.meta.url).pathname` on a workspace path containing spaces (`%20`). Flagged and fixed on a separate `chore/fix-windows-brain-validator` branch.
- Initial draft of [[youtube-developer-policies-data]] cited `III.E.4.h` for the 36-month retention exception; updated to the `derived-metrics-policy` amendment of `III.E.4.b`, `c`, and `d` after Het's PR #5 review.

## Human review

Reviewed by: Het Chavadia (`Het2239`) across PR #3, PR #4, PR #5, PR #6, and PR #7 (all merged).

## Related

- [[stage-1-requirements]]
- [[sdlc-course-requirements]]
- [[second-brain-method]]
- [[testing-mcp-servers]]
- [[prompt-injection-tool-output]]
- [[youtube-developer-policies-data]]
- [[ci-secret-scanning]]

---
title: "AI session: Stage 2 testing/CI ADRs, local-check skill, and ADR coordination"
type: ai-session
author: Sushmit Biswas
created: 2026-11-28
tags: [ai-session, stage-2, testing, ci, security]
tool: "Antigravity"
related: [PR-02, PR-03, PR-04, SK-01, FR-08, FR-11, FR-12, FR-13, FR-14, NFR-01, NFR-02, NFR-03, NFR-05, NFR-06, TQ-1, TQ-2, TQ-3, TQ-4, TQ-5, TQ-6, TQ-7, TQ-8]
---

# AI session: Stage 2 testing/CI ADRs, local-check skill, and ADR coordination

## Goal

Author Sushmit's Stage 2 Lane A testing, live-API CI, and `local-check` deliverables (`ADR-0006`, `ADR-0007`, `SK-01`), review teammate PRs (#8, #9, #14), and keep ADR numbering sequential across lanes.

## What was done

- Added `skills/local-check/SKILL.md` (`SK-01`) in PR #10 covering offline build, test, `--test-mode`, and read-only `summarise_video` verification.
- Authored `ADR-0006` (`docs/adr/0006-test-strategy-and-fixtures.md`) in PR #12 defining `createServer(deps)` DI (including `configLoader` and `confirmer`), `InMemoryTransport` MCP E2E harness, five test layers, security invariants from `ADR-0003`/`ADR-0004`, synthetic fixtures, and markdown validator unit tests.
- Authored `ADR-0007` (`docs/adr/0007-live-api-ci-budget.md`) in PR #13 defining weekly scheduled + manual `live-api.yml` workflow, 500-unit / 5-search cap, separate API key rules, and zero CI OAuth tokens.
- Resolved ADR numbering collision after PR #8 merged `0006–0009` by opening PR #15 (approved & merged) to renumber Lane B's ADRs to `0010–0013` and restoring `0006` / `0007` in PRs #12 and #13.
- Reviewed PR #14 (Lane A Stage 1/2 notes & skills) requesting cleanup of unmerged ADR claims and `pending member PR` entries.

## What worked

- Separating offline PR CI (`ci.yml`) from scheduled/manual live checks (`live-api.yml`) keeps PR checks fast and safe for forks while preserving daily search quota.
- Rebasing across parallel PRs cleanly preserved traceability links across Lanes A, B, and C.

## What failed or was changed

- Initial ADR numbering collided with PR #8 (`0006–0009`); resolved cleanly via PR #15 (`0010–0013`) and subsequent rebases of #12 (`ADR-0006`) and #13 (`ADR-0007`).
- Incorporated Het's review feedback on PR #12 (explicit security/proposal invariants and DI seams) and PR #13 (`ci.yml` workflow-level permissions wording, weekly cron frequency, and separate unrestricted-IP CI API key).

## Human review

Reviewed by Het Chavadia (`Het2239`) across PR #10, PR #11 (merged), PR #12, PR #13, and PR #15 (merged).

## Related

- [[2026-11-26-stage-1-sushmit]]
- [[testing-mcp-servers]]
- [[prompt-injection-tool-output]]
- [[youtube-developer-policies-data]]
- [[ci-secret-scanning]]
- [[sdlc-course-requirements]]

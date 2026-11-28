---
title: SDLC course requirements (distilled)
type: area
author: Het Chavadia
created: 2026-11-22
tags: [sdlc, process, course-rules]
sources:
  - path: docs/course/SDLC_and_Workflow.pdf
  - path: docs/course/Project_1_YouTube_MCP.pdf
---

# SDLC course requirements (distilled)

A working summary of the course's process rules, so they can be linked from ADRs, skills and PRs. The source is [SDLC_and_Workflow.pdf](../../docs/course/SDLC_and_Workflow.pdf). Our SRS restates these rules as SK-01…SK-03 and PR-01…PR-05 ([SRS §6](../../docs/srs/SRS.md#6-project-skills-and-engineering-deliverables)).

## Second Brain (SB)
- PARA layout under `brain/`, with `index.md` as the entry point and `log.md` recording every run. See [[second-brain-method]].
- **SB-1** Link notes with wikilinks, and to requirement IDs, issues and PRs.
- **SB-2** Write a review note at the end of each stage (what worked, what did not, what to change).
- **SB-3** Every ADR and every skill cites at least one distilled note. *Enforced by `npm run validate:skills` / `validate:brain`.*
- **SB-4** Keep `AGENTS.md` at the repo root.
- **SB-5** Brain changes, including AI changes, go through PRs.
- **SB-6** Every member authors notes, and this shows in the commit history.

## Software engineering (SE)
- **SE-1** SRS with FR, NFR and SK → [SRS](../../docs/srs/SRS.md) (done, v1.1).
- **SE-2** Architecture and design docs with UML/ER diagrams (Stage 2).
- **SE-3** ADRs in `docs/adr/`, citing brain notes.
- **SE-4** Development plan and task breakdown.
- **SE-5** Traceability matrix: requirement → issue → PR → test → skill → brain note → [traceability.md](../../docs/traceability.md).
- **SE-6** External dependencies behind a provider interface (also NFR-05).
- **SE-7** User docs and developer API docs.

## GitHub and CI
- Meaningful incremental commits from every member, a documented branching strategy ([CONTRIBUTING](../../CONTRIBUTING.md)), Issues for all work (the brief's rule; the team narrowed it to defects found after code exists, see AGENTS.md rule 9, and still has to confirm that), ≥1 review per PR, release tags and a changelog.
- CI on every PR runs build, lint, tests, secret scanning, SKILL.md validation, and brain validation (schema and broken links).

## Testing and quality
- **TQ-1…TQ-6** are product-specific: unit, integration, E2E through MCP, negative cases, fixtures-only CI with live tests on a schedule, and quota pre-checks.
- **TQ-7** Run skill evaluations before each stage submission and record the results.
- **TQ-8** Keep tests current. Every significant defect gets a regression test.

## AI-assisted development policy
- The team is responsible for every merged line, and a human reviews every AI change in a PR.
- Every member must be able to explain any merged artifact.
- Record significant AI sessions as `ai-session` notes (see `areas/ai-sessions/`).
- Never paste secrets into AI tools.

## Stage deliverables
| Stage | Deliverables |
| --- | --- |
| 1 Requirements | SRS; vault (PARA, index, log); brain-ingest used for ≥10 research notes; AGENTS.md; repo + CI skeleton → [[stage-1-requirements]] |
| 2 Design | Architecture/design docs and diagrams; brain-refine and brain-query skills; first local-check skill |
| 3 Testing and CI | CI plan and results; video-to-playlist skill with test results; defect log with regression tests; review note per stage |
| 4 Review | Live FR demo; product skill end-to-end; local-check and brain-query run live; trace one requirement note → ADR → code → test; final release tag |

---
title: AI session — Stage 1 repository and vault setup
type: ai-session
author: Het Chavadia
created: 2026-11-22
tags: [ai-session, stage-1, setup]
tool: Claude Code (Claude Opus 5.5)
related: [SK-03, PR-01, PR-02, PR-03, PR-04]
---

# AI session — Stage 1 repository and vault setup

## Goal
Set up the repository and Second Brain according to the SDLC Stage 1 deliverables, without writing any product code.

## What was done
- The assistant read the project statement, SDLC brief and SRS v1.1, then proposed a plan. The human approved it after answering clarifying questions on branching, tooling, the research-note split and the PR strategy.
- Created AGENTS.md, CONTRIBUTING.md, CI workflow, PR and issue templates, an empty TS scaffold, skill and brain validators, the PARA vault, the brain-ingest skill, ADR-0001 and the traceability skeleton.
- Converted the SRS to Markdown with linkable FR/NFR headings.

## What worked
- Plan-then-approve kept the scope to setup only. Product code is deferred to after Stage 2 design.
- Making the validators enforce SB-3 (skills and ADRs cite brain notes) turns a process rule into a CI check.

## What failed or was changed
- `.env.example` was dropped from the plan: SRS §3.3 / NFR-01 say keys live in the user's local app data, not in project files. The config approach will be decided in a Stage 2 ADR.
- The assistant did not write the ≥10 research notes. They are split across members (see [[stage-1-requirements]]) so authorship stays visible (SB-6).
- The local machine had Node 20. CI pins Node 22.

## Human review
Reviewed in the pull request for `chore/stage1-setup`, which was merged into `main`. Later setup changes (CI permission fix, branching rule, ADR format) went through PR #1 and PR #2.

## Related
- [[sdlc-course-requirements]]
- [[second-brain-method]]

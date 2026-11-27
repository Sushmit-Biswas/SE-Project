# Changelog

All notable changes to this project are documented here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added

- Stage 1 repository setup: AGENTS.md, CONTRIBUTING.md, README, PR and issue templates.
- CI workflow: build, lint, format check, tests, gitleaks secret scan, SKILL.md validation and brain validation.
- Empty TypeScript scaffold (Node 22, strict TS, ESLint, Prettier, Vitest).
- Second Brain vault (`brain/`) in PARA layout with index, log, note templates and Obsidian config.
- `brain-ingest` Agent Skill.
- ADR template and ADR-0001 (record architecture decisions).
- Traceability matrix skeleton covering every SRS requirement.
- Markdown copy of SRS v1.1 with linkable requirement headings.
- Development plan and work split across three lanes (`docs/development-plan.md`); deadlines to be added.
- ADR-0002: OAuth sign-in flow and token storage, with Mermaid sequence diagrams in `docs/design/`.

- Proposed Lane B Stage 1 research notes and Stage 2 provider, similarity, quota and cache ADRs; discovery diagrams and Section 9 verification findings.

### Changed

- Moved course briefs to `docs/course/` and the SRS to `docs/srs/`.

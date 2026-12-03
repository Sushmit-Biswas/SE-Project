# Changelog

All notable changes to this project are documented here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [1.1.0] - 2026-12-03

### Added

- Architecture & documentation: cross-lane architecture overview (`docs/design/architecture.md`), testing plan and execution report (`docs/testing.md`), defect log (`docs/defects.md`), Stage 2 and Stage 3 brain review notes (`brain/projects/stage-2-review.md`, `stage-3-review.md`), and concise LaTeX/PDF final project report (`docs/report/main.tex`, `docs/report/report.pdf`).
- Live client test record for GitHub Copilot in VS Code (`docs/client-test-copilot-vscode.md`) and user setup/run guide (`docs/setup-and-run-guide.md`).

### Fixed

- `find_similar_channels` no longer returns an empty list for channels whose name led the search words (#34). The search now uses the most common words in the channel's recent uploads, with one broader retry without the channel's name (still at most two searches). When nothing is found, `find_similar_channels` and `find_similar_videos` say so in a sentence instead of returning `[]`. The `summarise_video`, `find_similar_videos` and `find_similar_channels` descriptions now name the accepted input formats.

### Changed

- Playlist search (ADR-0005, ADR-0010, #37): when a language is requested, it is sent to YouTube's search as a relevance hint (`relevanceLanguage`). If the first page still leaves a short playlist, the second allowed search appends the language's English name to the topic (for example, `F1 Hindi`); original results stay first and duplicate IDs are ignored. The hint is not a filter, and the query expansion is a heuristic, so every video is still checked by the language rule and a language-neutral topic can still return few or no videos.
- `CONTRIBUTING.md`: the trailer rule is reversed. Do not add a `Co-Authored-By:` trailer or a "generated with" footer for an AI assistant. Disclose AI assistance in the PR template and an `ai-session` note instead.

## [1.0.1] - 2026-11-30

### Changed

- Playlist rules (ADR-0005, FR-07, PR #33): videos shorter than 2 minutes are no longer proposed, which keeps Shorts and clips out (a smaller target or maximum video length lowers the minimum). A video that states no language is now kept when a language was requested, and the result and the confirmation dialog say the rule could not be checked for it. Before, a language such as `hi` often returned nothing. A video that states a different language is still dropped.

## [1.0.0] - 2026-11-29

### Added

- Lane A: full MCP server integration (`src/server/production.ts`, `src/server/registry.ts`, `src/server/resources.ts`, `src/server/sample-data.ts`, `src/index.ts`) wiring all 7 tools (`summarise_video`, `find_similar_videos`, `find_similar_channels`, `get_recommendations`, `analyse_engagement`, `propose_playlist`, `create_playlist`), 2 read-only resources (`youtube://quota/status`, `youtube://videos/{id}`), `--test-mode` fixture isolation (FR-14), and `brain-query` / `brain-refine` evaluation tests (`tests/skills/brain-skills.test.ts`).
- Stage 4: final traceability walk-through (`docs/traceability.md`), `--test-mode` stdio smoke verification, and `v1.0.0` release tag (PR-03, PR-05).

- Lane C: `auth` commands (`login`, `login --write`, `status`, `logout`) as `npm run auth` (`src/auth/cli.ts`, ADR-0002). The sign-in link is printed only when no browser can be opened.
- Lane B: reusable Windows ACL audit, isolated quota verification and bounded public read-only smoke runner with mocked regression coverage.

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
- ADR-0003: configuration and secrets, with a resolution diagram, and the brain note `mcp-server-config-and-secrets`.
- ADR-0004: playlist proposals and confirmed creation, with sequence and state diagrams for FR-06 to FR-09.
- Credentials guide (`docs/credentials-guide.md`): API key, OAuth client and local config setup, with no real values.
- ADR-0005: playlist rules and video selection, and `docs/design/lane-c-components.md` (Lane C components, contracts and selection flow).
- Traceability matrix rows for FR-06, FR-08, FR-09, FR-11 and NFR-01 to NFR-03 now link their brain notes.
- Reference machine specification in `docs/design/reference-machine.md` (SRS §9).
- Lane B Stage 1 research notes and Stage 2 provider, similarity, quota and cache ADRs; discovery diagrams and Section 9 verification findings (PR #8).
- ADR-0006: Test strategy, dependency injection (`createServer(deps)`), and synthetic fixture policy.
- ADR-0007: Live-API CI separation, secret boundaries, and 500-unit / 5-search quota cap.
- `local-check` Agent Skill (`skills/local-check/SKILL.md`, SK-01) for offline build, test, and read-only tool verification.
- Lane C code: app paths, config loader, redaction and stderr logger (ADR-0003), playlist rules and greedy selection (ADR-0005), and the proposal store with atomic single-use claim (ADR-0004), with tests. OAuth, the confirmer and the tools are not included yet.
- Demo MCP client check (`docs/design/demo-client-check.md`, SRS §9): form-mode elicitation tested with an SDK client and headless Claude Code, plus the SDK timeout finding. The interactive check is still to do.
- Lane C auth core (`src/auth/`, ADR-0002): PKCE and loopback listener, token store, Google OAuth endpoints behind a port, and `AuthService` (login, status, logout, scope checks, in-memory access tokens). The `auth` command wiring waits for Lane A's CLI layout.
- Lane B implementation: shared provider port, live and synthetic fixture adapters, input parsing, discovery services, quota reservations, public metadata cache and offline tests. MCP integration pending.
- Stage 3 testing & CI base: synthetic/adversarial fixtures (`tests/fixtures/`), markdown validator tests (`tests/scripts/markdown.test.ts`), security/isolation tests (`tests/security/security-and-isolation.test.ts`), cross-lane discovery-to-proposal integration tests (`tests/integration/discovery-to-playlist.test.ts`), and weekly/manual `.github/workflows/live-api.yml` skeleton.
- Lane C playlist workflow (`src/playlist/`, ADR-0004, ADR-0005): `ProposalService` (propose from a topic or a source video), the `Confirmer` port with an MCP elicitation adapter, and `CreatePlaylistWorkflow` (checks, confirmation, single-use claim, creation, partial-failure report), with offline tests. The MCP tools and the `video-to-playlist` skill wait for Lane A's server core.
- Account analytics & Stage 3 tests/skills (`src/account/`, `skills/video-to-playlist/`, `tests/account/`, `tests/server/mcp-e2e.test.ts`, `tests/skills/skill-evals.test.ts`): `RecommendationService` (FR-04), `EngagementService` (FR-05), `video-to-playlist` Agent Skill (SK-02), `InMemoryTransport` MCP end-to-end tests across all 7 tools + resources (TQ-3), offline skill evaluations (TQ-7), and step-scoped live-API hook in `.github/workflows/live-api.yml` (TQ-5, PR-04).

### Changed

- ADR-0004 and ADR-0005: cleanup keeps files younger than one minute, and a duplicate is counted first. Development plan now shows stage status.
- Issue rule: issues are opened only for defects found after the code exists (`CONTRIBUTING.md`, `AGENTS.md`).
- Moved course briefs to `docs/course/` and the SRS to `docs/srs/`.

### Fixed

- Sign-in: a second sign-in (for example `login --write` after `login`) revoked the old refresh token, and the new token then failed with `invalid_grant`, so `create_playlist` failed and the token file was deleted. The old token is no longer revoked on login. A failed token lookup now tells the user to sign in again, instead of a generic message (#29).
- Proposal claim: concurrent claims could both succeed on Windows, so one confirmation could create two playlists. The claim now uses an exclusive lock file, then renames (#20).

# Development plan and work split

Development plan and task breakdown (SE-4, PR-02). Requirement IDs refer to the [SRS](srs/SRS.md). Lanes follow each member's SRS review focus (SRS §1.5).

> **Status below is as of 2026-12-04 (Final Release `v1.1.0` — Stages 1–4 Complete).**

## Status on 2026-12-04

- **Built and merged:** all seven tools and both resources. The pull requests are listed in the repository history: Lane B provider and discovery (#17, #24), Lane C config, rules and store (#16), sign-in core and commands (#19, #27), playlist workflow (#23), registry, account tools and server integration (#25, #26, #28), `v1.0.0` release (#32), and Stage 2/3 docs + final LaTeX/PDF report + `v1.1.0` release (#40).
- **Fixes found by live testing, merged:** #29 (a second sign-in broke the token, fixed in #30), playlist rule quality (#33, tagged `v1.0.1`), #34 (empty similar-channels result, fixed in #35), and #37 (non-English language search hint and fallback, mitigated in #38 and #39).
- **Live checks:** a smoke check, Windows ACL checks, automated `--test-mode` / live stdio MCP checks on Windows, and a full run through GitHub Copilot in VS Code on Linux (including real confirmed private playlists). See [the client test record](client-test-copilot-vscode.md) and the [setup and run guide](setup-and-run-guide.md).
- **Remaining open items:** the client-side 5-minute timeout, dialog readability, prompt-injection "skip the dialog", and post-logout sign-in message recordings in Copilot (`docs/client-test-copilot-vscode.md`), plus language-neutral non-English playlist queries where YouTube returns sparse tagged candidates (#37).

## Lanes

| Lane | Members | Scope |
| --- | --- | --- |
| **A** | Muawiyah Surve + Sushmit Biswas | **Muawiyah:** core MCP server, SDK/transport, schemas, error model, `brain-*` skills. **Sushmit:** testing, security, quality, CI, `local-check`. **Shared:** integration (`FR-04`, `FR-05`, `SK-02`), docs |
| **B** | Sasipreetam Sajja | YouTube provider, input handling, discovery and similarity, quota |
| **C** | Het Chavadia | OAuth sign-in and the full playlist workflow |

Lane A is shared, but each of its tasks names **one** owner, and each member commits their own work under their own git identity (SB-6, PR-03). Integration tasks (`FR-04`, `FR-05`, `SK-02`) remain shared between Sushmit and Muawiyah and will be split one owner per task in Stage 2. Tasks are tracked in this plan and in pull requests. Issues are opened only for defects found after code exists (see [CONTRIBUTING](../CONTRIBUTING.md) and AGENTS.md rule 9). The SDLC brief asks for issues for all work, so the team still has to confirm this rule.

## Stage 1: Requirements

| Work | Owner | Status |
| --- | --- | --- |
| SRS v1.1 (FR, NFR, SK) | Team | ✅ Submitted |
| Repo, CI skeleton, AGENTS.md, brain vault, brain-ingest skill | Het | ✅ Done |
| Research notes, 4 per member (see [stage-1-requirements](../brain/projects/stage-1-requirements.md)) | Everyone | ✅ Merged (PR #1, #5, #8 and Muawiyah's in PR #14) |
| Stage 1 review note (SB-2) | Muawiyah | ✅ Merged (PR #14) |

**Status:** ✅ Stage 1 complete

## Stage 2: Design

| Work | Lane | Status |
| --- | --- | --- |
| Architecture doc and UML/ER diagrams (SE-2); each lane contributes diagrams for its area | A (Muawiyah lead; Sushmit testing/security) | ✅ Cross-lane overview in [architecture.md](design/architecture.md), plus Lane A, B, and C diagrams in `docs/design/` |
| This plan: task breakdown (SE-4), tracked here and in PRs, not as issues | A (Sushmit + Muawiyah) | ✅ This file |
| ADRs: MCP SDK and transport, tool schemas, error model | A (Muawiyah) | ✅ Merged (ADR-0008, ADR-0009; PR #14) |
| ADRs: test strategy and fixtures, live-API CI budget | A (Sushmit) | ✅ Test strategy merged (ADR-0006, PR #12). ✅ Live-API budget merged (ADR-0007, PR #13) |
| ADRs: provider interface (SE-6), similarity method, quota tracker, caching | B | ✅ Merged (PR #8), now ADR-0010 to ADR-0013 (PR #15) |
| ADRs: OAuth and token storage, config and secrets, saved proposals, playlist rules | C | ✅ Merged (PR #2, PR #9) |
| Skills `brain-query`, `brain-refine` (SK-03) | A (Muawiyah) | ✅ Merged (PR #14) |
| Skill `local-check` v1 (SK-01) | A (Sushmit) | ✅ Merged (PR #10) |
| SRS §9 open decision: check current quota costs, OAuth scopes, data-retention rules | B | ✅ Merged (PR #8) |
| SRS §9 open decision: choose and test the demo MCP client and its confirmation UI | C | ✅ Headless and SDK checks done. Interactive check done 2026-12-01 in GitHub Copilot in VS Code: the dialog appeared and an accepted answer created the playlist. Dialog readability and the decline, cancel and timeout cases are only partly recorded ([demo-client-check](design/demo-client-check.md), [client test record](client-test-copilot-vscode.md)) |
| SRS §9 open decision: record the reference machine for performance measurements | A (Sushmit) | ✅ Merged (PR #7) |

**Status:** ✅ Stage 2 complete

## Implementation

| Area | Requirements | Lane |
| --- | --- | --- |
| Server startup, tool registry, stdio logging, error model, test mode, MCP resources | FR-13, FR-14, §3.1 | A (Muawiyah) |
| `get_recommendations` | FR-04 | A (Shared: Sushmit + Muawiyah, split in Stage 2) |
| `analyse_engagement` | FR-05 | A (Shared: Sushmit + Muawiyah, split in Stage 2) |
| `video-to-playlist` skill | SK-02 | A (Shared: Sushmit + Muawiyah, split in Stage 2) |
| Provider interface, live YouTube client, mock/fixture provider | NFR-05, SE-6 | B |
| Parsing IDs, URLs and handles; parsing durations; request limits | §3.2, NFR-04 | B |
| Quota tracker (search and general budgets counted separately), cache | FR-11, FR-12 | B |
| `summarise_video`, `find_similar_videos`, `find_similar_channels` | FR-01, FR-02, FR-03 | B |
| OAuth with PKCE and a temporary local callback, token storage, sign-in errors | FR-10, NFR-01 | C |
| `propose_playlist` and the playlist-rules logic | FR-06, FR-07 | C |
| Elicitation confirmation, saved proposals (30-minute expiry, single use) | FR-08 | C |
| `create_playlist` (channel check, availability re-check, partial failures) | FR-09 | C |

**Started 2026-11-28 (Lane C, `feat/lane-c-config-playlist-core`):** the parts that need no other lane: app paths, config loader and redaction (ADR-0003), playlist rules and selection (ADR-0005), and the proposal store (ADR-0004). The OAuth core (`src/auth/`, ADR-0002) followed in a second PR. The `auth` command wiring waits for Lane A's CLI layout. The playlist workflow (`ProposalService`, `Confirmer`, `CreatePlaylistWorkflow`) followed in a third PR, on top of Lane B's provider and quota tracker. The two MCP tools and the `video-to-playlist` skill wait for Lane A's server core. **Update 2026-12-01:** the server core, both tools, the `auth` commands and the skill are merged, and a real playlist has been created and confirmed in a client (see the status above).

### Order of work
1. **Provider interface and mock provider (B)** and the **server core (A)** come first. Everything else depends on them.
2. **OAuth (C)** must be ready before FR-04, FR-05 and FR-09.
3. **Similarity (B)** must be ready before FR-04 and before `propose_playlist` when it starts from a source video.

## Stage 3: Testing and CI

| Work | Lane |
| --- | --- |
| Unit and integration tests for own modules (TQ-1, TQ-2) | Each lane |
| Negative tests for own area (TQ-4): invalid IDs and quota errors → B; expired tokens and `youtubeSignupRequired` → C | Each lane |
| End-to-end tests through MCP for FR-1 to FR-5 (TQ-3) | A (Sushmit) |
| Scheduled live-API workflow with a fixed quota budget (TQ-5, PR-04) | A (Sushmit) |
| Quota pre-check tests (TQ-6) | B |
| Security tests: OAuth scopes, secrets, input validation, prompt injection, personal data | A (Sushmit, with C for OAuth) |
| Skill evaluations (TQ-7), defect log with regression tests (TQ-8) | A (Sushmit) |
| CI plan and results | A (Sushmit) |
| User guide and developer API docs (SE-7); each lane documents its own tools | A (Muawiyah + Sushmit) |
| Stage review notes (SB-2) | Rotating |

**Status:** ✅ Stage 3 complete

## Stage 4: Review and demo

| Demo / Release item | Lane | Status |
| --- | --- | --- |
| FR-1..2 (`summarise_video`, `find_similar_videos`, `find_similar_channels`) | B | ✅ Verified live (`client-test-copilot-vscode.md`, stdio) |
| FR-3..4 (`get_recommendations`, `analyse_engagement`) | A (Sushmit + Muawiyah) | ✅ Verified live (`client-test-copilot-vscode.md`, stdio) |
| `video-to-playlist` (`SK-02`) end to end | A (Sushmit + Muawiyah) | ✅ Evaluated offline (`skill-evals.test.ts`) & live flow |
| `local-check` (`SK-01`) live | A (Sushmit) | ✅ Verified (`--test-mode` & `npm run check`) |
| `brain-query` (`SK-03`) live | A (Muawiyah) | ✅ Verified (`brain-skills.test.ts`) |
| FR-5 Playlist creation (`propose_playlist`, `create_playlist` w/ Elicitation) + trace walk-through | C | ✅ Verified live (confirmed private playlists + `traceability.md`) |
| Final release tags (`v1.0.0`, `v1.0.1`, `v1.1.0`), report (`docs/report/main.tex`, `report.pdf`), Stage 2/3/4 docs | A (Sushmit) | ✅ Complete (`v1.1.0` tagged on `main`, Stage 4 review recorded) |

**Status:** ✅ Stage 4 complete

## Reviews

Each lane reviews the lane it depends on:

| Author lane | Reviewer lane | Why |
| --- | --- | --- |
| C | B | The playlist workflow uses the provider and similarity code |
| A | C | The integration tools use OAuth and the playlist workflow |
| B | A | Lane A builds the core and tests that the provider plugs into |

- Sushmit gives an extra security review on any change touching OAuth, tokens or secrets.
- Sushmit and Muawiyah may review each other, but every Lane A PR also needs one reviewer from outside Lane A.

## Shared by everyone
- Research notes through `brain-ingest` (Stage 1: 4 each).
- AI-session notes for your own significant AI sessions.
- Keep [traceability.md](traceability.md) and `CHANGELOG.md` up to date in your PRs.

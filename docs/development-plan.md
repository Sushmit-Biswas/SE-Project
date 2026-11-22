# Development plan and work split

Development plan and task breakdown (SE-4, PR-02). Requirement IDs refer to the [SRS](srs/SRS.md). Lanes follow each member's SRS review focus (SRS §1.5).

> **Deadlines:** to be added. Each stage will get a GitHub milestone.

## Lanes

| Lane | Members | Scope |
| --- | --- | --- |
| **A** | Sushmit Biswas + Muawiyah Surve | Core server, integration, quality, CI, security, docs, FR-04, FR-05 |
| **B** | Sasipreetam Sajja | YouTube provider, input handling, discovery and similarity, quota |
| **C** | Het Chavadia | OAuth sign-in and the full playlist workflow |

Lane A is shared, but each of its issues names **one** owner, and each member commits their own work under their own git identity (SB-6, PR-03).

## Stage 1: Requirements

| Work | Owner | Status |
| --- | --- | --- |
| SRS v1.1 (FR, NFR, SK) | Team | ✅ Submitted |
| Repo, CI skeleton, AGENTS.md, brain vault, brain-ingest skill | Het | ✅ Done |
| Research notes, 4 per member (see [stage-1-requirements](../brain/projects/stage-1-requirements.md)) | Everyone | ⏳ |
| Stage 1 review note (SB-2) | TBD | ⏳ |

**Deadline:** TBD

## Stage 2: Design

| Work | Lane |
| --- | --- |
| Architecture doc and UML/ER diagrams (SE-2); each lane contributes diagrams for its area | A (lead) |
| This plan: task breakdown and GitHub issues (SE-4) | A |
| ADRs: MCP SDK and transport, tool schemas, error model, test strategy and fixtures, live-API CI budget | A |
| ADRs: provider interface (SE-6), similarity method, quota tracker, caching | B |
| ADRs: OAuth and token storage, config and secrets, saved proposals | C |
| Skills `brain-query`, `brain-refine`, `local-check` v1 (SK-01, SK-03) | A |
| SRS §9 open decision: check current quota costs, OAuth scopes, data-retention rules | B |
| SRS §9 open decision: choose and test the demo MCP client and its confirmation UI | C |
| SRS §9 open decision: record the reference machine for performance measurements | A |

**Deadline:** TBD

## Implementation

| Area | Requirements | Lane |
| --- | --- | --- |
| Server startup, tool registry, stdio logging, error model, test mode, MCP resources | FR-13, FR-14, §3.1 | A |
| `get_recommendations` | FR-04 | A |
| `analyse_engagement` | FR-05 | A |
| `video-to-playlist` skill | SK-02 | A |
| Provider interface, live YouTube client, mock/fixture provider | NFR-05, SE-6 | B |
| Parsing IDs, URLs and handles; parsing durations; request limits | §3.2, NFR-04 | B |
| Quota tracker (search and general budgets counted separately), cache | FR-11, FR-12 | B |
| `summarise_video`, `find_similar_videos`, `find_similar_channels` | FR-01, FR-02, FR-03 | B |
| OAuth with PKCE and a temporary local callback, token storage, sign-in errors | FR-10, NFR-01 | C |
| `propose_playlist` and the playlist-rules logic | FR-06, FR-07 | C |
| Elicitation confirmation, saved proposals (30-minute expiry, single use) | FR-08 | C |
| `create_playlist` (channel check, availability re-check, partial failures) | FR-09 | C |

### Order of work
1. **Provider interface and mock provider (B)** and the **server core (A)** come first. Everything else depends on them.
2. **OAuth (C)** must be ready before FR-04, FR-05 and FR-09.
3. **Similarity (B)** must be ready before FR-04 and before `propose_playlist` when it starts from a source video.

## Stage 3: Testing and CI

| Work | Lane |
| --- | --- |
| Unit and integration tests for own modules (TQ-1, TQ-2) | Each lane |
| Negative tests for own area (TQ-4): invalid IDs and quota errors → B; expired tokens and `youtubeSignupRequired` → C | Each lane |
| End-to-end tests through MCP for FR-1 to FR-5 (TQ-3) | A |
| Scheduled live-API workflow with a fixed quota budget (TQ-5, PR-04) | A |
| Quota pre-check tests (TQ-6) | B |
| Security tests: OAuth scopes, secrets, input validation, prompt injection, personal data | A (with C for OAuth) |
| Skill evaluations (TQ-7), defect log with regression tests (TQ-8) | A |
| CI plan and results | A |
| User guide and developer API docs (SE-7); each lane documents its own tools | A (lead) |
| Stage review notes (SB-2) | Rotating |

**Deadline:** TBD

## Stage 4: Review and demo

| Demo item | Lane |
| --- | --- |
| FR-1 Similar videos, FR-2 Similar channels | B |
| FR-3 Recommendations, FR-4 Engagement analysis | A |
| `video-to-playlist` run end to end | A |
| `local-check` live, `brain-query` live | A |
| FR-5 Playlist creation, plus the walk-through tracing one requirement from note to ADR, code and test (FR-08) | C |
| Final release tag | A |

**Deadline:** TBD

## Reviews

Each lane reviews the lane it depends on:

| Author lane | Reviewer lane | Why |
| --- | --- | --- |
| C | B | The playlist workflow uses the provider and similarity code |
| A | C | The integration tools use OAuth and the playlist workflow |
| B | A | Lane A builds the core and tests that the provider plugs into |

- Muawiyah gives an extra security review on any change touching OAuth, tokens or secrets.
- Sushmit and Muawiyah may review each other, but every Lane A PR also needs one reviewer from outside Lane A.

## Shared by everyone
- Research notes through `brain-ingest` (Stage 1: 4 each).
- AI-session notes for your own significant AI sessions.
- Keep [traceability.md](traceability.md) and `CHANGELOG.md` up to date in your PRs.

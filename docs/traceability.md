# Traceability matrix

Maps every SRS requirement to its issue, pull request, tests, skill and brain notes (SE-5, PR-02). **Update this table in every PR that implements, tests or documents a requirement.** Brain notes may be written as wikilink names; they live in [`brain/`](../brain/index.md).

Legend: *Issue* = a defect issue, filled in only when a problem was found after the code existed. *Brief* = the project-statement or SDLC requirement it comes from (see [SRS §8](srs/SRS.md#8-requirement-links)). ✅ = done.

| Req | Title | Brief | Issue | PR | Tests | Skill | Brain notes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| [FR-01](srs/SRS.md#fr-01--video-summary) | Video summary | — | | | `tests/lane-b/lane-b.test.ts` (offline component tests; integration pending) | video-to-playlist | [[youtube-api-read-methods]], [[youtube-ids-and-errors]] |
| [FR-02](srs/SRS.md#fr-02--similar-videos) | Similar videos | FR-1 | | | `tests/lane-b/lane-b.test.ts` (offline component tests; integration pending) | video-to-playlist | [[youtube-api-read-methods]], [[similarity-tfidf-cosine]] |
| [FR-03](srs/SRS.md#fr-03--similar-channels) | Similar channels | FR-2 | | | `tests/lane-b/lane-b.test.ts` (offline component tests; integration pending) |  | [[youtube-api-read-methods]], [[similarity-tfidf-cosine]], [[youtube-ids-and-errors]] |
| [FR-04](srs/SRS.md#fr-04--recommendations) | Recommendations | FR-3 | | | |  | [[similarity-tfidf-cosine]] |
| [FR-05](srs/SRS.md#fr-05--engagement-analysis) | Engagement analysis | FR-4 | | | |  | |
| [FR-06](srs/SRS.md#fr-06--proposal) | Proposal | FR-5 |  | `feat/lane-c-config-playlist-core` | [rules](../tests/playlist/rules.test.ts) (partial) | video-to-playlist | [[youtube-playlist-write-api]] |
| [FR-07](srs/SRS.md#fr-07--playlist-rules) | Playlist rules | FR-5 |  | `feat/lane-c-config-playlist-core` | [rules](../tests/playlist/rules.test.ts) (partial) | video-to-playlist | [[youtube-playlist-write-api]] |
| [FR-08](srs/SRS.md#fr-08--confirm-before-creating) | Confirm before creating | FR-5 |  | `feat/lane-c-config-playlist-core` | [proposal store](../tests/playlist/proposal-store.test.ts) (partial) | video-to-playlist | [[mcp-elicitation-form-mode]], [[youtube-playlist-write-api]] |
| [FR-09](srs/SRS.md#fr-09--check-before-creating) | Check before creating | FR-5 |  |  | `tests/lane-b/lane-b.test.ts` (offline component tests; integration pending) | video-to-playlist | [[youtube-playlist-write-api]], [[oauth-scopes-and-testing-mode]] |
| [FR-10](srs/SRS.md#fr-10--sign-in) | Sign-in | FR-3, FR-4 |  | `feat/lane-c-auth-service` | [auth service](../tests/auth/auth-service.test.ts), [loopback](../tests/auth/loopback.test.ts), [endpoints](../tests/auth/endpoints.test.ts), [token store](../tests/auth/token-store.test.ts), [pkce](../tests/auth/pkce.test.ts) (partial) |  | [[oauth-pkce-loopback]], [[oauth-scopes-and-testing-mode]] |
| [FR-11](srs/SRS.md#fr-11--quota) | Quota | — |  |  | `tests/lane-b/lane-b.test.ts` (offline component tests; integration pending) |  | [[youtube-quota-costs]], [[youtube-playlist-write-api]], [[ci-secret-scanning]] |
| [FR-12](srs/SRS.md#fr-12--data-use) | Data use | — |  |  | `tests/lane-b/lane-b.test.ts` (offline component tests; integration pending) |  | [[youtube-api-read-methods]], [[youtube-developer-policies-data]] |
| [FR-13](srs/SRS.md#fr-13--errors) | Errors | — |  |  | `tests/lane-b/lane-b.test.ts` (offline component tests; integration pending) |  | [[youtube-ids-and-errors]], [[prompt-injection-tool-output]] |
| [FR-14](srs/SRS.md#fr-14--mcp-and-test-mode) | MCP and test mode | — |  | `feat/lane-c-config-playlist-core` | [config](../tests/config/load.test.ts), [security/isolation](../tests/security/security-and-isolation.test.ts) (partial) | local-check | [[testing-mcp-servers]] |
| [NFR-01](srs/SRS.md#nfr-01--keep-keys-and-local-data-safe) | Keep keys and local data safe | — |  | `feat/lane-c-config-playlist-core`, `feat/lane-c-auth-service` | [config](../tests/config/load.test.ts), [redact](../tests/config/redact.test.ts), [paths](../tests/config/paths.test.ts), [proposal store](../tests/playlist/proposal-store.test.ts), [auth](../tests/auth/auth-service.test.ts), [security/isolation](../tests/security/security-and-isolation.test.ts) (partial) |  | [[oauth-pkce-loopback]], [[oauth-scopes-and-testing-mode]], [[mcp-server-config-and-secrets]], [[ci-secret-scanning]] |
| [NFR-02](srs/SRS.md#nfr-02--privacy) | Privacy | — |  | `feat/lane-c-config-playlist-core` | [proposal store](../tests/playlist/proposal-store.test.ts), [fixtures](../tests/fixtures.test.ts) (partial) |  | [[youtube-api-read-methods]], [[mcp-server-config-and-secrets]], [[youtube-developer-policies-data]] |
| [NFR-03](srs/SRS.md#nfr-03--treat-video-details-as-data) | Treat video details as data | — |  | `feat/lane-c-config-playlist-core` | [rules](../tests/playlist/rules.test.ts), [proposal store](../tests/playlist/proposal-store.test.ts), [security/isolation](../tests/security/security-and-isolation.test.ts) (partial) |  | [[prompt-injection-tool-output]], [[mcp-elicitation-form-mode]] |
| [NFR-04](srs/SRS.md#nfr-04--limit-requests) | Limit requests | — |  |  | `tests/lane-b/lane-b.test.ts` (offline component tests; integration pending) |  | [[youtube-api-read-methods]], [[youtube-quota-costs]], [[youtube-ids-and-errors]] |
| [NFR-05](srs/SRS.md#nfr-05--easy-testing) | Easy testing | — |  |  | `tests/lane-b/lane-b.test.ts`, [fixtures](../tests/fixtures.test.ts), [integration](../tests/integration/discovery-to-playlist.test.ts) (partial) |  | [[youtube-api-read-methods]], [[testing-mcp-servers]] |
| [NFR-06](srs/SRS.md#nfr-06--reliability) | Reliability | — |  |  | `tests/lane-b/lane-b.test.ts` (offline component tests; integration pending) |  | [[youtube-ids-and-errors]] |
| [SK-01](srs/SRS.md#6-project-skills-and-engineering-deliverables) | local-check skill | §3 (local-check) |  | `skill/local-check` |  | local-check | [[testing-mcp-servers]], [[sdlc-course-requirements]] |
| [SK-02](srs/SRS.md#6-project-skills-and-engineering-deliverables) | video-to-playlist skill | §3 (video-to-playlist) | |  | | video-to-playlist |  |
| [SK-03](srs/SRS.md#6-project-skills-and-engineering-deliverables) | brain-ingest / brain-refine / brain-query skills | SDLC §1 | | `chore/stage1-setup` | | brain-ingest ✅, brain-refine, brain-query | [[second-brain-method]] |
| [PR-01](srs/SRS.md#6-project-skills-and-engineering-deliverables) | PARA Second Brain, index, log, ≥10 notes | SB-1, SB-2, SB-6 | | `chore/stage1-setup` | | brain-ingest | [[second-brain-method]], [[stage-1-requirements]] |
| [PR-02](srs/SRS.md#6-project-skills-and-engineering-deliverables) | Instructions, plan, guides, diagrams, ADRs, traceability | SE-2…SE-7, SB-3, SB-4 | | `chore/stage1-setup` | |  | [[sdlc-course-requirements]] |
| [PR-03](srs/SRS.md#6-project-skills-and-engineering-deliverables) | Commits, branches, issues, reviewed PRs, changelog, tag | SDLC §4, §6 | | `chore/stage1-setup` | |  | [[sdlc-course-requirements]] |
| [PR-04](srs/SRS.md#6-project-skills-and-engineering-deliverables) | PR checks + separate live-API checks | SDLC §4 CI, TQ-5 | | `chore/stage1-setup`, `stage3/test-prep` | [markdown validator](../tests/scripts/markdown.test.ts) |  | [[sdlc-course-requirements]], [[youtube-quota-costs]] |
| [PR-05](srs/SRS.md#6-project-skills-and-engineering-deliverables) | Skill evals, bug log, stage demos, trace walk-through | TQ-7, TQ-8, SDLC §7 | |  | |  |  |

## ADRs

| ADR | Decision | Requirements | Brain notes |
| --- | --- | --- | --- |
| [0001](adr/0001-record-architecture-decisions.md) | Record architecture decisions | PR-02 (SE-3) | [[sdlc-course-requirements]], [[second-brain-method]] |
| [0002](adr/0002-oauth-flow-and-token-storage.md) | OAuth sign-in flow and token storage | FR-10, FR-13, NFR-01, NFR-02 | [[oauth-pkce-loopback]], [[oauth-scopes-and-testing-mode]] |
| [0003](adr/0003-config-and-secrets.md) | Configuration and secrets | NFR-01, NFR-02, FR-10, FR-13, FR-14 | [[mcp-server-config-and-secrets]], [[oauth-pkce-loopback]], [[oauth-scopes-and-testing-mode]] |
| [0004](adr/0004-playlist-proposals-and-confirmation.md) | Playlist proposals and confirmed creation | FR-06 to FR-14, NFR-01 to NFR-03, NFR-06 | [[mcp-elicitation-form-mode]], [[youtube-playlist-write-api]], [[oauth-scopes-and-testing-mode]] |
| [0005](adr/0005-playlist-rules-and-selection.md) | Playlist rules and video selection | FR-06, FR-07, FR-11, FR-13, NFR-03, NFR-04 | [[youtube-playlist-write-api]], [[mcp-elicitation-form-mode]] |
| [0006](adr/0006-test-strategy-and-fixtures.md) | Test strategy, dependency injection, and fixture policy | FR-08, FR-13, FR-14, NFR-01..03, NFR-05, NFR-06, TQ-1..05, TQ-8 | [[testing-mcp-servers]], [[prompt-injection-tool-output]], [[youtube-developer-policies-data]] |
| [0007](adr/0007-live-api-ci-budget.md) | Live-API CI separation, secret boundaries, and quota budget | PR-04, TQ-5, TQ-6, FR-11, FR-12, NFR-01, NFR-02 | [[ci-secret-scanning]], [[youtube-developer-policies-data]], [[sdlc-course-requirements]] |
| [0008](adr/0008-mcp-sdk-transport-and-error-model.md) | MCP SDK, stdio transport, and server error model | FR-13, FR-14, NFR-01, NFR-02, NFR-03, NFR-05, NFR-06 | [[mcp-typescript-sdk-stdio]], [[mcp-architecture]] |
| [0009](adr/0009-mcp-tool-schemas-registry-annotations-and-resources.md) | MCP tool schemas, registry, annotations, and resources | §3.1–§3.5, FR-01 to FR-08, FR-10, FR-13, FR-14, NFR-03, NFR-05 | [[mcp-tool-annotations]], [[mcp-architecture]], [[mcp-elicitation-form-mode]] |
| [0010](adr/0010-provider-interface.md) | Provider interface and fixture boundary | FR-01, FR-02, FR-03, FR-10, FR-13, FR-14, NFR-05 | [[youtube-api-read-methods]] |
| [0011](adr/0011-similarity-method.md) | Metadata similarity method | FR-02, FR-03, FR-04, NFR-03, NFR-04 | [[similarity-tfidf-cosine]] |
| [0012](adr/0012-quota-tracker.md) | Quota tracker and workflow budget | FR-11, FR-13, PR-04, NFR-04 | [[youtube-quota-costs]] |
| [0013](adr/0013-caching.md) | Public metadata caching and retention | FR-12, NFR-01, NFR-02, NFR-03, FR-09 | [[youtube-api-read-methods]] |

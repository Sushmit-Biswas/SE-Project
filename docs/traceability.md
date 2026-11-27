# Traceability matrix

Maps every SRS requirement to its issue, pull request, tests, skill and brain notes (SE-5, PR-02). **Update this table in every PR that implements, tests or documents a requirement.** Brain notes may be written as wikilink names; they live in [`brain/`](../brain/index.md).

Legend: *Brief* = the project-statement or SDLC requirement it comes from (see [SRS §8](srs/SRS.md#8-requirement-links)). ✅ = done.

| Req | Title | Brief | Issue | PR | Tests | Skill | Brain notes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| [FR-01](srs/SRS.md#fr-01--video-summary) | Video summary | — | | | | video-to-playlist | [[youtube-api-read-methods]], [[youtube-ids-and-errors]] |
| [FR-02](srs/SRS.md#fr-02--similar-videos) | Similar videos | FR-1 | | | | video-to-playlist | [[youtube-api-read-methods]], [[similarity-tfidf-cosine]] |
| [FR-03](srs/SRS.md#fr-03--similar-channels) | Similar channels | FR-2 | | | |  | [[youtube-api-read-methods]], [[similarity-tfidf-cosine]], [[youtube-ids-and-errors]] |
| [FR-04](srs/SRS.md#fr-04--recommendations) | Recommendations | FR-3 | | | |  | [[similarity-tfidf-cosine]] |
| [FR-05](srs/SRS.md#fr-05--engagement-analysis) | Engagement analysis | FR-4 | | | |  | |
| [FR-06](srs/SRS.md#fr-06--proposal) | Proposal | FR-5 | | | | video-to-playlist | |
| [FR-07](srs/SRS.md#fr-07--playlist-rules) | Playlist rules | FR-5 | | | | video-to-playlist | |
| [FR-08](srs/SRS.md#fr-08--confirm-before-creating) | Confirm before creating | FR-5 | | | | video-to-playlist | |
| [FR-09](srs/SRS.md#fr-09--check-before-creating) | Check before creating | FR-5 | | | | video-to-playlist | |
| [FR-10](srs/SRS.md#fr-10--sign-in) | Sign-in | FR-3, FR-4 | | | |  | [[oauth-pkce-loopback]], [[oauth-scopes-and-testing-mode]] |
| [FR-11](srs/SRS.md#fr-11--quota) | Quota | — | | | |  | [[youtube-quota-costs]] |
| [FR-12](srs/SRS.md#fr-12--data-use) | Data use | — | | | |  | [[youtube-api-read-methods]] |
| [FR-13](srs/SRS.md#fr-13--errors) | Errors | — | | | |  | [[youtube-ids-and-errors]] |
| [FR-14](srs/SRS.md#fr-14--mcp-and-test-mode) | MCP and test mode | — | | | | local-check | |
| [NFR-01](srs/SRS.md#nfr-01--keep-keys-and-local-data-safe) | Keep keys and local data safe | — | | | |  | [[oauth-pkce-loopback]], [[oauth-scopes-and-testing-mode]] |
| [NFR-02](srs/SRS.md#nfr-02--privacy) | Privacy | — | | | |  | [[youtube-api-read-methods]] |
| [NFR-03](srs/SRS.md#nfr-03--treat-video-details-as-data) | Treat video details as data | — | | | |  | |
| [NFR-04](srs/SRS.md#nfr-04--limit-requests) | Limit requests | — | | | |  | [[youtube-api-read-methods]], [[youtube-quota-costs]], [[youtube-ids-and-errors]] |
| [NFR-05](srs/SRS.md#nfr-05--easy-testing) | Easy testing | — | | | |  | [[youtube-api-read-methods]] |
| [NFR-06](srs/SRS.md#nfr-06--reliability) | Reliability | — | | | |  | [[youtube-ids-and-errors]] |
| [SK-01](srs/SRS.md#6-project-skills-and-engineering-deliverables) | local-check skill | §3 (local-check) | |  | | local-check |  |
| [SK-02](srs/SRS.md#6-project-skills-and-engineering-deliverables) | video-to-playlist skill | §3 (video-to-playlist) | |  | | video-to-playlist |  |
| [SK-03](srs/SRS.md#6-project-skills-and-engineering-deliverables) | brain-ingest / brain-refine / brain-query skills | SDLC §1 | | `chore/stage1-setup` | | brain-ingest ✅, brain-refine, brain-query | [[second-brain-method]] |
| [PR-01](srs/SRS.md#6-project-skills-and-engineering-deliverables) | PARA Second Brain, index, log, ≥10 notes | SB-1, SB-2, SB-6 | | `chore/stage1-setup` | | brain-ingest | [[second-brain-method]], [[stage-1-requirements]] |
| [PR-02](srs/SRS.md#6-project-skills-and-engineering-deliverables) | Instructions, plan, guides, diagrams, ADRs, traceability | SE-2…SE-7, SB-3, SB-4 | | `chore/stage1-setup` | |  | [[sdlc-course-requirements]] |
| [PR-03](srs/SRS.md#6-project-skills-and-engineering-deliverables) | Commits, branches, issues, reviewed PRs, changelog, tag | SDLC §4, §6 | | `chore/stage1-setup` | |  | [[sdlc-course-requirements]] |
| [PR-04](srs/SRS.md#6-project-skills-and-engineering-deliverables) | PR checks + separate live-API checks | SDLC §4 CI, TQ-5 | | `chore/stage1-setup` | |  | [[sdlc-course-requirements]], [[youtube-quota-costs]] |
| [PR-05](srs/SRS.md#6-project-skills-and-engineering-deliverables) | Skill evals, bug log, stage demos, trace walk-through | TQ-7, TQ-8, SDLC §7 | |  | |  |  |

## ADRs

| ADR | Decision | Requirements | Brain notes |
| --- | --- | --- | --- |
| [0001](adr/0001-record-architecture-decisions.md) | Record architecture decisions | PR-02 (SE-3) | [[sdlc-course-requirements]], [[second-brain-method]] |
| [0002](adr/0002-oauth-flow-and-token-storage.md) | OAuth sign-in flow and token storage | FR-10, FR-13, NFR-01, NFR-02 | [[oauth-pkce-loopback]], [[oauth-scopes-and-testing-mode]] |
| [0101](adr/0101-provider-interface.md) | Provider interface and fixture boundary (proposed) | FR-01, FR-02, FR-03, FR-10, FR-13, FR-14, NFR-05 | [[youtube-api-read-methods]] |
| [0102](adr/0102-similarity-method.md) | Metadata similarity method (proposed) | FR-02, FR-03, FR-04, NFR-03, NFR-04 | [[similarity-tfidf-cosine]] |
| [0103](adr/0103-quota-tracker.md) | Quota tracker and workflow budget (proposed) | FR-11, FR-13, PR-04, NFR-04 | [[youtube-quota-costs]] |
| [0104](adr/0104-caching.md) | Public metadata caching and retention (proposed) | FR-12, NFR-01, NFR-02, NFR-03, FR-09 | [[youtube-api-read-methods]] |

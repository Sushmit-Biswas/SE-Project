# Testing Plan, Test Cases, and Execution Results

Verification plan and observed test results covering unit, integration, end-to-end MCP, negative, security, skill evaluation, and live-API smoke verification (`TQ-1`–`TQ-8`, `PR-04`, [ADR-0006](adr/0006-test-strategy-and-fixtures.md), [ADR-0007](adr/0007-live-api-ci-budget.md)).

## 1. Test Policy

- **Zero live API calls in PR CI (`PR-04`, `TQ-5`):** Every test under `tests/` runs against `FixtureProvider`, in-memory doubles, or local temp directories.
- **Secret-free fixtures (`NFR-01`, `NFR-02`):** `tests/fixtures/` contains synthetic/adversarial data only; CI runs `gitleaks` on every push and PR.
- **Single local & CI gate:** `npm run check` executes `build` (`tsc`), `lint` (`eslint`), `format:check` (`prettier`), `vitest run`, `validate:skills`, and `validate:brain`.

## 2. Test Suite Inventory (`tests/`, 33 `.test.ts` suites)

| Area | Files | Requirements Covered | Key Cases |
| --- | --- | --- | --- |
| **Lane A Server & E2E** | `server/core.test.ts`, `server/registry.test.ts`, `server/registry-mapping.test.ts`, `server/resources.test.ts`, `server/production.test.ts`, `server/mcp-e2e.test.ts`, `smoke.test.ts` | `FR-01`–`FR-09`, `FR-11`, `FR-13`, `FR-14`, `TQ-3` | Stdio isolation, 7-tool schema & annotation hints, domain error mapping, `youtube://quota/status` & `youtube://videos/{id}`, full `InMemoryTransport` MCP client-server flows including elicitation refusal vs confirmation, `--test-mode` isolation |
| **Account Analytics** | `account/recommendations.test.ts`, `account/engagement.test.ts` | `FR-04`, `FR-05`, `NFR-03`, `NFR-04` | Bounded reads (200/source, ≤4 playlists, ≤50 scored), `seenTokens` page-loop guard, `publishedAt` grouping, watch-history disclaimer, sanitized untrusted titles |
| **Lane B Discovery & Quota** | `lane-b/lane-b.test.ts`, `lane-b/final-verification.test.ts`, `integration/discovery-to-playlist.test.ts` | `FR-01`–`FR-03`, `FR-09`, `FR-11`–`FR-13`, `NFR-04`–`NFR-06`, `TQ-6`, `TQ-8` | URL/handle/ID parsing, TF-IDF cosine ranking, two-search limit & `ownName` channel retry (`#34`), Pacific midnight quota rollover, unused hold release, 15-min TTL cache |
| **Lane C Config & Auth** | `config/load.test.ts`, `config/paths.test.ts`, `config/redact.test.ts`, `auth/pkce.test.ts`, `auth/endpoints.test.ts`, `auth/loopback.test.ts`, `auth/token-store.test.ts`, `auth/auth-service.test.ts`, `auth/cli.test.ts` | `FR-10`, `FR-13`, `FR-14`, `NFR-01` | Env-over-file precedence, strict log redaction, PKCE S256 verifier, loopback Host-header validation, second-login token retention (`#29`), POSIX file mode checks |
| **Lane C Playlist Workflow** | `playlist/rules.test.ts`, `playlist/confirmer.test.ts`, `playlist/proposal-store.test.ts`, `playlist/proposal-store-rename.test.ts`, `playlist/proposal-service.test.ts`, `playlist/create-workflow.test.ts`, `playlist/create-workflow-live.test.ts` | `FR-06`–`FR-09`, `FR-11`, `NFR-02`, `NFR-03`, `TQ-4`, `TQ-8` | Hard rules (`too_short` 120s lowered to target, `too_long`, `language_mismatch`, unknown-language note), greedy selection, atomic lock-file claim (`#20`), partial-failure accounting |
| **Security & Fixtures** | `fixtures.test.ts`, `security/security-and-isolation.test.ts`, `scripts/markdown.test.ts` | `NFR-01`–`NFR-03`, `NFR-05`, `PR-04` | Secret-pattern scan on fixtures, prompt-injection payloads treated as inert text, control/direction character stripping, markdown/brain validator unit tests |
| **Skill Evaluations (`TQ-7`)** | `skills/skill-evals.test.ts`, `skills/brain-skills.test.ts` | `SK-02`, `SK-03`, `PR-05` | Structural contracts, non-hallucination guardrails, end-to-end offline simulation for `video-to-playlist`, retrieval precision & link integrity for `brain-query` / `brain-refine` |

## 3. Execution Results

### Automated Offline CI (`npm run check`, `ubuntu-latest` CI & Windows local, Node 22)
- Verified via `npm run check`: `tsc` build, ESLint, Prettier, `validate:skills` (5 skills OK), `validate:brain` (61 files OK: 48 notes under `brain/` + 13 ADRs in `docs/adr/`), and `gitleaks` all pass.
- Latest Vitest suite execution across all **33 test files** (**442 tests** total):
  - **Ubuntu CI (`ubuntu-latest`, Node 22):** `33 test files passed | 442 passed (442)`.
  - **Windows local (Node 22):** `33 test files passed | 435 passed | 7 POSIX-only skipped (442)`. Under heavy parallel worker contention on Windows, `tests/smoke.test.ts` once hit Vitest's 5000 ms cold-import timeout and passed (3.69 s) on re-run.

### Live YouTube & MCP Client Verification (Manual, Outside PR CI)
- **Live stdio client tests (Windows, Node 22):** Verified all 7 tools and 2 resources (`youtube://quota/status`, `youtube://videos/{id}`), `AuthService` read+write PKCE sign-in, Windows ACL checks (`scripts/lane-b-final-check.mjs --acl-only`), MCP Elicitation decline (no mutation) vs accept (real private playlist created), invalid ID / `?t=` / `/shorts/` parameter errors (`FR-13`), multi-channel/video discovery, and English + post-PR #39 Hindi `propose_playlist` runs (`2026-12-04`) with updated quota tracking.
- **Interactive client check (GitHub Copilot in VS Code 1.143.0, Linux):** Full walkthrough recorded in [docs/client-test-copilot-vscode.md](client-test-copilot-vscode.md). Found defects `#34` (fixed in PR #35) and `#37` (addressed in PR #38 and PR #39).

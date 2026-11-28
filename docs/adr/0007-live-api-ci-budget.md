# ADR-0007: Live-API CI separation, secret boundaries, and quota budget

- **Date:** 2026-11-27
- **Requirements:** PR-04, TQ-5, TQ-6, FR-11, FR-12, NFR-01, NFR-02
- **Issue / PR:** [#13](https://github.com/Sushmit-Biswas/SE-Project/pull/13) (`docs/adr-live-api-ci-budget`)
- **Related ADRs:** [ADR-0002](0002-oauth-flow-and-token-storage.md) (7-day Testing-mode tokens), [ADR-0003](0003-config-and-secrets.md) (API key configuration), [ADR-0012](0012-quota-tracker.md) (quota tracker and configurable CI caps), ADR-0006 (test strategy and fixture policy)

## Context

Course rule `PR-04` and testing rule `TQ-5` require every pull request to run fast, offline checks with mocks and fixtures while isolating live YouTube Data API v3 verification into a separate scheduled or manually triggered workflow with a strict quota budget (**500 general units** and **5 `search.list` calls** per run).

Running live API calls inside `pull_request` CI would break fork PRs (where GitHub withholds repository secrets), risk exhausting the team's daily 100-`search.list` / 10,000-unit Google Cloud quota on active PR days, and expose secrets if misconfigured. Additionally, Google OAuth refresh tokens in Testing mode expire after 7 days (`ADR-0002`), and `NFR-02` prohibits persisting real user account data in CI environments or logs.

## Decision

1. **Strictly separate PR CI from live-API CI.**
   - **Pull-request workflow ([`.github/workflows/ci.yml`](../../.github/workflows/ci.yml)):** Runs on `pull_request` and `push` to `main` only. Executes `npm run check` (`build`, `lint`, `format:check`, fixture-only `vitest run`, `validate:skills`, `validate:brain`) and `gitleaks` (`fetch-depth: 0`). It must never receive YouTube API keys or OAuth secrets and must never contact `googleapis.com`.
   - **Live-API workflow (`.github/workflows/live-api.yml`, added in Stage 3):** Uses a weekly `schedule` cron (Sunday `0 4 * * 0` UTC, conserving the 100/day `search.list` quota shared with manual testing) and `workflow_dispatch` triggers only, never `pull_request`.

2. **Public read-only scope and hard quota budget (`PR-04`, `FR-11`, `TQ-6`).**
   - `live-api.yml` reads `secrets.YOUTUBE_API_KEY` from GitHub Repository Secrets and tests public read-only tools (`summarise_video`, `find_similar_videos`, `find_similar_channels`) plus quota/API error handling.
   - Each run configures the test harness with a hard budget cap of **500 general quota units** and **5 `search.list` calls** (two separate counters checked before each API call per `FR-11` and `TQ-6`).
   - If a test step would exceed either limit, the quota pre-check must abort the call cleanly rather than consuming shared project quota. Failed API responses still increment the corresponding budget counter.

3. **Zero OAuth account tokens in CI (`NFR-01`, `NFR-02`).**
   - Personal OAuth refresh tokens and client secrets for account reads or playlist writes (`FR-04`, `FR-05`, `FR-09`) are never stored in GitHub Actions Secrets.
   - Account tools are verified offline on every PR via mock providers (ADR-0006) and checked manually on a developer machine shortly before demos (`PR-04`, `ADR-0002`).

4. **Least-privilege `GITHUB_TOKEN` and log hygiene.**
   - [`.github/workflows/ci.yml`](../../.github/workflows/ci.yml) uses a workflow-level `permissions:` block (`contents: read` and `pull-requests: read` for all jobs, including `gitleaks`). The new `live-api.yml` workflow declares minimal `contents: read` permissions only (since declaring `permissions` clears unlisted scopes).
   - Live-API CI logs may record pass/fail status, tool names, and quota unit counts, but must never print `YOUTUBE_API_KEY`, raw HTTP auth headers, or any user account data (`NFR-01`, `NFR-02`), and must never commit fetched metadata into the repo (`FR-12`).

## Options considered

| Option | Pros | Cons |
| --- | --- | --- |
| **Separate `live-api.yml` on `schedule`/`workflow_dispatch`, public read-only capped at 500 units / 5 searches (chosen)** | Protects PR CI speed and fork PRs; preserves daily search quota; keeps personal OAuth tokens out of GitHub Secrets. | Account-scoped live checks (`FR-04`, `FR-05`, `FR-09`) run manually before demos rather than nightly. |
| Run live YouTube tests on every `pull_request` | Immediate live feedback per PR. | Violates `PR-04` / `TQ-5`; breaks on forks; burns 100-search daily cap quickly. |
| Store a Google OAuth refresh token in GitHub Secrets for nightly account tests | Automates live `FR-04`/`FR-05`/`FR-09` runs. | Testing-mode tokens expire every 7 days causing guaranteed CI breakage; increases personal account data exposure (`NFR-02`). |

## Consequences

- **Lane A (Sushmit)** will implement `.github/workflows/live-api.yml` and the capped live smoke suite in Stage 3 once `YouTubeProvider` and `QuotaTracker` (Lane B) are in place.
- **Lane B (Sasipreetam)** must make `QuotaTracker` configurable with custom daily/run caps (so Stage 3 live-API tests can pass 500 general units and 5 search calls instead of the 10,000 / 100 production defaults).
- The team creates one dedicated `YOUTUBE_API_KEY` repository secret—separate from developers' personal keys—restricted to the YouTube Data API v3 in Google Cloud Console (see [`docs/credentials-guide.md`](../credentials-guide.md)); GitHub-hosted runners have no fixed IP, so IP restriction is not an option.

## Brain notes cited (SB-3, at least one required)

- [GitHub Actions CI, gitleaks secret scanning, and budget-capped live-API workflows](../../brain/inbox/ci-secret-scanning.md)
- [YouTube API Services developer policies on caching, retention, and user data](../../brain/inbox/youtube-developer-policies-data.md)
- [SDLC course requirements (distilled)](../../brain/areas/sdlc-course-requirements.md)

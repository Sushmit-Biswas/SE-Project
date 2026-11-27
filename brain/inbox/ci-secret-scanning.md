---
title: GitHub Actions CI, gitleaks secret scanning, and budget-capped live-API workflows
type: research
author: Sushmit Biswas
created: 2026-11-26
tags: [research, ci, github-actions, gitleaks, security, quota]
status: inbox
sources:
  - url: https://docs.github.com/en/actions/using-jobs/assigning-permissions-to-jobs
    accessed: 2026-11-26
    section: "Defining access for the GITHUB_TOKEN scopes"
  - url: https://github.com/gitleaks/gitleaks-action
    accessed: 2026-11-26
    section: "Workflow triggers, fetch-depth, and permissions"
requirements: [PR-04, NFR-01, FR-11]
---

# GitHub Actions CI, gitleaks secret scanning, and budget-capped live-API workflows

## Summary

Course rule `PR-04` and testing rule `TQ-5` split CI into two distinct pipelines: every pull request must run fast, offline checks (build, lint, format, fixture-only tests, `gitleaks` secret scan, skill validation, and Second Brain validation), while live YouTube API tests must run separately on a `schedule` or `workflow_dispatch` trigger under a strict quota budget (**500 general units** and **5 `search.list` calls** per run). GitHub Actions requires careful `GITHUB_TOKEN` scoping—for example, `gitleaks` needs `pull-requests: read` in addition to `contents: read` when scanning PR commits, and declaring any `permissions` key drops all unlisted scopes to `none`.

## Key points

**Least-privilege `GITHUB_TOKEN` permissions (`PR-04`)**

- Whenever a workflow or job declares a `permissions` block, **all unlisted scopes default to `none`**.
- Our existing [`.github/workflows/ci.yml`](../../.github/workflows/ci.yml) sets `contents: read` globally and already ran into a 403 error on `pull_request` events because `gitleaks/gitleaks-action@v2` queries the PR commits API; Het fixed this in PR #1 by adding `pull-requests: read` on the `secret-scan` job.
- `gitleaks` requires `actions/checkout@v4` with `fetch-depth: 0` so it scans full Git commit history rather than only the shallow tip commit.
- Note: PRs opened from public forks automatically downgrade `GITHUB_TOKEN` to read-only and withhold repository secrets—never configure PR CI to rely on a YouTube API key secret (`TQ-5`).

**Separating PR checks from live-API checks (`TQ-5`, `PR-04`)**

- **PR workflow (`ci.yml`)**: Runs on `pull_request` and `push` to `main`. Zero secrets, zero live YouTube calls; executes `npm run check` (`build`, `lint`, `format:check`, `vitest run`, `validate:skills`, `validate:brain`) plus `gitleaks`.
- **Live-API workflow (separate file, e.g., `live-api.yml`)**: Uses `schedule` (cron) and `workflow_dispatch` (manual trigger) only—never `pull_request`. Reads a dedicated CI YouTube API key from GitHub Repository Secrets (`secrets.YOUTUBE_API_KEY`) for **public read-only** smoke checks only.
- **Hard quota ceiling per live-API run (`PR-04`)**: Configure the test runner's local quota budget cap (e.g., via env flags `--max-general-units=500 --max-search-calls=5` or workflow-enforced budget config) so the suite refuses API calls if it would exceed **500 general units** or **5 `search.list` calls**.
- **Account / OAuth checks**: Run manually before demos rather than storing long-lived personal OAuth refresh tokens in GitHub Secrets—both because Google Testing-mode tokens expire every 7 days and because storing real account tokens in CI creates unnecessary privacy/security exposure ([NFR-01](../../docs/srs/SRS.md#nfr-01--keep-keys-and-local-data-safe), [NFR-02](../../docs/srs/SRS.md#nfr-02--privacy)).

## Relevance to the project

- **[PR-04](../../docs/srs/SRS.md#6-project-skills-and-engineering-deliverables) & Stage 2 Live-API CI Budget ADR**: Gives the exact workflow separation, permission model (`contents: read` only on `checks`, `contents: read` + `pull-requests: read` on `secret-scan`), and secret boundary needed for Sushmit's Stage-2 ADR and Stage-3 `live-api.yml` workflow.
- **[FR-11](../../docs/srs/SRS.md#fr-11--quota) & `TQ-6`**: Enforces the same quota-precheck mechanism inside scheduled live tests that protects users locally, proving quota pre-checks fail cleanly before spending over budget.
- **[NFR-01](../../docs/srs/SRS.md#nfr-01--keep-keys-and-local-data-safe)**: Confirms `fetch-depth: 0` `gitleaks` scanning catches accidental `.env` or API-key commits in branch history before merge, though any leaked secret still requires immediate key rotation (`CONTRIBUTING.md`).

## Open questions / to verify

- Verify the exact unit cost of `search.list` vs. `videos.list`/`channels.list` with Sasipreetam's `youtube-quota-costs` note (Stage 1) so the 500-unit / 5-search live-API smoke suite exercises `summarise_video`, `find_similar_videos`, and `find_similar_channels` comfortably within budget.
- Check whether `gitleaks/gitleaks-action@v2` requires a `GITLEAKS_LICENSE` for organization repos vs. personal user repos like `Sushmit-Biswas/SE-Project` (personal repos normally work without one—already ran on PR #1, verify Actions tab status).

## Related

- [[stage-1-requirements]]
- [[second-brain-method]]
- [[sdlc-course-requirements]]
- [[testing-mcp-servers]]
- [[oauth-scopes-and-testing-mode]]

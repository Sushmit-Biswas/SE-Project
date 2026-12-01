# Contributing

How the team works on this repository. These rules put SDLC §4 and SRS PR-03 into practice. AI agents should also read [AGENTS.md](AGENTS.md).

## Branching strategy

- `main` is always releasable. Nobody pushes to it directly. Every change, including docs, skills and brain notes, arrives through a pull request.
- **No stage or long-lived integration branches.** Stages (1 to 4) are tracked with milestones, labels and tags, not branches. Always branch from `main` and open the PR directly against `main`.
- Make short-lived branches from `main` and name them `<type>/<short-description>`. Add the issue number where there is one:

| Prefix    | Use for                                           | Example                          |
| --------- | ------------------------------------------------- | -------------------------------- |
| `feat/`   | new product functionality                         | `feat/12-similar-videos-ranking` |
| `fix/`    | defect fixes (each with a regression test, TQ-8)  | `fix/31-duration-parse-hours`    |
| `docs/`   | SRS, ADRs, guides, diagrams, traceability         | `docs/adr-provider-interface`    |
| `brain/`  | Second Brain notes and refactoring                | `brain/oauth-pkce-research`      |
| `skill/`  | Agent Skills under `skills/`                      | `skill/brain-query`              |
| `test/`   | tests only                                        | `test/quota-negative-cases`      |
| `chore/`  | tooling, CI, dependencies, repo setup             | `chore/update-ci-config`         |

- Rebase on or merge `main` before asking for review. Squash or merge commits as long as each one stays meaningful.
- Release tags use `vMAJOR.MINOR.PATCH`, with a matching `CHANGELOG.md` entry. Stage submissions are tagged as well (for example `stage-1`).

## Commits

Use [Conventional Commits](https://www.conventionalcommits.org/):

```
<type>(<scope>): <summary in imperative mood>

<optional body: what and why; reference requirement IDs and issues>

Refs: #12, FR-02
```

Types: `feat`, `fix`, `docs`, `test`, `refactor`, `chore`, `ci`, `brain`, `skill`.

- Keep commits small and focused. Every member must have visible, incremental commits (SB-6, PR-03).
- Do not add a `Co-Authored-By:` trailer or a "generated with" footer for an AI assistant, in commits or in pull requests. The commit author is the team member who reviewed the change and answers for it (SB-6). Disclose AI assistance in the PR template's AI-assistance section and in an `ai-session` note instead (SDLC §6, AGENTS.md rule 8).

## Issues

- **Open an issue only for a problem found after the code exists.** Do not open issues for planned work. Planned work is tracked in [the development plan](docs/development-plan.md) and the [traceability matrix](docs/traceability.md).
- Use the defect template. Link the issue in the fix PR, and add a regression test (TQ-8).
- Label issues with the stage (`stage-1` … `stage-4`) and the requirement IDs they cover.

## Pull requests

- Fill in the PR template: linked issue (only if one exists), requirement IDs, tests, brain notes, and the AI-assistance disclosure.
- **At least one approving review from another team member** before merging. A human must review every AI-generated change (SDLC §6).
- CI must be green: build, lint, format, tests, secret scan, skill validation and brain validation.
- Update [docs/traceability.md](docs/traceability.md) when a PR implements or tests a requirement.
- Update `CHANGELOG.md` under **Unreleased** for user-visible changes.

## Second Brain contributions

- Use the `brain-ingest` skill ([skills/brain-ingest/SKILL.md](skills/brain-ingest/SKILL.md)) to add research. New notes land in `brain/inbox/`.
- Commit notes under your own git identity, on a `brain/` branch, through a PR (SB-5, SB-6).
- At the end of each stage, write a review note using `brain/_templates/review-note.md` (SB-2).

## Security

- Never commit `.env` files, API keys, OAuth client secrets, tokens or real account data. Fixtures must be synthetic or scrubbed.
- Never paste secrets into an AI tool.
- If a secret is committed by mistake, tell the team at once and rotate it. Removing it from history is not enough.

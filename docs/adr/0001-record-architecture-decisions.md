# ADR-0001: Record architecture decisions

- **Date:** 2026-11-22
- **Requirements:** PR-02 (SE-3)
- **Issue / PR:** `chore/stage1-setup`

## Context
The course requires significant design decisions to be recorded as Architecture Decision Records in `docs/adr/`, each citing at least one brain note (SE-3, SB-3). In Stage 4 we must trace one requirement from a brain note through an ADR to code and tests. We need a consistent, lightweight format that CI can check.

## Decision
- Record each significant decision as `docs/adr/NNNN-kebab-title.md`, numbered in sequence, starting from [the template](0000-template.md).
- Each ADR lists the requirement IDs it addresses, its issue/PR, the options considered, and its consequences.
- Each ADR **must** link at least one note under `brain/`. `npm run validate:brain` fails the build otherwise.
- An ADR states the plan: context, decision, options, consequences. It has no status, deciders or reviewer lines. Review happens in the pull request.
- ADRs are not edited after they are merged. To change a decision, write a new ADR with a `Supersedes: ADR-XXXX` header line. The old ADR is left as it is.
- An ADR is added in the same PR as the change it justifies (or before it), and is reviewed like code.
- Each ADR gets an entry in the [traceability matrix](../traceability.md).

## Options considered
| Option | Pros | Cons |
| --- | --- | --- |
| Lightweight Markdown ADRs in repo (chosen) | Versioned with code; reviewed in PRs; CI-checkable | Needs discipline to write them |
| Decisions only in brain notes | Already linked | Not the format the course asks for; mixes research with decisions |
| Wiki / external docs | Easy editing | Not reviewed in PRs; drifts from code |

## Consequences
- Decisions such as the provider interface (SE-6), OAuth token storage, the quota tracker and proposal persistence will each get an ADR in Stage 2.
- Reviewers can reject a design PR that has no ADR.

## Brain notes cited (SB-3)
- [SDLC course requirements](../../brain/areas/sdlc-course-requirements.md)
- [Second Brain method](../../brain/resources/second-brain-method.md)

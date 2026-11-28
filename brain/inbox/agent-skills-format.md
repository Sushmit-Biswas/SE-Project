---
title: Agent Skills format and progressive disclosure
type: research
author: Muawiyah Surve
created: 2026-11-28
tags: [research, agent-skills, documentation]
status: inbox
sources:
  - url: "https://agentskills.io/specification"
    accessed: 2026-11-28
requirements: [SK-03, PR-01, PR-02]
---

# Agent Skills format and progressive disclosure

## Summary
Agent Skills are portable directories of instructions that an AI agent can discover and load when a task matches their purpose. A skill minimally contains `SKILL.md` with YAML frontmatter including `name` and `description`, followed by workflow instructions. Optional scripts, references and assets can support the workflow. Progressive disclosure keeps the initial discovery metadata small and loads detailed instructions or supporting files only when needed; skills should be focused, understandable and auditable.

## Key points
- Each skill is a directory whose name matches its frontmatter `name`; names use lowercase letters, digits and hyphens.
- `SKILL.md` is the required entry point and includes YAML frontmatter followed by Markdown instructions.
- The description should say both what the skill does and when to use it so agents can select it appropriately.
- Optional `scripts/`, `references/` and `assets/` directories hold reusable support material.
- Progressive disclosure: metadata for discovery; full instructions on activation; reference resources only when required.
- Skills should provide stepwise workflows, clear inputs/outputs, edge cases and safety constraints rather than vague advice.
- Skills are reusable instructions, not proof that the workflow is implemented or automatically executed.

## Relevance to the project
- [SK-03](../../docs/srs/SRS.md#6-project-skills-and-engineering-deliverables): the repository must include brain-ingest, brain-refine and brain-query skills.
- [PR-01](../../docs/srs/SRS.md#6-project-skills-and-engineering-deliverables): Second Brain notes are linked and organized.
- [PR-02](../../docs/srs/SRS.md#6-project-skills-and-engineering-deliverables): skills and ADRs are versioned and documented.
- Provides the format for Lane A's `brain-query` and `brain-refine` skills.

## Open questions / to verify
- Confirm which compatible agent tools the team uses to load/run skills during evaluations.
- Keep each skill focused; move lengthy reference content to linked files if it grows.
- Define test cases for skill outputs and validate metadata/links with repository scripts.

## Related
- [[second-brain-method]]
- [[mcp-architecture]]

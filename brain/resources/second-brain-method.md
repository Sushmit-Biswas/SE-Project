---
title: Second Brain method (PARA + agent skills)
type: resource
author: Het Chavadia
created: 2026-11-22
tags: [second-brain, para, obsidian, skills]
sources:
  - path: docs/course/SDLC_and_Workflow.pdf
    section: "§1 Second Brain Requirements, §9 Tools and References"
---

# Second Brain method (PARA + agent skills)

How this vault is organised and maintained. The basis for the `brain-*` skills. Distilled from [SDLC §1 and §9](../../docs/course/SDLC_and_Workflow.pdf).

## PARA: organise by actionability
| Folder | Holds | Moves when |
| --- | --- | --- |
| `inbox/` | Everything new and unsorted. `brain-ingest` writes here. | `brain-refine` files it |
| `projects/` | Work with a deadline (for example a stage deliverable) | The project ends → `archive/` |
| `areas/` | Ongoing responsibilities with no end date (course rules, AI-session log, security) | No longer relevant → `archive/` |
| `resources/` | Reference material and distilled research | Superseded → `archive/` |
| `archive/` | Inactive material, kept for history | — |

`index.md` is the entry point and must link to every top-level note. `log.md` gets one line per run of any brain skill (and per manual change).

## Three workflow skills
1. **brain-ingest** adds new material: it reads a source, distils it into a note from `_templates/research-note.md`, and puts it in `inbox/`. See `skills/brain-ingest/SKILL.md`.
2. **brain-refine** moves notes from `inbox/` into PARA folders, merges duplicates and fixes links. *(Stage 2)*
3. **brain-query** answers questions from the vault and drafts documents such as SRS sections and ADRs, citing notes. *(Stage 2)*

## Conventions that make it useful to an agent
- **Stable frontmatter schema** (`title`, `type`, `author`, `created`, `tags`), so tools can filter and validate notes. CI enforces it.
- **Wikilinks everywhere** (SB-1): note ↔ note, plus links to requirement IDs in the SRS, issues (`#n`) and PRs.
- **Distilled, not copied:** summarise in your own words, keep source URLs and access dates, and mark anything unverified.
- **Notes are cited:** ADRs and skills must link at least one distilled note (SB-3). This makes knowledge traceable to decisions.

## Tools
- [Obsidian](https://obsidian.md) as the editor: open `brain/` as a vault. Use the graph view to spot orphaned notes.
- Agent Skills format ([agentskills.io](https://agentskills.io)) for `SKILL.md` folders.

## Related
- [[sdlc-course-requirements]]
- [[index]]

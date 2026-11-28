---
name: brain-query
description: Answer questions about the project using its knowledge vault and repository sources, with evidence and clear uncertainty.
---

# Brain Query

## Purpose
Answer project-related questions using the team's knowledge vault and repository documentation rather than relying on unsupported assumptions.

## Instructions

1. Identify the question and the relevant project area.
2. Search the `brain/` directory for relevant notes.
3. Check the original source files when necessary, including:
   - SRS documentation
   - ADRs
   - Requirements
   - Project documentation
   - Relevant research notes
4. Distinguish confirmed project facts from assumptions and unresolved questions.
5. Provide references to the files used to support the answer.
6. If evidence is insufficient, explicitly state what is unknown rather than inventing an answer.

## Response Format

When appropriate, structure the response as:

- **Answer**
- **Evidence**
- **Relevant files**
- **Uncertainties**

## Rules

- Do not invent requirements or project decisions.
- Prefer authoritative project documentation over informal notes.
- Treat research notes as supporting information, not automatically as approved decisions.
- Preserve conflicts between sources and flag them for review.
- Keep answers concise unless the question requires detailed analysis.

## References

- [Project knowledge index](../../brain/index.md)
- [[stage-1-requirements]]
- [[sdlc-course-requirements]]

## Brain notes cited (SB-3)

- [SDLC course requirements](../../brain/areas/sdlc-course-requirements.md)
- [Stage 1 requirements](../../brain/projects/stage-1-requirements.md)
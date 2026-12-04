---
title: Second Brain index
type: index
author: Het Chavadia
created: 2026-11-22
tags: [index]
---

# Second Brain: YouTube Video Intelligence MCP Server

Entry point for the team's knowledge base. Open this folder (`brain/`) as an Obsidian vault. How the vault works: [[second-brain-method]]. Run history: [[log]].

## Projects (active, with deadlines)
- [[stage-1-requirements]]: Stage 1 deliverables and research-topic split
- [[2026-11-28-stage-1-review]]: Member 4 Stage 1 review and exit status
- [[stage-2-review]]: Stage 2 design, ADR, and skill exit review
- [[stage-3-review]]: Stage 3 implementation, testing, defect, and CI exit review
- [[stage-4-review]]: Stage 4 live verification, final release, and project exit review

## Areas (ongoing)
- [[sdlc-course-requirements]]: course process rules (SB, SE, TQ, AI policy, stages)
- AI sessions (`areas/ai-sessions/`)
  - [[2026-11-22-stage-1-repo-setup]]
  - [[2026-11-26-stage-2-config-and-playlist-design]]
  - [[2026-11-26-stage-1-sushmit]]
  - [[2026-11-27-lane-b-stage-1-2]]
  - [[2026-11-28-stage-2-sushmit]]
  - [[2026-11-28-lane-c-config-playlist-core]]
  - [[2026-11-28-demo-client-check]]
  - [[2026-11-28-lane-c-auth-core]]
  - [[2026-11-28-proposal-claim-fix]]
  - [[2026-11-28-lane-b-implementation]]
  - [[2026-11-28-lane-c-playlist-workflow]]
  - [[2026-11-28-stage1-stage2-lane-a]]
  - [[2026-11-28-lane-b-final-verification]]
  - [[2026-11-29-stage-3-analytics-skills-e2e]]
  - [[2026-11-29-lane-c-auth-cli]]
  - [[2026-11-29-login-revoke-fix]]
  - [[2026-11-29-playlist-rule-quality]]
  - [[2026-12-01-similar-channels-empty-result]]
  - [[2026-12-01-copilot-client-test]]
  - [[2026-12-01-search-relevance-language]]
  - [[2026-12-01-language-neutral-playlist-fallback]]
  - [[2026-11-29-stage-4-release]]
  - [[2026-12-02-final-report-and-docs]]

## Resources (reference)
- [[second-brain-method]]: PARA layout, brain skills, note conventions

## Inbox (unsorted; to be filed by brain-refine)
- [[mcp-architecture]]: MCP host/server roles, capabilities, tools/resources/prompts and transport
- [[mcp-typescript-sdk-stdio]]: official TypeScript SDK options and stdio protocol-stream rules
- [[mcp-tool-annotations]]: tool input/output schemas, annotations as hints, server-side enforcement
- [[agent-skills-format]]: Agent Skills format and progressive disclosure
- [[mcp-elicitation-form-mode]]: MCP Elicitation form mode, the two spec revisions, and client support (FR-08)
- [[oauth-pkce-loopback]]: Google OAuth for desktop apps, PKCE and the loopback listener (FR-10)
- [[oauth-scopes-and-testing-mode]]: YouTube scopes, no incremental consent for desktop apps, 7-day Testing-mode tokens (FR-10)
- [[youtube-playlist-write-api]]: playlist write calls, channel check, quota cost of one playlist (FR-08, FR-09, FR-11)
- [[mcp-server-config-and-secrets]]: how MCP clients pass env variables, where config files live, API key versus OAuth client (NFR-01)
- [[testing-mcp-servers]]: Vitest, InMemoryTransport, mock providers, stdio spies, and fixtures (FR-14, NFR-05)
- [[prompt-injection-tool-output]]: indirect prompt injection via YouTube metadata and confirmation-bypass defenses (NFR-03, FR-08)
- [[youtube-developer-policies-data]]: YouTube III.E.4 30-day caching limit and account data privacy mapping (FR-12, NFR-02)
- [[ci-secret-scanning]]: GitHub Actions permissions, gitleaks scanning, and budget-capped live-API CI (PR-04, NFR-01)
- [[youtube-api-read-methods]]: YouTube API read methods
- [[youtube-quota-costs]]: YouTube API quota costs and separate budgets
- [[similarity-tfidf-cosine]]: TF-IDF and cosine similarity for discovery
- [[youtube-ids-and-errors]]: YouTube input identifiers and API errors

## Archive
_Empty._

## Outside the vault
- [SRS v1.1](../docs/srs/SRS.md) · [ADRs](../docs/adr/) · [Traceability matrix](../docs/traceability.md) · [AGENTS.md](../AGENTS.md)
- Skills: [brain-ingest](../skills/brain-ingest/SKILL.md) · [local-check](../skills/local-check/SKILL.md) · [video-to-playlist](../skills/video-to-playlist/SKILL.md)

## Skills (Stage 2 drafts)
- [brain-query](../skills/brain-query/SKILL.md): answer project questions from repo sources with evidence
- [brain-refine](../skills/brain-refine/SKILL.md): organize and link the vault

---
title: Stage 1 — Requirements
type: project
author: Het Chavadia
created: 2026-11-22
tags: [stage-1, project, research-plan]
status: active
---

# Stage 1 — Requirements

Deliverables (from [[sdlc-course-requirements]] §Stage deliverables):

- [x] SRS with FR, NFR, SK: [SRS v1.1](../../docs/srs/SRS.md), submitted 12 Nov 2026
- [x] Brain vault (PARA, index, log): this vault
- [x] AGENTS.md: [AGENTS.md](../../AGENTS.md)
- [x] Repository and CI skeleton (`chore/stage1-setup` PR)
- [x] brain-ingest skill: [SKILL.md](../../skills/brain-ingest/SKILL.md)
- [x] **≥10 research notes present in the repository** (topic split below; Lane A work is submitted in live PR #14)
- [x] Stage 1 review documentation submitted in live PR #14: [[2026-11-28-stage-1-review]]

## Research topics: who ingests what

Each member uses **brain-ingest** for their own topics and commits under their own git identity (SB-6). Topics follow each member's lane in the [development plan](../../docs/development-plan.md) (PR #4 swapped the testing/security and MCP roles between Sushmit and Muawiyah, so SRS §1.5 no longer matches) and the open decisions in SRS §9. Notes land in `inbox/`. Name each note after its topic slug (for example `inbox/oauth-pkce-loopback.md`). Tick the box when the PR merges. Target: 16 notes (the minimum is 10).

### Sushmit Biswas: quality, testing, security
- [x] `testing-mcp-servers`: Testing MCP servers: Vitest, mock providers, recorded fixtures, in-process MCP client tests. Feeds TQ-1…TQ-3, TQ-5.
- [x] `prompt-injection-tool-output`: Prompt injection through untrusted tool output, and confirmation-bypass risks. Feeds NFR-03, security testing.
- [x] `youtube-developer-policies-data`: YouTube API Services developer policies: data retention, caching limits and user-data rules (*SRS §9 open decision*). Feeds FR-12, NFR-02.
- [x] `ci-secret-scanning`: GitHub Actions CI, gitleaks secret scanning, scheduled live-API workflows with a quota budget. Feeds PR-04, TQ-5.

### Sasipreetam Sajja: public API inputs, discovery, errors
- [x] `youtube-api-read-methods`: videos.list, search.list, channels.list, playlistItems.list: parts, fields, and paging limits. Feeds FR-01…FR-03.
- [x] `youtube-quota-costs`: Quota costs per method and the current search.list limits; verify against SRS §2.2 (*SRS §9 open decision, Member 2*). Feeds FR-11.
- [x] `similarity-tfidf-cosine`: TF-IDF, cosine similarity and simple weighted scoring for video/channel ranking. Feeds FR-02, FR-03, FR-04.
- [x] `youtube-ids-and-errors`: Formats of video/channel IDs, handles and URLs, plus the API error reasons (quotaExceeded, youtubeSignupRequired, videoNotFound, …). Feeds §3.2, FR-13, TQ-4.

### Het Chavadia: account access and playlist workflow
- [x] `oauth-pkce-loopback`: Google OAuth 2.0 for installed apps: PKCE and the loopback redirect listener. Feeds §3.3, FR-10.
- [x] `oauth-scopes-and-testing-mode`: youtube.readonly vs youtube.force-ssl, incremental authorisation, 7-day refresh-token expiry in Testing mode. Feeds FR-10.
- [x] `mcp-elicitation-form-mode`: MCP Elicitation (`elicitation/create`, form mode), and which clients support it (*SRS §9 open decision, Member 3*). Feeds FR-08.
- [x] `youtube-playlist-write-api`: playlists.insert and playlistItems.insert, the channel requirement (channels.list mine=true), partial failures. Feeds FR-08, FR-09.

### Muawiyah Surve: scope, MCP and integration
- [x] `mcp-architecture`: MCP architecture and primitives (tools, resources, prompts; client/server roles; capability negotiation). Feeds FR-14.
- [x] `mcp-typescript-sdk-stdio`: The MCP TypeScript SDK and the stdio transport (stdout = protocol only, logging to stderr). Feeds §3.1.
- [x] `mcp-tool-annotations`: Tool annotations (readOnlyHint, destructiveHint) and declaring input/output schemas. Feeds §3.1, FR-14.
- [x] `agent-skills-format`: Agent Skills format (agentskills.io): SKILL.md fields, folder layout, progressive disclosure. Feeds SK-01…SK-03.

## Related
- [[index]]
- [[2026-11-22-stage-1-repo-setup]]

> **Review caveat (2026-11-28):** The checked boxes reflect files submitted in live PR #14 and earlier member contributions. Final Stage 1 closure remains subject to contributor review, merge approval and team sign-off.

# System Architecture Overview

Cross-lane architecture for the **YouTube Video Intelligence MCP Server** (`SE-2`, `SE-6`). This page connects the lane-level design documents and records the enforced module boundaries across Lane A, Lane B, and Lane C.

## 1. Layered Component Diagram

```mermaid
flowchart TB
  Client["MCP Client (Copilot, Claude Code, Antigravity, Inspector)"]

  subgraph Entry["Process Entry & Stdio Boundary (Lane A)"]
    CLI["src/index.ts (parseCliArgs --test-mode, runCli)"]
    AuthCLI["src/auth/cli.ts (npm run auth -- login|status|logout)"]
    Core["src/server/server.ts (McpServer, ToolRegistry, ResourceRegistry)"]
    Prod["src/server/production.ts (createProductionRuntime)"]
  end

  subgraph Services["Domain Services (Transport-Agnostic)"]
    Disc["Lane B: DiscoveryService (FR-01..03)"]
    Acc["Lane A: RecommendationService & EngagementService (FR-04..05)"]
    Prop["Lane C: ProposalService & PlaylistRules (FR-06..07)"]
    Create["Lane C: CreatePlaylistWorkflow + ElicitationConfirmer (FR-08..09)"]
  end

  subgraph Infra["Ports, State & Security Boundaries"]
    Port["YouTubeProvider Port (src/lane-b/provider.ts)"]
    Live["LiveProvider + QuotaTracker + PublicCache (FR-11..12)"]
    Fix["FixtureProvider (--test-mode, FR-14)"]
    Auth["AuthService + PKCE + TokenStore (FR-10, NFR-01)"]
    Store["ConfigLoader + ProposalStore (atomic claim lock, ADR-0003/0004)"]
  end

  YT["Official YouTube Data API v3 & Google OAuth 2.0"]

  Client <-->|"JSON-RPC on stdin/stdout (logs -> stderr)"| Core
  CLI --> Prod --> Core
  Core --> Disc & Acc & Prop & Create
  Disc & Acc & Prop & Create --> Port
  Acc & Create --> Auth
  Prop & Create --> Store
  Port --> Live & Fix
  Live & Auth -->|"HTTPS (API key / OAuth Bearer)"| YT
```

## 2. Core Architectural Principles

1. **Provider Isolation (`SE-6`, `NFR-05`, ADR-0010):** Only `src/lane-b/` constructs HTTP calls to YouTube Data API v3. Every higher-level module (`server`, `account`, `playlist`) depends solely on `YouTubeProvider`, making offline deterministic testing (`FixtureProvider` and `--test-mode`) trivial.
2. **Stdio Protocol Purity (ADR-0008):** `stdout` carries MCP JSON-RPC frames exclusively; all operational logs go to `stderr` via a redacting logger (`src/config/redact.ts`) so secrets/tokens are never emitted.
3. **Human-in-the-Loop Write Safety (`FR-08`, `FR-09`, `NFR-03`, ADR-0004):** `propose_playlist` is read-only and saves a 30-minute expiring proposal JSON (`ProposalStore`) claimed atomically by exclusive lock-file creation (`#20`). `create_playlist` requires live **MCP Elicitation (form mode)** with an explicit checkbox confirmation; unconfirmed, declined, timed-out, or unsupported clients are safely rejected before any write API call runs. YouTube titles, descriptions, and tags are sanitized and treated strictly as data (`NFR-03`).
4. **Separated Two-Bucket Quota Accounting (`FR-11`, ADR-0012):** `QuotaTracker` tracks `search` (expensive 100-unit searches, capped per workflow and at 100/day) and `general` reads/writes (`videos.list`, `channels.list`, `playlists.insert`) using atomic reserve/commit/release holds keyed by `America/Los_Angeles` quota day.
5. **Typed Error Boundary (`FR-13`, ADR-0008, ADR-0009):** `ToolRegistry` validates inputs with Zod and maps domain failures (`AuthError`, `ConfigError`, `PlaylistError`, `ProviderFailure`) through `mapDomainError` to fixed user-safe messages without leaking raw stack traces or tokens.

## 3. Module Map & Linked Design Docs

| Lane | Modules (`src/`) | ADRs | Detailed Design & Diagrams |
| --- | --- | --- | --- |
| **Lane A** (Server, Analytics, Skills, CI) | `index.ts`, `server/`, `account/` | `0001`, `0006`–`0009` | [lane-a-components](lane-a-components.md), [lane-a-data-boundaries](lane-a-data-boundaries.md), [reference-machine](reference-machine.md) |
| **Lane B** (Provider, Discovery, Quota, Cache) | `lane-b/` | `0010`–`0013` | [lane-b-discovery](lane-b-discovery.md), [lane-b-implementation](lane-b-implementation.md), [lane-b-srs-section-9-verification](lane-b-srs-section-9-verification.md) |
| **Lane C** (Config, OAuth, Playlist Workflow) | `config/`, `auth/`, `playlist/` | `0002`–`0005` | [lane-c-components](lane-c-components.md), [config-resolution](config-resolution.md), [oauth-signin-sequence](oauth-signin-sequence.md), [confirmed-playlist-sequence](confirmed-playlist-sequence.md), [demo-client-check](demo-client-check.md) |

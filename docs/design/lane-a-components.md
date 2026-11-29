# Lane A — Server components and composition

Owner: Muawiyah Surve (Lane A lead). This design describes the Lane A MCP server boundary, composition lifecycle and request flow. It does not replace the Lane B provider/discovery design or the Lane C OAuth/playlist design.

Requirements: [SRS §3.1–§3.5](../srs/SRS.md#31-mcp-tools-and-resources), FR-13, FR-14, NFR-05, PR-02.

## 1. Purpose and scope

This document establishes the Lane A view of the server for the Stage 2 architecture required by SE-2 and [the development plan](../development-plan.md). Lane A owns the MCP-facing server composition: server startup, transport, tool and resource registration, MCP handlers, validation at the transport boundary, error/result mapping, test mode and stdio isolation.

The detailed decisions are already recorded in the Lane A and cross-lane ADRs:

- [ADR-0006](../adr/0006-test-strategy-and-fixtures.md) defines the server factory and test seams.
- [ADR-0008](../adr/0008-mcp-sdk-transport-and-error-model.md) defines the SDK/stdio choice and error model.
- [ADR-0009](../adr/0009-mcp-tool-schemas-registry-annotations-and-resources.md) defines the MCP tool registry and resources.
- Lane B owns the shared provider, discovery, quota and cache boundaries in [ADR-0010](../adr/0010-provider-interface.md), [ADR-0011](../adr/0011-similarity-method.md), [ADR-0012](../adr/0012-quota-tracker.md) and [ADR-0013](../adr/0013-caching.md).
- Lane C owns OAuth, proposals and confirmed playlist creation in [ADR-0002](../adr/0002-oauth-flow-and-token-storage.md), [ADR-0003](../adr/0003-config-and-secrets.md), [ADR-0004](../adr/0004-playlist-proposals-and-confirmation.md) and [ADR-0005](../adr/0005-playlist-rules-and-selection.md).

## 2. Overall system architecture

```mermaid
flowchart LR
  Client["MCP Host / Client"]

  subgraph LaneA["Lane A — server process"]
    Entry["Server entrypoint"]
    Server["Server composition\ncreateServer(deps)"]
    Registry["MCP tool registry"]
    Handlers["MCP tool handlers"]
    Mapping["Result and error mapping"]
  end

  subgraph LaneB["Lane B — provider and discovery"]
    Discovery["Discovery / similarity"]
    Provider["YouTubeProvider"]
    Quota["Quota tracker"]
    Cache["Public metadata cache"]
  end

  subgraph LaneC["Lane C — account and playlist"]
    Auth["OAuth / auth service"]
    Playlist["Proposal and playlist workflow"]
    Confirmer["Confirmer"]
  end

  YouTube["YouTube Data API v3"]
  Google["Google OAuth endpoints"]

  subgraph Local["Local app-data boundary"]
    Config[("config.json")]
    Token[("token.json")]
    QuotaFile[("quota.json")]
    Proposals[("proposal files")]
  end

  Client <-->|stdio| Entry
  Entry --> Server
  Server --> Registry
  Registry --> Handlers
  Handlers --> Mapping

  Handlers --> Discovery
  Handlers --> Auth
  Handlers --> Playlist

  Discovery --> Provider
  Provider --> Quota
  Provider --> Cache
  Provider --> YouTube

  Auth --> Google
  Auth --> Token
  Playlist --> Auth
  Playlist --> Confirmer
  Playlist --> Provider
  Playlist --> Quota
  Playlist --> Proposals

  Server --> Config
  Server --> QuotaFile
```

The diagram intentionally shows only established boundaries. Exact SDK package APIs, final module names, resource URIs and tool output field names remain TBD.

## 3. Lane ownership and dependency boundaries

| Boundary | Lane A | Lane B | Lane C | Shared integration |
| --- | --- | --- | --- | --- |
| MCP process and transport | Owns server startup, stdio setup and stdout/stderr isolation | Uses MCP tools through Lane A | Uses Lane A tool and confirmer integration | Both lanes provide services consumed by MCP handlers |
| MCP registry and handlers | Owns registration, input validation and result/error mapping | Supplies discovery/provider behavior | Supplies OAuth and playlist behavior | Tool handlers connect the external interface to lane services |
| Provider and YouTube API | Owns MCP/provider boundary from Lane A | Owns provider implementation, discovery, quota and cache | Calls provider behavior through approved workflow contracts | Provider calls use an injected shared port, never direct Google transport imports in handlers |
| OAuth and account access | Maps OAuth failures to the Lane A error/result model | Provider receives an opaque account context | Owns OAuth, token storage, scope checks and sign-in commands | Account tools pre-check authorization before provider calls |
| Playlist workflow | Owns MCP tool registration and response mapping | Supplies discovery and provider operations | Owns proposal rules/store, confirmation and playlist creation | Lane C receives provider/quota dependencies through ports |
| Test composition | Owns server factory and test seams | Supplies fixture provider and deterministic services | Supplies fakes for auth, confirmer and proposal behavior | All MCP and domain tests use injected dependencies |

A Lane A handler shall not import the live YouTube client or OAuth implementation directly. Lane B and Lane C dependencies remain behind injected ports or interfaces.

Lane A owns transport, MCP registry and schema/format validation, plus result and error mapping. Lane B owns provider-specific discovery, public metadata cache and quota safeguards. Lane C owns OAuth/account authorization, playlist-domain validation, proposal state and confirmation rules. Lane C playlist rules and proposal state must not be treated as Lane A domain validation; Lane A exposes and maps their inputs and outcomes through MCP.

## 4. Startup and composition lifecycle

```mermaid
sequenceDiagram
  actor U as User or test runner
  participant E as Entrypoint
  participant C as Config and test-mode handling
  participant D as Dependency composition
  participant S as createServer(deps)
  participant R as MCP registry
  participant T as MCP transport

  U->>E: Start server or test mode
  E->>C: Resolve test mode and configuration needs
  alt Production mode
    C-->>D: Production paths and settings
  else Test mode
    C-->>D: Isolated temporary app-data and fixture setup
  end
  D->>D: Compose provider, auth, store, quota, cache and clock dependencies
  D->>S: createServer(deps)
  S->>R: Register tools and read-only resources
  R-->>S: Definitions available for discovery
  S->>T: Proposed production transport wiring: StdioServerTransport
  T-->>U: MCP initialization and requests
  U->>T: Shutdown or process termination (behavior TBD)
  T-->>S: Transport close and resource-release behavior TBD
```

Established behavior:

- `src/index.ts` is the production CLI entrypoint.
- `createServer(deps)` belongs to the server module and is transport-independent.
- The production and test MCP transport choices are established at the architecture level: `StdioServerTransport` and `InMemoryTransport` respectively.
- Test mode uses fixture providers and isolated app-data paths and does not read real credentials or configuration.
- The server registers tools and read-only resources before accepting MCP requests.
- Application diagnostics go to stderr; stdout carries MCP protocol frames only.

The exact startup order, CLI argument names, dependency construction modules, MCP SDK registration order, transport close operation, resource-release scope and timeout behavior remain TBD. The diagram identifies transport wiring and shutdown as proposed or unresolved rather than settled implementation behavior.

## 5. MCP request lifecycle

```mermaid
sequenceDiagram
  actor H as MCP client/host
  participant T as MCP transport
  participant R as Tool registry
  participant Q as MCP handler
  participant V as Input validation
  participant A as Relevant auth/quota/domain checks
  participant S as Injected Lane B/C service
  participant P as Provider or local store
  participant M as Result/error mapping

  H->>T: MCP request
  T->>R: Route tool or resource request
  R->>Q: Dispatch registered operation
  opt Tool-specific MCP schema or format validation
    Q->>V: Validate input and any server-side limits applicable to this tool
  end
  alt Validation rejects the request or a known local failure applies
    V-->>M: Typed local failure
  else Tool-specific workflow continues
    opt Authorization-required account tool
      Q->>A: Lane C checks token and required scope
      A-->>Q: Authorized or typed auth failure
    end
    opt Quota/cache behavior required by this workflow
      Q->>A: Lane B quota and cache safeguards may be consulted
      A-->>Q: Workflow-specific result or typed failure
    end
    opt Domain or confirmation state required
      Q->>A: Lane C checks proposal/confirmation/account state as applicable
      A-->>Q: Valid state or typed workflow failure
    end
    Q->>S: Execute injected domain workflow
    S->>P: Use provider or local store as required
    P-->>S: Domain data or typed failure
    S-->>Q: Workflow result or typed failure
  end
  Q->>M: Map success or sanitized failure
  M-->>T: MCP tool/resource response
  T-->>H: MCP response
```

Not every tool uses every check:

- Lane A performs MCP input validation and server-side limit checks where required by the registered tool.
- Public discovery tools do not require OAuth.
- Lane B performs provider-specific quota and public-cache decisions; cache hits and search reservations are workflow-specific, not a fixed sequence for every request.
- Account tools require the appropriate OAuth scope, owned and checked by Lane C account authorization.
- `propose_playlist` uses Lane C domain validation/rules and Lane B provider/quota behavior, but not account OAuth or confirmation.
- `create_playlist` additionally uses Lane C write-scope, proposal, elicitation and confirmation rules.
- Lane C and Lane B domain workflows decide whether provider calls, cache lookup, quota reservation or confirmation are needed. They are not unconditional stages in the MCP lifecycle.

Exact MCP SDK result/error APIs and timeout implementation remain TBD.

## 6. Tool-to-service mapping

| Tool | Purpose | Lane ownership | Relevant service/provider boundary | Authentication | Quota/cache involvement | Confirmation |
| --- | --- | --- | --- | --- | --- | --- |
| `summarise_video` | Return available video metadata and a metadata-only summary | Lane A MCP handler; Lane B discovery/provider | Lane B provider public video lookup | None | A cache hit has zero quota cost; otherwise Lane B reserves and counts the general-budget API call. ADR-0013 permits bounded in-memory caching only for public video/channel metadata. | No |
| `find_similar_videos` | Rank similar videos with bounded source/candidate processing | Lane A MCP handler; Lane B discovery/provider | Lane B discovery service and provider | None | Lane B applies separate search/general quota and at most two search calls; public video metadata may use the cache, but search results and ranking profiles are not cached | No |
| `find_similar_channels` | Rank similar channels and recent-channel evidence | Lane A MCP handler; Lane B discovery/provider | Lane B discovery service and provider | None | Lane B applies separate search/general quota; public channel/video metadata may use the cache, but search results and ranking profiles are not cached | No |
| `get_recommendations` | Rank account-based recommendations and explain sources | Lane A shared integration; Lane B provider/discovery; Lane C OAuth context | Lane B account-data provider operations through an opaque authorization context | Read access: `youtube.readonly` | Lane B applies general-budget checks and failed/attempted calls count as spent; account data and ranking profiles are not cached | No |
| `analyse_engagement` | Summarize requested account activity and date ranges | Lane A shared integration; Lane B provider; Lane C OAuth context | Lane B account-data provider operations through an opaque authorization context | Read access: `youtube.readonly` | Lane B applies general-budget checks and attempted calls count as spent; account data and ranking profiles are not cached | No |
| `propose_playlist` | Build and save a proposal without changing the account | Lane A handler/registry; Lane C rules/store; Lane B discovery/provider | Lane C playlist rules/proposal store; Lane B provider and quota tracker | None | A topic proposal performs one `search.list` page first, plus a second search only if the shortlist remains short and a next page exists, then loads details through `videos.list` (ADR-0005 establishes 1 or 2 detail calls); a source-video proposal follows the Lane B pipeline with at most two search calls. Public metadata cache hits cost zero, but the cache never holds search results or account data. | No; confirmation belongs only to creation |
| `create_playlist` | Create a private playlist from one valid proposal | Lane A handler/registry; Lane C workflow; Lane B provider/quota | Lane C proposal store/confirmer/workflow; Lane B provider; Lane B quota tracker | Read and write access established by the separate write sign-in: `youtube.readonly` and `youtube.force-ssl` | Lane C reserves the workflow-wide general budget once after local input/auth validation and before the first API call: `50 + 50 × videoCount + 2` (channel check, batched availability check, playlist create, and one insert per video). Lane B provider calls consume this reservation; unused units are released in `finally`, while attempted API calls are not refunded. The availability re-check bypasses the public metadata cache. | Required: form-mode elicitation, accepted response and clear affirmative answer |

Lane ownership labels reflect the current development plan and Lane C component design. Exact shared split and integration issue ownership for the account tools remain TBD.

## 7. Production versus test-mode architecture

```mermaid
flowchart LR
  subgraph Production["Production composition"]
    ProdEntry["CLI entrypoint"]
    ProdServer["createServer(deps)"]
    Stdio["StdioServerTransport"]
    LiveProvider["Live YouTubeProvider"]
    LiveAuth["OAuth/auth implementation"]
    ProdStores["Real app-data stores"]
  end

  YouTube["YouTube Data API v3"]
  Google["Google OAuth endpoints"]

  subgraph Test["Test composition"]
    TestRunner["Test runner or child process"]
    TestServer["createServer(deps)"]
    Memory["InMemoryTransport"]
    FixtureProvider["Fixture YouTubeProvider"]
    Fakes["Fake auth and confirmer"]
    TempStores["Temporary app-data stores"]
  end

  ProdEntry --> ProdServer
  ProdServer --> Stdio
  ProdServer --> LiveProvider
  ProdServer --> LiveAuth
  ProdServer --> ProdStores
  LiveProvider --> YouTube
  LiveAuth --> Google

  TestRunner --> TestServer
  TestServer --> Memory
  TestServer --> FixtureProvider
  TestServer --> Fakes
  TestServer --> TempStores
```

Established requirements:

- Production uses live providers and real local app-data only outside test mode.
- Test mode does not read real credentials or `config.json` and uses fixtures plus temporary app-data paths.
- Pull-request CI is fixture-only and does not call the live YouTube API.
- MCP tests use `createServer(deps)` and `InMemoryTransport`.
- One compiled child-process smoke test should verify real stdio startup and clean shutdown.
- OAuth account checks remain manual or mocked according to ADR-0007; live OAuth tokens are not stored in CI secrets.

Implementation details TBD:

- Exact test-mode switch name and CLI syntax.
- Exact class, module and fixture filenames.
- Exact MCP SDK registration and transport APIs.
- Exact resource URIs and test fixture layout.
- Exact shutdown API and transport timeout handling.

## 8. Existing design references

- [Lane B provider and discovery design](lane-b-discovery.md)
- [Lane C components and playlist selection](lane-c-components.md)
- [OAuth sign-in sequence](oauth-signin-sequence.md)
- [Confirmed playlist proposal and creation sequence](confirmed-playlist-sequence.md)
- [Configuration resolution](config-resolution.md)
- [Lane B SRS §9 verification](lane-b-srs-section-9-verification.md)
- [ADR-0006 — Test strategy and fixture policy](../adr/0006-test-strategy-and-fixtures.md)
- [ADR-0007 — Live-API CI budget](../adr/0007-live-api-ci-budget.md)
- [ADR-0008 — MCP SDK, transport and error model](../adr/0008-mcp-sdk-transport-and-error-model.md)
- [ADR-0009 — MCP tool schemas, registry, annotations and resources](../adr/0009-mcp-tool-schemas-registry-annotations-and-resources.md)
- [ADR-0010 — Provider interface and fixture boundary](../adr/0010-provider-interface.md)
- [ADR-0011 — Metadata similarity method](../adr/0011-similarity-method.md)
- [ADR-0012 — Quota tracker and workflow budget](../adr/0012-quota-tracker.md)
- [ADR-0013 — Public metadata caching and retention](../adr/0013-caching.md)

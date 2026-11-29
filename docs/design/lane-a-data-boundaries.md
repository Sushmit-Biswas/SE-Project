# Lane A — Data boundaries and lifecycle

Owner: Muawiyah Surve (Lane A lead). This document distinguishes persistent, request-scoped, transient and cached data in the Lane A server boundary. It does not establish new schemas or implementation interfaces.

Requirements: [SRS §5](../srs/SRS.md#5-data-and-security-requirements), NFR-01, NFR-02, NFR-03, NFR-04, PR-02.

## 1. Purpose and scope

This design records the data boundaries established across Lane A, Lane B and Lane C. It complements [Lane A server components](lane-a-components.md) without replacing lane-specific storage, provider or workflow decisions.

Established decisions come from ADR-0002 through ADR-0005, ADR-0010, ADR-0012 and ADR-0013, the SRS, and the Lane B/C design documents. Where a JSON shape, interface, resource URI or implementation mechanism is not established, this document marks it **TBD**.

## 2. Data boundary principles

1. **Persistent data is limited to established local state.** The first version establishes configuration, OAuth refresh-token state, quota counters and playlist proposals. It does not establish a general database.
2. **Account data is request-scoped.** Likes, subscriptions and playlist contents are used for the requested task and are not stored persistently.
3. **Public metadata has a bounded memory cache.** It is the only cache established for public video/channel metadata. It does not make provider responses or ranking results persistent.
4. **Transient protocol and provider data leaves no persistent application record.** MCP frames, provider responses, normalized DTOs, intermediate rankings and elicitation answers remain transient unless another existing ADR explicitly establishes persistence.
5. **Proposal and token data are kept outside the project.** Local app-data files are not committed to the repository and are protected where the platform supports it.
6. **Public metadata, account data and secrets remain separate.** Public metadata is cacheable only within the API-key public metadata cache. Account data and secrets are never mixed into that cache.

## 3. Persistent local data

### Configuration

`config.json` is the established local configuration file. It may hold the YouTube API key, OAuth client ID and, if required, OAuth client secret. Resolution uses a usable environment variable first, then `config.json`, then "missing".

The exact config JSON field names and app-folder implementation details are established in ADR-0003, while the final app name and some cross-platform path verification remain open. `YOUTUBE_MCP_HOME` overrides the app folder and is used to isolate tests.

Source: [ADR-0003](../adr/0003-config-and-secrets.md), [configuration resolution](config-resolution.md), SRS §3.3 and NFR-01.

### OAuth token state

A refresh-token JSON file is stored in the per-user app-data folder. It holds the refresh token, granted scopes and sign-in time. Access tokens stay in memory and are refreshed when needed.

The token file contains no likes, subscriptions or playlist contents. Authorization codes, PKCE values, OAuth state, access tokens and authorization URLs must not be logged, returned or written as fixtures.

Source: [ADR-0002](../adr/0002-oauth-flow-and-token-storage.md), SRS §3.3 and NFR-01/NFR-02.

### Quota state and coordination lock

`quota.json` is the established persistent state for Lane B quota counters. It holds the Pacific day key and aggregate search/general used and held units. It contains no credentials, resource IDs or account data.

A `quota.lock` coordination mechanism protects cross-process updates. The lock is not application-domain data. It is acquired only while counters are read or updated and must not be held across network calls.

Source: [ADR-0012](../adr/0012-quota-tracker.md), [Lane B discovery design](lane-b-discovery.md).

The exact quota JSON field names and the stale-lock recovery implementation are TBD. The concept of persistent aggregate counters and cross-process coordination is established.

### Playlist proposal files

Open proposals are persisted in a proposal directory in the per-user app-data folder.

The established lifecycle is:

- Each proposal expires 30 minutes after creation.
- At most 20 open proposals are retained.
- Oldest open proposals are removed when the limit would be exceeded.
- A proposal is accepted only while valid, unexpired and unused.
- On acceptance, the proposal is atomically marked used before the first playlist write.
- The used file is removed after the workflow ends, and expired or invalid files are removed during established cleanup activity.
- Cleanup is best-effort and has no established background service.

The saved proposal fields established by the repository include a proposal ID, title, created/expiry times, applied rules, ordered public video entries, and total duration. It contains no account data, channel ID, user ID, playlist ID or token.

Source: [ADR-0004](../adr/0004-playlist-proposals-and-confirmation.md), [ADR-0005](../adr/0005-playlist-rules-and-selection.md), SRS FR-08 and NFR-01/NFR-02.

The exact proposal JSON field names and on-disk schema representation are not established. The lifecycle and stored categories above are established.

## 4. Request-scoped data

### MCP workflow inputs and outputs

MCP tool inputs, selected limits, validation outcomes and returned result categories exist within a workflow/request. They are not established as persistent application state.

Examples include video IDs or links, channel IDs or handles, proposal rules, target duration and playlist result status. MCP result categories are summarized in SRS §3.5 and refined as proposed Lane C/Lane A tool shapes in [Lane C components](lane-c-components.md).

Final input/output field names and structured-output support remain TBD pending SDK and client compatibility.

### Provider CallContext

ADR-0010 establishes that provider calls receive workflow context containing a workflow budget, abort signal, opaque authorization reference and optional quota reservation handle. Provider adapters resolve credentials internally.

No provider context, token, reservation handle or account authorization should be persisted as account data.

Source: [ADR-0010](../adr/0010-provider-interface.md).

The exact TypeScript interface shape and class/module names are not implemented and remain TBD.

### Account data

Liked videos, subscriptions, playlist items and playlist activity are account data used only for the requested account workflow.

They shall not be written to logs or persisted between account requests. Public metadata cache entries must not mix account-authorized data with API-key public results.

Source: SRS §5, NFR-02, ADR-0010 and ADR-0013.

### Discovery, ranking and proposal workflow data

Intermediate discovery and ranking data includes normalized public metadata, candidate lists, matched terms, source exclusions and ordering. It is request/workflow memory and is not established as persistent or cached ranking state.

Proposal workflow data includes candidate videos, rules, selected order, duration totals, shortfall and exclusion counts. The final open proposal may be saved to the proposal store, but intermediate candidate/ranking state need not persist.

Source: ADR-0011, ADR-0012, ADR-0013, ADR-0005 and `lane-b-discovery.md`.

## 5. Transient data

### MCP protocol frames

MCP initialization, tool discovery, tool calls, elicitation exchanges and responses are transient protocol data. MCP protocol frames are the only permitted application output on stdout; logs and diagnostics remain on stderr.

Source: ADR-0008 and SRS §3.1.

### Provider responses and normalized DTOs

Live provider responses, raw HTTP error bodies, normalized public metadata and typed provider failures are transient. Raw bodies and credential-bearing URLs shall not be logged or returned. Safely mapped DTOs remain in request/workflow memory only.

Source: ADR-0010 and ADR-0013.

### OAuth authorization and PKCE state

The authorization code, state value, PKCE verifier/challenge, access token and loopback callback are transient. Access tokens are memory-resident; refresh tokens are stored separately.

The OAuth listener carries no MCP traffic. Authorization values must not reach logs, MCP results, tests or fixtures.

Source: ADR-0002 and ADR-0003.

### Intermediate discovery and ranking data

Candidate IDs, API pages, public metadata, matched words and ranked order are transient. Search results and derived ranking profiles are explicitly not cacheable or persistent in the first design.

Source: ADR-0011 and ADR-0013.

### Confirmation and elicitation state

The elicitation capability state, confirmation message, accept/decline/cancel outcome and affirmative boolean response are transient workflow state. A valid proposal and affirmative response are required before claim and creation.

Source: ADR-0004, ADR-0009 and SRS FR-08.

The elicitation SDK/state mechanism for the 2025-11-25 or 2026-07-28 revision remains TBD.

## 6. Data exchanged between Lane A, Lane B, and Lane C

- **Lane A to Lane B:** tool inputs, provider workflow context and MCP/domain calls as defined by Lane B interfaces. Lane A owns MCP validation and result mapping, but Lane B owns provider-specific validation and quota/cache behavior.
- **Lane B to Lane A:** normalized public/account data, typed provider failures and MCP result categories where mapped by Lane A.
- **Lane A to Lane C:** MCP tool registration, proposal/create handler calls, confirmation capability integration and sanitized error/result envelopes.
- **Lane C to Lane A:** OAuth state/failure categories, proposal outcomes, confirmation outcomes, playlist partial-failure results and account authorization requirements.
- **Lane B/Lane C provider boundary:** Lane C workflows call the shared provider for channel checks, availability checks and playlist writes. Lane C supplies authorization context through the provider contract rather than importing the live YouTube transport.
- **Lane C to Lane B:** proposal candidates and discovery inputs for selection; source/topic workflow calls use Lane B discovery as established.

No provider token or raw account data should cross the provider boundary as a persistent store. Exact cross-lane interfaces remain TBD; ADR-0010 establishes the provider boundary category, while Lane C's existing contracts are not implemented interfaces.

## 7. Sensitive data and protection boundaries

Sensitive data includes:

- API key
- OAuth client ID and optional OAuth client secret
- Refresh and access tokens
- Authorization code
- PKCE verifier and OAuth state
- Likes, subscriptions and playlist contents
- Other current-account data

Protection boundaries:

- Sensitive values stay outside repository files and committed fixtures.
- Logs and automated test output must not contain real keys or account data.
- MCP tool results and errors must not expose tokens or credentials.
- Raw HTTP URLs, bodies or credential-bearing provider errors must not cross to logs or tool results.
- Access tokens remain in memory; refresh tokens are stored separately in the app-data token file.
- Proposal files contain no account data or tokens.
- Quota files contain no credentials or resource/account IDs.
- Public metadata is untrusted data and must not act as instructions or confirmation.

Source: NFR-01, NFR-02, NFR-03, ADR-0002, ADR-0003, ADR-0004 and ADR-0013.

## 8. Cache policy

The established public metadata cache is:

- In-memory only.
- Bounded to 500 entries.
- TTL: 15 minutes.
- Keyed by resource type, canonical ID and projection version.
- Cleared on process exit.
- Capable of avoiding provider quota for a cache hit.
- Refetched from the provider after expiry or capacity behavior.

The cache does not hold:

- Search results.
- Account data.
- OAuth responses or tokens.
- Error responses.
- Ranking profiles or derived ranking state.

Playlist availability re-checks bypass the public metadata cache. Account-authorized public metadata must not be mixed with API-key public cache entries.

Source: ADR-0013, with Lane B discovery and quota integration in ADR-0012 and `lane-b-discovery.md`.

## 9. Data lifecycle diagram

```mermaid
flowchart LR
  subgraph Persistent["Persistent local app data"]
    Config[("config.json")]
    Token[("token.json")]
    Quota[("quota.json + coordination lock")]
    Proposals[("proposal files: open/used/expired")]
  end

  subgraph Request["Request-scoped workflow data"]
    MCPInput["MCP inputs and workflow context"]
    Account["Account data for one request"]
    Candidates["Discovery candidates and selected proposals"]
  end

  subgraph Transient["Transient process data"]
    Frames["MCP protocol frames"]
    OAuthState["OAuth/PKCE callback state"]
    AccessToken["Access token in memory"]
    ProviderResponse["Provider responses and typed failures"]
    Confirmation["Elicitation/confirmation response"]
  end

  subgraph MemoryCache["In-memory public metadata cache"]
    Cache["Max 500 public video/channel entries\n15-minute TTL"]
  end

  Frames --> MCPInput
  MCPInput --> Candidates
  OAuthState -. callback/sign-in outcome .-> MCPInput
  OAuthState -. completed sign-in persists refresh state .-> Token
  AccessToken -. memory only; used for account workflow .-> MCPInput
  MCPInput -. workflow-dependent read/write .-> Config
  MCPInput -. account tool scope check .-> Token
  MCPInput -. quota reservation/workflow .-> Quota
  MCPInput -. proposal workflow only .-> Proposals

  Candidates --> ProviderResponse
  ProviderResponse --> Cache
  Cache --> Candidates
  Candidates --> Proposals

  Account -. request only .-> MCPInput
  MCPInput -. MCP response .-> Frames
  Confirmation -. workflow only .-> Proposals
```

The proposal file lifecycle remains open, claimed/used and deleted/expired as established in ADR-0004. Quota state remains persistent across requests and processes. The cache and all request/transient categories are not persistent stores.

## 10. Lane A/B/C data-flow diagram

```mermaid
flowchart LR
  subgraph A["Lane A"]
    MCP["MCP transport and registry"]
    Handler["Tool handlers and result/error mapping"]
  end

  subgraph B["Lane B"]
    Provider["Provider port and live/fixture adapters"]
    Discovery["Discovery/ranking"]
    Budget["Quota and public cache"]
  end

  subgraph C["Lane C"]
    Auth["OAuth/account authorization"]
    Playlist["Proposal/rules/confirmation workflow"]
  end

  Client["MCP client"]
  YouTube["YouTube API"]
  Google["Google OAuth endpoints"]

  Client -->|MCP request/result categories| MCP
  MCP --> Handler
  Handler -->|validated tool inputs| B
  Handler -->|workflow-required authorization or playlist calls| C
  B -->|normalized public/account data as needed + typed failures| Handler
  C -->|authorization state, proposal state, and sanitized outcomes| Handler

  Provider --> YouTube
  Discovery --> Provider
  Budget --> Provider
  Auth --> Google
  Auth --> Provider
  C -->|provider calls with opaque authorization context| Provider

  Handler -->|sanitized MCP response| Client
```

This diagram expresses established lane boundaries and categories only. It does not define a class structure or implementation interface.

## 11. Unresolved items and TBDs

- Exact JSON field schemas for configuration, tokens, quota and proposals.
- Exact resource URIs or MCP representations for quota and video-detail resources.
- Exact provider DTO fields and CallContext implementation names.
- Exact CLI layout and test-mode switch name.
- Exact MCP SDK request/output and elicitation APIs.
- Exact app folder name/path helper implementation remains provisional until team/platform verification.
- OAuth desktop-client details that remain unverified, including optional client secret behavior.
- Exact proposal cleanup timing and any timer-based cleanup mechanism beyond established activity-triggered best-effort cleanup.
- 2025-11-25 versus 2026-07-28 elicitation mechanics.
- Exact MCP timeout and graceful shutdown/resource-release behavior.

## 12. Existing design references

- [Lane A server components](lane-a-components.md)
- [Lane B provider and discovery design](lane-b-discovery.md)
- [Lane C components and playlist selection](lane-c-components.md)
- [Configuration resolution](config-resolution.md)
- [OAuth sign-in sequence](oauth-signin-sequence.md)
- [Confirmed playlist proposal and creation sequence](confirmed-playlist-sequence.md)
- [ADR-0002 — OAuth flow and token storage](../adr/0002-oauth-flow-and-token-storage.md)
- [ADR-0003 — Config and secrets](../adr/0003-config-and-secrets.md)
- [ADR-0004 — Playlist proposals and confirmed creation](../adr/0004-playlist-proposals-and-confirmation.md)
- [ADR-0005 — Playlist rules and selection](../adr/0005-playlist-rules-and-selection.md)
- [ADR-0010 — Provider interface and fixture boundary](../adr/0010-provider-interface.md)
- [ADR-0012 — Quota tracker and workflow budget](../adr/0012-quota-tracker.md)
- [ADR-0013 — Public metadata caching and retention](../adr/0013-caching.md)

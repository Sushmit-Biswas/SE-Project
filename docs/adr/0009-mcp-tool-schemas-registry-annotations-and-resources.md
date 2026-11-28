# ADR-0009: MCP Tool Schemas, Registry, Annotations, and Resources

- **Date:** 2026-11-28
- **Status:** Proposed
- **Requirements:** §3.1–§3.5, FR-13, FR-14, FR-01, FR-02, FR-03, FR-04, FR-05, FR-06, FR-07, FR-08, FR-09, FR-10, FR-11, NFR-03, NFR-05
- **Issue / PR:** Lane A follow-up PR (to be assigned)
- **Lane:** A — Muawiyah Surve
- **Related ADRs:** [ADR-0006](0006-test-strategy-and-fixtures.md) (test strategy and server factory), [ADR-0008](0008-mcp-sdk-transport-and-error-model.md) (SDK, transport and error model), [ADR-0010](0010-provider-interface.md) (provider DTOs and fixture boundary), [ADR-0002](0002-oauth-flow-and-token-storage.md) (OAuth), [ADR-0003](0003-config-and-secrets.md) (configuration), [ADR-0004](0004-playlist-proposals-and-confirmation.md) (proposal and confirmation), [ADR-0005](0005-playlist-rules-and-selection.md) (playlist rules)

## Context

The SRS requires the server to expose seven MCP tools and read-only resources through a stable, discoverable interface (§3.1, FR-14). The tool input and output fields must be shared through MCP and listed in the developer guide. Tool responses must use a clear format and include only information needed for the request (§3.5). Server-side validation must reject invalid input before provider calls (§3.2, FR-07).

ADR-0008 establishes the server composition and transport boundary but intentionally leaves final tool and resource names and output shapes open. ADR-0010 establishes the shared typed YouTube provider and fixture boundary. Lane C ADR-0004 establishes a proposal store and confirmed creation workflow, while ADR-0002 establishes account authorization and ADR-0003 establishes configuration. ADR-0006 requires a `createServer(deps)` factory and MCP tests using `InMemoryTransport`, with production dependencies wired in `src/index.ts`.

The MCP tool-annotation research states that tool definitions include names, descriptions, input schemas and, where supported, output schemas. Annotations describe behavior but do not enforce it. Server code must still validate inputs and enforce authorization, confirmation, limits and quotas.

This ADR does not settle the SDK-specific API shape, exact SDK version, final provider DTO fields, or provider error taxonomy. It also does not settle the demo MCP client or elicitation revision. Those remain open under ADR-0008 and the Lane C elicitation decision.

## Decision

### 1. Use the SRS names as the stable external tool names

The server registry shall expose the following seven tools exactly as named in the SRS:

| Tool | SRS purpose | Access | Principal workflow |
| --- | --- | --- | --- |
| `summarise_video` | Return video details and part of the description | Public read | FR-01 |
| `find_similar_videos` | Rank videos similar to an input video | Public read | FR-02 |
| `find_similar_channels` | Rank channels similar to an input channel | Public read | FR-03 |
| `get_recommendations` | Suggest account-based videos | Account read | FR-04, FR-10 |
| `analyse_engagement` | Summarize account activity and engagement measures | Account read | FR-05, FR-10 |
| `propose_playlist` | Build a proposal without changing the account | Public read | FR-06, FR-07 |
| `create_playlist` | Create a private playlist from a saved proposal | Changes account | FR-08, FR-09 |

Tool names may be linked to domain handlers, but the externally visible names shall not depend on implementation package or provider names.

### 2. Register tools and resources in the server factory

The `createServer(deps)` factory defined by ADR-0006 shall be responsible for MCP registration and discovery. It shall register the seven tools and the two required read-only resources without connecting to a transport. The CLI entrypoint shall provide production dependencies and wire the factory to the production stdio transport.

Registration shall preserve the server composition boundary:

- Tool definitions may depend on injected providers and domain services.
- Handlers shall validate MCP input before calling provider or account services.
- Provider implementations and OAuth implementations shall remain outside the MCP tool registry.
- Test implementations shall be supplied through `deps`, as established by ADR-0006.
- `--test-mode` shall register and test the same MCP definitions while replacing live credentials and YouTube calls with fixtures.

The registry shall expose one definition per tool containing:

- A stable name.
- A concise purpose consistent with the SRS.
- A declared input schema.
- A declared output schema where supported by the chosen SDK and compatible client.
- Truthful MCP annotations.
- A handler that performs server-side validation and result mapping.

Whether individual schemas are code-generated or declared statically remains an SDK compatibility decision.

### 3. Define stable input contracts at a capability level

Final field names and exact JSON Schema representations shall not be invented where the repository does not establish them. The ADR instead fixes which inputs and limits each tool must accept:

- `summarise_video`: one video ID or supported video link.
- `find_similar_videos`: one video ID or supported video link and the result limit required to produce the SRS default and 1–25 range.
- `find_similar_channels`: one channel ID, handle or supported channel link and the result limit required to produce the SRS default and 1–10 range.
- `get_recommendations`: account-data scope sufficient to identify the selected account sources and workflow limits. OAuth permission is required.
- `analyse_engagement`: account-data scope and date ranges permitted by the SRS, subject to the account records and playlist limits in §3.2.
- `propose_playlist`: exactly one of `topic` or `sourceVideo`, a target length from 1 to 180 minutes, and optional maximum video length and two-letter language code. This matches ADR-0005 and §3.2.
- `create_playlist`: only the validated saved proposal ID established by ADR-0004. It shall not accept a caller-supplied replacement video list, title or privacy status.

The server shall reject malformed IDs and links, unknown fields, out-of-range limits, invalid dates or ranges, missing required combinations, and other invalid input before calling the provider. Validation counts, hard limits and sanitisation shall not weaken a user's configured playlist constraints.

The exact field names for these inputs remain open until implementation models and SDK APIs are verified. Proposed field names shall be documented in the developer guide and reflected in both MCP schemas and tests.

### 4. Define stable output contracts at a result-category level

Final DTO and structured-output fields shall follow ADR-0010 and the SRS result-content table, but are not finalized here. Each tool shall return the minimum information required by the request and shall not expose credentials, OAuth state, provider URLs, raw bodies or private account data.

Required result categories are:

- `summarise_video`: available video details and a statement that the summary uses video details only.
- `find_similar_videos`: distinct ranked video results, with a short reason and no claim that YouTube supplied a related-video result.
- `find_similar_channels`: distinct ranked channel results, a brief explanation and no claim that YouTube supplied related channels.
- `get_recommendations`: ranked videos, explanations and the account-data sources used; missing account data shall be reported.
- `analyse_engagement`: measures, date ranges, sources and missing or truncated data; watch-history or watch-time claims shall not be made.
- `propose_playlist`: proposal ID, title, applied constraints, ordered videos, per-video duration, total duration, and a shortfall statement when relevant.
- `create_playlist`: playlist link when known and inserted, skipped or failed video results. Partial failures shall be readable and the account workflow shall not delete or retry a playlist implicitly.

Durations shall be represented in seconds and in a readable form such as `m:ss` or `h:mm:ss` in user-facing output.

Tool handlers shall map domain/provider data into these result categories. MCP error mapping shall follow ADR-0008; this ADR does not replace or redefine that taxonomy.

### 5. Apply truthful MCP annotations

The registry shall use MCP annotations consistently with observed behavior:

| Tool | `readOnlyHint` | `destructiveHint` | `idempotentHint` | `openWorldHint` |
| --- | --- | --- | --- | --- |
| `summarise_video` | true | false | true | true |
| `find_similar_videos` | true | false | TBD pending implementation behavior | true |
| `find_similar_channels` | true | false | TBD pending implementation behavior | true |
| `get_recommendations` | true | false | TBD pending implementation behavior | true |
| `analyse_engagement` | true | false | TBD pending implementation behavior | true |
| `propose_playlist` | true | false | false for saved proposal creation | true |
| `create_playlist` | false | false — additive account write, not destructive | false | true |

This table preserves unresolved idempotency choices as TBD pending implementation behavior. `create_playlist` has `destructiveHint: false` because it is an additive account write that creates a playlist, not a destructive operation. It shall use the additive-write annotation appropriate to the chosen MCP SDK and shall never use a read-only annotation.

Annotations are descriptive hints only. The server shall enforce authentication, quota, confirmation and proposal invariants independently of client behavior.

### 6. Register two read-only resources

The server shall expose read-only resources for:

- Quota status.
- Video details.

The resource names, URIs or templates, content types and whether the video detail resource is generated per request remain open. Quota status content shall disclose that numbers are local estimates and may omit calls made outside this server. It shall include separate search and general-budget information when available. Video detail resources shall use validated public metadata and shall not expose account data or credentials.

The MCP architecture research leaves resource contents and URI design unresolved. This ADR does not select an SDK resource API or invent resource URIs.

### 7. Integrate existing contracts without duplicating them

- Provider calls shall use the shared typed provider and fixture boundary from ADR-0010.
- Provider and OAuth account contexts shall follow ADR-0010 and ADR-0002.
- Configuration and secret resolution shall follow ADR-0003.
- Proposal storage, expiry, atomic claim and elicitation confirmation shall follow ADR-0004.
- Playlist input and hard rules shall follow ADR-0005.
- Server construction and MCP tests shall follow ADR-0006.
- Tool failures shall use the MCP and tool-error model from ADR-0008.

The MCP registry shall not become a second provider interface or a second error taxonomy.

### 8. Apply test-mode and discovery behavior

Tool discovery shall remain available in test mode. `createServer(deps)` shall register the same definitions used for production and tests. Test mode shall use the fixture provider and synthetic data established by ADR-0006 and shall not read real credentials or real sign-in state.

Discovery and MCP end-to-end tests shall verify:

- All seven tools are listed.
- Both read-only resources are discoverable where implemented.
- Input schemas reject invalid values and unknown fields.
- Read-only tools and `create_playlist` carry truthful annotations.
- Output fields and error mappings match the SRS and ADR-0008.
- Account tools require valid OAuth state.
- `create_playlist` cannot run without form-mode elicitation support and an affirmative confirmation.
- Test mode uses no real API calls or credentials.

## Options considered

| Option | Pros | Cons |
| --- | --- | --- |
| Single `createServer(deps)` registry with stable SRS names (proposed) | Testable discovery, consistent definitions, and one composition boundary | Exact SDK registration API and structured-output support remain to be confirmed |
| Register tools directly in `src/index.ts` | Simple initial wiring | Couples discovery to transport startup and makes MCP tests harder; conflicts with ADR-0006 |
| Finalize every DTO and field in this ADR | More detail now | Would invent contracts not established by Lane B, Lane C or the chosen SDK |
| Rely on annotations and MCP schemas for enforcement | Uses SDK discovery features directly | Schemas and annotations are not enforcement; account and confirmation rules can still be bypassed |
| Expose provider-specific fields in tool output | Requires less mapping | Can leak implementation details and credentials and conflicts with the SRS result format |

## Consequences

- Lane A must implement and maintain one MCP registry and stable tool definition set.
- Developer documentation must list the final public input and output fields after SDK and Lane B/C DTO compatibility is confirmed.
- Lane B DTO adapters must map provider metadata into the SRS result categories without bypassing NFR-03 or provider safeguards.
- Lane C handlers must integrate proposal, OAuth and confirmation behavior with tool registration and account-changing annotations.
- Test and production tool lists shall remain aligned through shared registration code.
- MCP annotation behavior shall be documented as hints rather than security enforcement.
- Resource URI and representation decisions remain follow-up implementation or design work.

## Open items

- Exact compatible SDK version and schema, structured-content and annotation APIs.
- Final input field names and exact JSON Schema representations for all seven tools.
- Final output field names and whether structured content is supported by the chosen client.
- Exact idempotency classification where the implementation behavior is not yet known.
- Resource names, URIs or templates and response representations.
- Which MCP client is used for the demonstration and how it exposes annotations and elicitation.
- MCP elicitation revision: 2025-11-25 or 2026-07-28.
- Whether resource contents are static, request-scoped or generated through injected services.
- Final test-mode command-line behavior and public fixture names.
- Lane B and Lane C DTO field compatibility with the stable MCP result categories.
- Whether the SDK supports output schemas for all supported clients or only selected protocol revisions.

## Brain notes cited (SB-3)

- [MCP tool annotations and schemas](../../brain/inbox/mcp-tool-annotations.md)
- [MCP architecture and primitives](../../brain/inbox/mcp-architecture.md)
- [MCP elicitation form mode and client support](../../brain/inbox/mcp-elicitation-form-mode.md)

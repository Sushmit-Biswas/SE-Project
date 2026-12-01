# ADR-0010: Provider interface and fixture boundary

- **Date:** 2026-11-27
- **Requirements:** FR-01, FR-02, FR-03, FR-10, FR-13, FR-14, NFR-05
- **Issue / PR:** [#8](https://github.com/Sushmit-Biswas/SE-Project/pull/8)

## Context

FR-01/02/03 need public discovery, while Lane C needs authenticated reads and playlist writes. Direct calls from MCP handlers would couple discovery and account flows to Google transport, duplicate quotas and make offline tests dependent on credentials. NFR-05 requires repeatable fixtures, and FR-13 requires errors to retain enough information for callers to distinguish missing resources from transport or authorization failures. One port must serve both lanes without bypassing confirmation or leaking credentials.

## Decision

Use one shared, typed provider port with normalized domain data. Implement live and fixture adapters later. Lane A owns MCP schema and error envelope; Lane C supplies authorization and owns confirmation, not the provider. Public reads use API-key context; account reads and writes require explicit OAuth context. No transport client imported outside the live adapter. All live calls go through quota reservation and timeout; fixture calls never use credentials or network.

Contract (TypeScript notation, not implemented):

```ts
interface YouTubeProvider {
  videosByIds(ids: readonly string[], ctx: CallContext): Promise<Video[]>;
  search(query: SearchQuery, ctx: CallContext): Promise<Page<SearchHit>>; // SearchQuery may carry relevanceLanguage, a two-letter hint (no extra quota)
  channelsByIds(ids: readonly string[], ctx: CallContext): Promise<Channel[]>;
  channelByHandle(handle: string, ctx: CallContext): Promise<Channel | null>;
  playlistItems(id: string, page: PageRequest, ctx: CallContext): Promise<Page<PlaylistItem>>;
  likedVideos(page: PageRequest, ctx: CallContext): Promise<Page<Video>>;
  subscriptions(page: PageRequest, ctx: CallContext): Promise<Page<Subscription>>;
  accountPlaylists(page: PageRequest, ctx: CallContext): Promise<Page<Playlist>>;
  myChannel(ctx: CallContext): Promise<Channel | null>;
  createPrivatePlaylist(title: string, ctx: CallContext): Promise<Playlist>;
  insertPlaylistItem(playlistId: string, videoId: string, ctx: CallContext): Promise<void>;
}
```

`CallContext` carries workflow budget, abort signal, an opaque authorization reference and an optional quota reservation handle; adapters resolve credentials internally. When a workflow already holds a reservation, the provider consumes from it instead of reserving again. Otherwise, the provider reserves the individual method cost and releases any unused portion in `finally`. `Page<T>` contains items and optional next token; `PageRequest` limits page size to 50. Video includes ID, channel ID, title, optional tags/description/language/publishedAt/durationSeconds and live state. Channel includes ID, title, description and uploads playlist ID. Missing optional fields stay absent, not fabricated. Provider failures are typed (`category`: invalid input, missing, auth, quota, rate limit, timeout, upstream; `reason?: string`; `httpStatus?: number`). Preserve the original YouTube `reason` string, such as `videoNotFound`, whenever supplied; local validation or transport failures have no invented upstream reason. Expose a sanitized message and never return credential-bearing URLs, raw bodies or tokens. `myChannel` returns `null` only when a successful account lookup has an empty result; authorization, quota, network and other failures throw typed errors, never `null`. Account authorization follows [ADR-0002](0002-oauth-flow-and-token-storage.md). Writes do not retry and are callable only from Lane C's approved workflow. Use per-request account data, never persistent cache.

## Options considered

| Option | Pros | Cons |
| --- | --- | --- |
| Shared typed provider port (chosen) | One contract for live and fixture adapters; consistent quota and error handling; no network in tests | Requires explicit DTO mapping and interface maintenance |
| Direct Google SDK calls in MCP tools | Minimal wrapper and quick initial integration | Couples handlers to Google; duplicates policy checks; difficult offline tests |
| Separate public and account provider interfaces | Stronger capability separation | Shared read methods duplicated; more coordination across A/B/C |

## Consequences

Contract tests for both adapters; fixture pagination and error injection; coordinate signatures and error taxonomy with A/C.

## Brain notes cited (SB-3)

- [youtube-api-read-methods](../../brain/inbox/youtube-api-read-methods.md)
- [Quota costs](../../brain/inbox/youtube-quota-costs.md)
- [Input and errors](../../brain/inbox/youtube-ids-and-errors.md)

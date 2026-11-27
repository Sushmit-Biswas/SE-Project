# ADR-0101: Provider interface and fixture boundary

- **Date:** 2026-11-27
- **Requirements:** FR-01, FR-02, FR-03, FR-10, FR-13, FR-14, NFR-05
- **Issue / PR:** Pending assignment (Lane B design PR)

## Context

The SRS and development plan require Lane B to document this decision before implementation. This is a proposed design for team review; ADR number is provisional to avoid conflicting with parallel work.

## Decision

Use one shared, typed provider port with normalized domain data. Implement live and fixture adapters later. Lane A owns MCP schema and error envelope; Lane C supplies authorization and owns confirmation, not the provider. Public reads use API-key context; account reads and writes require explicit OAuth context. No transport client imported outside the live adapter. All live calls go through quota reservation and timeout; fixture calls never use credentials or network.

Proposed contract (TypeScript notation, not implemented):

```ts
interface YouTubeProvider {
  videosByIds(ids: readonly string[], ctx: CallContext): Promise<Video[]>;
  search(query: SearchQuery, ctx: CallContext): Promise<Page<SearchHit>>;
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

`CallContext` carries workflow budget, abort signal and an opaque authorization reference; adapters resolve credentials internally. `Page<T>` contains items and optional next token; `PageRequest` limits page size to 50. Video includes ID, channel ID, title, optional tags/description/language/publishedAt/durationSeconds and live state. Channel includes ID, title, description and uploads playlist ID. Missing optional fields stay absent, not fabricated. Provider failures are typed (invalid input, missing, auth, quota, rate limit, timeout, upstream); transport error details are sanitized. Writes do not retry and are callable only from Lane C's approved workflow. Use per-request account data, never persistent cache.

## Options considered

| Option | Pros | Cons |
| --- | --- | --- |
| Proposed design | Bounded, testable, traceable | Requires integration and review |
| Direct SDK calls in tools|Less abstraction|Hard to mock; policy duplicated |

## Consequences

Contract tests for both adapters; fixture pagination and error injection; coordinate signatures and error taxonomy with A/C.

## Brain notes cited (SB-3)

- [youtube-api-read-methods](../../brain/inbox/youtube-api-read-methods.md)
- [Quota costs](../../brain/inbox/youtube-quota-costs.md)
- [Input and errors](../../brain/inbox/youtube-ids-and-errors.md)

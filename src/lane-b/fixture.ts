import { validateVideoId, validateChannelId } from "./input.js";
import {
  invalid,
  pageSize,
  ProviderFailure,
  type CallContext,
  type Channel,
  type Page,
  type PageRequest,
  type Playlist,
  type PlaylistItem,
  type SearchHit,
  type SearchQuery,
  type Subscription,
  type Video,
  type YouTubeProvider,
} from "./provider.js";
export interface Fixtures {
  videos: Video[];
  channels: Channel[];
  handles?: Record<string, string>;
  uploads?: Record<string, string[]>;
  likedIds?: string[];
  subscriptions?: Subscription[];
  playlists?: Playlist[];
  myChannelId?: string;
}
export class FixtureProvider implements YouTubeProvider {
  private readonly data: Fixtures;
  private serial = 0;
  constructor(data: Fixtures) {
    this.data = structuredClone(data);
  }
  private check(ctx: CallContext) {
    if (ctx.signal?.aborted) throw new ProviderFailure("timeout", "Request cancelled");
  }
  private page<T>(values: T[], p: PageRequest): Page<T> {
    const size = pageSize(p);
    const offset = p.pageToken === undefined ? 0 : Number(p.pageToken);
    if (!Number.isSafeInteger(offset) || offset < 0 || offset > values.length)
      invalid("Invalid fixture page token");
    return {
      items: structuredClone(values.slice(offset, offset + size)),
      ...(offset + size < values.length ? { nextToken: String(offset + size) } : {}),
    };
  }
  async videosByIds(ids: readonly string[], ctx: CallContext) {
    this.check(ctx);
    if (ids.length > 50) invalid("At most 50 IDs");
    ids.forEach(validateVideoId);
    return structuredClone(this.data.videos.filter((v) => ids.includes(v.id)));
  }
  async channelsByIds(ids: readonly string[], ctx: CallContext) {
    this.check(ctx);
    if (ids.length > 50) invalid("At most 50 IDs");
    ids.forEach(validateChannelId);
    return structuredClone(this.data.channels.filter((v) => ids.includes(v.id)));
  }
  async channelByHandle(handle: string, ctx: CallContext) {
    this.check(ctx);
    return structuredClone(
      this.data.channels.find((c) => c.id === this.data.handles?.[handle]) ?? null,
    );
  }
  async search(q: SearchQuery, ctx: CallContext): Promise<Page<SearchHit>> {
    this.check(ctx);
    pageSize(q);
    if (ctx.workflow.searchAttempts >= 2)
      throw new ProviderFailure("quota", "Workflow search limit exceeded");
    ctx.workflow.searchAttempts++;
    const terms = q.query.toLowerCase().split(/\s+/);
    const items = (q.type === "video" ? this.data.videos : this.data.channels)
      .filter((v) =>
        terms.some((t) => `${v.title} ${v.description ?? ""}`.toLowerCase().includes(t)),
      )
      .map((v) => ({ id: v.id, type: q.type }));
    return this.page(items, q);
  }
  async playlistItems(id: string, p: PageRequest, ctx: CallContext): Promise<Page<PlaylistItem>> {
    this.check(ctx);
    return this.page(
      (this.data.uploads?.[id] ?? []).map((videoId) => ({ videoId })),
      p,
    );
  }
  async likedVideos(p: PageRequest, ctx: CallContext) {
    this.check(ctx);
    return this.page(
      this.data.videos.filter((v) => this.data.likedIds?.includes(v.id)),
      p,
    );
  }
  async subscriptions(p: PageRequest, ctx: CallContext) {
    this.check(ctx);
    return this.page(this.data.subscriptions ?? [], p);
  }
  async accountPlaylists(p: PageRequest, ctx: CallContext) {
    this.check(ctx);
    return this.page(this.data.playlists ?? [], p);
  }
  async myChannel(ctx: CallContext) {
    this.check(ctx);
    return structuredClone(this.data.channels.find((c) => c.id === this.data.myChannelId) ?? null);
  }
  async createPrivatePlaylist(title: string, ctx: CallContext) {
    this.check(ctx);
    const p = { id: `fixture-playlist-${++this.serial}`, title };
    (this.data.playlists ??= []).push(p);
    return { ...p };
  }
  async insertPlaylistItem(playlistId: string, videoId: string, ctx: CallContext) {
    this.check(ctx);
    if (!this.data.videos.some((v) => v.id === videoId))
      throw new ProviderFailure("missing", "Video unavailable", "videoNotFound", 404);
    if (!this.data.playlists?.some((p) => p.id === playlistId))
      throw new ProviderFailure("missing", "Playlist unavailable", "playlistNotFound", 404);
    const uploads = (this.data.uploads ??= {});
    (uploads[playlistId] ??= []).push(videoId);
  }
}

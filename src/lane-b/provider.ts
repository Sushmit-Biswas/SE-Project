export type FailureCategory =
  "invalid input" | "missing" | "auth" | "quota" | "rate limit" | "timeout" | "upstream";
export class ProviderFailure extends Error {
  constructor(
    public readonly category: FailureCategory,
    message: string,
    public readonly reason?: string,
    public readonly httpStatus?: number,
  ) {
    super(message);
    this.name = "ProviderFailure";
  }
}
export interface Video {
  id: string;
  channelId: string;
  title: string;
  channelTitle?: string;
  categoryId?: string;
  tags?: string[];
  description?: string;
  language?: string;
  publishedAt?: string;
  durationSeconds?: number;
  liveState?: string;
}
export interface Channel {
  id: string;
  title: string;
  description?: string;
  uploadsPlaylistId?: string;
}
export interface Playlist {
  id: string;
  title: string;
  publishedAt?: string;
}
export interface PlaylistItem {
  videoId: string;
}
export interface Subscription {
  channelId: string;
  title: string;
  publishedAt?: string;
}
export interface SearchHit {
  id: string;
  type: "video" | "channel";
}
export interface PageRequest {
  pageSize?: number;
  pageToken?: string;
}
export interface Page<T> {
  items: T[];
  nextToken?: string;
}
export interface SearchQuery extends PageRequest {
  query: string;
  type: "video" | "channel";
  /**
   * Asks YouTube for results most relevant to this language, a lower-case two-letter ISO 639-1
   * code. It is a hint, not a filter: other languages can still appear. No extra quota.
   */
  relevanceLanguage?: string;
}
export interface WorkflowBudget {
  searchAttempts: number;
}
export interface Reservation {
  readonly id: string;
}
export interface CallContext {
  workflow: WorkflowBudget;
  signal?: AbortSignal;
  authorization?: unknown;
  reservation?: Reservation;
  bypassCache?: boolean;
}
export interface YouTubeProvider {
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
export function invalid(message: string): never {
  throw new ProviderFailure("invalid input", message);
}
export function pageSize(page: PageRequest): number {
  const n = page.pageSize ?? 50;
  if (!Number.isInteger(n) || n < 1 || n > 50) invalid("Page size must be 1–50");
  return n;
}

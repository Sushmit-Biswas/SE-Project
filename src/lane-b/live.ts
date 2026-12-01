import { PublicCache } from "./cache.js";
import { parseDuration, validateChannelId, validateVideoId } from "./input.js";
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
import { methodCost, type Method, type QuotaTracker } from "./quota.js";
type Obj = Record<string, unknown>;
const obj = (x: unknown): Obj =>
  x && typeof x === "object" && !Array.isArray(x) ? (x as Obj) : {};
const str = (x: unknown): string | undefined => (typeof x === "string" ? x : undefined);
const arr = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);
function required(x: unknown): string {
  if (typeof x !== "string" || !x)
    throw new ProviderFailure("upstream", "Unexpected YouTube response");
  return x;
}
function optional<K extends string>(key: K, value: string | undefined): Partial<Record<K, string>> {
  return value === undefined ? {} : ({ [key]: value } as Record<K, string>);
}
function video(x: unknown): Video {
  const o = obj(x),
    s = obj(o.snippet),
    d = obj(o.contentDetails);
  let durationSeconds: number | undefined;
  try {
    if (typeof d.duration === "string") durationSeconds = parseDuration(d.duration);
  } catch {
    /* unknown duration */
  }
  return {
    id: required(o.id),
    channelId: required(s.channelId),
    title: required(s.title),
    ...optional("channelTitle", str(s.channelTitle)),
    ...optional("categoryId", str(s.categoryId)),
    ...optional("description", str(s.description)),
    ...optional("publishedAt", str(s.publishedAt)),
    ...optional("language", str(s.defaultLanguage) ?? str(s.defaultAudioLanguage)),
    ...optional("liveState", str(s.liveBroadcastContent)),
    ...(Array.isArray(s.tags)
      ? { tags: s.tags.filter((t): t is string => typeof t === "string") }
      : {}),
    ...(durationSeconds === undefined ? {} : { durationSeconds }),
  };
}
function channel(x: unknown): Channel {
  const o = obj(x),
    s = obj(o.snippet);
  return {
    id: required(o.id),
    title: required(s.title),
    ...optional("description", str(s.description)),
    ...optional("uploadsPlaylistId", str(obj(obj(o.contentDetails).relatedPlaylists).uploads)),
  };
}
function playlist(x: unknown): Playlist {
  const o = obj(x);
  return {
    id: required(o.id),
    title: required(obj(o.snippet).title),
    ...optional("publishedAt", str(obj(o.snippet).publishedAt)),
  };
}
function page<T>(o: Obj, map: (v: unknown) => T): Page<T> {
  if (!Array.isArray(o.items)) throw new ProviderFailure("upstream", "Unexpected YouTube response");
  return { items: o.items.map(map), ...optional("nextToken", str(o.nextPageToken)) };
}
function params(p: PageRequest): Record<string, string> {
  return { maxResults: String(pageSize(p)), ...(p.pageToken ? { pageToken: p.pageToken } : {}) };
}
function apiError(status: number, body: Obj): ProviderFailure {
  const r = str(obj(arr(obj(body.error).errors)[0]).reason);
  const category =
    r === "quotaExceeded" || r === "dailyLimitExceeded"
      ? "quota"
      : status === 429 || r === "rateLimitExceeded" || r === "userRateLimitExceeded"
        ? "rate limit"
        : status === 401 || status === 403
          ? "auth"
          : status === 404 ||
              ["videoNotFound", "channelNotFound", "playlistNotFound"].includes(r ?? "")
            ? "missing"
            : status === 400
              ? "invalid input"
              : "upstream";
  return new ProviderFailure(category, `YouTube request failed (${category})`, r, status);
}
export interface LiveOptions {
  quota: QuotaTracker;
  apiKey: () => Promise<string> | string;
  accessToken: (reference: unknown, write: boolean) => Promise<string> | string;
  fetch?: typeof fetch;
}
export class LiveProvider implements YouTubeProvider {
  private readonly cache = new PublicCache<Video | Channel>();
  constructor(private readonly options: LiveOptions) {}
  clearCache() {
    this.cache.clear();
  }
  private async call(
    method: Method,
    p: Record<string, string>,
    ctx: CallContext,
    account = false,
    body?: Obj,
  ): Promise<Obj> {
    if (ctx.signal?.aborted) throw new ProviderFailure("timeout", "Request cancelled");
    const [resource, action] = method.split(".");
    const url = new URL(`https://www.googleapis.com/youtube/v3/${resource}`);
    for (const [k, v] of Object.entries(p)) url.searchParams.set(k, v);
    const headers: Record<string, string> = {};
    if (account && ctx.authorization === undefined)
      throw new ProviderFailure("auth", "Account authorization required");
    try {
      const value = account
        ? await this.options.accessToken(ctx.authorization, action === "insert")
        : await this.options.apiKey();
      if (!value || !value.trim() || /^\$\{.*\}$/.test(value)) throw new Error();
      if (account) headers.Authorization = `Bearer ${value}`;
      else url.searchParams.set("key", value);
    } catch (error) {
      // A sign-in or settings problem has a fixed message that says what to do ("run `auth login`").
      // It is passed on unchanged, so the user is not told only that authorization is unavailable
      // (#29). It is matched by name because the provider must not import the auth module.
      if (error instanceof Error && (error.name === "AuthError" || error.name === "ConfigError")) {
        throw error;
      }
      throw new ProviderFailure("auth", "Required YouTube authorization is unavailable");
    }
    const cost = methodCost(method);
    const own = ctx.reservation === undefined;
    const reservation =
      ctx.reservation ?? (await this.options.quota.reserve(cost.bucket, cost.units, ctx.workflow));
    try {
      if (ctx.signal?.aborted) throw new ProviderFailure("timeout", "Request cancelled");
      await this.options.quota.consume(reservation, method, ctx.workflow);
      const timeout = AbortSignal.timeout(10_000);
      const signal = ctx.signal ? AbortSignal.any([ctx.signal, timeout]) : timeout;
      let response: Response;
      let data: Obj;
      try {
        response = await (this.options.fetch ?? fetch)(url, {
          method: body ? "POST" : "GET",
          headers: { ...headers, ...(body ? { "Content-Type": "application/json" } : {}) },
          ...(body ? { body: JSON.stringify(body) } : {}),
          signal,
          redirect: "error",
        });
        data = obj(await response.json());
      } catch {
        throw new ProviderFailure(
          signal.aborted ? "timeout" : "upstream",
          signal.aborted
            ? "YouTube request timed out or was cancelled"
            : "YouTube transport or response failure",
        );
      }
      if (!response.ok) throw apiError(response.status, data);
      return data;
    } finally {
      if (own) await this.options.quota.release(reservation);
    }
  }
  private async lookup<T extends Video | Channel>(
    ids: readonly string[],
    ctx: CallContext,
    kind: "video" | "channel",
    map: (x: unknown) => T,
  ): Promise<T[]> {
    if (ids.length > 50) invalid("At most 50 IDs");
    const unique = [...new Set(ids)];
    unique.forEach(kind === "video" ? validateVideoId : validateChannelId);
    const found = new Map<string, T>();
    const missing: string[] = [];
    for (const id of unique) {
      const cached = ctx.bypassCache ? undefined : this.cache.get(`${kind}:v1:${id}`);
      if (cached) found.set(id, cached as T);
      else missing.push(id);
    }
    if (missing.length) {
      const data = await this.call(
        kind === "video" ? "videos.list" : "channels.list",
        { part: "snippet,contentDetails", id: missing.join(",") },
        ctx,
      );
      for (const item of page(data, map).items) {
        found.set(item.id, item);
        this.cache.put(`${kind}:v1:${item.id}`, item);
      }
    }
    return unique.flatMap((id) => {
      const v = found.get(id);
      return v ? [v] : [];
    });
  }
  videosByIds(ids: readonly string[], ctx: CallContext) {
    return this.lookup(ids, ctx, "video", video);
  }
  channelsByIds(ids: readonly string[], ctx: CallContext) {
    return this.lookup(ids, ctx, "channel", channel);
  }
  async channelByHandle(handle: string, ctx: CallContext) {
    if (!/^@[^\s/\\?#@]+$/u.test(handle) || handle.length > 101) invalid("Invalid handle");
    return (
      page(
        await this.call(
          "channels.list",
          { part: "snippet,contentDetails", forHandle: handle },
          ctx,
        ),
        channel,
      ).items[0] ?? null
    );
  }
  async search(q: SearchQuery, ctx: CallContext): Promise<Page<SearchHit>> {
    if (!q.query.trim() || q.query.length > 2048 || !["video", "channel"].includes(q.type))
      invalid("Invalid search");
    if (q.relevanceLanguage !== undefined && !/^[a-z]{2}$/.test(q.relevanceLanguage))
      invalid("Invalid search language");
    return page(
      await this.call(
        "search.list",
        {
          part: "snippet",
          q: q.query,
          type: q.type,
          ...(q.relevanceLanguage === undefined ? {} : { relevanceLanguage: q.relevanceLanguage }),
          ...params(q),
        },
        ctx,
      ),
      (x) => ({
        id: required(obj(obj(x).id)[q.type === "video" ? "videoId" : "channelId"]),
        type: q.type,
      }),
    );
  }
  async playlistItems(id: string, p: PageRequest, ctx: CallContext): Promise<Page<PlaylistItem>> {
    if (!/^[\w-]{1,150}$/.test(id)) invalid("Invalid playlist ID");
    return page(
      await this.call(
        "playlistItems.list",
        { part: "contentDetails", playlistId: id, ...params(p) },
        ctx,
        ctx.authorization !== undefined,
      ),
      (x) => ({ videoId: required(obj(obj(x).contentDetails).videoId) }),
    );
  }
  async likedVideos(p: PageRequest, ctx: CallContext) {
    return page(
      await this.call(
        "videos.list",
        { part: "snippet,contentDetails", myRating: "like", ...params(p) },
        ctx,
        true,
      ),
      video,
    );
  }
  async subscriptions(p: PageRequest, ctx: CallContext): Promise<Page<Subscription>> {
    return page(
      await this.call(
        "subscriptions.list",
        { part: "snippet", mine: "true", ...params(p) },
        ctx,
        true,
      ),
      (x) => ({
        channelId: required(obj(obj(obj(x).snippet).resourceId).channelId),
        title: required(obj(obj(x).snippet).title),
        ...optional("publishedAt", str(obj(obj(x).snippet).publishedAt)),
      }),
    );
  }
  async accountPlaylists(p: PageRequest, ctx: CallContext) {
    return page(
      await this.call("playlists.list", { part: "snippet", mine: "true", ...params(p) }, ctx, true),
      playlist,
    );
  }
  async myChannel(ctx: CallContext) {
    return (
      page(
        await this.call(
          "channels.list",
          { part: "snippet,contentDetails", mine: "true" },
          ctx,
          true,
        ),
        channel,
      ).items[0] ?? null
    );
  }
  async createPrivatePlaylist(title: string, ctx: CallContext) {
    if (!title.trim() || title.length > 150) invalid("Invalid playlist title");
    return playlist(
      await this.call("playlists.insert", { part: "snippet,status" }, ctx, true, {
        snippet: { title },
        status: { privacyStatus: "private" },
      }),
    );
  }
  async insertPlaylistItem(playlistId: string, videoId: string, ctx: CallContext) {
    validateVideoId(videoId);
    if (!/^[\w-]{1,150}$/.test(playlistId)) invalid("Invalid playlist ID");
    await this.call("playlistItems.insert", { part: "snippet" }, ctx, true, {
      snippet: { playlistId, resourceId: { kind: "youtube#video", videoId } },
    });
  }
}

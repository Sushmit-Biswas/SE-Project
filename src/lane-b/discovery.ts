import { parseChannel, parseVideoId, readableDuration, resultLimit } from "./input.js";
import {
  ProviderFailure,
  type CallContext,
  type Channel,
  type Video,
  type YouTubeProvider,
} from "./provider.js";
const stop = new Set([
  "the",
  "and",
  "for",
  "with",
  "from",
  "this",
  "that",
  "you",
  "your",
  "are",
  "how",
  "what",
  "video",
]);
export function words(text: string): string[] {
  return [
    ...new Set(
      text
        .normalize("NFKC")
        .toLowerCase()
        .match(/[\p{L}\p{N}]+/gu) ?? [],
    ),
  ].filter((t) => t.length > 1 && !stop.has(t));
}
const text = (v: Video) => [v.title, ...(v.tags ?? []), v.description ?? ""].join(" ");
const terms = (v: Video) => words([v.title, ...(v.tags ?? [])].join(" ")).slice(0, 5);
export function rankLiteral<T extends { id: string }>(
  source: string[],
  candidates: T[],
  getText: (x: T) => string,
) {
  return candidates
    .map((value) => {
      const set = new Set(words(getText(value)));
      return { value, matchedWords: source.filter((t) => set.has(t)) };
    })
    .filter((x) => x.matchedWords.length > 0)
    .sort((a, b) => {
      for (const t of source) {
        const diff = Number(b.matchedWords.includes(t)) - Number(a.matchedWords.includes(t));
        if (diff) return diff;
      }
      return a.value.id < b.value.id ? -1 : a.value.id > b.value.id ? 1 : 0;
    });
}
// Synthetic-fixture benchmark only; never returned as a live metric.
export function fixtureCosine(source: string, candidates: string[]): number[] {
  const docs = [source, ...candidates].map((x) =>
    (
      x
        .normalize("NFKC")
        .toLowerCase()
        .match(/[\p{L}\p{N}]+/gu) ?? []
    ).filter((t) => t.length > 1 && !stop.has(t)),
  );
  const vocab = [...new Set(docs.flat())];
  const vectors = docs.map((d) =>
    vocab.map(
      (t) =>
        d.filter((x) => x === t).length *
        (Math.log((1 + docs.length) / (1 + docs.filter((x) => x.includes(t)).length)) + 1),
    ),
  );
  const a = vectors[0] ?? [];
  return vectors.slice(1).map((b) => {
    const norm = Math.hypot(...a) * Math.hypot(...b);
    return norm ? a.reduce((sum, x, i) => sum + x * (b[i] ?? 0), 0) / norm : 0;
  });
}
/**
 * Topic words for a channel search (#34): the words most common in the channel's recent uploads,
 * then, only when there are no uploads, the words of `fallbackText`. Words in `skip` are left out.
 * Ties keep first-seen order, so the result is the same every time.
 */
export function channelTopicWords(
  videos: readonly Video[],
  fallbackText: string,
  count: number,
  skip: ReadonlySet<string> = new Set(),
): string[] {
  const tally = new Map<string, number>();
  for (const video of videos) {
    for (const word of words([video.title, ...(video.tags ?? [])].join(" "))) {
      if (!skip.has(word)) tally.set(word, (tally.get(word) ?? 0) + 1);
    }
  }
  if (tally.size === 0) {
    for (const word of words(fallbackText)) if (!skip.has(word)) tally.set(word, 1);
  }
  return [...tally.entries()]
    .sort((x, y) => y[1] - x[1])
    .slice(0, count)
    .map(([word]) => word);
}
const fresh = (): CallContext => ({ workflow: { searchAttempts: 0 } });
function missing(): never {
  throw new ProviderFailure("missing", "Requested YouTube resource unavailable");
}
export class DiscoveryService {
  constructor(private readonly provider: YouTubeProvider) {}
  async summariseVideo(input: string, ctx: CallContext = fresh()) {
    const id = parseVideoId(input);
    const v = (await this.provider.videosByIds([id], ctx))[0];
    if (!v) missing();
    return {
      ...v,
      ...(v.description === undefined ? {} : { description: v.description.slice(0, 500) }),
      ...(v.durationSeconds === undefined
        ? {}
        : { durationReadable: readableDuration(v.durationSeconds) }),
      source: "YouTube metadata only; no transcript or video analysis",
    };
  }
  async findSimilarVideos(input: string, limit = 10, ctx: CallContext = fresh()) {
    const id = parseVideoId(input);
    resultLimit(limit, 25);
    const source = (await this.provider.videosByIds([id], ctx))[0];
    if (!source) missing();
    const query = terms(source);
    if (!query.length) return [];
    const ids = new Set<string>();
    let token: string | undefined;
    for (let i = 0; i < 2; i++) {
      const p = await this.provider.search(
        {
          query: query.join(" "),
          type: "video",
          pageSize: 50,
          ...(token ? { pageToken: token } : {}),
        },
        ctx,
      );
      for (const hit of p.items) {
        if (hit.id !== id && ids.size < 50) ids.add(hit.id);
      }
      token = p.nextToken;
      if (!token || ids.size >= 50) break;
    }
    const candidates = (await this.provider.videosByIds([...ids], ctx)).filter(
      (v) => v.id !== id && v.liveState !== "live" && v.liveState !== "upcoming",
    );
    return rankLiteral(words(text(source)), candidates, text)
      .slice(0, limit)
      .map(({ value, matchedWords }, i) => ({
        ...value,
        ...(value.durationSeconds === undefined
          ? {}
          : { durationReadable: readableDuration(value.durationSeconds) }),
        rank: i + 1,
        matchedWords,
        reason: `Local discovery: shared words ${matchedWords.join(", ")}`,
      }));
  }
  async findSimilarChannels(input: string, limit = 10, ctx: CallContext = fresh()) {
    const target = parseChannel(input);
    resultLimit(limit, 10);
    const source =
      "id" in target
        ? (await this.provider.channelsByIds([target.id], ctx))[0]
        : await this.provider.channelByHandle(target.handle, ctx);
    if (!source) missing();
    const sample = async (c: Channel) =>
      c.uploadsPlaylistId
        ? (await this.provider.playlistItems(c.uploadsPlaylistId, { pageSize: 3 }, ctx)).items
            .slice(0, 3)
            .map((i) => i.videoId)
        : [];
    const sourceIds = await sample(source);
    const sourceVideos = await this.provider.videosByIds(sourceIds, ctx);
    const sourceText = [source.title, source.description ?? "", ...sourceVideos.map(text)].join(
      " ",
    );
    // At most two searches (FR-11). A query that starts with the channel's own name can find only
    // that channel, which is then removed and leaves nothing (#34). So: first the most common
    // words of its recent uploads, then, if that found nothing but the source, one broader retry
    // with fewer words and without the channel's own name.
    const fallback = `${source.title} ${source.description ?? ""}`;
    const ownName = new Set(words(source.title));
    const attempts = [
      channelTopicWords(sourceVideos, fallback, 5),
      channelTopicWords(sourceVideos, fallback, 3, ownName),
    ];
    const tried = new Set<string>();
    let ids: string[] = [];
    for (const topic of attempts) {
      const query = topic.join(" ");
      if (!query || tried.has(query)) continue;
      tried.add(query);
      const p = await this.provider.search({ query, type: "channel", pageSize: 10 }, ctx);
      ids = [...new Set(p.items.map((h) => h.id))].filter((id) => id !== source.id).slice(0, 10);
      if (ids.length > 0) break;
    }
    const channels = ids.length === 0 ? [] : await this.provider.channelsByIds(ids, ctx);
    const samples = new Map<string, string[]>();
    for (const c of channels) samples.set(c.id, await sample(c));
    const videos = await this.provider.videosByIds(
      [...new Set([...samples.values()].flat())].slice(0, 50),
      ctx,
    );
    const byId = new Map(videos.map((v) => [v.id, v]));
    const details = (c: Channel) =>
      (samples.get(c.id) ?? []).flatMap((id) => {
        const v = byId.get(id);
        return v ? [v] : [];
      });
    return rankLiteral(words(sourceText), channels, (c) =>
      [c.title, c.description ?? "", ...details(c).map(text)].join(" "),
    )
      .slice(0, limit)
      .map(({ value, matchedWords }, i) => ({
        ...value,
        rank: i + 1,
        matchedWords,
        reason: `Local discovery: shared words ${matchedWords.join(", ")}${details(value).length === 0 ? "; channel metadata only (no recent uploads available)" : ""}`,
      }));
  }
}

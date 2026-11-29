// Account-based video recommendations (FR-04, SRS §3.2, §3.5, §4.2, NFR-03, NFR-04).
import type { AuthService } from "../auth/auth-service.js";
import type { DiscoveryService } from "../lane-b/discovery.js";
import { words } from "../lane-b/discovery.js";
import { readableDuration, resultLimit, validateChannelId } from "../lane-b/input.js";
import { invalid, type CallContext, type Video, type YouTubeProvider } from "../lane-b/provider.js";
import {
  ACCOUNT_READ_AUTHORIZATION,
  MAX_CANDIDATE_VIDEOS,
  collectAccountSnapshot,
  fetchVideosByIdChunks,
  safeText,
  type AccountSnapshot,
  type AccountSource,
} from "./read-helpers.js";

const DEFAULT_RECOMMENDATION_LIMIT = 10;
const MAX_RECOMMENDATION_LIMIT = 25;
const MAX_SUBSCRIPTION_CHANNELS_SAMPLED = 10;
const SUBSCRIPTION_UPLOADS_PER_CHANNEL = 5;
const VALID_SOURCES = new Set<AccountSource>(["liked_videos", "subscriptions", "playlists"]);

export interface RecommendationOptions {
  limit?: number;
  sources?: readonly AccountSource[];
}

export interface RecommendedVideo {
  videoId: string;
  title: string;
  channelId: string;
  channelTitle?: string;
  durationSeconds?: number;
  durationReadable?: string;
  rank: number;
  score: number;
  matchedTerms: string[];
  profileSources: AccountSource[];
  explanation: string;
}

export interface RecommendationResult {
  recommendations: RecommendedVideo[];
  insufficientData: boolean;
  sourcesUsed: AccountSource[];
  truncatedSources: string[];
  candidatesScored: number;
  excludedExistingCount: number;
  notes: string[];
}

export interface RecommendationServiceDeps {
  provider: Pick<
    YouTubeProvider,
    | "likedVideos"
    | "subscriptions"
    | "accountPlaylists"
    | "playlistItems"
    | "channelsByIds"
    | "videosByIds"
    | "search"
  >;
  discovery: Pick<DiscoveryService, "findSimilarVideos">;
  auth: Pick<AuthService, "requireScope">;
}

export class RecommendationService {
  constructor(private readonly deps: RecommendationServiceDeps) {}

  async recommend(
    options: RecommendationOptions = {},
    signal?: AbortSignal,
  ): Promise<RecommendationResult> {
    const limit =
      options.limit === undefined
        ? DEFAULT_RECOMMENDATION_LIMIT
        : resultLimit(options.limit, MAX_RECOMMENDATION_LIMIT);
    const sources = parseSources(options.sources);

    await this.deps.auth.requireScope("read");

    const ctx: CallContext = {
      workflow: { searchAttempts: 0 },
      authorization: ACCOUNT_READ_AUTHORIZATION,
      ...(signal === undefined ? {} : { signal }),
    };

    const snapshot = await collectAccountSnapshot(this.deps.provider, ctx, {
      includeLikes: sources.includes("liked_videos"),
      includeSubscriptions: sources.includes("subscriptions"),
      includePlaylists: sources.includes("playlists"),
    });

    const { sourcesUsed, truncatedSources, existingVideoIds, termWeights, subscribedChannelIds } =
      summarizeProfile(snapshot, sources);

    if (sourcesUsed.length === 0) {
      return {
        recommendations: [],
        insufficientData: true,
        sourcesUsed: [],
        truncatedSources,
        candidatesScored: 0,
        excludedExistingCount: 0,
        notes: [
          "Not enough account data (no liked videos, subscriptions, or playlists found in the selected sources) to suggest videos.",
        ],
      };
    }

    const candidates = await this.collectCandidates(snapshot, existingVideoIds, ctx);
    const pool: Video[] = [];
    let excludedExistingCount = 0;

    for (const video of candidates) {
      if (video.liveState === "live" || video.liveState === "upcoming") continue;
      if (existingVideoIds.has(video.id)) {
        excludedExistingCount++;
        continue;
      }
      pool.push(video);
      if (pool.length >= MAX_CANDIDATE_VIDEOS) break;
    }

    const scored = scoreCandidates(pool, termWeights, subscribedChannelIds);
    const recommendations: RecommendedVideo[] = scored.slice(0, limit).map((entry, idx) => {
      const { video, score, matchedTerms } = entry;
      const subscribedMatch = subscribedChannelIds.has(video.channelId);
      const profileSources = sourcesForMatch(snapshot, matchedTerms, subscribedMatch, sourcesUsed);
      const reasonParts: string[] = [];
      if (subscribedMatch) reasonParts.push("from a subscribed channel");
      if (matchedTerms.length > 0) {
        reasonParts.push(`matches profile interests (${matchedTerms.slice(0, 4).join(", ")})`);
      } else if (!subscribedMatch) {
        reasonParts.push("related to your saved account activity");
      }

      const item: RecommendedVideo = {
        videoId: video.id,
        title: safeText(video.title, video.id),
        channelId: video.channelId,
        rank: idx + 1,
        score,
        matchedTerms,
        profileSources,
        explanation: `Suggested because it is ${reasonParts.join(" and ")}.`,
      };
      if (video.channelTitle !== undefined) {
        item.channelTitle = safeText(video.channelTitle);
      }
      if (video.durationSeconds !== undefined) {
        item.durationSeconds = video.durationSeconds;
        item.durationReadable = readableDuration(video.durationSeconds);
      }
      return item;
    });

    const notes: string[] = [
      `Used account sources: ${sourcesUsed.join(", ")}.`,
      "Ranked using local video metadata overlap and subscriptions only; no watch history was accessed.",
    ];
    if (truncatedSources.length > 0) {
      notes.push(`Bounded by SRS limits on: ${truncatedSources.join(", ")}.`);
    }
    if (recommendations.length === 0) {
      notes.push("No unseen candidate videos remained after filtering existing account items.");
    }

    return {
      recommendations,
      insufficientData: recommendations.length === 0,
      sourcesUsed,
      truncatedSources,
      candidatesScored: pool.length,
      excludedExistingCount,
      notes,
    };
  }

  private async collectCandidates(
    snapshot: AccountSnapshot,
    existingVideoIds: ReadonlySet<string>,
    ctx: CallContext,
  ): Promise<Video[]> {
    const byId = new Map<string, Video>();
    const addCandidate = (video: Video) => {
      if (!byId.has(video.id)) byId.set(video.id, video);
    };

    const seedVideo =
      snapshot.likedVideos[0] ??
      snapshot.inspectedPlaylists.flatMap((entry) =>
        entry.videoIds
          .map((id) => snapshot.playlistVideos.get(id))
          .filter((v): v is Video => v !== undefined),
      )[0];

    if (seedVideo !== undefined) {
      const similar = await this.deps.discovery.findSimilarVideos(seedVideo.id, 15, ctx);
      for (const hit of similar) {
        addCandidate(hit);
      }
    }

    const subChannelIds: string[] = [];
    for (const sub of snapshot.subscriptions) {
      if (subChannelIds.length >= MAX_SUBSCRIPTION_CHANNELS_SAMPLED) break;
      try {
        validateChannelId(sub.channelId);
        subChannelIds.push(sub.channelId);
      } catch {
        // Skip invalid channel IDs cleanly.
      }
    }

    if (subChannelIds.length > 0) {
      const channels = await this.deps.provider.channelsByIds(subChannelIds, ctx);
      const uploadVideoIds: string[] = [];
      for (const channel of channels) {
        if (!channel.uploadsPlaylistId) continue;
        const page = await this.deps.provider.playlistItems(
          channel.uploadsPlaylistId,
          { pageSize: SUBSCRIPTION_UPLOADS_PER_CHANNEL },
          ctx,
        );
        for (const item of page.items) {
          if (!existingVideoIds.has(item.videoId) && !byId.has(item.videoId)) {
            uploadVideoIds.push(item.videoId);
          }
        }
      }
      if (uploadVideoIds.length > 0) {
        const fetched = await fetchVideosByIdChunks(
          this.deps.provider,
          uploadVideoIds.slice(0, MAX_CANDIDATE_VIDEOS),
          ctx,
        );
        for (const video of fetched.values()) addCandidate(video);
      }
    }

    return [...byId.values()];
  }
}

function parseSources(sources: readonly AccountSource[] | undefined): AccountSource[] {
  if (sources === undefined) return ["liked_videos", "subscriptions", "playlists"];
  if (!Array.isArray(sources) || sources.length === 0) {
    invalid("At least one account source is required");
  }
  const unique: AccountSource[] = [];
  for (const src of sources) {
    if (!VALID_SOURCES.has(src)) invalid(`Unsupported account source: ${String(src)}`);
    if (!unique.includes(src)) unique.push(src);
  }
  return unique;
}

function summarizeProfile(snapshot: AccountSnapshot, selected: readonly AccountSource[]) {
  const sourcesUsed: AccountSource[] = [];
  const truncatedSources: string[] = [];
  const existingVideoIds = new Set<string>();
  const termWeights = new Map<string, number>();
  const subscribedChannelIds = new Set<string>();

  const bumpWords = (text: string, weight: number) => {
    for (const term of words(text)) {
      termWeights.set(term, (termWeights.get(term) ?? 0) + weight);
    }
  };

  if (selected.includes("liked_videos")) {
    if (snapshot.likedVideos.length > 0) sourcesUsed.push("liked_videos");
    if (snapshot.likedTruncated) truncatedSources.push("liked_videos");
    for (const video of snapshot.likedVideos) {
      existingVideoIds.add(video.id);
      bumpWords([video.title, ...(video.tags ?? []), video.description ?? ""].join(" "), 2);
    }
  }

  if (selected.includes("subscriptions")) {
    if (snapshot.subscriptions.length > 0) sourcesUsed.push("subscriptions");
    if (snapshot.subscriptionsTruncated) truncatedSources.push("subscriptions");
    for (const sub of snapshot.subscriptions) {
      subscribedChannelIds.add(sub.channelId);
      bumpWords(sub.title, 1);
    }
  }

  if (selected.includes("playlists")) {
    const playlistItemsCount = snapshot.inspectedPlaylists.reduce(
      (sum, entry) => sum + entry.videoIds.length,
      0,
    );
    if (snapshot.playlists.length > 0 && playlistItemsCount > 0) {
      sourcesUsed.push("playlists");
    }
    if (
      snapshot.playlistsTruncated ||
      snapshot.extraPlaylistsSkipped > 0 ||
      snapshot.inspectedPlaylists.some((p) => p.itemsTruncated)
    ) {
      truncatedSources.push("playlists");
    }
    for (const entry of snapshot.inspectedPlaylists) {
      bumpWords(entry.playlist.title, 1);
      for (const id of entry.videoIds) {
        existingVideoIds.add(id);
        const video = snapshot.playlistVideos.get(id);
        if (video !== undefined) {
          bumpWords([video.title, ...(video.tags ?? [])].join(" "), 1);
        }
      }
    }
  }

  return { sourcesUsed, truncatedSources, existingVideoIds, termWeights, subscribedChannelIds };
}

function scoreCandidates(
  candidates: readonly Video[],
  termWeights: ReadonlyMap<string, number>,
  subscribedChannelIds: ReadonlySet<string>,
) {
  return candidates
    .map((video) => {
      const candidateTerms = words(
        [video.title, ...(video.tags ?? []), video.description ?? ""].join(" "),
      );
      const matchedTerms: string[] = [];
      let score = subscribedChannelIds.has(video.channelId) ? 3 : 0;
      for (const term of candidateTerms) {
        const weight = termWeights.get(term);
        if (weight !== undefined) {
          matchedTerms.push(term);
          score += weight;
        }
      }
      return { video, score, matchedTerms };
    })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return a.video.id < b.video.id ? -1 : a.video.id > b.video.id ? 1 : 0;
    });
}

function sourcesForMatch(
  snapshot: AccountSnapshot,
  matchedTerms: readonly string[],
  subscribedMatch: boolean,
  sourcesUsed: readonly AccountSource[],
): AccountSource[] {
  const result: AccountSource[] = [];
  const matchedSet = new Set(matchedTerms);

  if (
    sourcesUsed.includes("liked_videos") &&
    snapshot.likedVideos.some((v) =>
      words([v.title, ...(v.tags ?? []), v.description ?? ""].join(" ")).some((t) =>
        matchedSet.has(t),
      ),
    )
  ) {
    result.push("liked_videos");
  }
  if (
    sourcesUsed.includes("subscriptions") &&
    (subscribedMatch ||
      snapshot.subscriptions.some((s) => words(s.title).some((t) => matchedSet.has(t))))
  ) {
    result.push("subscriptions");
  }
  if (
    sourcesUsed.includes("playlists") &&
    snapshot.inspectedPlaylists.some(
      (entry) =>
        words(entry.playlist.title).some((t) => matchedSet.has(t)) ||
        entry.videoIds.some((id) => {
          const video = snapshot.playlistVideos.get(id);
          return (
            video !== undefined &&
            words([video.title, ...(video.tags ?? [])].join(" ")).some((t) => matchedSet.has(t))
          );
        }),
    )
  ) {
    result.push("playlists");
  }

  return result.length > 0 ? result : [...sourcesUsed];
}

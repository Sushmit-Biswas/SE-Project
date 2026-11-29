// Account engagement analysis (FR-05, SRS §3.2, §3.5, §4.2, NFR-03, NFR-04).
import type { AuthService } from "../auth/auth-service.js";
import { readableDuration } from "../lane-b/input.js";
import type { CallContext, Video, YouTubeProvider } from "../lane-b/provider.js";
import {
  ACCOUNT_READ_AUTHORIZATION,
  MAX_ACCOUNT_RECORDS,
  MAX_ENGAGEMENT_PLAYLISTS,
  collectAccountSnapshot,
  safeText,
  type AccountSnapshot,
  type AccountSource,
} from "./read-helpers.js";

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

export interface ChannelSummary {
  channelId: string;
  channelTitle: string;
  likedVideosCount: number;
  playlistVideosCount: number;
  subscribed: boolean;
  totalInteractions: number;
}

export interface CategorySummary {
  categoryId: string;
  videoCount: number;
}

export interface PublishPeriodBucket {
  period: string;
  videoCount: number;
}

export interface ActivityComparison {
  datedCount: number;
  undatedCount: number;
  dateRange?: { earliest: string; latest: string };
  comparisonAvailable: boolean;
  recent30DaysCount?: number;
  previous30DaysCount?: number;
  delta?: number;
  note: string;
}

export interface LengthPreferences {
  shortUnder4Min: number;
  medium4To20Min: number;
  longOver20Min: number;
  unknownDurationCount: number;
  averageSeconds?: number;
  averageReadable?: string;
  medianSeconds?: number;
  medianReadable?: string;
  preferredBucket: "short" | "medium" | "long" | "unknown";
}

export interface EngagementReport {
  sourcesUsed: AccountSource[];
  counts: {
    likedVideos: number;
    subscriptions: number;
    accountPlaylistsTotal: number;
    playlistsInspected: number;
    playlistVideosInspected: number;
  };
  limitsApplied: {
    maxRecordsPerSource: number;
    maxPlaylistsInspected: number;
  };
  topChannels: ChannelSummary[];
  topCategories: {
    buckets: CategorySummary[];
    missingCategoryCount: number;
  };
  likedVideosByPublishDate: {
    groupedBy: "video_published_at";
    buckets: PublishPeriodBucket[];
    missingPublishDateCount: number;
  };
  activityChanges: {
    subscriptions: ActivityComparison;
    playlists: ActivityComparison;
  };
  preferredLengths: LengthPreferences;
  missingOrTruncated: string[];
  notes: string[];
}

export interface EngagementServiceDeps {
  provider: Pick<
    YouTubeProvider,
    "likedVideos" | "subscriptions" | "accountPlaylists" | "playlistItems" | "videosByIds"
  >;
  auth: Pick<AuthService, "requireScope">;
}

export class EngagementService {
  constructor(private readonly deps: EngagementServiceDeps) {}

  async analyse(signal?: AbortSignal): Promise<EngagementReport> {
    await this.deps.auth.requireScope("read");

    const ctx: CallContext = {
      workflow: { searchAttempts: 0 },
      authorization: ACCOUNT_READ_AUTHORIZATION,
      ...(signal === undefined ? {} : { signal }),
    };

    const snapshot = await collectAccountSnapshot(this.deps.provider, ctx);
    const sourcesUsed: AccountSource[] = [];
    if (snapshot.likedVideos.length > 0) sourcesUsed.push("liked_videos");
    if (snapshot.subscriptions.length > 0) sourcesUsed.push("subscriptions");
    if (snapshot.playlists.length > 0) sourcesUsed.push("playlists");

    const uniqueVideos = collectUniqueVideos(snapshot);
    const topChannels = summarizeChannels(snapshot);
    const topCategories = summarizeCategories(uniqueVideos);
    const likedVideosByPublishDate = groupLikesByPublishMonth(snapshot.likedVideos);
    const activityChanges = {
      subscriptions: summarizeDatedActivity(
        snapshot.subscriptions.map((s) => s.publishedAt),
        "subscriptions",
      ),
      playlists: summarizeDatedActivity(
        snapshot.playlists.map((p) => p.publishedAt),
        "playlists",
      ),
    };
    const preferredLengths = summarizeLengths(uniqueVideos);
    const missingOrTruncated = collectMissingAndTruncated(
      snapshot,
      topCategories.missingCategoryCount,
      likedVideosByPublishDate.missingPublishDateCount,
      preferredLengths.unknownDurationCount,
      activityChanges.subscriptions.undatedCount,
      activityChanges.playlists.undatedCount,
    );

    const playlistVideosInspected = snapshot.inspectedPlaylists.reduce(
      (sum, entry) => sum + entry.videoIds.length,
      0,
    );

    const notes: string[] = [
      "Engagement summary is based on available liked videos, subscriptions, and playlists only; YouTube watch history and watch time are not available or included.",
      "Liked videos are grouped by video publish date (publishedAt), not by when they were liked.",
    ];
    if (sourcesUsed.length === 0) {
      notes.push("No liked videos, subscriptions, or playlists were found on the account.");
    }

    return {
      sourcesUsed,
      counts: {
        likedVideos: snapshot.likedVideos.length,
        subscriptions: snapshot.subscriptions.length,
        accountPlaylistsTotal: snapshot.playlists.length,
        playlistsInspected: snapshot.inspectedPlaylists.length,
        playlistVideosInspected,
      },
      limitsApplied: {
        maxRecordsPerSource: MAX_ACCOUNT_RECORDS,
        maxPlaylistsInspected: MAX_ENGAGEMENT_PLAYLISTS,
      },
      topChannels,
      topCategories,
      likedVideosByPublishDate,
      activityChanges,
      preferredLengths,
      missingOrTruncated,
      notes,
    };
  }
}

function collectUniqueVideos(snapshot: AccountSnapshot): Video[] {
  const byId = new Map<string, Video>();
  for (const video of snapshot.likedVideos) byId.set(video.id, video);
  for (const entry of snapshot.inspectedPlaylists) {
    for (const id of entry.videoIds) {
      const video = snapshot.playlistVideos.get(id);
      if (video !== undefined && !byId.has(video.id)) {
        byId.set(video.id, video);
      }
    }
  }
  return [...byId.values()];
}

function summarizeChannels(snapshot: AccountSnapshot): ChannelSummary[] {
  const map = new Map<string, ChannelSummary>();
  const ensure = (channelId: string, titleHint?: string): ChannelSummary => {
    let entry = map.get(channelId);
    if (entry === undefined) {
      entry = {
        channelId,
        channelTitle: safeText(titleHint, channelId),
        likedVideosCount: 0,
        playlistVideosCount: 0,
        subscribed: false,
        totalInteractions: 0,
      };
      map.set(channelId, entry);
    } else if (entry.channelTitle === channelId && titleHint !== undefined) {
      entry.channelTitle = safeText(titleHint, channelId);
    }
    return entry;
  };

  for (const video of snapshot.likedVideos) {
    const entry = ensure(video.channelId, video.channelTitle);
    entry.likedVideosCount++;
    entry.totalInteractions++;
  }
  for (const sub of snapshot.subscriptions) {
    const entry = ensure(sub.channelId, sub.title);
    if (!entry.subscribed) {
      entry.subscribed = true;
      entry.totalInteractions++;
    }
  }
  for (const item of snapshot.inspectedPlaylists) {
    for (const id of item.videoIds) {
      const video = snapshot.playlistVideos.get(id);
      if (video === undefined) continue;
      const entry = ensure(video.channelId, video.channelTitle);
      entry.playlistVideosCount++;
      entry.totalInteractions++;
    }
  }

  return [...map.values()]
    .sort((a, b) => {
      if (b.totalInteractions !== a.totalInteractions) {
        return b.totalInteractions - a.totalInteractions;
      }
      return a.channelId < b.channelId ? -1 : a.channelId > b.channelId ? 1 : 0;
    })
    .slice(0, 10);
}

function summarizeCategories(videos: readonly Video[]) {
  const counts = new Map<string, number>();
  let missingCategoryCount = 0;
  for (const video of videos) {
    if (!video.categoryId) {
      missingCategoryCount++;
      continue;
    }
    counts.set(video.categoryId, (counts.get(video.categoryId) ?? 0) + 1);
  }
  const buckets = [...counts.entries()]
    .map(([categoryId, videoCount]) => ({ categoryId, videoCount }))
    .sort((a, b) =>
      b.videoCount !== a.videoCount
        ? b.videoCount - a.videoCount
        : a.categoryId < b.categoryId
          ? -1
          : 1,
    );
  return { buckets, missingCategoryCount };
}

function groupLikesByPublishMonth(likedVideos: readonly Video[]) {
  const counts = new Map<string, number>();
  let missingPublishDateCount = 0;

  for (const video of likedVideos) {
    const ms = video.publishedAt === undefined ? NaN : Date.parse(video.publishedAt);
    if (!Number.isFinite(ms)) {
      missingPublishDateCount++;
      continue;
    }
    const period = new Date(ms).toISOString().slice(0, 7);
    counts.set(period, (counts.get(period) ?? 0) + 1);
  }

  const buckets = [...counts.entries()]
    .map(([period, videoCount]) => ({ period, videoCount }))
    .sort((a, b) => (a.period < b.period ? 1 : a.period > b.period ? -1 : 0));

  return {
    groupedBy: "video_published_at" as const,
    buckets,
    missingPublishDateCount,
  };
}

function summarizeDatedActivity(
  dates: readonly (string | undefined)[],
  label: string,
): ActivityComparison {
  const parsed: number[] = [];
  let undatedCount = 0;

  for (const raw of dates) {
    const ms = raw === undefined ? NaN : Date.parse(raw);
    if (Number.isFinite(ms)) parsed.push(ms);
    else undatedCount++;
  }

  if (parsed.length === 0) {
    return {
      datedCount: 0,
      undatedCount,
      comparisonAvailable: false,
      note: `No ${label} include creation dates, so time-period comparison was skipped.`,
    };
  }

  parsed.sort((a, b) => a - b);
  const earliestMs = parsed[0] as number;
  const latestMs = parsed[parsed.length - 1] as number;
  const dateRange = {
    earliest: new Date(earliestMs).toISOString(),
    latest: new Date(latestMs).toISOString(),
  };

  if (latestMs - earliestMs < THIRTY_DAYS_MS) {
    return {
      datedCount: parsed.length,
      undatedCount,
      dateRange,
      comparisonAvailable: false,
      note: `Dated ${label} span less than 30 days, so earlier vs recent period comparison was skipped.`,
    };
  }

  const recentStart = latestMs - THIRTY_DAYS_MS;
  const prevStart = recentStart - THIRTY_DAYS_MS;
  let recent30DaysCount = 0;
  let previous30DaysCount = 0;
  for (const ms of parsed) {
    if (ms > recentStart) recent30DaysCount++;
    else if (ms > prevStart) previous30DaysCount++;
  }

  return {
    datedCount: parsed.length,
    undatedCount,
    dateRange,
    comparisonAvailable: true,
    recent30DaysCount,
    previous30DaysCount,
    delta: recent30DaysCount - previous30DaysCount,
    note: `Compared the last 30 days ending ${dateRange.latest.slice(0, 10)} against the preceding 30-day window.`,
  };
}

function summarizeLengths(videos: readonly Video[]): LengthPreferences {
  let shortUnder4Min = 0;
  let medium4To20Min = 0;
  let longOver20Min = 0;
  let unknownDurationCount = 0;
  const durations: number[] = [];

  for (const video of videos) {
    const sec = video.durationSeconds;
    if (sec === undefined || !Number.isFinite(sec) || sec < 0) {
      unknownDurationCount++;
      continue;
    }
    durations.push(sec);
    if (sec < 240) shortUnder4Min++;
    else if (sec <= 1200) medium4To20Min++;
    else longOver20Min++;
  }

  const preferredBucket: LengthPreferences["preferredBucket"] =
    durations.length === 0
      ? "unknown"
      : medium4To20Min >= shortUnder4Min && medium4To20Min >= longOver20Min
        ? "medium"
        : shortUnder4Min >= longOver20Min
          ? "short"
          : "long";

  const out: LengthPreferences = {
    shortUnder4Min,
    medium4To20Min,
    longOver20Min,
    unknownDurationCount,
    preferredBucket,
  };

  if (durations.length > 0) {
    durations.sort((a, b) => a - b);
    const total = durations.reduce((sum, x) => sum + x, 0);
    const avg = Math.round(total / durations.length);
    const mid = Math.floor(durations.length / 2);
    const med =
      durations.length % 2 === 1
        ? (durations[mid] as number)
        : Math.round(((durations[mid - 1] as number) + (durations[mid] as number)) / 2);
    out.averageSeconds = avg;
    out.averageReadable = readableDuration(avg);
    out.medianSeconds = med;
    out.medianReadable = readableDuration(med);
  }

  return out;
}

function collectMissingAndTruncated(
  snapshot: AccountSnapshot,
  missingCategoryCount: number,
  missingPublishDateCount: number,
  unknownDurationCount: number,
  undatedSubscriptions: number,
  undatedPlaylists: number,
): string[] {
  const issues: string[] = [];
  if (snapshot.likedTruncated) {
    issues.push(`Liked videos capped at ${MAX_ACCOUNT_RECORDS} records.`);
  }
  if (snapshot.subscriptionsTruncated) {
    issues.push(`Subscriptions capped at ${MAX_ACCOUNT_RECORDS} records.`);
  }
  if (snapshot.playlistsTruncated) {
    issues.push(`Playlist listing capped at ${MAX_ACCOUNT_RECORDS} records.`);
  }
  if (snapshot.extraPlaylistsSkipped > 0) {
    issues.push(
      `${snapshot.extraPlaylistsSkipped} playlist(s) were not inspected due to the ${MAX_ENGAGEMENT_PLAYLISTS}-playlist limit.`,
    );
  }
  if (snapshot.inspectedPlaylists.some((p) => p.itemsTruncated)) {
    issues.push("Playlist item reads reached the 200-record account cap.");
  }
  if (missingCategoryCount > 0) {
    issues.push(`${missingCategoryCount} video(s) lacked category metadata.`);
  }
  if (missingPublishDateCount > 0) {
    issues.push(`${missingPublishDateCount} liked video(s) lacked publish dates.`);
  }
  if (unknownDurationCount > 0) {
    issues.push(`${unknownDurationCount} video(s) lacked duration metadata.`);
  }
  if (undatedSubscriptions > 0) {
    issues.push(`${undatedSubscriptions} subscription(s) lacked creation timestamps.`);
  }
  if (undatedPlaylists > 0) {
    issues.push(`${undatedPlaylists} playlist(s) lacked creation timestamps.`);
  }
  return issues;
}

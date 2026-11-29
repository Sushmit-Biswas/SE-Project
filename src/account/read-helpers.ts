// Shared bounded account-read helpers and sanitization for FR-04 and FR-05 (SRS §3.2, NFR-03).
import { validateVideoId } from "../lane-b/input.js";
import type {
  CallContext,
  Page,
  PageRequest,
  Playlist,
  Subscription,
  Video,
  YouTubeProvider,
} from "../lane-b/provider.js";
import { sanitizeText } from "../playlist/sanitize.js";

/** SRS §3.2: at most 200 account records read per source. */
export const MAX_ACCOUNT_RECORDS = 200;
/** SRS §3.2: at most 4 playlists inspected for engagement / account sampling. */
export const MAX_ENGAGEMENT_PLAYLISTS = 4;
/** SRS §3.2: at most 50 candidate videos scored per recommendation request. */
export const MAX_CANDIDATE_VIDEOS = 50;
/** YouTube `videos.list` / `channels.list` ID batch limit. */
export const MAX_ID_BATCH = 50;
/** Independent upper bound on page iterations per source to guard against looping tokens. */
export const MAX_BOUNDED_PAGES = 20;

/**
 * Opaque authorization marker passed to `YouTubeProvider` for `youtube.readonly` calls.
 * Raw OAuth tokens never enter `src/account/` (NFR-01, NFR-02).
 */
export const ACCOUNT_READ_AUTHORIZATION = Object.freeze({ access: "read" });

export type AccountSource = "liked_videos" | "subscriptions" | "playlists";

export interface PagedResult<T> {
  items: T[];
  truncated: boolean;
}

export interface PlaylistInspection {
  playlist: Playlist;
  videoIds: string[];
  itemsTruncated: boolean;
}

export interface AccountSnapshot {
  likedVideos: Video[];
  likedTruncated: boolean;
  subscriptions: Subscription[];
  subscriptionsTruncated: boolean;
  playlists: Playlist[];
  playlistsTruncated: boolean;
  inspectedPlaylists: PlaylistInspection[];
  extraPlaylistsSkipped: number;
  playlistVideos: Map<string, Video>;
}

export function safeText(value: string | undefined, fallback = "", maxLength = 200): string {
  const cleaned = sanitizeText(value ?? "", maxLength);
  return cleaned.length > 0 ? cleaned : fallback;
}

export async function fetchBoundedPages<T>(
  fetchPage: (page: PageRequest) => Promise<Page<T>>,
  maxItems = MAX_ACCOUNT_RECORDS,
  maxPages = MAX_BOUNDED_PAGES,
): Promise<PagedResult<T>> {
  const items: T[] = [];
  const seenTokens = new Set<string>();
  let pageToken: string | undefined;
  let truncated = false;

  for (let pageCount = 0; pageCount < maxPages && items.length < maxItems; pageCount++) {
    const remaining = maxItems - items.length;
    const reqSize = Math.min(MAX_ID_BATCH, remaining);
    const page = await fetchPage({
      pageSize: reqSize,
      ...(pageToken === undefined ? {} : { pageToken }),
    });
    for (const item of page.items) {
      if (items.length >= maxItems) {
        truncated = true;
        break;
      }
      items.push(item);
    }
    if (page.nextToken === undefined) break;
    if (items.length >= maxItems || seenTokens.has(page.nextToken) || pageCount + 1 >= maxPages) {
      truncated = true;
      break;
    }
    seenTokens.add(page.nextToken);
    pageToken = page.nextToken;
  }

  return { items, truncated };
}

export async function fetchVideosByIdChunks(
  provider: Pick<YouTubeProvider, "videosByIds">,
  rawIds: readonly string[],
  ctx: CallContext,
): Promise<Map<string, Video>> {
  const validIds: string[] = [];
  const seen = new Set<string>();
  for (const id of rawIds) {
    if (seen.has(id)) continue;
    try {
      validateVideoId(id);
      seen.add(id);
      validIds.push(id);
    } catch {
      // Ignore synthetic/malformed playlist item IDs instead of failing whole account analysis.
    }
  }

  const byId = new Map<string, Video>();
  for (let start = 0; start < validIds.length; start += MAX_ID_BATCH) {
    const chunk = validIds.slice(start, start + MAX_ID_BATCH);
    if (chunk.length === 0) continue;
    const loaded = await provider.videosByIds(chunk, ctx);
    for (const video of loaded) {
      byId.set(video.id, video);
    }
  }
  return byId;
}

export interface SnapshotSelection {
  includeLikes: boolean;
  includeSubscriptions: boolean;
  includePlaylists: boolean;
}

export async function collectAccountSnapshot(
  provider: Pick<
    YouTubeProvider,
    "likedVideos" | "subscriptions" | "accountPlaylists" | "playlistItems" | "videosByIds"
  >,
  ctx: CallContext,
  selection: SnapshotSelection = {
    includeLikes: true,
    includeSubscriptions: true,
    includePlaylists: true,
  },
): Promise<AccountSnapshot> {
  const likes = selection.includeLikes
    ? await fetchBoundedPages((page) => provider.likedVideos(page, ctx), MAX_ACCOUNT_RECORDS)
    : { items: [], truncated: false };

  const subs = selection.includeSubscriptions
    ? await fetchBoundedPages((page) => provider.subscriptions(page, ctx), MAX_ACCOUNT_RECORDS)
    : { items: [], truncated: false };

  const playlistsResult = selection.includePlaylists
    ? await fetchBoundedPages((page) => provider.accountPlaylists(page, ctx), MAX_ACCOUNT_RECORDS)
    : { items: [], truncated: false };

  const inspectedPlaylists: PlaylistInspection[] = [];
  const inspectedList = playlistsResult.items.slice(0, MAX_ENGAGEMENT_PLAYLISTS);
  const extraPlaylistsSkipped = Math.max(0, playlistsResult.items.length - inspectedList.length);

  let remainingPlaylistItems = MAX_ACCOUNT_RECORDS;
  const allPlaylistVideoIds: string[] = [];
  for (const playlist of inspectedList) {
    if (remainingPlaylistItems <= 0) {
      inspectedPlaylists.push({ playlist, videoIds: [], itemsTruncated: true });
      continue;
    }
    const itemsPage = await fetchBoundedPages(
      (page) => provider.playlistItems(playlist.id, page, ctx),
      remainingPlaylistItems,
    );
    const videoIds = itemsPage.items.map((item) => item.videoId);
    remainingPlaylistItems = Math.max(0, remainingPlaylistItems - videoIds.length);
    inspectedPlaylists.push({
      playlist,
      videoIds,
      itemsTruncated: itemsPage.truncated,
    });
    allPlaylistVideoIds.push(...videoIds);
  }

  const likedById = new Map(likes.items.map((video) => [video.id, video]));
  const missingPlaylistIds = allPlaylistVideoIds.filter((id) => !likedById.has(id));
  const fetchedPlaylistVideos =
    missingPlaylistIds.length > 0
      ? await fetchVideosByIdChunks(provider, missingPlaylistIds, ctx)
      : new Map<string, Video>();

  const playlistVideos = new Map<string, Video>(likedById);
  for (const [id, video] of fetchedPlaylistVideos) {
    playlistVideos.set(id, video);
  }

  return {
    likedVideos: likes.items,
    likedTruncated: likes.truncated,
    subscriptions: subs.items,
    subscriptionsTruncated: subs.truncated,
    playlists: playlistsResult.items,
    playlistsTruncated: playlistsResult.truncated,
    inspectedPlaylists,
    extraPlaylistsSkipped,
    playlistVideos,
  };
}

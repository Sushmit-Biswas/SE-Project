import { describe, expect, it, vi } from "vitest";
import { EngagementService } from "../../src/account/engagement.js";
import { AuthError } from "../../src/auth/types.js";
import type { Playlist, Subscription, Video, YouTubeProvider } from "../../src/lane-b/provider.js";

function makeProvider(overrides: {
  liked?: Video[];
  subscriptions?: Subscription[];
  playlists?: Playlist[];
  playlistItemsById?: Record<string, string[]>;
  videos?: Video[];
}): Pick<
  YouTubeProvider,
  "likedVideos" | "subscriptions" | "accountPlaylists" | "playlistItems" | "videosByIds"
> {
  const liked = overrides.liked ?? [];
  const subs = overrides.subscriptions ?? [];
  const playlists = overrides.playlists ?? [];
  const itemsById = overrides.playlistItemsById ?? {};
  const allVideos = overrides.videos ?? liked;

  return {
    async likedVideos(page) {
      const offset = page.pageToken ? Number(page.pageToken) : 0;
      const size = page.pageSize ?? 50;
      const items = liked.slice(offset, offset + size);
      return {
        items,
        ...(offset + size < liked.length ? { nextToken: String(offset + size) } : {}),
      };
    },
    async subscriptions(page) {
      const offset = page.pageToken ? Number(page.pageToken) : 0;
      const size = page.pageSize ?? 50;
      const items = subs.slice(offset, offset + size);
      return {
        items,
        ...(offset + size < subs.length ? { nextToken: String(offset + size) } : {}),
      };
    },
    async accountPlaylists(page) {
      const offset = page.pageToken ? Number(page.pageToken) : 0;
      const size = page.pageSize ?? 50;
      const items = playlists.slice(offset, offset + size);
      return {
        items,
        ...(offset + size < playlists.length ? { nextToken: String(offset + size) } : {}),
      };
    },
    async playlistItems(id) {
      return { items: (itemsById[id] ?? []).map((videoId) => ({ videoId })) };
    },
    async videosByIds(ids) {
      return allVideos.filter((v) => ids.includes(v.id));
    },
  };
}

describe("FR-05 EngagementService", () => {
  it("requires read scope before querying account sources (FR-05, FR-10)", async () => {
    const provider = makeProvider({});
    const spy = vi.spyOn(provider, "likedVideos");
    const service = new EngagementService({
      provider,
      auth: {
        requireScope: async () => {
          throw new AuthError("NO_TOKEN", "Sign in required.");
        },
      },
    });

    await expect(service.analyse()).rejects.toMatchObject({ code: "NO_TOKEN" });
    expect(spy).not.toHaveBeenCalled();
  });

  it("groups liked videos by publish date, inspects at most 4 playlists, reports readable durations, and disclaims watch history", async () => {
    const liked: Video[] = [
      {
        id: "vidEng00001",
        channelId: "UCchan000000000000000001",
        channelTitle: "Channel One\u202e",
        title: "First Talk",
        categoryId: "28",
        publishedAt: "2026-06-10T10:00:00Z",
        durationSeconds: 180,
      },
      {
        id: "vidEng00002",
        channelId: "UCchan000000000000000001",
        channelTitle: "Channel One",
        title: "Second Talk",
        categoryId: "28",
        publishedAt: "2026-06-22T10:00:00Z",
        durationSeconds: 600,
      },
      {
        id: "vidEng00003",
        channelId: "UCchan000000000000000002",
        channelTitle: "Channel Two",
        title: "Deep Dive",
        publishedAt: "2026-04-05T10:00:00Z",
        durationSeconds: 1500,
      },
    ];
    const extraPlaylistVideo: Video = {
      id: "vidEng00004",
      channelId: "UCchan000000000000000002",
      channelTitle: "Channel Two",
      title: "Playlist Pick",
      categoryId: "27",
      durationSeconds: 420,
    };
    const playlists: Playlist[] = [
      { id: "PL1", title: "P1", publishedAt: "2026-04-01T00:00:00Z" },
      { id: "PL2", title: "P2", publishedAt: "2026-05-05T00:00:00Z" },
      { id: "PL3", title: "P3", publishedAt: "2026-05-20T00:00:00Z" },
      { id: "PL4", title: "P4", publishedAt: "2026-05-28T00:00:00Z" },
      { id: "PL5", title: "P5 (Should not be inspected)" },
    ];
    const subscriptions: Subscription[] = [
      {
        channelId: "UCchan000000000000000001",
        title: "Channel One",
        publishedAt: "2026-01-10T00:00:00Z",
      },
      {
        channelId: "UCchan000000000000000003",
        title: "Channel Three",
        publishedAt: "2026-06-05T00:00:00Z",
      },
    ];

    const provider = makeProvider({
      liked,
      subscriptions,
      playlists,
      playlistItemsById: {
        PL1: ["vidEng00004"],
        PL5: ["vidEng99999"],
      },
      videos: [...liked, extraPlaylistVideo],
    });
    const plItemsSpy = vi.spyOn(provider, "playlistItems");
    const service = new EngagementService({
      provider,
      auth: { requireScope: async () => undefined },
    });

    const report = await service.analyse();

    expect(report.sourcesUsed).toEqual(["liked_videos", "subscriptions", "playlists"]);
    expect(report.counts.playlistsInspected).toBe(4);
    expect(report.counts.accountPlaylistsTotal).toBe(5);
    expect(plItemsSpy).not.toHaveBeenCalledWith("PL5", expect.anything(), expect.anything());

    expect(report.likedVideosByPublishDate.groupedBy).toBe("video_published_at");
    expect(report.likedVideosByPublishDate.buckets).toEqual([
      { period: "2026-06", videoCount: 2 },
      { period: "2026-04", videoCount: 1 },
    ]);

    expect(report.topChannels[0]?.channelId).toBe("UCchan000000000000000001");
    expect(report.topChannels[0]?.channelTitle).not.toMatch(/\u202e/);
    expect(report.topCategories.buckets).toEqual([
      { categoryId: "28", videoCount: 2 },
      { categoryId: "27", videoCount: 1 },
    ]);
    expect(report.topCategories.missingCategoryCount).toBe(1);

    expect(report.preferredLengths.shortUnder4Min).toBe(1);
    expect(report.preferredLengths.medium4To20Min).toBe(2);
    expect(report.preferredLengths.longOver20Min).toBe(1);
    expect(report.preferredLengths.averageSeconds).toBe(675);
    expect(report.preferredLengths.averageReadable).toBe("11:15");
    expect(report.preferredLengths.preferredBucket).toBe("medium");

    expect(report.activityChanges.playlists.comparisonAvailable).toBe(true);
    expect(report.activityChanges.playlists.recent30DaysCount).toBe(3);
    expect(report.activityChanges.playlists.previous30DaysCount).toBe(1);
    expect(report.activityChanges.playlists.undatedCount).toBe(1);

    expect(report.missingOrTruncated.some((m) => m.includes("4-playlist limit"))).toBe(true);
    expect(report.notes.some((n) => n.includes("watch history and watch time are not"))).toBe(true);
  });

  it("skips time-period comparison when dates are missing (FR-05)", async () => {
    const provider = makeProvider({
      subscriptions: [{ channelId: "UCsub0000000000000000001", title: "No Date Channel" }],
      playlists: [{ id: "PLnodate", title: "Undated List" }],
    });
    const service = new EngagementService({
      provider,
      auth: { requireScope: async () => undefined },
    });

    const report = await service.analyse();
    expect(report.activityChanges.subscriptions.comparisonAvailable).toBe(false);
    expect(report.activityChanges.subscriptions.dateRange).toBeUndefined();
    expect(report.activityChanges.playlists.comparisonAvailable).toBe(false);
    expect(report.preferredLengths.preferredBucket).toBe("unknown");
  });
});

import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { RecommendationService } from "../../src/account/recommendations.js";
import { AuthError } from "../../src/auth/types.js";
import {
  DiscoveryService,
  FixtureProvider,
  type Channel,
  type Video,
} from "../../src/lane-b/index.js";
import type { YouTubeProvider } from "../../src/lane-b/provider.js";

const FIXTURES_DIR = path.resolve(import.meta.dirname, "..", "fixtures");

function loadFixtures() {
  const videos = JSON.parse(
    readFileSync(path.join(FIXTURES_DIR, "videos.json"), "utf8"),
  ) as Video[];
  const channels = JSON.parse(
    readFileSync(path.join(FIXTURES_DIR, "channels.json"), "utf8"),
  ) as Array<Channel & { handle?: string }>;
  const account = JSON.parse(readFileSync(path.join(FIXTURES_DIR, "account.json"), "utf8")) as {
    myChannel: Channel;
    likedVideoIds: string[];
    subscriptionChannelIds: string[];
    accountPlaylists: Array<{ id: string; title: string; videoIds: string[] }>;
  };

  const handles: Record<string, string> = {};
  const uploads: Record<string, string[]> = {};
  for (const ch of channels) {
    if (ch.handle) handles[ch.handle] = ch.id;
    if (ch.uploadsPlaylistId) {
      uploads[ch.uploadsPlaylistId] = videos.filter((v) => v.channelId === ch.id).map((v) => v.id);
    }
  }
  for (const pl of account.accountPlaylists) {
    uploads[pl.id] = pl.videoIds;
  }

  return new FixtureProvider({
    videos,
    channels: [...channels, account.myChannel],
    handles,
    uploads,
    likedIds: account.likedVideoIds,
    subscriptions: account.subscriptionChannelIds.map((channelId) => ({
      channelId,
      title: channels.find((c) => c.id === channelId)?.title ?? channelId,
      publishedAt: "2026-08-01T00:00:00Z",
    })),
    playlists: account.accountPlaylists.map((pl) => ({
      id: pl.id,
      title: pl.title,
      publishedAt: "2026-09-01T00:00:00Z",
    })),
    myChannelId: account.myChannel.id,
  });
}

describe("FR-04 RecommendationService", () => {
  it("requires read scope before invoking provider methods (FR-04, FR-10)", async () => {
    const provider = loadFixtures();
    const likedSpy = vi.spyOn(provider, "likedVideos");
    const service = new RecommendationService({
      provider,
      discovery: new DiscoveryService(provider),
      auth: {
        requireScope: async () => {
          throw new AuthError("NO_TOKEN", "Sign in first.");
        },
      },
    });

    await expect(service.recommend()).rejects.toMatchObject({ code: "NO_TOKEN" });
    expect(likedSpy).not.toHaveBeenCalled();
  });

  it("rejects invalid limits and empty or unknown source lists before auth/API calls (SRS §3.2)", async () => {
    const provider = loadFixtures();
    const authSpy = vi.fn(async () => undefined);
    const service = new RecommendationService({
      provider,
      discovery: new DiscoveryService(provider),
      auth: { requireScope: authSpy },
    });

    await expect(service.recommend({ limit: 0 })).rejects.toMatchObject({
      category: "invalid input",
    });
    await expect(service.recommend({ limit: 26 })).rejects.toMatchObject({
      category: "invalid input",
    });
    await expect(service.recommend({ sources: [] })).rejects.toMatchObject({
      category: "invalid input",
    });
    expect(authSpy).not.toHaveBeenCalled();
  });

  it("suggests ranked unseen videos, names sources used, and omits already-liked/playlist/live videos", async () => {
    const provider = loadFixtures();
    const service = new RecommendationService({
      provider,
      discovery: new DiscoveryService(provider),
      auth: { requireScope: async () => undefined },
    });

    const result = await service.recommend({ limit: 5 });
    expect(result.insufficientData).toBe(false);
    expect(result.sourcesUsed).toEqual(["liked_videos", "subscriptions", "playlists"]);
    expect(result.recommendations.length).toBeGreaterThanOrEqual(1);
    expect(result.excludedExistingCount).toBeGreaterThanOrEqual(1);

    const ids = new Set(result.recommendations.map((r) => r.videoId));
    expect(ids.has("vidTsMcp001")).toBe(false);
    expect(ids.has("vidTsMcp002")).toBe(false);
    expect(ids.has("vidTsMcp003")).toBe(false);
    expect(ids.has("vidLive0006")).toBe(false);
    expect(ids.has("vidShort004")).toBe(true);

    const first = result.recommendations[0];
    expect(first?.rank).toBe(1);
    expect(first?.explanation).toContain("Suggested because");
    expect(first?.profileSources.length).toBeGreaterThanOrEqual(1);
    expect(result.notes.some((n) => n.includes("no watch history"))).toBe(true);
  });

  it("returns an explicit insufficientData notice when no account records exist", async () => {
    const provider = new FixtureProvider({ videos: [], channels: [] });
    const service = new RecommendationService({
      provider,
      discovery: new DiscoveryService(provider),
      auth: { requireScope: async () => undefined },
    });

    const result = await service.recommend();
    expect(result.insufficientData).toBe(true);
    expect(result.recommendations).toEqual([]);
    expect(result.sourcesUsed).toEqual([]);
    expect(result.notes[0]).toContain("Not enough account data");
  });

  it("sanitizes adversarial video titles as plain text (NFR-03)", async () => {
    const provider = loadFixtures();
    const service = new RecommendationService({
      provider,
      discovery: new DiscoveryService(provider),
      auth: { requireScope: async () => undefined },
    });

    const result = await service.recommend({ limit: 10 });
    for (const rec of result.recommendations) {
      expect(rec.title).not.toMatch(/[\p{Cc}\p{Cf}]/u);
    }
  });

  it("bounds account reads at 200 records per source and caps scored candidates at 50 (NFR-04, SRS §3.2)", async () => {
    const manyVideos: Video[] = Array.from({ length: 260 }, (_, idx) => ({
      id: `vidCap${String(idx).padStart(5, "0")}`,
      channelId: "UCcap0000000000000000001",
      title: `TypeScript MCP Candidate ${idx}`,
      tags: ["typescript", "mcp"],
      durationSeconds: 300,
      liveState: "none",
    }));
    const likedVideos = manyVideos.slice(0, 220);
    const candidateUploads = manyVideos.slice(180, 260); // 80 videos, mixed with already-liked & >50 pool

    let playlistItemPageCalls = 0;
    const mockProvider: Pick<
      YouTubeProvider,
      | "likedVideos"
      | "subscriptions"
      | "accountPlaylists"
      | "playlistItems"
      | "channelsByIds"
      | "videosByIds"
      | "search"
    > = {
      async likedVideos(page) {
        const offset = page.pageToken ? Number(page.pageToken) : 0;
        const size = page.pageSize ?? 50;
        const slice = likedVideos.slice(offset, offset + size);
        return {
          items: slice,
          ...(offset + size < likedVideos.length ? { nextToken: String(offset + size) } : {}),
        };
      },
      async subscriptions() {
        return {
          items: [
            {
              channelId: "UCcap0000000000000000001",
              title: "TypeScript Channel",
              publishedAt: "2026-08-01T00:00:00Z",
            },
          ],
        };
      },
      async accountPlaylists() {
        return { items: [] };
      },
      async channelsByIds() {
        return [
          {
            id: "UCcap0000000000000000001",
            title: "TypeScript Channel",
            uploadsPlaylistId: "UUcapUploads",
          },
        ];
      },
      async playlistItems(id) {
        playlistItemPageCalls++;
        if (id === "UUcapUploads") {
          return { items: candidateUploads.map((v) => ({ videoId: v.id })) };
        }
        return { items: [] };
      },
      async videosByIds(ids) {
        return manyVideos.filter((v) => ids.includes(v.id));
      },
      async search() {
        return { items: [] };
      },
    };

    const service = new RecommendationService({
      provider: mockProvider,
      discovery: { findSimilarVideos: async () => [] },
      auth: { requireScope: async () => undefined },
    });

    const result = await service.recommend({ limit: 25 });
    expect(result.truncatedSources).toContain("liked_videos");
    expect(result.candidatesScored).toBeLessThanOrEqual(50);
    expect(playlistItemPageCalls).toBe(1);
  });

  it("stops cleanly on repeated page tokens and marks source truncated", async () => {
    const { fetchBoundedPages } = await import("../../src/account/read-helpers.js");
    let calls = 0;
    const result = await fetchBoundedPages(async () => {
      calls++;
      return { items: [{ id: `item-${calls}` }], nextToken: "loop-token" };
    });

    expect(calls).toBe(2);
    expect(result.items).toHaveLength(2);
    expect(result.truncated).toBe(true);
  });
});

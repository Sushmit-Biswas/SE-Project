import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { resolveAppPaths } from "../../src/config/paths.js";
import {
  DiscoveryService,
  FixtureProvider,
  QuotaTracker,
  type Channel,
  type Video,
} from "../../src/lane-b/index.js";
import { ProposalStore } from "../../src/playlist/proposal-store.js";
import { plan, validate } from "../../src/playlist/rules.js";
import type { Candidate } from "../../src/playlist/types.js";

const FIXTURES_DIR = path.resolve(import.meta.dirname, "..", "fixtures");
const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = mkdtempSync(path.join(os.tmpdir(), "yt-mcp-int-"));
  tempDirs.push(dir);
  return dir;
}

function loadProvider(): FixtureProvider {
  const videos = JSON.parse(
    readFileSync(path.join(FIXTURES_DIR, "videos.json"), "utf8"),
  ) as Video[];
  const channels = JSON.parse(
    readFileSync(path.join(FIXTURES_DIR, "channels.json"), "utf8"),
  ) as Array<Channel & { handle?: string }>;
  const handles: Record<string, string> = {};
  const uploads: Record<string, string[]> = {};
  for (const ch of channels) {
    if (ch.handle) handles[ch.handle] = ch.id;
    if (ch.uploadsPlaylistId) {
      uploads[ch.uploadsPlaylistId] = videos.filter((v) => v.channelId === ch.id).map((v) => v.id);
    }
  }
  return new FixtureProvider({ videos, channels, handles, uploads });
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

describe("Cross-lane offline integration (Discovery -> Playlist Rules -> ProposalStore, TQ-2)", () => {
  it("runs discovery on shared synthetic fixtures, excludes live items, and persists a proposal across restart", async () => {
    const provider = loadProvider();
    const discovery = new DiscoveryService(provider);

    const summary = await discovery.summariseVideo("vidTsMcp001");
    expect(summary.durationReadable).toBe("15:20");
    expect(summary.source).toContain("YouTube metadata only");

    const unknownSummary = await discovery.summariseVideo("vidUnkDur07");
    expect(unknownSummary.durationReadable).toBeUndefined();

    const similarVideos = await discovery.findSimilarVideos("vidTsMcp001", 10);
    expect(similarVideos.some((v) => v.id === "vidLive0006")).toBe(false);
    expect(similarVideos.some((v) => v.id === "vidTsMcp002")).toBe(true);

    const similarChannels = await discovery.findSimilarChannels("@devtools-lab-example", 5);
    expect(similarChannels.some((c) => c.id === "UCdevTools00000000000002")).toBe(true);

    const candidates: Candidate[] = similarVideos.map((v) => ({
      videoId: v.id,
      title: v.title,
      ...(v.durationSeconds !== undefined ? { durationSeconds: v.durationSeconds } : {}),
      liveState: v.liveState === "live" || v.liveState === "upcoming" ? v.liveState : "none",
      ...(v.language !== undefined ? { defaultLanguage: v.language } : {}),
    }));

    const parsed = validate({ sourceVideo: "vidTsMcp001", targetMinutes: 40, maxVideoMinutes: 30 });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const built = plan(parsed.value, candidates, {
      sourceVideoId: "vidTsMcp001",
      sourceTitle: summary.title,
    });
    expect(built.saveProposal).toBe(true);
    expect(built.videos.some((v) => v.videoId === "vidUnkDur07")).toBe(false);
    expect(built.excluded.unknown_duration).toBeGreaterThanOrEqual(1);

    const home = makeTempDir();
    const paths = resolveAppPaths({ env: { YOUTUBE_MCP_HOME: home } });
    const now = Date.UTC(2026, 10, 28, 12, 0, 0);
    const store1 = new ProposalStore({ dir: paths.proposalsDir, clock: () => now });
    const saved = await store1.save({
      title: built.title,
      rules: built.rules,
      videos: built.videos,
      totalSeconds: built.totalSeconds,
    });

    const store2 = new ProposalStore({ dir: paths.proposalsDir, clock: () => now + 60_000 });
    const reloaded = await store2.load(saved.id);
    expect(reloaded).toEqual(saved);
  });

  it("enforces ADR-0007 5-search / 500-general CI quota budget on workflow reservations", async () => {
    const home = makeTempDir();
    const paths = resolveAppPaths({ env: { YOUTUBE_MCP_HOME: home } });
    const quota = new QuotaTracker(
      paths.folder,
      { search: 5, general: 500 },
      () => Date.UTC(2026, 10, 28, 18, 0, 0),
      async () => true,
    );

    const workflow = { searchAttempts: 0 };
    // 15-item playlist write needs 50 + 15*50 + 2 = 802 units > 500 CI cap
    await expect(quota.reserve("general", 802, workflow)).rejects.toMatchObject({
      category: "quota",
    });

    // 5-item playlist write needs 50 + 5*50 + 2 = 302 units <= 500 CI cap
    const res = await quota.reserve("general", 302, workflow);
    await quota.consume(res, "playlists.insert", workflow);
    await quota.release(res);

    const snap = await quota.snapshot();
    expect(snap.used.general).toBe(50);
    expect(snap.remaining.general).toBe(450);
  });
});

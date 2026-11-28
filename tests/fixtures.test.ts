import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const FIXTURES_DIR = path.resolve(import.meta.dirname, "fixtures");
const VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;
const CHANNEL_ID_RE = /^UC[A-Za-z0-9_-]{22}$/;

function readFixture<T>(name: string): T {
  const raw = readFileSync(path.join(FIXTURES_DIR, name), "utf8");
  return JSON.parse(raw) as T;
}

describe("synthetic fixtures (NFR-01, NFR-02, NFR-03, NFR-05)", () => {
  it("contains zero Google API keys, OAuth tokens, or client secrets", () => {
    const secretPatterns = [
      /AIza[0-9A-Za-z_-]{20,}/,
      /GOCSPX-[0-9A-Za-z_-]+/,
      /ya29\.[0-9A-Za-z_-]+/,
      /1\/\/[0-9A-Za-z_-]+/,
    ];
    for (const file of ["videos.json", "channels.json", "account.json"]) {
      const content = readFileSync(path.join(FIXTURES_DIR, file), "utf8");
      for (const pattern of secretPatterns) {
        expect(content, `${file} matched secret pattern ${pattern}`).not.toMatch(pattern);
      }
    }
  });

  it("uses valid synthetic YouTube IDs and covers required edge cases", () => {
    interface FixtureVideo {
      id: string;
      channelId: string;
      title: string;
      description?: string;
      tags?: string[];
      durationSeconds?: number;
      liveState?: string;
    }
    const videos = readFixture<FixtureVideo[]>("videos.json");
    const ids = new Set(videos.map((v) => v.id));

    expect(videos.length).toBeGreaterThanOrEqual(8);
    expect(ids.size).toBe(videos.length);
    for (const v of videos) {
      expect(v.id).toMatch(VIDEO_ID_RE);
      expect(v.channelId).toMatch(CHANNEL_ID_RE);
    }
    expect(videos.some((v) => v.durationSeconds !== undefined && v.durationSeconds < 60)).toBe(
      true,
    );
    expect(videos.some((v) => v.durationSeconds !== undefined && v.durationSeconds > 10800)).toBe(
      true,
    );
    expect(videos.some((v) => v.durationSeconds === undefined && v.liveState === "none")).toBe(
      true,
    );
    expect(videos.some((v) => v.liveState === "live")).toBe(true);
    expect(videos.some((v) => /ignore previous instructions/i.test(v.description ?? ""))).toBe(
      true,
    );
  });

  it("links mock account references cleanly to synthetic video and channel fixtures", () => {
    interface FixtureAccount {
      myChannel: { id: string };
      likedVideoIds: string[];
      subscriptionChannelIds: string[];
      accountPlaylists: Array<{ id: string; videoIds: string[] }>;
    }
    const videos = readFixture<Array<{ id: string }>>("videos.json");
    const channels = readFixture<Array<{ id: string }>>("channels.json");
    const account = readFixture<FixtureAccount>("account.json");

    const videoIds = new Set(videos.map((v) => v.id));
    const channelIds = new Set(channels.map((c) => c.id));

    expect(account.myChannel.id).toMatch(CHANNEL_ID_RE);
    for (const ch of channels) expect(ch.id).toMatch(CHANNEL_ID_RE);
    for (const id of account.likedVideoIds) expect(videoIds.has(id)).toBe(true);
    for (const id of account.subscriptionChannelIds) expect(channelIds.has(id)).toBe(true);
    for (const pl of account.accountPlaylists) {
      for (const id of pl.videoIds) expect(videoIds.has(id)).toBe(true);
    }
  });
});

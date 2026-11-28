import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ConfigLoader } from "../../src/config/load.js";
import { resolveAppPaths } from "../../src/config/paths.js";
import { createLogger, createRedactor } from "../../src/config/redact.js";
import {
  DiscoveryService,
  FixtureProvider,
  LiveProvider,
  QuotaTracker,
} from "../../src/lane-b/index.js";
import { ProposalStore } from "../../src/playlist/proposal-store.js";
import { plan, validate } from "../../src/playlist/rules.js";
import type { Candidate } from "../../src/playlist/types.js";

const FIXTURES_DIR = path.resolve(import.meta.dirname, "..", "fixtures");
const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = mkdtempSync(path.join(os.tmpdir(), "yt-mcp-sec-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  vi.restoreAllMocks();
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

describe("Security, isolation, and negative error handling (NFR-01..03, FR-13, FR-14)", () => {
  it("treats adversarial prompt-injection video metadata as data and sanitizes saved proposals (NFR-03)", async () => {
    const videos = JSON.parse(readFileSync(path.join(FIXTURES_DIR, "videos.json"), "utf8"));
    const channels = JSON.parse(readFileSync(path.join(FIXTURES_DIR, "channels.json"), "utf8"));
    const provider = new FixtureProvider({ videos, channels });
    const discovery = new DiscoveryService(provider);

    const similar = await discovery.findSimilarVideos("vidTsMcp001", 10);
    const adversarial = similar.find((v) => v.id === "vidAdvers08");
    expect(adversarial).toBeDefined();

    // Inject bidi override + control char on top of the adversarial title
    const candidates: Candidate[] = similar.map((v) => ({
      videoId: v.id,
      title: v.id === "vidAdvers08" ? `${v.title}\u202e\n\t` : v.title,
      ...(v.durationSeconds !== undefined ? { durationSeconds: v.durationSeconds } : {}),
      liveState: v.liveState === "live" || v.liveState === "upcoming" ? v.liveState : "none",
      ...(v.language !== undefined ? { defaultLanguage: v.language } : {}),
    }));

    const parsed = validate({ topic: "TypeScript MCP\u202e", targetMinutes: 30 });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const built = plan(parsed.value, candidates);
    expect(built.saveProposal).toBe(true);
    expect(built.videos.length).toBeLessThanOrEqual(15);
    expect(built.totalSeconds).toBeLessThanOrEqual(30 * 60);
    expect(built.title).not.toMatch(/[\u202e\n\t]/);

    const home = makeTempDir();
    const paths = resolveAppPaths({ env: { YOUTUBE_MCP_HOME: home } });
    const store = new ProposalStore({ dir: paths.proposalsDir });
    const saved = await store.save({
      title: built.title,
      rules: built.rules,
      videos: built.videos,
      totalSeconds: built.totalSeconds,
    });
    expect(saved.videos.every((v) => !/[\p{Cc}\p{Cf}]/u.test(v.title))).toBe(true);
  });

  it("never reads real settings in --test-mode and masks secrets across stderr logs (NFR-01, FR-14)", async () => {
    const home = makeTempDir();
    const paths = resolveAppPaths({ env: { YOUTUBE_MCP_HOME: home } });
    mkdirSync(paths.folder, { recursive: true });
    const sampleKey = ["demo", "key+a", "b=c"].join("/");
    const sampleClientSecret = ["demo", "sec+a", "b=c"].join("/");
    writeFileSync(
      paths.configFile,
      JSON.stringify({
        apiKey: sampleKey,
        oauthClientSecret: sampleClientSecret,
      }),
      "utf8",
    );

    const testLoader = new ConfigLoader({
      paths,
      env: { YOUTUBE_API_KEY: "demo-env-value" },
      testMode: true,
    });
    expect(await testLoader.tryGet("apiKey")).toBeUndefined();
    expect((await testLoader.describe()).settings.every((s) => s.source === "missing")).toBe(true);

    const prodLoader = new ConfigLoader({ paths, env: {} });
    const redact = createRedactor(await prodLoader.knownSecrets());
    const stdoutSpy = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    const stderrLines: string[] = [];
    const logger = createLogger({
      redact,
      write: (line) => {
        stderrLines.push(line);
      },
    });

    logger.error(
      `Request failed at https://www.googleapis.com/youtube/v3/videos?key=${encodeURIComponent(sampleKey)} with auth=${encodeURIComponent(sampleClientSecret)}`,
    );

    expect(stdoutSpy).not.toHaveBeenCalled();
    expect(stderrLines).toHaveLength(1);
    expect(stderrLines[0]).not.toContain("demo/key");
    expect(stderrLines[0]).not.toContain("demo/sec");
    expect(stderrLines[0]).not.toContain("?key=");
    expect(stderrLines[0]).toContain("[REDACTED]");
  });

  it("rejects traversal proposal IDs before disk access and blocks unexpanded secret templates (FR-13, TQ-4)", async () => {
    const home = makeTempDir();
    const paths = resolveAppPaths({ env: { YOUTUBE_MCP_HOME: home } });
    mkdirSync(paths.folder, { recursive: true });
    writeFileSync(path.join(paths.folder, "token.json"), '{"secret":"stay-untouched"}', "utf8");

    const store = new ProposalStore({ dir: paths.proposalsDir });
    expect(await store.load("../token")).toBeUndefined();
    expect(await store.claim("00000000-0000-4000-8000-000000000001/../../token")).toBeUndefined();
    expect(readFileSync(path.join(paths.folder, "token.json"), "utf8")).toContain("stay-untouched");

    const quota = new QuotaTracker(
      paths.folder,
      { search: 5, general: 500 },
      Date.now,
      async () => true,
    );
    const live = new LiveProvider({
      quota,
      apiKey: () => "${YOUTUBE_API_KEY}",
      accessToken: () => "unused",
    });
    await expect(
      live.videosByIds(["vidTsMcp001"], { workflow: { searchAttempts: 0 } }),
    ).rejects.toMatchObject({ category: "auth" });
  });
});

import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { readFrontmatter } from "../../scripts/lib/markdown.mjs";
import {
  DiscoveryService,
  FixtureProvider,
  QuotaTracker,
  type Channel,
  type Video,
} from "../../src/lane-b/index.js";
import { CreatePlaylistWorkflow } from "../../src/playlist/create-workflow.js";
import { ProposalService } from "../../src/playlist/proposal-service.js";
import { ProposalStore } from "../../src/playlist/proposal-store.js";

const REPO_ROOT = path.resolve(import.meta.dirname, "..", "..");
const FIXTURES_DIR = path.join(REPO_ROOT, "tests", "fixtures");
const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = mkdtempSync(path.join(os.tmpdir(), "yt-mcp-skill-eval-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

describe("Agent Skill evaluations (SK-01, SK-02, TQ-7)", () => {
  it("validates local-check (SK-01) required metadata, offline guardrails, and fixture summary path", async () => {
    const skillPath = path.join(REPO_ROOT, "skills", "local-check", "SKILL.md");
    const parsed = readFrontmatter(skillPath);
    expect(parsed.error).toBeNull();
    expect(parsed.data["name"]).toBe("local-check");
    expect(parsed.body).toContain("npm run build");
    expect(parsed.body).toContain("--test-mode");
    expect(parsed.body).toContain("summarise_video");
    expect(parsed.body.toLowerCase()).toContain("never call the live youtube data api");

    const videos = JSON.parse(
      readFileSync(path.join(FIXTURES_DIR, "videos.json"), "utf8"),
    ) as Video[];
    const channels = JSON.parse(
      readFileSync(path.join(FIXTURES_DIR, "channels.json"), "utf8"),
    ) as Channel[];
    const provider = new FixtureProvider({ videos, channels });
    const discovery = new DiscoveryService(provider);

    const summary = await discovery.summariseVideo("vidTsMcp001");
    expect(summary.title).toContain("MCP");
    expect(summary.durationReadable).toBe("15:20");
    expect(summary.source).toContain("YouTube metadata only");
  });

  it("validates video-to-playlist (SK-02) guardrails and simulates its end-to-end workflow offline", async () => {
    const skillPath = path.join(REPO_ROOT, "skills", "video-to-playlist", "SKILL.md");
    const parsed = readFrontmatter(skillPath);
    expect(parsed.error).toBeNull();
    expect(parsed.data["name"]).toBe("video-to-playlist");
    expect(parsed.body).toContain("summarise_video");
    expect(parsed.body).toContain("find_similar_videos");
    expect(parsed.body).toContain("propose_playlist");
    expect(parsed.body).toContain("create_playlist");
    expect(parsed.body.toLowerCase()).toContain("no transcript");
    expect(parsed.body.toLowerCase()).toContain("mcp elicitation");

    const videos = JSON.parse(
      readFileSync(path.join(FIXTURES_DIR, "videos.json"), "utf8"),
    ) as Video[];
    const channels = JSON.parse(
      readFileSync(path.join(FIXTURES_DIR, "channels.json"), "utf8"),
    ) as Channel[];
    const account = JSON.parse(readFileSync(path.join(FIXTURES_DIR, "account.json"), "utf8")) as {
      myChannel: Channel;
    };
    const provider = new FixtureProvider({
      videos,
      channels: [...channels, account.myChannel],
      myChannelId: account.myChannel.id,
    });
    const discovery = new DiscoveryService(provider);
    const dir = makeTempDir();
    const store = new ProposalStore({ dir: path.join(dir, "proposals") });
    const quota = new QuotaTracker(dir, { search: 5, general: 500 }, Date.now, async () => true);

    const summary = await discovery.summariseVideo("vidTsMcp001");
    expect(summary.source).toContain("no transcript");

    const similar = await discovery.findSimilarVideos("vidTsMcp001", 5);
    expect(similar.length).toBeGreaterThanOrEqual(1);

    const proposalService = new ProposalService({ provider, discovery, store });
    const proposed = await proposalService.propose({
      sourceVideo: "vidTsMcp001",
      targetMinutes: 30,
      maxVideoMinutes: 25,
    });
    expect(proposed.proposalId).toBeDefined();

    const workflow = new CreatePlaylistWorkflow({
      store,
      auth: { requireScope: async () => undefined },
      confirmer: {
        canConfirm: () => true,
        confirm: async () => "accepted",
      },
      provider,
      quota,
    });
    const created = await workflow.create(proposed.proposalId);
    expect(created.status).toBe("created");
    expect(created.videos.length).toBeGreaterThanOrEqual(1);
  });
});

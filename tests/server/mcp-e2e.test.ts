import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { ResourceTemplate } from "@modelcontextprotocol/sdk/server/mcp.js";
import { ElicitRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { EngagementService } from "../../src/account/engagement.js";
import { RecommendationService } from "../../src/account/recommendations.js";
import { AuthError } from "../../src/auth/types.js";
import { createLogger, createRedactor } from "../../src/config/redact.js";
import {
  DiscoveryService,
  FixtureProvider,
  QuotaTracker,
  type Channel,
  type Video,
} from "../../src/lane-b/index.js";
import { ElicitationConfirmer } from "../../src/playlist/confirmer.js";
import { CreatePlaylistWorkflow } from "../../src/playlist/create-workflow.js";
import { PlaylistError } from "../../src/playlist/errors.js";
import { ProposalService } from "../../src/playlist/proposal-service.js";
import { ProposalStore } from "../../src/playlist/proposal-store.js";
import { connectServer, createServer } from "../../src/server/server.js";

const FIXTURES_DIR = path.resolve(import.meta.dirname, "..", "fixtures");
const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = mkdtempSync(path.join(os.tmpdir(), "yt-mcp-e2e-"));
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

afterEach(() => {
  vi.restoreAllMocks();
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

async function setupMcpStack(options: {
  allowElicitation?: boolean;
  elicitHandler?: () => {
    action: "accept" | "decline" | "cancel";
    content?: { confirm?: boolean };
  };
  signedIn?: boolean;
}) {
  const dir = makeTempDir();
  const provider = loadProvider();
  const discovery = new DiscoveryService(provider);
  const quota = new QuotaTracker(dir, { search: 5, general: 500 }, Date.now, async () => true);
  const store = new ProposalStore({ dir: path.join(dir, "proposals") });
  const auth = {
    requireScope: async () => {
      if (options.signedIn === false) {
        throw new AuthError("NO_TOKEN", "Sign in required before accessing account data.");
      }
    },
  };

  const stderrLines: string[] = [];
  const logger = createLogger({
    redact: createRedactor(["synthetic-secret-token"]),
    write: (line) => stderrLines.push(line),
  });

  const core = createServer({ logger });
  const recommendations = new RecommendationService({ provider, discovery, auth });
  const engagement = new EngagementService({ provider, auth });
  const proposals = new ProposalService({ provider, discovery, store });
  const confirmer = new ElicitationConfirmer(core.server.server);
  const createWorkflow = new CreatePlaylistWorkflow({
    store,
    auth,
    confirmer,
    provider,
    quota,
  });

  const ok = (payload: unknown) => ({
    content: [{ type: "text" as const, text: JSON.stringify(payload) }],
  });
  const fail = (err: unknown) => ({
    isError: true,
    content: [
      {
        type: "text" as const,
        text: err instanceof Error ? err.message : "Operation failed.",
      },
    ],
  });

  core.server.registerTool(
    "summarise_video",
    {
      description: "Return public video metadata details only.",
      inputSchema: z.object({ video: z.string().min(1) }),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    },
    async ({ video }) => {
      try {
        return ok(await discovery.summariseVideo(video));
      } catch (err) {
        return fail(err);
      }
    },
  );

  core.server.registerTool(
    "find_similar_videos",
    {
      description: "Find similar public videos using title and tag keywords.",
      inputSchema: z.object({ video: z.string().min(1), limit: z.number().int().optional() }),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    },
    async ({ video, limit }) => {
      try {
        return ok(await discovery.findSimilarVideos(video, limit));
      } catch (err) {
        return fail(err);
      }
    },
  );

  core.server.registerTool(
    "find_similar_channels",
    {
      description: "Find similar channels using channel and recent upload metadata.",
      inputSchema: z.object({ channel: z.string().min(1), limit: z.number().int().optional() }),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    },
    async ({ channel, limit }) => {
      try {
        return ok(await discovery.findSimilarChannels(channel, limit));
      } catch (err) {
        return fail(err);
      }
    },
  );

  core.server.registerTool(
    "get_recommendations",
    {
      description: "Recommend unseen videos using account likes, subscriptions, and playlists.",
      inputSchema: z.object({ limit: z.number().int().optional() }),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    },
    async ({ limit }) => {
      try {
        return ok(await recommendations.recommend(limit === undefined ? {} : { limit }));
      } catch (err) {
        return fail(err);
      }
    },
  );

  core.server.registerTool(
    "analyse_engagement",
    {
      description: "Summarize account likes, subscriptions, and playlists.",
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    },
    async () => {
      try {
        return ok(await engagement.analyse());
      } catch (err) {
        return fail(err);
      }
    },
  );

  core.server.registerTool(
    "propose_playlist",
    {
      description: "Build a rule-constrained playlist proposal without changing the account.",
      inputSchema: z.object({
        topic: z.string().optional(),
        sourceVideo: z.string().optional(),
        targetMinutes: z.number(),
        maxVideoMinutes: z.number().optional(),
        language: z.string().optional(),
      }),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: true,
      },
    },
    async (args) => {
      try {
        return ok(await proposals.propose(args));
      } catch (err) {
        return fail(err);
      }
    },
  );

  core.server.registerTool(
    "create_playlist",
    {
      description: "Create a private playlist from a saved proposal after MCP Elicitation.",
      inputSchema: z.object({ proposalId: z.string().min(1) }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: true,
      },
    },
    async ({ proposalId }) => {
      try {
        return ok(await createWorkflow.create(proposalId));
      } catch (err) {
        if (err instanceof PlaylistError) {
          return fail(new Error(`${err.code}: ${err.message}`));
        }
        return fail(err);
      }
    },
  );

  core.server.registerResource(
    "quota-status",
    "youtube://quota/status",
    {
      description: "Local estimated YouTube quota counters (may omit external API usage).",
      mimeType: "application/json",
    },
    async (uri) => {
      const snap = await quota.snapshot();
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: "application/json",
            text: JSON.stringify({
              ...snap,
              note: "Local estimate only; does not include calls made outside this server.",
            }),
          },
        ],
      };
    },
  );

  core.server.registerResource(
    "video-details",
    new ResourceTemplate("youtube://videos/{id}", { list: undefined }),
    {
      description: "Validated public YouTube video metadata details.",
      mimeType: "application/json",
    },
    async (uri, variables) => {
      const id = String(variables["id"] ?? "");
      const details = await discovery.summariseVideo(id);
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: "application/json",
            text: JSON.stringify(details),
          },
        ],
      };
    },
  );

  const [serverTransport, clientTransport] = InMemoryTransport.createLinkedPair();
  await connectServer(core, serverTransport);

  const client = new Client(
    { name: "mcp-e2e-client", version: "1.0.0" },
    options.allowElicitation
      ? { capabilities: { elicitation: { form: {} } } }
      : { capabilities: {} },
  );
  if (options.allowElicitation && options.elicitHandler) {
    const handler = options.elicitHandler;
    client.setRequestHandler(ElicitRequestSchema, async () => handler());
  }
  await client.connect(clientTransport);

  return { core, client, stderrLines, provider };
}

function textBody(result: Awaited<ReturnType<Client["callTool"]>>): string {
  const first = (result.content as Array<{ type: string; text?: string }>)[0];
  return first?.text ?? "";
}

describe("MCP InMemoryTransport end-to-end suite (TQ-3, NFR-01..NFR-03)", () => {
  it("lists all 7 SRS tools with truthful annotations and exposes read-only quota/video resources", async () => {
    const stdoutSpy = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    const { core, client, stderrLines } = await setupMcpStack({ allowElicitation: true });

    const { tools } = await client.listTools();
    const byName = new Map(tools.map((t) => [t.name, t]));
    expect([...byName.keys()].sort()).toEqual([
      "analyse_engagement",
      "create_playlist",
      "find_similar_channels",
      "find_similar_videos",
      "get_recommendations",
      "propose_playlist",
      "summarise_video",
    ]);

    for (const roTool of [
      "summarise_video",
      "find_similar_videos",
      "find_similar_channels",
      "get_recommendations",
      "analyse_engagement",
      "propose_playlist",
    ]) {
      expect(byName.get(roTool)?.annotations?.readOnlyHint).toBe(true);
    }
    expect(byName.get("create_playlist")?.annotations?.readOnlyHint).toBe(false);
    expect(byName.get("create_playlist")?.annotations?.destructiveHint).toBe(false);

    const { resources } = await client.listResources();
    expect(resources.map((r) => r.uri)).toContain("youtube://quota/status");

    const quotaRes = await client.readResource({ uri: "youtube://quota/status" });
    const quotaJson = JSON.parse((quotaRes.contents[0] as { text: string }).text) as {
      note: string;
    };
    expect(quotaJson.note).toContain("Local estimate");

    const videoRes = await client.readResource({ uri: "youtube://videos/vidTsMcp001" });
    const videoJson = JSON.parse((videoRes.contents[0] as { text: string }).text) as {
      id: string;
    };
    expect(videoJson.id).toBe("vidTsMcp001");

    expect(stdoutSpy).not.toHaveBeenCalled();
    expect(stderrLines.length).toBeGreaterThanOrEqual(1);

    await client.close();
    await core.close();
  });

  it("executes FR-01 through FR-05 end-to-end and rejects unauthenticated account access", async () => {
    const { core, client } = await setupMcpStack({ signedIn: true });

    const summary = JSON.parse(
      textBody(
        await client.callTool({ name: "summarise_video", arguments: { video: "vidTsMcp001" } }),
      ),
    ) as { durationReadable: string; source: string };
    expect(summary.durationReadable).toBe("15:20");
    expect(summary.source).toContain("YouTube metadata only");

    const simVideos = JSON.parse(
      textBody(
        await client.callTool({
          name: "find_similar_videos",
          arguments: { video: "vidTsMcp001", limit: 5 },
        }),
      ),
    ) as Array<{ id: string }>;
    expect(simVideos.some((v) => v.id === "vidLive0006")).toBe(false);

    const simChannels = JSON.parse(
      textBody(
        await client.callTool({
          name: "find_similar_channels",
          arguments: { channel: "@devtools-lab-example", limit: 5 },
        }),
      ),
    ) as Array<{ id: string }>;
    expect(simChannels.some((c) => c.id === "UCdevTools00000000000002")).toBe(true);

    const recs = JSON.parse(
      textBody(await client.callTool({ name: "get_recommendations", arguments: { limit: 5 } })),
    ) as { recommendations: Array<{ videoId: string }>; sourcesUsed: string[] };
    expect(recs.sourcesUsed).toEqual(["liked_videos", "subscriptions", "playlists"]);
    expect(recs.recommendations.length).toBeGreaterThanOrEqual(1);

    const engagement = JSON.parse(
      textBody(await client.callTool({ name: "analyse_engagement", arguments: {} })),
    ) as {
      likedVideosByPublishDate: { groupedBy: string };
      notes: string[];
    };
    expect(engagement.likedVideosByPublishDate.groupedBy).toBe("video_published_at");
    expect(engagement.notes.some((n) => n.includes("watch history"))).toBe(true);

    await client.close();
    await core.close();

    const signedOut = await setupMcpStack({ signedIn: false });
    const denied = await signedOut.client.callTool({ name: "get_recommendations", arguments: {} });
    expect(denied.isError).toBe(true);
    expect(textBody(denied)).toContain("Sign in required");
    await signedOut.client.close();
    await signedOut.core.close();
  });

  it("blocks create_playlist without form elicitation or affirmative confirm, then creates a private playlist once confirmed (FR-06..FR-09)", async () => {
    const noForm = await setupMcpStack({ allowElicitation: false });
    const proposed = JSON.parse(
      textBody(
        await noForm.client.callTool({
          name: "propose_playlist",
          arguments: { sourceVideo: "vidTsMcp001", targetMinutes: 30, maxVideoMinutes: 25 },
        }),
      ),
    ) as { proposalId: string; videos: Array<{ videoId: string }> };
    expect(proposed.proposalId).toBeDefined();

    const blocked = await noForm.client.callTool({
      name: "create_playlist",
      arguments: { proposalId: proposed.proposalId },
    });
    expect(blocked.isError).toBe(true);
    expect(textBody(blocked)).toContain("CONFIRMATION_UNAVAILABLE");
    await noForm.client.close();
    await noForm.core.close();

    let confirmCount = 0;
    const confirmed = await setupMcpStack({
      allowElicitation: true,
      elicitHandler: () => {
        confirmCount++;
        return { action: "accept", content: { confirm: true } };
      },
    });
    const prop2 = JSON.parse(
      textBody(
        await confirmed.client.callTool({
          name: "propose_playlist",
          arguments: { topic: "TypeScript MCP", targetMinutes: 35, maxVideoMinutes: 30 },
        }),
      ),
    ) as { proposalId: string };

    const created = JSON.parse(
      textBody(
        await confirmed.client.callTool({
          name: "create_playlist",
          arguments: { proposalId: prop2.proposalId },
        }),
      ),
    ) as { status: string; playlistUrl: string; videos: Array<{ result: string }> };

    expect(confirmCount).toBe(1);
    expect(created.status).toBe("created");
    expect(created.playlistUrl).toContain("youtube.com/playlist?list=");
    expect(created.videos.every((v) => v.result === "inserted")).toBe(true);

    // Reusing the same claimed proposalId is refused (single-use FR-08).
    const reused = await confirmed.client.callTool({
      name: "create_playlist",
      arguments: { proposalId: prop2.proposalId },
    });
    expect(reused.isError).toBe(true);
    expect(textBody(reused)).toContain("PROPOSAL_NOT_FOUND");

    await confirmed.client.close();
    await confirmed.core.close();
  });
});

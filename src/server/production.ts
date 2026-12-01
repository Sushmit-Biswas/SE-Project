// Production composition root for Lane A (ADR-0006, ADR-0008, ADR-0009).
// Builds the real services once and registers the seven MCP tools plus the two resources.
// All business logic stays in src/lane-b, src/account and src/playlist.
//
// Test mode (FR-14) swaps every external dependency, not just logs:
// - the provider is a FixtureProvider over built-in sample data (no YouTube API calls),
// - sign-in is a local stand-in (no OAuth, no token file, no browser),
// - the config loader is created with testMode so it never reads env vars or config.json,
// - quota counters and proposals live in a throw-away temp folder, not the real app folder.
import { mkdtempSync } from "node:fs";
import { rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { z } from "zod";
import { EngagementService } from "../account/engagement.js";
import { RecommendationService } from "../account/recommendations.js";
import { AuthService } from "../auth/auth-service.js";
import { GoogleOAuthEndpoints } from "../auth/endpoints.js";
import { openInBrowser } from "../auth/open-browser.js";
import { TokenStore } from "../auth/token-store.js";
import type { Access } from "../auth/types.js";
import { ConfigLoader } from "../config/load.js";
import { resolveAppPaths, type AppPaths } from "../config/paths.js";
import type { Logger } from "../config/redact.js";
import {
  DiscoveryService,
  FixtureProvider,
  LiveProvider,
  QuotaTracker,
  type YouTubeProvider,
} from "../lane-b/index.js";
import { ElicitationConfirmer, type ElicitationPeer } from "../playlist/confirmer.js";
import { CreatePlaylistWorkflow } from "../playlist/create-workflow.js";
import { ProposalService } from "../playlist/proposal-service.js";
import { ProposalStore } from "../playlist/proposal-store.js";
import type { ResourceDependencies } from "./resources.js";
import { SAMPLE_FIXTURES } from "./sample-data.js";
import type { CoreServer } from "./server.js";

export interface ProductionOptions {
  testMode: boolean;
  logger: Logger;
  env?: NodeJS.ProcessEnv;
  /** Overrides the app folder (tests). Ignored in test mode, which always uses a temp folder. */
  paths?: AppPaths;
}

export interface ProductionRuntime {
  readonly testMode: boolean;
  readonly provider: YouTubeProvider;
  readonly resources: ResourceDependencies;
  /** Registers the seven tools on the core server. Resources are registered by the core. */
  registerTools(core: CoreServer): void;
  cleanup(): Promise<void>;
}

const READ_ONLY = { readOnlyHint: true, destructiveHint: false, openWorldHint: true } as const;
const LIMIT = z.number().int().min(1).max(25).optional();

/**
 * An empty list is a successful search with no match, but a bare `[]` tells the user nothing
 * (FR-13, #34). This returns the list when it has items, and a plain sentence when it has none.
 */
export function withEmptyNote<T>(
  items: readonly T[],
  note: string,
): readonly T[] | { content: [{ type: "text"; text: string }] } {
  return items.length > 0 ? items : { content: [{ type: "text", text: note }] };
}

type AuthLike = { requireScope(need: Access): Promise<void> };

export function createProductionRuntime(options: ProductionOptions): ProductionRuntime {
  const { testMode, logger } = options;
  const env = options.env ?? process.env;

  let paths: AppPaths;
  let tempRoot: string | undefined;
  if (testMode) {
    tempRoot = mkdtempSync(path.join(os.tmpdir(), "youtube-mcp-test-mode-"));
    paths = {
      folder: tempRoot,
      configFile: path.join(tempRoot, "config.json"),
      tokenFile: path.join(tempRoot, "token.json"),
      quotaFile: path.join(tempRoot, "quota.json"),
      proposalsDir: path.join(tempRoot, "proposals"),
    };
  } else {
    paths = options.paths ?? resolveAppPaths({ env });
  }

  // In test mode this loader returns nothing, so no credential can leak in (ADR-0003).
  const config = new ConfigLoader({ paths, env: testMode ? {} : env, testMode });

  let provider: YouTubeProvider;
  let auth: AuthLike;
  let quota: QuotaTracker;

  if (testMode) {
    quota = new QuotaTracker(
      paths.folder,
      { search: 100, general: 10000 },
      Date.now,
      async () => true,
    );
    provider = new FixtureProvider(SAMPLE_FIXTURES);
    auth = { requireScope: async () => undefined };
  } else {
    quota = new QuotaTracker(paths.folder);
    const authService = new AuthService({
      config,
      tokens: new TokenStore({ file: paths.tokenFile }),
      endpoints: new GoogleOAuthEndpoints(),
      openBrowser: openInBrowser,
      say: (message) => logger.info(message),
    });
    auth = authService;
    provider = new LiveProvider({
      quota,
      apiKey: () => config.get("apiKey"),
      accessToken: (reference, write) => {
        const access: Access =
          write ||
          (typeof reference === "object" &&
            reference !== null &&
            "access" in reference &&
            reference.access === "write")
            ? "write"
            : "read";
        return authService.getAccessToken(access);
      },
    });
  }

  const discovery = new DiscoveryService(provider);
  const store = new ProposalStore({ dir: paths.proposalsDir });
  const recommendations = new RecommendationService({ provider, discovery, auth });
  const engagement = new EngagementService({ provider, auth });
  const proposals = new ProposalService({ provider, discovery, store });

  const resources: ResourceDependencies = { quota, provider };

  function registerTools(core: CoreServer): void {
    const sdkServer = core.server.server;
    const confirmer = new ElicitationConfirmer({
      getClientCapabilities: () => {
        const elicitation = sdkServer.getClientCapabilities()?.elicitation;
        return elicitation === undefined ? undefined : { elicitation };
      },
      elicitInput: (params, requestOptions) =>
        sdkServer.elicitInput(params, requestOptions) as ReturnType<ElicitationPeer["elicitInput"]>,
    });
    const createWorkflow = new CreatePlaylistWorkflow({ store, auth, confirmer, provider, quota });
    const tools = core.tools;

    tools.register({
      name: "summarise_video",
      title: "Summarise video",
      description:
        "Return public video metadata details only (no transcript or video analysis). `video` is a video ID or a YouTube video link.",
      inputSchema: z.object({ video: z.string().min(1).max(500) }),
      annotations: READ_ONLY,
      handler: ({ video }) => discovery.summariseVideo(video),
    });

    tools.register({
      name: "find_similar_videos",
      title: "Find similar videos",
      description:
        "Find similar public videos using title and tag keywords. `video` is a video ID or a YouTube video link.",
      inputSchema: z.object({ video: z.string().min(1).max(500), limit: LIMIT }),
      annotations: READ_ONLY,
      handler: async ({ video, limit }) =>
        withEmptyNote(
          await discovery.findSimilarVideos(video, limit),
          "No similar videos were found for this video. Its title and tags gave no usable search words, or no other public video matched them.",
        ),
    });

    tools.register({
      name: "find_similar_channels",
      title: "Find similar channels",
      description:
        "Find similar channels using channel and recent upload metadata. `channel` is a channel ID (starts with UC), an @handle, or a YouTube channel link. A video's channel ID comes from summarise_video.",
      inputSchema: z.object({ channel: z.string().min(1).max(500), limit: LIMIT }),
      annotations: READ_ONLY,
      handler: async ({ channel, limit }) =>
        withEmptyNote(
          await discovery.findSimilarChannels(channel, limit),
          "No similar channels were found. The channel's recent uploads gave no usable topic words, or no other channel matched them.",
        ),
    });

    tools.register({
      name: "get_recommendations",
      title: "Get recommendations",
      description: "Recommend unseen videos using account likes, subscriptions, and playlists.",
      inputSchema: z.object({ limit: LIMIT }),
      annotations: READ_ONLY,
      handler: ({ limit }) => recommendations.recommend(limit === undefined ? {} : { limit }),
    });

    tools.register({
      name: "analyse_engagement",
      title: "Analyse engagement",
      description: "Summarise account likes, subscriptions, and playlists.",
      inputSchema: z.object({}),
      annotations: READ_ONLY,
      handler: () => engagement.analyse(),
    });

    tools.register({
      name: "propose_playlist",
      title: "Propose playlist",
      description: "Build a rule-constrained playlist proposal. Does not change the account.",
      inputSchema: z.object({
        topic: z.string().max(200).optional(),
        sourceVideo: z.string().max(500).optional(),
        targetMinutes: z.number(),
        maxVideoMinutes: z.number().optional(),
        language: z.string().max(10).optional(),
      }),
      annotations: { ...READ_ONLY, idempotentHint: false },
      handler: (input) => proposals.propose(input),
    });

    tools.register({
      name: "create_playlist",
      title: "Create playlist",
      description:
        "Create a private playlist from a saved proposal, only after the user confirms through MCP Elicitation.",
      inputSchema: z.object({ proposalId: z.string().min(1).max(100) }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: true,
      },
      handler: ({ proposalId }) => createWorkflow.create(proposalId),
    });
  }

  return {
    testMode,
    provider,
    resources,
    registerTools,
    async cleanup() {
      if (tempRoot !== undefined) await rm(tempRoot, { recursive: true, force: true });
    },
  };
}

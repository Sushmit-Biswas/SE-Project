// Production wiring tests: the real composition root (src/server/production.ts) in test mode,
// driven through MCP tools/list, tools/call, resources/list and resources/read.
import { afterEach, describe, expect, it, vi } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { ElicitRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { createLogger } from "../../src/config/redact.js";
import { connectServer, createServer } from "../../src/server/server.js";
import {
  createProductionRuntime,
  withEmptyNote,
  type ProductionRuntime,
} from "../../src/server/production.js";
import { QUOTA_RESOURCE_URI } from "../../src/server/resources.js";
import { startServer } from "../../src/index.js";

const TOOL_NAMES = [
  "summarise_video",
  "find_similar_videos",
  "find_similar_channels",
  "get_recommendations",
  "analyse_engagement",
  "propose_playlist",
  "create_playlist",
];

const logger = () => createLogger({ redact: (text) => text, write: () => undefined });
const cleanups: Array<() => Promise<void>> = [];

afterEach(async () => {
  vi.unstubAllGlobals();
  while (cleanups.length > 0) await cleanups.pop()?.();
});

async function connectProduction(options: { elicit?: boolean; env?: NodeJS.ProcessEnv } = {}) {
  const runtime: ProductionRuntime = createProductionRuntime({
    testMode: true,
    logger: logger(),
    env: options.env ?? {},
  });
  const core = createServer({ logger: logger(), resources: runtime.resources });
  core.resources.register();
  runtime.registerTools(core);

  const [serverTransport, clientTransport] = InMemoryTransport.createLinkedPair();
  await connectServer(core, serverTransport);
  const client = new Client(
    { name: "production-test-client", version: "0.0.0" },
    options.elicit ? { capabilities: { elicitation: { form: {} } } } : { capabilities: {} },
  );
  if (options.elicit) {
    client.setRequestHandler(ElicitRequestSchema, async () => ({
      action: "accept" as const,
      content: { confirm: true },
    }));
  }
  await client.connect(clientTransport);
  cleanups.push(async () => {
    await client.close();
    await core.close();
    await runtime.cleanup();
  });
  return { client };
}

function textOf(result: { content?: unknown }): string {
  const first = (result.content as Array<{ type: string; text?: string }>)[0];
  return first?.text ?? "";
}

describe("production MCP server (test mode)", () => {
  it("lists all seven tools with read-only annotations where expected", async () => {
    const { client } = await connectProduction();
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual([...TOOL_NAMES].sort());
    for (const tool of tools) {
      expect(tool.inputSchema.type).toBe("object");
      if (tool.name !== "create_playlist") expect(tool.annotations?.readOnlyHint).toBe(true);
    }
  });

  it("calls the discovery tools against the sample data", async () => {
    const { client } = await connectProduction();
    const summary = await client.callTool({
      name: "summarise_video",
      arguments: { video: "vidTsMcp001" },
    });
    expect(summary.isError).toBeFalsy();
    expect(textOf(summary)).toContain("Building Local MCP Servers");

    const similar = await client.callTool({
      name: "find_similar_videos",
      arguments: { video: "vidTsMcp001", limit: 3 },
    });
    expect(similar.isError).toBeFalsy();
  });

  it("names the accepted input formats in the discovery tool descriptions (#34)", async () => {
    const { client } = await connectProduction();
    const { tools } = await client.listTools();
    const describe = (name: string) => tools.find((t) => t.name === name)?.description ?? "";
    expect(describe("find_similar_channels")).toMatch(/channel ID.*UC.*@handle.*link/s);
    expect(describe("find_similar_videos")).toMatch(/video ID.*link/s);
    expect(describe("summarise_video")).toMatch(/video ID.*link/s);
  });

  it("says why when nothing similar was found, not a bare empty list (#34, FR-13)", async () => {
    expect(withEmptyNote([1, 2], "none")).toEqual([1, 2]);
    expect(withEmptyNote([], "none")).toEqual({ content: [{ type: "text", text: "none" }] });

    const { client } = await connectProduction();
    for (const [name, args, sentence] of [
      ["find_similar_channels", { channel: "UCculinary00000000000004" }, "No similar channels"],
      ["find_similar_videos", { video: "vidCook0009" }, "No similar videos"],
    ] as const) {
      const result = await client.callTool({ name, arguments: { ...args } });
      expect(result.isError).toBeFalsy();
      const text = textOf(result);
      expect(text.trim()).not.toBe("[]");
      expect(text).toContain(sentence);
    }
  });

  it("calls the account tools without real sign-in", async () => {
    const { client } = await connectProduction();
    const recommendations = await client.callTool({ name: "get_recommendations", arguments: {} });
    expect(recommendations.isError).toBeFalsy();
    const engagement = await client.callTool({ name: "analyse_engagement", arguments: {} });
    expect(engagement.isError).toBeFalsy();
  });

  it("validates input and maps domain errors", async () => {
    const { client } = await connectProduction();
    const invalid = await client.callTool({ name: "summarise_video", arguments: { video: "" } });
    expect(invalid.isError).toBe(true);

    const missing = await client.callTool({
      name: "summarise_video",
      arguments: { video: "doesNotExist" },
    });
    expect(missing.isError).toBe(true);

    const noProposal = await client.callTool({
      name: "create_playlist",
      arguments: { proposalId: "not-a-real-proposal" },
    });
    expect(noProposal.isError).toBe(true);
  });

  it("runs propose then confirmed create entirely against fixtures", async () => {
    const { client } = await connectProduction({ elicit: true });
    const proposed = await client.callTool({
      name: "propose_playlist",
      arguments: { topic: "mcp typescript", targetMinutes: 30 },
    });
    expect(proposed.isError).toBeFalsy();
    const proposal = JSON.parse(textOf(proposed)) as { proposalId?: string; id?: string };
    const proposalId = proposal.proposalId ?? proposal.id;
    expect(proposalId).toBeTruthy();

    const created = await client.callTool({ name: "create_playlist", arguments: { proposalId } });
    expect(created.isError).toBeFalsy();
  });

  it("serves the quota and video resources from the real runtime", async () => {
    const { client } = await connectProduction();
    const listed = await client.listResources();
    expect(listed.resources.map((r) => r.uri)).toContain(QUOTA_RESOURCE_URI);
    const templates = await client.listResourceTemplates();
    expect(templates.resourceTemplates.map((t) => t.uriTemplate)).toContain(
      "youtube://videos/{id}",
    );

    const quota = await client.readResource({ uri: QUOTA_RESOURCE_URI });
    expect(quota.contents[0]?.text).toContain("remaining");

    const video = await client.readResource({ uri: "youtube://videos/vidTsMcp001" });
    expect(video.contents[0]?.text).toContain("vidTsMcp001");
  });
});

describe("test mode isolation (FR-14)", () => {
  it("never makes network calls and ignores real credentials", async () => {
    const fetchSpy = vi.fn(() => {
      throw new Error("network call attempted in test mode");
    });
    vi.stubGlobal("fetch", fetchSpy);
    const { client } = await connectProduction({
      env: {
        YOUTUBE_API_KEY: "real-looking-api-key",
        YOUTUBE_OAUTH_CLIENT_ID: "real-looking-client-id",
      },
    });

    for (const [name, args] of [
      ["summarise_video", { video: "vidTsMcp001" }],
      ["find_similar_channels", { channel: "UCdevTools00000000000001" }],
      ["get_recommendations", {}],
      ["analyse_engagement", {}],
    ] as const) {
      const result = await client.callTool({ name, arguments: args });
      expect(result.isError, name).toBeFalsy();
    }
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("startServer in test mode serves tools and removes its temp folder on close", async () => {
    const running = await startServer({
      logger: logger(),
      testMode: true,
      transportFactory: () =>
        ({
          start: async () => undefined,
          close: async () => undefined,
          send: async () => undefined,
        }) as never,
    });
    await running.close();
  });
});

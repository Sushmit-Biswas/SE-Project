import { describe, expect, it } from "vitest";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { createLogger } from "../../src/config/redact.js";
import { connectServer, createServer } from "../../src/server/server.js";
import { QUOTA_RESOURCE_URI } from "../../src/server/resources.js";
import { ProviderFailure, type YouTubeProvider } from "../../src/lane-b/provider.js";
function loggerWith() {
  return createLogger({ redact: (text) => text, write: () => undefined });
}
async function withConnectedCore(register?: (core: ReturnType<typeof createServer>) => void) {
  const [serverTransport, clientTransport] = InMemoryTransport.createLinkedPair();
  const core = createServer({ logger: loggerWith() });
  register?.(core);
  await connectServer(core, serverTransport);
  const client = new Client({ name: "resource-test-client", version: "0.0.0" });
  await client.connect(clientTransport);
  return { core, client };
}
describe("MCP resources", () => {
  it("registers quota and video resources", async () => {
    const { core, client } = await withConnectedCore((core) => {
      core.resources.register();
    });
    const listed = await client.listResources();
    expect(listed.resources.map((resource) => resource.uri)).toContain(QUOTA_RESOURCE_URI);
    await client.close();
    await core.close();
  });
  it("reads a quota snapshot", async () => {
    const [serverTransport, clientTransport] = InMemoryTransport.createLinkedPair();
    const core = createServer({
      logger: loggerWith(),
      resources: {
        quota: {
          snapshot: async () => ({
            day: "2026-11-29",
            used: { search: 2, general: 51 },
            held: { search: 0, general: 0 },
            remaining: { search: 98, general: 9949 },
            resetTimeZone: "America/Los_Angeles",
          }),
        },
      },
    });
    core.resources.register();
    await connectServer(core, serverTransport);
    const client = new Client({ name: "quota-resource-client", version: "0.0.0" });
    await client.connect(clientTransport);
    const result = await client.readResource({ uri: QUOTA_RESOURCE_URI });
    expect(result.contents[0]?.uri).toBe(QUOTA_RESOURCE_URI);
    expect(result.contents[0]?.text).toContain("9949");
    await client.close();
    await core.close();
  });
  it("reads public video metadata", async () => {
    const [serverTransport, clientTransport] = InMemoryTransport.createLinkedPair();
    const provider: YouTubeProvider = {
      videosByIds: async () => [
        {
          id: "dQw4w9WgXcQ",
          channelId: "UC_test_channel_00000000000",
          title: "Synthetic video",
          durationSeconds: 213,
          liveState: "none",
        },
      ],
      search: async () => ({ items: [] }),
      channelsByIds: async () => [],
      channelByHandle: async () => null,
      playlistItems: async () => ({ items: [] }),
      likedVideos: async () => ({ items: [] }),
      subscriptions: async () => ({ items: [] }),
      accountPlaylists: async () => ({ items: [] }),
      myChannel: async () => null,
      createPrivatePlaylist: async () => ({ id: "fixture", title: "Fixture" }),
      insertPlaylistItem: async () => undefined,
    };
    const core = createServer({ logger: loggerWith(), resources: { provider } });
    core.resources.register();
    await connectServer(core, serverTransport);
    const client = new Client({ name: "video-resource-client", version: "0.0.0" });
    await client.connect(clientTransport);
    const result = await client.readResource({ uri: "youtube://videos/dQw4w9WgXcQ" });
    expect(result.contents[0]?.text).toContain("Synthetic video");
    await client.close();
    await core.close();
  });
  it("rejects invalid video IDs", async () => {
    const [serverTransport, clientTransport] = InMemoryTransport.createLinkedPair();
    const core = createServer({
      logger: loggerWith(),
      resources: { provider: {} as YouTubeProvider },
    });
    core.resources.register();
    await connectServer(core, serverTransport);
    const client = new Client({ name: "invalid-resource-client", version: "0.0.0" });
    await client.connect(clientTransport);
    await expect(client.readResource({ uri: "youtube://videos/not-valid" })).rejects.toBeDefined();
    await client.close();
    await core.close();
  });
  it("reports missing videos and provider failures", async () => {
    const missingProvider: YouTubeProvider = {
      videosByIds: async () => [],
      search: async () => ({ items: [] }),
      channelsByIds: async () => [],
      channelByHandle: async () => null,
      playlistItems: async () => ({ items: [] }),
      likedVideos: async () => ({ items: [] }),
      subscriptions: async () => ({ items: [] }),
      accountPlaylists: async () => ({ items: [] }),
      myChannel: async () => null,
      createPrivatePlaylist: async () => ({ id: "fixture", title: "Fixture" }),
      insertPlaylistItem: async () => undefined,
    };
    const missingCore = createServer({
      logger: loggerWith(),
      resources: { provider: missingProvider },
    });
    missingCore.resources.register();
    const [missingServerTransport, missingClientTransport] = InMemoryTransport.createLinkedPair();
    await connectServer(missingCore, missingServerTransport);
    const missingClient = new Client({ name: "missing-resource-client", version: "0.0.0" });
    await missingClient.connect(missingClientTransport);
    await expect(
      missingClient.readResource({ uri: "youtube://videos/dQw4w9WgXcQ" }),
    ).rejects.toBeDefined();
    await missingClient.close();
    await missingCore.close();
    const failureProvider: YouTubeProvider = {
      ...missingProvider,
      videosByIds: async () => {
        throw new ProviderFailure("upstream", "Provider failed", "youtubeUnavailable");
      },
    };
    const failureCore = createServer({
      logger: loggerWith(),
      resources: { provider: failureProvider },
    });
    failureCore.resources.register();
    const [failureServerTransport, failureClientTransport] = InMemoryTransport.createLinkedPair();
    await connectServer(failureCore, failureServerTransport);
    const failureClient = new Client({ name: "failure-resource-client", version: "0.0.0" });
    await failureClient.connect(failureClientTransport);
    await expect(
      failureClient.readResource({ uri: "youtube://videos/dQw4w9WgXcQ" }),
    ).rejects.toBeDefined();
    await failureClient.close();
    await failureCore.close();
  });
});

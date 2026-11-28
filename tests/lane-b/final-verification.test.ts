import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { LiveProvider, QuotaTracker } from "../../src/lane-b/index.js";
import { checkPublicReads } from "../../scripts/lane-b-final-check.mjs";

test("public smoke runner uses exactly three read-only calls and bounded quota", async () => {
  const folder = await mkdtemp(join(tmpdir(), "lane-b-smoke-test-"));
  try {
    const quota = new QuotaTracker(folder, { search: 1, general: 2 }, Date.now, async () => true);
    const calls: string[] = [];
    const videoId = "vidTsMcp001";
    const channelId = "UCdevTools00000000000001";
    const provider = new LiveProvider({
      quota,
      apiKey: () => "fixture-key",
      accessToken: () => {
        throw new Error("OAuth must not be called");
      },
      fetch: async (input, init) => {
        expect(init?.method).toBe("GET");
        const resource = new URL(String(input)).pathname.split("/").at(-1);
        calls.push(resource ?? "");
        const items =
          resource === "search"
            ? [{ id: { videoId } }]
            : resource === "videos"
              ? [{ id: videoId, snippet: { channelId, title: "Fixture" } }]
              : [{ id: channelId, snippet: { title: "Fixture channel" } }];
        return new Response(JSON.stringify({ items }));
      },
    });
    await checkPublicReads(quota, provider);
    expect(calls).toEqual(["search", "videos", "channels"]);
    await expect(quota.reserve("search", 1, { searchAttempts: 0 })).rejects.toMatchObject({
      category: "quota",
    });
    await expect(quota.reserve("general", 1, { searchAttempts: 0 })).rejects.toMatchObject({
      category: "quota",
    });
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});

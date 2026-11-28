// The workflow against Lane B's real LiveProvider and QuotaTracker, with a fake `fetch`. It
// checks the quota accounting end to end (FR-11): the reservation made up front is consumed by
// each call and the unused part is given back. No network and no real account.
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { LiveProvider } from "../../src/lane-b/live.js";
import { QuotaTracker } from "../../src/lane-b/quota.js";
import { CreatePlaylistWorkflow, estimateCreateCost } from "../../src/playlist/create-workflow.js";
import {
  CHANNEL_ID,
  FakeConfirmer,
  makeWorkspace,
  sampleProposal,
  videoId,
  type Workspace,
} from "./helpers.js";

let ws: Workspace;
let quotaDir: string;
let requests: { method: string; path: string; body?: unknown }[];
let existing: Set<string>;

function fakeFetch(): typeof fetch {
  return (async (input: URL | string, init?: RequestInit) => {
    const url = new URL(String(input));
    const method = init?.method ?? "GET";
    const entry: { method: string; path: string; body?: unknown } = {
      method,
      path: url.pathname.replace("/youtube/v3/", ""),
    };
    if (typeof init?.body === "string") entry.body = JSON.parse(init.body);
    requests.push(entry);

    let body: unknown;
    if (entry.path === "channels") {
      body = { items: [{ id: CHANNEL_ID, snippet: { title: "Test channel" } }] };
    } else if (entry.path === "videos") {
      const ids = (url.searchParams.get("id") ?? "").split(",");
      body = {
        items: ids
          .filter((id) => existing.has(id))
          .map((id) => ({
            id,
            snippet: { channelId: CHANNEL_ID, title: `Title ${id}` },
            contentDetails: { duration: "PT10M" },
          })),
      };
    } else if (entry.path === "playlists") {
      body = { id: "PLtest0001", snippet: { title: "created" } };
    } else {
      body = { id: "item" };
    }
    return new Response(JSON.stringify(body), { status: 200 });
  }) as typeof fetch;
}

beforeEach(async () => {
  ws = await makeWorkspace();
  quotaDir = await mkdtemp(path.join(tmpdir(), "playlist-quota-"));
  requests = [];
  existing = new Set([videoId(1), videoId(2), videoId(3)]);
});

afterEach(async () => {
  await ws.cleanup();
  await rm(quotaDir, { recursive: true, force: true });
});

function build(answer: "accepted" | "declined" = "accepted"): {
  workflow: CreatePlaylistWorkflow;
  quota: QuotaTracker;
} {
  const quota = new QuotaTracker(quotaDir, { search: 100, general: 10_000 });
  const provider = new LiveProvider({
    quota,
    apiKey: () => "test-key-not-real",
    accessToken: () => "test-token-not-real",
    fetch: fakeFetch(),
  });
  const confirmer = new FakeConfirmer();
  confirmer.answer = answer;
  const workflow = new CreatePlaylistWorkflow({
    store: ws.store,
    auth: { requireScope: async () => undefined },
    confirmer,
    provider,
    quota,
  });
  return { workflow, quota };
}

describe("FR-11 quota accounting with the live provider", () => {
  it("spends exactly the estimate when every video is added", async () => {
    const { workflow, quota } = build();
    const id = (await ws.store.save(sampleProposal(3))).id;
    const result = await workflow.create(id);

    expect(result.status).toBe("created");
    const snapshot = await quota.snapshot();
    expect(snapshot.used.general).toBe(estimateCreateCost(3));
    expect(snapshot.held.general).toBe(0);
  });

  it("makes the calls in order with the right bodies", async () => {
    const { workflow } = build();
    const id = (await ws.store.save(sampleProposal(2))).id;
    await workflow.create(id);

    expect(requests.map((r) => `${r.method} ${r.path}`)).toEqual([
      "GET channels",
      "GET videos",
      "POST playlists",
      "POST playlistItems",
      "POST playlistItems",
    ]);
    expect(requests[2]?.body).toMatchObject({ status: { privacyStatus: "private" } });
    expect(requests[3]?.body).toMatchObject({
      snippet: { playlistId: "PLtest0001", resourceId: { videoId: videoId(1) } },
    });
  });

  it("gives back the part that a dropped video did not use", async () => {
    existing.delete(videoId(2));
    const { workflow, quota } = build();
    const id = (await ws.store.save(sampleProposal(3))).id;
    const result = await workflow.create(id);

    expect(result.videos.map((v) => v.result)).toEqual(["inserted", "skipped", "inserted"]);
    const snapshot = await quota.snapshot();
    expect(snapshot.used.general).toBe(estimateCreateCost(2));
    expect(snapshot.held.general).toBe(0);
  });

  it("gives everything back when the user declines after the two reads", async () => {
    const { workflow, quota } = build("declined");
    const id = (await ws.store.save(sampleProposal(3))).id;
    await expect(workflow.create(id)).rejects.toMatchObject({ code: "CONFIRMATION_DECLINED" });

    const snapshot = await quota.snapshot();
    expect(snapshot.used.general).toBe(2);
    expect(snapshot.held.general).toBe(0);
    expect(requests.some((r) => r.method === "POST")).toBe(false);
  });
});

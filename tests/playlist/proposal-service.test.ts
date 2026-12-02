import { readFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DiscoveryService } from "../../src/lane-b/discovery.js";
import { FixtureProvider } from "../../src/lane-b/fixture.js";
import type { Video } from "../../src/lane-b/provider.js";
import { toCandidate, unavailableCandidate } from "../../src/playlist/candidates.js";
import { PlaylistError } from "../../src/playlist/errors.js";
import { ProposalService } from "../../src/playlist/proposal-service.js";
import {
  CHANNEL_ID,
  fixtureProvider,
  makeVideo,
  makeWorkspace,
  TestProvider,
  videoId,
  type Workspace,
} from "./helpers.js";

let ws: Workspace;

beforeEach(async () => {
  ws = await makeWorkspace();
});

afterEach(async () => {
  await ws.cleanup();
});

function service(provider: FixtureProvider = fixtureProvider(6)): ProposalService {
  return new ProposalService({
    provider,
    discovery: new DiscoveryService(provider),
    store: ws.store,
  });
}

async function refusal(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error("Expected the call to be refused.");
}

describe("FR-06 propose from a topic", () => {
  it("builds an ordered proposal, saves it and returns its ID and expiry", async () => {
    const result = await service().propose({ topic: "rust", targetMinutes: 30 });

    expect(result.videos.map((v) => v.videoId)).toEqual([videoId(1), videoId(2), videoId(3)]);
    expect(result.totalSeconds).toBe(1800);
    expect(result.shortfallSeconds).toBe(0);
    expect(result.title).toBe("rust (30 min)");
    expect(result.proposalId).toBeDefined();
    expect(result.expiresAt).toBeDefined();

    const stored = await ws.store.load(result.proposalId as string);
    expect(stored?.videos).toEqual(result.videos);
    expect(stored?.rules.source).toEqual({ kind: "topic", topic: "rust" });
  });

  it("treats the target as a ceiling and reports the shortfall and what did not fit", async () => {
    const result = await service().propose({ topic: "rust", targetMinutes: 25 });

    expect(result.videos).toHaveLength(2);
    expect(result.totalSeconds).toBe(1200);
    expect(result.shortfallSeconds).toBe(300);
    expect(result.excluded.did_not_fit).toBe(4);
    expect(result.notes.join(" ")).toContain("Shorter than requested");
  });

  it("applies the hard rules and never relaxes them (FR-07)", async () => {
    const provider = new TestProvider({
      videos: [
        makeVideo(1, { durationSeconds: 3000 }),
        makeVideo(2, { language: "fr" }),
        makeVideo(3, { liveState: "live" }),
        makeVideo(4),
      ],
      channels: [{ id: CHANNEL_ID, title: "Test channel" }],
    });
    const result = await service(provider).propose({
      topic: "rust",
      targetMinutes: 60,
      maxVideoMinutes: 20,
      language: "en",
    });

    expect(result.videos.map((v) => v.videoId)).toEqual([videoId(4)]);
    expect(result.excluded.too_long).toBe(1);
    expect(result.excluded.language_mismatch).toBe(1);
    expect(result.excluded.live_or_upcoming).toBe(1);
  });

  it("asks the search for the requested language, and only when one was requested", async () => {
    const withLanguage = fixtureProvider(3);
    const spy = vi.spyOn(withLanguage, "search");
    await service(withLanguage).propose({ topic: "rust", targetMinutes: 60, language: "hi" });
    expect(spy.mock.calls.length).toBeGreaterThan(0);
    for (const [query] of spy.mock.calls) expect(query.relevanceLanguage).toBe("hi");

    const without = fixtureProvider(3);
    const plain = vi.spyOn(without, "search");
    await service(without).propose({ topic: "rust", targetMinutes: 60 });
    for (const [query] of plain.mock.calls) expect(query).not.toHaveProperty("relevanceLanguage");
  });

  it("uses the second search for a language-name query when the first selection is short", async () => {
    const provider = new TestProvider({
      videos: [
        makeVideo(1, { title: "F1 English review", language: "en" }),
        makeVideo(2, { title: "F1 Hindi review", language: "hi" }),
      ],
      channels: [{ id: CHANNEL_ID, title: "Test channel" }],
    });
    const searchCalls: { query: string; relevanceLanguage?: string }[] = [];
    provider.search = async (query) => {
      searchCalls.push(query);
      return query.query === "F1"
        ? { items: [{ id: videoId(1), type: "video" }] }
        : {
            items: [
              { id: videoId(1), type: "video" },
              { id: videoId(2), type: "video" },
            ],
          };
    };

    const result = await service(provider).propose({
      topic: "F1",
      targetMinutes: 10,
      language: "hi",
    });

    expect(searchCalls.map((call) => call.query)).toEqual(["F1", "F1 Hindi"]);
    expect(searchCalls.every((call) => call.relevanceLanguage === "hi")).toBe(true);
    expect(result.videos.map((video) => video.videoId)).toEqual([videoId(2)]);
    expect(result.excluded.language_mismatch).toBe(1);
  });

  it("does not expand the query when the first page fills the target", async () => {
    const provider = new TestProvider({
      videos: [makeVideo(1, { title: "F1 Hindi overview", language: "hi" })],
      channels: [{ id: CHANNEL_ID, title: "Test channel" }],
    });
    const spy = vi.spyOn(provider, "search");

    const result = await service(provider).propose({
      topic: "F1",
      targetMinutes: 10,
      language: "hi",
    });

    expect(result.shortfallSeconds).toBe(0);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it("counts a video that the lookup did not return as unavailable", async () => {
    const provider = fixtureProvider(3);
    provider.hidden.add(videoId(2));
    // The fixture search lists it, but `videos.list` no longer returns it.
    const result = await service(provider).propose({ topic: "rust", targetMinutes: 60 });

    expect(result.videos.map((v) => v.videoId)).toEqual([videoId(1), videoId(3)]);
    expect(result.excluded.unavailable).toBe(1);
  });

  it("stays within two search calls", async () => {
    for (const input of [
      { topic: "rust", targetMinutes: 90 },
      { topic: "rust", targetMinutes: 90, language: "hi" },
    ]) {
      const provider = fixtureProvider(6);
      let searches = 0;
      const original = provider.search.bind(provider);
      provider.search = async (query, ctx) => {
        searches += 1;
        const page = await original(query, ctx);
        return { ...page, nextToken: "0" };
      };
      await service(provider).propose(input);
      expect(searches).toBe(2);
    }
  });
});

describe("FR-06 empty and invalid results", () => {
  it("saves no proposal when nothing matches", async () => {
    const result = await service().propose({ topic: "zzzz-no-match", targetMinutes: 30 });

    expect(result.proposalId).toBeUndefined();
    expect(result.expiresAt).toBeUndefined();
    expect(result.videos).toEqual([]);
    expect(result.notes.join(" ")).toContain("No proposal was saved");
    expect(await ws.files()).toEqual([]);
  });

  it("saves no proposal when every candidate breaks a rule", async () => {
    const result = await service().propose({
      topic: "rust",
      targetMinutes: 30,
      language: "de",
    });
    expect(result.proposalId).toBeUndefined();
    expect(result.excluded.language_mismatch).toBe(6);
    expect(await ws.files()).toEqual([]);
  });

  for (const [name, input] of [
    ["no topic or source video", { targetMinutes: 30 }],
    ["both topic and source video", { topic: "rust", sourceVideo: videoId(1), targetMinutes: 30 }],
    ["a target of zero", { topic: "rust", targetMinutes: 0 }],
    ["a target over 180", { topic: "rust", targetMinutes: 181 }],
    ["an unknown field", { topic: "rust", targetMinutes: 30, privacy: "public" }],
    ["a bad language code", { topic: "rust", targetMinutes: 30, language: "english" }],
    ["a non-object", "rust"],
  ] as const) {
    it(`refuses ${name} without calling YouTube`, async () => {
      const provider = fixtureProvider(3);
      const error = await refusal(service(provider).propose(input));

      expect(error).toBeInstanceOf(PlaylistError);
      expect((error as PlaylistError).code).toBe("INVALID_INPUT");
      expect(provider.calls).toEqual([]);
      expect(await ws.files()).toEqual([]);
    });
  }
});

describe("FR-06 propose from a source video", () => {
  it("proposes similar videos and leaves out the source itself", async () => {
    const result = await service().propose({ sourceVideo: videoId(1), targetMinutes: 60 });

    expect(result.rules.source).toEqual({ kind: "video", videoId: videoId(1) });
    expect(result.title).toBe("Like: Video 1 about rust (60 min)");
    expect(result.videos.map((v) => v.videoId)).not.toContain(videoId(1));
    expect(result.videos.length).toBeGreaterThan(0);
    expect(result.proposalId).toBeDefined();
  });

  it("accepts a YouTube link for the source video", async () => {
    const result = await service().propose({
      sourceVideo: `https://www.youtube.com/watch?v=${videoId(1)}`,
      targetMinutes: 60,
    });
    expect(result.rules.source).toEqual({ kind: "video", videoId: videoId(1) });
  });

  it("refuses a source video that does not exist", async () => {
    const error = await refusal(service().propose({ sourceVideo: videoId(99), targetMinutes: 60 }));
    expect((error as PlaylistError).code).toBe("INVALID_INPUT");
    expect(await ws.files()).toEqual([]);
  });
});

describe("NFR-03 and NFR-02 what is stored", () => {
  it("removes control and direction characters from titles before saving", async () => {
    const provider = new TestProvider({
      videos: [makeVideo(1, { title: "Safe‮ title\u0000 here​" })],
      channels: [{ id: CHANNEL_ID, title: "Test channel" }],
    });
    const result = await service(provider).propose({ topic: "title", targetMinutes: 30 });

    expect(result.videos[0]?.title).toBe("Safe title here");
    const file = path.join(ws.dir, `${result.proposalId as string}.json`);
    const text = await readFile(file, "utf8");
    for (const hidden of ["\u202e", "\u0000", "\u200b"]) {
      expect(text).not.toContain(hidden);
    }
  });

  it("stores no account data in the proposal file", async () => {
    const result = await service().propose({ topic: "rust", targetMinutes: 30 });
    const file = path.join(ws.dir, `${result.proposalId as string}.json`);
    const text = await readFile(file, "utf8");
    expect(text).not.toContain(CHANNEL_ID);
    expect(Object.keys(JSON.parse(text) as object).sort()).toEqual([
      "createdAt",
      "expiresAt",
      "id",
      "rules",
      "title",
      "totalSeconds",
      "videos",
    ]);
  });
});

describe("toCandidate", () => {
  it("keeps what the provider returned and nothing it did not", () => {
    expect(toCandidate(makeVideo(1))).toEqual({
      videoId: videoId(1),
      title: "Video 1 about rust",
      durationSeconds: 600,
      liveState: "none",
      defaultLanguage: "en",
    });
  });

  it("leaves an unknown live state unknown, which the rules treat as live", () => {
    const unknown: Video = makeVideo(1);
    delete unknown.liveState;
    expect(toCandidate(unknown).liveState).toBeUndefined();
    expect(toCandidate(makeVideo(1, { liveState: "premiere" })).liveState).toBeUndefined();
  });

  it("marks a missing video as unavailable", () => {
    expect(unavailableCandidate(videoId(5))).toEqual({
      videoId: videoId(5),
      title: "",
      availability: "unavailable",
    });
  });
});

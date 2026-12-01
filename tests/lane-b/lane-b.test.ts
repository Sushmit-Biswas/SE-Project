import { test } from "vitest";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  parseVideoId,
  parseChannel,
  parseDuration,
  PublicCache,
  QuotaTracker,
  FixtureProvider,
  DiscoveryService,
  LiveProvider,
  fixtureCosine,
  channelTopicWords,
  words,
  type CallContext,
  type Page,
  type SearchHit,
  type SearchQuery,
} from "../../src/lane-b/index.js";
const id = "aaaaaaaaaaa",
  other = "bbbbbbbbbbb",
  live = "ccccccccccc",
  channel = "UC" + "a".repeat(22),
  second = "UC" + "b".repeat(22);
const context = () => ({ workflow: { searchAttempts: 0 } });
const fixture = () =>
  new FixtureProvider({
    videos: [
      { id, channelId: channel, title: "Digital circuit design", durationSeconds: 65 },
      { id: other, channelId: second, title: "Digital circuit tutorial" },
      { id: live, channelId: channel, title: "Digital circuit live", liveState: "live" },
    ],
    channels: [
      { id: channel, title: "Digital circuits", uploadsPlaylistId: "uploadsA" },
      { id: second, title: "Digital electronics", uploadsPlaylistId: "uploadsB" },
    ],
    uploads: { uploadsA: [id], uploadsB: [other] },
    handles: { "@digital": channel },
  });
async function withQuota(run: (quota: QuotaTracker, folder: string) => Promise<void>) {
  const folder = await mkdtemp(join(tmpdir(), "lane-b-"));
  try {
    await run(
      new QuotaTracker(folder, { search: 5, general: 1000 }, Date.now, async () => true),
      folder,
    );
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}
test("FR-01 parser accepts supported links and rejects foreign hosts", () => {
  assert.equal(parseVideoId(`https://youtu.be/${id}`), id);
  assert.equal(parseVideoId(`https://www.youtube.com/watch?v=${id}`), id);
  assert.throws(() => parseVideoId(`https://youtube.com.evil.invalid/watch?v=${id}`));
  assert.throws(() => parseVideoId(`https://youtube.com/watch?v=${id}&v=${other}`));
  assert.deepEqual(parseChannel("https://www.youtube.com/@digital"), { handle: "@digital" });
  assert.equal(parseDuration("PT1H2M3S"), 3723);
  assert.throws(() => parseDuration("P1M"));
});
test("FR-12 TTL, LRU and clone isolation", () => {
  let clock = 0;
  const c = new PublicCache<{ v: number }>(2, 10, () => clock);
  c.put("a", { v: 1 });
  c.put("b", { v: 2 });
  const a = c.get("a");
  assert.ok(a);
  a.v = 99;
  c.put("c", { v: 3 });
  assert.equal(c.get("b"), undefined);
  assert.deepEqual(c.get("a"), { v: 1 });
  clock = 10;
  assert.equal(c.get("a"), undefined);
});
test("FR-11 reserve 802, consume once, release unused and persist", () =>
  withQuota(async (q, folder) => {
    const w = context().workflow;
    const h = await q.reserve("general", 802, w);
    await q.consume(h, "channels.list", w);
    await q.consume(h, "playlists.insert", w);
    await assert.rejects(q.reserve("general", 199, w));
    await q.release(h);
    await q.release(h);
    assert.equal((await q.snapshot()).used.general, 51);
    const q2 = new QuotaTracker(folder, { search: 5, general: 1000 }, Date.now, async () => true);
    assert.equal((await q2.snapshot()).used.general, 51);
  }));
test("FR-11 two search attempts including failed dispatch, unused release", () =>
  withQuota(async (q) => {
    const w = context().workflow;
    const [a, b] = await Promise.all([q.reserve("search", 1, w), q.reserve("search", 1, w)]);
    await assert.rejects(q.reserve("search", 1, w));
    await q.consume(a, "search.list", w);
    await q.release(a);
    await q.release(b);
    const c = await q.reserve("search", 1, w);
    await q.consume(c, "search.list", w);
    await q.release(c);
    await assert.rejects(q.reserve("search", 1, w));
    assert.equal((await q.snapshot()).used.search, 2);
  }));
test("FR-01 metadata summary and missing input", async () => {
  const d = new DiscoveryService(fixture());
  assert.equal((await d.summariseVideo(id)).durationReadable, "1:05");
  await assert.rejects(d.summariseVideo("zzzzzzzzzzz"), { category: "missing" });
});
test("FR-02 excludes source/live and explains matching words", async () => {
  const d = new DiscoveryService(fixture());
  const r = await d.findSimilarVideos(id);
  assert.deepEqual(
    r.map((x) => x.id),
    [other],
  );
  assert.ok(r[0]?.matchedWords.includes("digital"));
  assert.equal(r[0]?.rank, 1);
  await assert.rejects(d.findSimilarVideos(id, 26));
});
test("FR-03 channel comparison uses uploads and excludes source", async () => {
  const r = await new DiscoveryService(fixture()).findSimilarChannels("@digital");
  assert.deepEqual(
    r.map((x) => x.id),
    [second],
  );
});
// #34: a query that starts with the channel's own name finds only that channel, which is then
// removed, so the result used to be an empty list. These tests use a provider whose search
// behaves the way YouTube did: the channel's name finds only the channel itself.
const gardenId = "UC" + "g".repeat(22),
  orchidId = "UC" + "o".repeat(22);
class NameOnlySearch extends FixtureProvider {
  readonly queries: string[] = [];
  /** When true, a query holding a word of the channel's name finds only that channel. */
  constructor(private readonly nameLed = true) {
    super({
      videos: [
        {
          id: "ggggggggggg",
          channelId: gardenId,
          title: "Quantum Gardening orchid humidity",
          tags: ["orchid"],
        },
        { id: "hhhhhhhhhhh", channelId: gardenId, title: "Quantum Gardening orchid watering" },
        { id: "iiiiiiiiiii", channelId: orchidId, title: "Orchid care for beginners" },
      ],
      channels: [
        { id: gardenId, title: "Quantum Gardening", uploadsPlaylistId: "upG" },
        { id: orchidId, title: "Orchid Care Daily", uploadsPlaylistId: "upO" },
      ],
      uploads: { upG: ["ggggggggggg", "hhhhhhhhhhh"], upO: ["iiiiiiiiiii"] },
    });
  }
  override async search(q: SearchQuery, ctx: CallContext): Promise<Page<SearchHit>> {
    this.queries.push(q.query);
    const searched = words(q.query);
    if (this.nameLed && (searched.includes("quantum") || searched.includes("gardening"))) {
      ctx.workflow.searchAttempts++;
      return { items: [{ id: gardenId, type: "channel" }] };
    }
    return super.search(q, ctx);
  }
}
test("#34 channel search words come from the recent uploads, most common first", () => {
  const videos = [
    { id: "a", channelId: "c", title: "Quantum orchid humidity", tags: ["orchid"] },
    { id: "b", channelId: "c", title: "Quantum orchid watering" },
  ];
  assert.deepEqual(channelTopicWords(videos, "", 5), ["quantum", "orchid", "humidity", "watering"]);
  assert.deepEqual(channelTopicWords(videos, "", 2, new Set(["quantum"])), ["orchid", "humidity"]);
  // No uploads: the fallback text is used.
  assert.deepEqual(channelTopicWords([], "Quantum gardening", 5), ["quantum", "gardening"]);
  assert.deepEqual(channelTopicWords([], "", 5), []);
});
test("#34 a name-led first search finds only the source, so a broader retry without the name runs", async () => {
  const provider = new NameOnlySearch();
  const r = await new DiscoveryService(provider).findSimilarChannels(gardenId);
  assert.deepEqual(
    r.map((x) => x.id),
    [orchidId],
  );
  assert.equal(provider.queries.length, 2, "exactly one retry, two searches in all (FR-11)");
  const retry = words(provider.queries[1] ?? "");
  assert.ok(!retry.includes("quantum") && !retry.includes("gardening"));
  assert.ok(retry.length <= 3);
});
test("#34 no retry runs when the first search already finds another channel", async () => {
  const provider = new NameOnlySearch(false);
  const r = await new DiscoveryService(provider).findSimilarChannels(gardenId);
  assert.deepEqual(
    r.map((x) => x.id),
    [orchidId],
  );
  assert.equal(provider.queries.length, 1);
});
test("#34 nothing found stays within two searches and returns an empty list", async () => {
  class AlwaysOnlySource extends NameOnlySearch {
    override async search(q: SearchQuery, ctx: CallContext): Promise<Page<SearchHit>> {
      this.queries.push(q.query);
      ctx.workflow.searchAttempts++;
      return { items: [{ id: gardenId, type: "channel" }] };
    }
  }
  const provider = new AlwaysOnlySource();
  const r = await new DiscoveryService(provider).findSimilarChannels(gardenId);
  assert.deepEqual(r, []);
  assert.ok(provider.queries.length <= 2);
});
test("synthetic TF-IDF baseline", () => {
  const r = fixtureCosine("digital circuit", ["digital circuit", "cooking recipe"]);
  assert.ok((r[0] ?? 0) > 0.99);
  assert.equal(r[1], 0);
});
test("FR-13 typed reason and quota charge on error; no retry", () =>
  withQuota(async (q) => {
    let calls = 0;
    const p = new LiveProvider({
      quota: q,
      apiKey: () => "fixture-key",
      accessToken: () => "fixture-token",
      fetch: async () => {
        calls++;
        return new Response(JSON.stringify({ error: { errors: [{ reason: "videoNotFound" }] } }), {
          status: 404,
        });
      },
    });
    await assert.rejects(p.videosByIds([id], context()), {
      category: "missing",
      reason: "videoNotFound",
    });
    assert.equal(calls, 1);
    assert.equal((await q.snapshot()).used.general, 1);
    await assert.rejects(p.videosByIds(["invalid"], context()));
    assert.equal(calls, 1);
  }));
test("search.list gets relevanceLanguage only when one is given, and a bad code is refused", () =>
  withQuota(async (q) => {
    const urls: URL[] = [];
    const p = new LiveProvider({
      quota: q,
      apiKey: () => "fixture-key",
      accessToken: () => "fixture-token",
      fetch: async (input) => {
        urls.push(new URL(String(input)));
        return new Response(JSON.stringify({ items: [] }));
      },
    });
    await p.search({ query: "f1", type: "video", pageSize: 5, relevanceLanguage: "hi" }, context());
    assert.equal(urls[0]?.searchParams.get("relevanceLanguage"), "hi");
    assert.equal(urls[0]?.searchParams.get("q"), "f1");
    await p.search({ query: "f1", type: "video", pageSize: 5 }, context());
    assert.equal(urls[1]?.searchParams.has("relevanceLanguage"), false);
    for (const bad of ["HI", "hin", "h", "", "hi;q=1", "zh-Hans"]) {
      await assert.rejects(
        p.search({ query: "f1", type: "video", pageSize: 5, relevanceLanguage: bad }, context()),
      );
    }
    assert.equal(urls.length, 2, "a bad language code makes no API call");
  }));
test("a sign-in problem reaches the caller unchanged, with no quota spent (#29)", () =>
  withQuota(async (q) => {
    class AuthError extends Error {
      readonly code = "TOKEN_EXPIRED_OR_REVOKED";
      constructor() {
        super("Your sign-in expired or was revoked. Run `auth login` again.");
        this.name = "AuthError";
      }
    }
    let calls = 0;
    const p = new LiveProvider({
      quota: q,
      apiKey: () => "fixture-key",
      accessToken: () => {
        throw new AuthError();
      },
      fetch: async () => {
        calls++;
        return new Response("{}");
      },
    });
    await assert.rejects(p.myChannel({ ...context(), authorization: "fixture-ref" }), {
      name: "AuthError",
      code: "TOKEN_EXPIRED_OR_REVOKED",
      message: "Your sign-in expired or was revoked. Run `auth login` again.",
    });
    assert.equal(calls, 0);
    assert.equal((await q.snapshot()).used.general, 0);
  }));
test("any other token failure stays the generic authorization message (#29)", () =>
  withQuota(async (q) => {
    const p = new LiveProvider({
      quota: q,
      apiKey: () => "fixture-key",
      accessToken: () => {
        throw new Error("secret-detail-not-real");
      },
      fetch: async () => new Response("{}"),
    });
    await assert.rejects(p.myChannel({ ...context(), authorization: "fixture-ref" }), {
      category: "auth",
      message: "Required YouTube authorization is unavailable",
    });
  }));
test("FR-09 availability bypass and quota-free cache hit", () =>
  withQuota(async (q) => {
    let calls = 0;
    const p = new LiveProvider({
      quota: q,
      apiKey: () => "fixture-key",
      accessToken: () => "fixture-token",
      fetch: async () => {
        calls++;
        return new Response(
          JSON.stringify({
            items: [
              {
                id,
                snippet: { channelId: channel, title: "Synthetic" },
                contentDetails: { duration: "PT65S" },
              },
            ],
          }),
        );
      },
    });
    await p.videosByIds([id], context());
    await p.videosByIds([id], context());
    assert.equal(calls, 1);
    await p.videosByIds([id], { ...context(), bypassCache: true });
    assert.equal(calls, 2);
    assert.equal((await q.snapshot()).used.general, 2);
  }));
test("myChannel null only for successful empty result", () =>
  withQuota(async (q) => {
    const p = new LiveProvider({
      quota: q,
      apiKey: () => "fixture-key",
      accessToken: () => "fixture-token",
      fetch: async () => new Response(JSON.stringify({ items: [] })),
    });
    await assert.rejects(p.myChannel(context()), { category: "auth" });
    assert.equal(await p.myChannel({ ...context(), authorization: "fixture-ref" }), null);
  }));
test("FR-11 concurrent independent trackers cannot overspend", () =>
  withQuota(async (q, folder) => {
    const another = new QuotaTracker(
      folder,
      { search: 5, general: 1000 },
      Date.now,
      async () => true,
    );
    const results = await Promise.allSettled([
      q.reserve("general", 802, context().workflow),
      another.reserve("general", 802, context().workflow),
    ]);
    assert.equal(results.filter((x) => x.status === "fulfilled").length, 1);
    assert.equal((await q.snapshot()).used.general, 802);
  }));
test("FR-11 Pacific midnight invalidates old holds without refunding new day", () =>
  withQuota(async (_q, folder) => {
    let clock = Date.parse("2026-11-28T07:59:59Z");
    const q = new QuotaTracker(
      folder,
      { search: 5, general: 1000 },
      () => clock,
      async () => true,
    );
    const old = await q.reserve("general", 802, context().workflow);
    clock += 1000;
    const current = await q.reserve("general", 50, context().workflow);
    await assert.rejects(q.consume(old, "videos.list"));
    await q.release(old);
    assert.equal((await q.snapshot()).used.general, 50);
    await q.consume(current, "playlists.insert");
    await q.release(current);
    assert.equal((await q.snapshot()).held.general, 0);
  }));
test("FR-11 insufficient playlist reservation sends no requests", () =>
  withQuota(async (_q, folder) => {
    const q = new QuotaTracker(folder, { search: 5, general: 500 }, Date.now, async () => true);
    await assert.rejects(q.reserve("general", 802, context().workflow));
    assert.equal((await q.snapshot()).used.general, 0);
  }));
test("FR-09 shared reservation is charged once across provider calls", () =>
  withQuota(async (q) => {
    const w = context().workflow;
    const reservation = await q.reserve("general", 102, w);
    const ctx = { workflow: w, reservation, authorization: "fixture-ref", bypassCache: true };
    let calls = 0;
    const p = new LiveProvider({
      quota: q,
      apiKey: () => "fixture-key",
      accessToken: () => "fixture-token",
      fetch: async (u) => {
        calls++;
        const url = new URL(String(u));
        if (url.pathname.endsWith("/channels")) return new Response(JSON.stringify({ items: [] }));
        if (url.pathname.endsWith("/playlists"))
          return new Response(
            JSON.stringify({ id: "fixture-playlist", snippet: { title: "Fixture" } }),
          );
        return new Response(JSON.stringify({ items: [] }));
      },
    });
    await p.myChannel(ctx);
    await p.createPrivatePlaylist("Fixture", ctx);
    await q.release(reservation);
    assert.equal(calls, 2);
    assert.equal((await q.snapshot()).used.general, 51);
  }));

test("FR-11 default quota folder without a verifier", async () => {
  const folder = await mkdtemp(join(tmpdir(), "lane-b-default-"));
  try {
    const quota = new QuotaTracker(folder);
    const workflow = { searchAttempts: 0 };
    const reservation = await quota.reserve("general", 1, workflow);
    await quota.consume(reservation, "videos.list", workflow);
    await quota.release(reservation);
    assert.equal((await quota.snapshot()).used.general, 1);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});

test("FR-11 explicit Windows folder verifier rejection fails closed", async () => {
  if (process.platform !== "win32") return;
  const folder = await mkdtemp(join(tmpdir(), "lane-b-reject-"));
  try {
    const quota = new QuotaTracker(
      folder,
      { search: 5, general: 1000 },
      Date.now,
      async () => false,
    );
    await assert.rejects(quota.snapshot(), { category: "quota" });
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});

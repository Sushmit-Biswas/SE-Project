import { mkdtemp, mkdir, readdir, readFile, rm, stat, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  isValidProposalId,
  parseProposal,
  PROPOSAL_TTL_MS,
  ProposalStore,
  STALE_FILE_MS,
} from "../../src/playlist/proposal-store.js";
import type { NewProposal } from "../../src/playlist/types.js";

// Synthetic data only. The clock is injected, so expiry never depends on real time.
const START = Date.parse("2026-11-28T10:00:00.000Z");

let root: string;
let dir: string;
let now: number;
let counter: number;

function store(extra: { maxOpen?: number } = {}): ProposalStore {
  return new ProposalStore({
    dir,
    clock: () => now,
    newId: () => `00000000-0000-4000-8000-${String(++counter).padStart(12, "0")}`,
    ...extra,
  });
}

function sample(overrides: Partial<NewProposal> = {}): NewProposal {
  return {
    title: "learn rust (60 min)",
    rules: {
      source: { kind: "topic", topic: "learn rust" },
      targetMinutes: 60,
      maxVideos: 15,
    },
    videos: [
      { videoId: "aaaaaaaaaaa", title: "First", durationSeconds: 600 },
      { videoId: "bbbbbbbbbbb", title: "Second", durationSeconds: 900 },
    ],
    totalSeconds: 1500,
    ...overrides,
  };
}

async function names(): Promise<string[]> {
  return (await readdir(dir)).sort();
}

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), "youtube-mcp-test-"));
  dir = path.join(root, "app", "proposals");
  now = START;
  counter = 0;
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

describe("save and load (ADR-0004 point 3)", () => {
  it("round-trips a proposal and sets a 30-minute expiry", async () => {
    const saved = await store().save(sample());
    expect(Date.parse(saved.expiresAt) - Date.parse(saved.createdAt)).toBe(PROPOSAL_TTL_MS);
    expect(await store().load(saved.id)).toEqual(saved);
  });

  it.skipIf(process.platform === "win32")(
    "uses owner-only modes, even with a loose umask",
    async () => {
      const previous = process.umask(0o000);
      try {
        const saved = await store().save(sample());
        expect((await stat(dir)).mode & 0o777).toBe(0o700);
        expect((await stat(path.join(root, "app"))).mode & 0o777).toBe(0o700);
        expect((await stat(path.join(dir, `${saved.id}.json`))).mode & 0o777).toBe(0o600);
      } finally {
        process.umask(previous);
      }
    },
  );

  it("leaves no temp file behind", async () => {
    const saved = await store().save(sample());
    expect(await names()).toEqual([`${saved.id}.json`]);
  });

  it("stores rules, video IDs and times, and no account data", async () => {
    const saved = await store().save(sample());
    const text = await readFile(path.join(dir, `${saved.id}.json`), "utf8");
    expect(Object.keys(JSON.parse(text)).sort()).toEqual([
      "createdAt",
      "expiresAt",
      "id",
      "rules",
      "title",
      "totalSeconds",
      "videos",
    ]);
  });

  it("refuses to save a proposal with an extra field, at any level", async () => {
    const top = { ...sample(), channelId: "UC-not-real" } as NewProposal;
    await expect(store().save(top)).rejects.toThrow();
    const nested = sample({
      videos: [
        { videoId: "aaaaaaaaaaa", title: "v", durationSeconds: 60, playlistId: "p" } as never,
      ],
      totalSeconds: 60,
    });
    await expect(store().save(nested)).rejects.toThrow();
    await expect(readdir(dir).catch(() => [])).resolves.toEqual([]);
  });

  it("refuses to save a proposal with unclean text, no videos or a wrong total", async () => {
    await expect(store().save(sample({ title: "bad‮title" }))).rejects.toThrow();
    await expect(store().save(sample({ videos: [], totalSeconds: 0 }))).rejects.toThrow();
    await expect(store().save(sample({ totalSeconds: 1 }))).rejects.toThrow();
  });
});

describe("the proposal ID is untrusted input (ADR-0004 point 2)", () => {
  it.each([
    "../token",
    "../config",
    "..\\token",
    "00000000-0000-4000-8000-000000000001/../../token",
    "00000000-0000-4000-8000-00000000000A",
    "00000000-0000-4000-8000-00000000000",
    "",
    " ",
  ])("answers %j with 'not found' and leaves other files untouched", async (id) => {
    await mkdir(dir, { recursive: true });
    const token = path.join(root, "app", "token.json");
    const config = path.join(root, "app", "config.json");
    await writeFile(token, "token-not-real");
    await writeFile(config, "config-not-real");

    expect(isValidProposalId(id)).toBe(false);
    expect(await store().load(id)).toBeUndefined();
    expect(await store().claim(id)).toBeUndefined();
    const real = await store().save(sample());
    await expect(store().release({ proposal: { ...real, id } })).rejects.toThrow();

    expect(await readFile(token, "utf8")).toBe("token-not-real");
    expect(await readFile(config, "utf8")).toBe("config-not-real");
  });

  it("does not accept non-string IDs", async () => {
    expect(await store().load(42 as unknown as string)).toBeUndefined();
    expect(await store().claim(undefined as unknown as string)).toBeUndefined();
  });
});

describe("expiry (FR-08)", () => {
  it("refuses and deletes an expired proposal when it is read", async () => {
    const saved = await store().save(sample());
    now = START + PROPOSAL_TTL_MS;
    expect(await store().load(saved.id)).toBeUndefined();
    expect(await names()).toEqual([]);
  });

  it("still accepts a proposal one millisecond before it expires", async () => {
    const saved = await store().save(sample());
    now = START + PROPOSAL_TTL_MS - 1;
    expect(await store().load(saved.id)).toBeDefined();
  });

  it("refuses to claim a proposal that expired while a form was open", async () => {
    const saved = await store().save(sample());
    expect(await store().load(saved.id)).toBeDefined(); // the check before the form
    now = START + PROPOSAL_TTL_MS + 1; // the form stayed open
    expect(await store().claim(saved.id)).toBeUndefined();
    expect(await names()).toEqual([]);
  });
});

describe("single use through an atomic claim (ADR-0004 point 6)", () => {
  it("lets a proposal be claimed once, and marks it used", async () => {
    const saved = await store().save(sample());
    const claimed = await store().claim(saved.id);
    expect(claimed?.proposal).toEqual(saved);
    expect(await names()).toEqual([`${saved.id}.claim`, `${saved.id}.used`]);
    expect(await store().load(saved.id)).toBeUndefined();
    expect(await store().claim(saved.id)).toBeUndefined();
  });

  it("lets only one of two concurrent claims win", async () => {
    const saved = await store().save(sample());
    const results = await Promise.all(Array.from({ length: 8 }, () => store().claim(saved.id)));
    expect(results.filter((r) => r !== undefined)).toHaveLength(1);
  });

  it("works across two store instances, as with two server processes", async () => {
    const saved = await store().save(sample());
    const [a, b] = await Promise.all([store().claim(saved.id), store().claim(saved.id)]);
    expect([a, b].filter((r) => r !== undefined)).toHaveLength(1);
  });

  it("deletes the used file on release, and release is safe to repeat", async () => {
    const saved = await store().save(sample());
    const claimed = await store().claim(saved.id);
    expect(claimed).toBeDefined();
    await store().release(claimed!);
    await store().release(claimed!);
    expect(await names()).toEqual([]);
  });

  it("refuses a claim while another claim holds the lock, and leaves the proposal alone", async () => {
    const saved = await store().save(sample());
    await writeFile(path.join(dir, `${saved.id}.claim`), "");
    expect(await store().claim(saved.id)).toBeUndefined();
    expect(await names()).toEqual([`${saved.id}.claim`, `${saved.id}.json`]);
    expect(await store().load(saved.id)).toBeDefined();
  });

  it("gives the lock back when the proposal is missing, so no .claim file is left", async () => {
    const id = "11111111-1111-4111-8111-111111111111";
    await mkdir(dir, { recursive: true });
    expect(await store().claim(id)).toBeUndefined();
    expect(await names()).toEqual([]);
  });

  it("gives the lock back when the proposal expired", async () => {
    const saved = await store().save(sample());
    now = START + PROPOSAL_TTL_MS + 1;
    expect(await store().claim(saved.id)).toBeUndefined();
    expect(await names()).toEqual([]);
  });

  it("answers 'not found' when the proposals folder does not exist yet", async () => {
    expect(await store().claim("11111111-1111-4111-8111-111111111111")).toBeUndefined();
  });

  it("a used proposal cannot be claimed again even after the lock is released", async () => {
    const saved = await store().save(sample());
    const claimed = await store().claim(saved.id);
    await store().release(claimed!);
    expect(await store().claim(saved.id)).toBeUndefined();
    expect(await names()).toEqual([]);
  });

  it("answers an unknown but well-formed ID with 'not found'", async () => {
    await store().save(sample());
    expect(await store().claim("11111111-1111-4111-8111-111111111111")).toBeUndefined();
  });

  it("reports a real error instead of 'not found' (not ENOENT)", async () => {
    await mkdir(dir, { recursive: true });
    const id = "22222222-2222-4222-8222-222222222222";
    // The destination is a non-empty folder, so rename fails with an error other than ENOENT.
    await writeFile(path.join(dir, `${id}.json`), "{}");
    await mkdir(path.join(dir, `${id}.used`));
    await writeFile(path.join(dir, `${id}.used`, "keep"), "x");
    await expect(store().claim(id)).rejects.toThrow();
    expect(await readFile(path.join(dir, `${id}.json`), "utf8")).toBe("{}");
    expect(await names()).not.toContain(`${id}.claim`); // the lock is given back
  });
});

describe("invalid files (ADR-0004 point 3)", () => {
  async function plant(id: string, text: string): Promise<string> {
    await mkdir(dir, { recursive: true });
    const file = path.join(dir, `${id}.json`);
    await writeFile(file, text);
    return file;
  }

  it.each([
    ["not JSON", "{oops"],
    ["a JSON array", "[]"],
    ["a different ID inside", JSON.stringify({ id: "x" })],
  ])("removes a file that is %s, only inside proposals/", async (_name, text) => {
    const id = "33333333-3333-4333-8333-333333333333";
    const outside = path.join(root, "app", "token.json");
    await mkdir(path.dirname(outside), { recursive: true });
    await writeFile(outside, "token-not-real");
    const file = await plant(id, text);

    expect(await store().load(id)).toBeUndefined();
    await expect(stat(file)).rejects.toThrow();
    expect(await readFile(outside, "utf8")).toBe("token-not-real");
  });

  it("rejects a file whose title carries a bidirectional override", async () => {
    const saved = await store().save(sample());
    const file = path.join(dir, `${saved.id}.json`);
    const tampered = (await readFile(file, "utf8")).replace("learn rust", "learn‮rust");
    await writeFile(file, tampered);
    expect(await store().load(saved.id)).toBeUndefined();
  });

  it("parseProposal rejects unknown fields at every level", () => {
    const id = "44444444-4444-4444-8444-444444444444";
    const good = {
      id,
      title: "t",
      createdAt: "2026-11-28T10:00:00.000Z",
      expiresAt: "2026-11-28T10:30:00.000Z",
      rules: { source: { kind: "topic", topic: "x" }, targetMinutes: 5, maxVideos: 15 },
      videos: [{ videoId: "aaaaaaaaaaa", title: "v", durationSeconds: 60 }],
      totalSeconds: 60,
    };
    expect(parseProposal(JSON.stringify(good), id)).toBeDefined();
    expect(parseProposal(JSON.stringify({ ...good, userId: "u" }), id)).toBeUndefined();
    expect(
      parseProposal(JSON.stringify({ ...good, rules: { ...good.rules, token: "t" } }), id),
    ).toBeUndefined();
    expect(
      parseProposal(
        JSON.stringify({ ...good, videos: [{ ...good.videos[0], playlistId: "p" }] }),
        id,
      ),
    ).toBeUndefined();
    expect(
      parseProposal(JSON.stringify(good), "55555555-5555-4555-8555-555555555555"),
    ).toBeUndefined();
  });
});

describe("cleanup is best effort (ADR-0004 point 6)", () => {
  it("removes expired and invalid proposals, keeps open ones, ignores other files", async () => {
    const old = await store().save(sample());
    now = START + PROPOSAL_TTL_MS + 1;
    const fresh = await store().save(sample());
    await writeFile(path.join(dir, "33333333-3333-4333-8333-333333333333.json"), "garbage");
    await writeFile(path.join(dir, "notes.txt"), "mine");

    await store().sweep();

    expect(await names()).toEqual([`${fresh.id}.json`, "notes.txt"].sort());
    expect(old.id).not.toBe(fresh.id);
  });

  it("removes stale .used, .claim and .tmp files but keeps recent ones", async () => {
    await mkdir(dir, { recursive: true });
    const stale = path.join(dir, "66666666-6666-4666-8666-666666666666.used");
    const staleTmp = path.join(dir, "77777777-7777-4777-8777-777777777777.tmp");
    const staleClaim = path.join(dir, "99999999-9999-4999-8999-999999999999.claim");
    const recent = path.join(dir, "88888888-8888-4888-8888-888888888888.used");
    const recentClaim = path.join(dir, "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.claim");
    for (const file of [stale, staleTmp, staleClaim, recent, recentClaim])
      await writeFile(file, "{}");
    const past = new Date(Date.now() - STALE_FILE_MS - 5_000);
    for (const file of [stale, staleTmp, staleClaim]) await utimes(file, past, past);

    await store().sweep();

    expect(await names()).toEqual([
      "88888888-8888-4888-8888-888888888888.used",
      "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.claim",
    ]);
  });

  it("does nothing when the folder does not exist yet", async () => {
    await expect(store().sweep()).resolves.toBeUndefined();
  });
});

describe("at most 20 open proposals (ADR-0005 point 7)", () => {
  it("deletes the oldest first when a new one would exceed the limit", async () => {
    const saved: string[] = [];
    for (let i = 0; i < 22; i += 1) {
      now = START + i * 1000;
      saved.push((await store().save(sample())).id);
    }
    const remaining = (await names()).map((n) => n.replace(".json", ""));
    expect(remaining).toHaveLength(20);
    expect(remaining.sort()).toEqual(saved.slice(2).sort());
  });

  it("honours a smaller limit", async () => {
    for (let i = 0; i < 4; i += 1) {
      now = START + i;
      await store({ maxOpen: 2 }).save(sample());
    }
    expect(await names()).toHaveLength(2);
  });
});

// Regression test for issue #20 (TQ-8). On Windows a rename is a replacing move, so two
// concurrent renames of one proposal could both "win". This file replaces `rename` with one that
// behaves like that: it also succeeds when the target already exists. The store must still let
// only one claim through, on every platform.
import { access, mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ProposalStore } from "../../src/playlist/proposal-store.js";
import type { NewProposal } from "../../src/playlist/types.js";

vi.mock("node:fs/promises", async (importOriginal) => {
  const real = await importOriginal<typeof import("node:fs/promises")>();
  return {
    ...real,
    rename: async (from: string, to: string) => {
      try {
        return await real.rename(from, to);
      } catch (error) {
        const missing = (error as { code?: string }).code === "ENOENT";
        const targetExists = await real.access(to).then(
          () => true,
          () => false,
        );
        if (missing && String(to).endsWith(".used") && targetExists) return; // the "second winner"
        throw error;
      }
    },
  };
});

let root: string;
let dir: string;

const proposal: NewProposal = {
  title: "learn rust (60 min)",
  rules: { source: { kind: "topic", topic: "learn rust" }, targetMinutes: 60, maxVideos: 15 },
  videos: [{ videoId: "aaaaaaaaaaa", title: "First", durationSeconds: 600 }],
  totalSeconds: 600,
};

const store = () => new ProposalStore({ dir });

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), "youtube-mcp-test-"));
  dir = path.join(root, "proposals");
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

describe("single use does not depend on rename being exclusive (issue #20)", () => {
  it("the simulated rename really can succeed twice", async () => {
    const { rename, writeFile } = await import("node:fs/promises");
    const a = path.join(root, "a.json");
    const b = path.join(root, "a.used");
    await writeFile(a, "x");
    await rename(a, b);
    await expect(rename(a, b)).resolves.toBeUndefined(); // no error: a second "winner"
    await expect(access(a)).rejects.toThrow();
  });

  it("lets only one of many concurrent claims win", async () => {
    const saved = await store().save(proposal);
    for (let round = 0; round < 5; round += 1) {
      const again = await store().save(proposal);
      const results = await Promise.all(Array.from({ length: 12 }, () => store().claim(again.id)));
      expect(results.filter((r) => r !== undefined)).toHaveLength(1);
    }
    expect(saved.id).toBeDefined();
  });

  it("lets only one claim win across store instances, as with two server processes", async () => {
    const saved = await store().save(proposal);
    const results = await Promise.all([
      store().claim(saved.id),
      store().claim(saved.id),
      store().claim(saved.id),
    ]);
    expect(results.filter((r) => r !== undefined)).toHaveLength(1);
  });

  it("leaves nothing behind once the winner releases", async () => {
    const saved = await store().save(proposal);
    const winner = (await Promise.all([store().claim(saved.id), store().claim(saved.id)])).find(
      (r) => r !== undefined,
    );
    expect(winner).toBeDefined();
    await store().release(winner!);
    expect(await readdir(dir)).toEqual([]);
  });
});

import { mkdtemp, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { parseStoredToken, TokenStore } from "../../src/auth/token-store.js";
import { SCOPE_READONLY, SCOPE_WRITE } from "../../src/auth/types.js";

// Fake values only (NFR-01, TQ-5).
const REFRESH = "refresh-token-not-real";

let root: string;
let file: string;

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), "youtube-mcp-test-"));
  file = path.join(root, "app", "token.json");
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

const store = (now = Date.parse("2026-11-28T10:00:00.000Z")) =>
  new TokenStore({ file, clock: () => now });

describe("token file (ADR-0002 point 4)", () => {
  it("round-trips and holds only the refresh token, scopes and sign-in time", async () => {
    const saved = await store().save({ refreshToken: REFRESH, scopes: [SCOPE_READONLY] });
    expect(saved.signedInAt).toBe("2026-11-28T10:00:00.000Z");
    expect(await store().load()).toEqual(saved);
    const onDisk = JSON.parse(await readFile(file, "utf8"));
    expect(Object.keys(onDisk).sort()).toEqual(["refreshToken", "scopes", "signedInAt"]);
  });

  it.skipIf(process.platform === "win32")(
    "uses mode 0600 for the file and 0700 for the folder",
    async () => {
      const previous = process.umask(0o000);
      try {
        await store().save({ refreshToken: REFRESH, scopes: [SCOPE_READONLY] });
      } finally {
        process.umask(previous);
      }
      expect((await stat(file)).mode & 0o777).toBe(0o600);
      expect((await stat(path.dirname(file))).mode & 0o777).toBe(0o700);
    },
  );

  it("writes atomically and leaves no temp file", async () => {
    await store().save({ refreshToken: REFRESH, scopes: [SCOPE_READONLY] });
    expect(await readdir(path.dirname(file))).toEqual(["token.json"]);
  });

  it("replaces an earlier token, and can keep the original sign-in time", async () => {
    await store().save({ refreshToken: "old-not-real", scopes: [SCOPE_READONLY] });
    const next = await store().save(
      { refreshToken: REFRESH, scopes: [SCOPE_READONLY, SCOPE_WRITE] },
      "2026-11-01T00:00:00.000Z",
    );
    expect(next.signedInAt).toBe("2026-11-01T00:00:00.000Z");
    expect((await store().load())?.refreshToken).toBe(REFRESH);
  });

  it("returns undefined when there is no file", async () => {
    expect(await store().load()).toBeUndefined();
  });

  it("deletes the file, and deleting twice is fine", async () => {
    await store().save({ refreshToken: REFRESH, scopes: [SCOPE_READONLY] });
    await store().delete();
    await store().delete();
    expect(await store().load()).toBeUndefined();
  });

  it("treats a broken or unexpected file as no token, without quoting it", async () => {
    await store().save({ refreshToken: REFRESH, scopes: [SCOPE_READONLY] });
    for (const text of [
      "{oops",
      "[]",
      JSON.stringify({ refreshToken: REFRESH }),
      JSON.stringify({
        refreshToken: "",
        scopes: [SCOPE_READONLY],
        signedInAt: "2026-11-28T10:00:00Z",
      }),
      JSON.stringify({ refreshToken: REFRESH, scopes: [], signedInAt: "2026-11-28T10:00:00Z" }),
      JSON.stringify({ refreshToken: REFRESH, scopes: [SCOPE_READONLY], signedInAt: "yesterday" }),
      JSON.stringify({
        refreshToken: REFRESH,
        scopes: [SCOPE_READONLY],
        signedInAt: "2026-11-28T10:00:00Z",
        accessToken: "access-not-real",
      }),
    ]) {
      await writeFile(file, text);
      expect(await store().load()).toBeUndefined();
    }
  });

  it("refuses to store an invalid token", async () => {
    await expect(store().save({ refreshToken: "", scopes: [SCOPE_READONLY] })).rejects.toThrow();
    await expect(store().save({ refreshToken: REFRESH, scopes: [] })).rejects.toThrow();
  });

  it("parseStoredToken accepts the exact shape only", () => {
    const good = {
      refreshToken: REFRESH,
      scopes: [SCOPE_READONLY],
      signedInAt: "2026-11-28T10:00:00Z",
    };
    expect(parseStoredToken(JSON.stringify(good))).toEqual(good);
    expect(parseStoredToken(JSON.stringify({ ...good, extra: 1 }))).toBeUndefined();
  });
});

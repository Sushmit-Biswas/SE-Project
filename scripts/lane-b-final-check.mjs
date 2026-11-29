// Standalone verification, never invoked by ordinary PR CI.
import assert from "node:assert/strict";
import { lstat, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

export async function checkPublicReads(quota, provider) {
  const context = { workflow: { searchAttempts: 0 }, bypassCache: true };
  const found = await provider.search(
    { query: "public educational science", type: "video", pageSize: 5 },
    context,
  );
  const first = found.items[0];
  assert(first && first.type === "video");
  const videos = await provider.videosByIds([first.id], context);
  assert.equal(videos.length, 1);
  assert.equal(videos[0].id, first.id);
  const channels = await provider.channelsByIds([videos[0].channelId], context);
  assert.equal(channels.length, 1);
  assert.equal(channels[0].id, videos[0].channelId);
  const state = await quota.snapshot();
  assert.deepEqual(state.used, { search: 1, general: 2 });
  assert.deepEqual(state.held, { search: 0, general: 0 });
}

async function main() {
  let folder;
  let stage = "load build";
  try {
    const { QuotaTracker, LiveProvider, verifyWindowsAcl } =
      await import("../dist/lane-b/index.js");
    const mode = process.argv[2];
    if (mode === "--acl-only") {
      stage = "Windows application folder";
      assert.equal(process.platform, "win32");
      const { resolveAppPaths, ensurePrivateDir } = await import("../dist/config/paths.js");
      const paths = resolveAppPaths();
      await ensurePrivateDir(paths.folder);
      const stat = await lstat(paths.folder);
      assert(stat.isDirectory() && !stat.isSymbolicLink());
      assert(await verifyWindowsAcl(paths.folder));
      stage = "isolated quota transaction and ACL";
      folder = await mkdtemp(join(paths.folder, "lane-b-acl-check-"));
      const quota = new QuotaTracker(
        folder,
        { search: 5, general: 500 },
        Date.now,
        verifyWindowsAcl,
      );
      const workflow = { searchAttempts: 0 };
      const hold = await quota.reserve("general", 1, workflow);
      await quota.consume(hold, "videos.list", workflow);
      await quota.release(hold);
      const snapshot = await quota.snapshot();
      assert.equal(snapshot.used.general, 1);
      assert.equal(snapshot.held.general, 0);
      assert(await verifyWindowsAcl(join(folder, "quota.json")));
      console.log("PASS: Windows app folder and isolated quota ACL; quota transaction succeeded.");
    } else if (mode === "--live") {
      stage = "API key configuration";
      const key = process.env.YOUTUBE_API_KEY?.trim();
      assert(key && !/^\$\{.*\}$/.test(key));
      stage = "public read-only smoke check";
      folder = await mkdtemp(join(tmpdir(), "lane-b-live-check-"));
      // Hard per-run limits below the ADR-0007 CI caps. No OAuth or writes.
      const quota = new QuotaTracker(
        folder,
        { search: 1, general: 2 },
        Date.now,
        process.platform === "win32" ? verifyWindowsAcl : undefined,
      );
      const provider = new LiveProvider({
        quota,
        apiKey: () => key,
        accessToken: () => {
          throw new Error("OAuth forbidden in live smoke check");
        },
      });
      await checkPublicReads(quota, provider);
      console.log(
        "PASS: search, video and channel lookup; search=1 general=2; no OAuth or writes.",
      );
    } else {
      stage = "arguments: use --acl-only or --live";
      throw new Error();
    }
  } catch {
    // Never print raw exceptions, API responses, request URLs or credentials.
    console.error(`FAIL: ${stage}`);
    process.exitCode = 1;
  } finally {
    if (folder) {
      await rm(folder, { recursive: true, force: true }).catch(() => {
        console.error("FAIL: isolated folder cleanup");
        process.exitCode = 1;
      });
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();

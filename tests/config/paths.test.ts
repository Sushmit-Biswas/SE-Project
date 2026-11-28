import { mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { ensurePrivateDir, resolveAppPaths } from "../../src/config/paths.js";

describe("app folder per platform (ADR-0003 point 1)", () => {
  it("Linux: XDG_CONFIG_HOME, then ~/.config", () => {
    const withXdg = resolveAppPaths({
      platform: "linux",
      homeDir: "/home/u",
      env: { XDG_CONFIG_HOME: "/xdg" },
    });
    expect(withXdg.folder).toBe("/xdg/youtube-mcp");

    const fallback = resolveAppPaths({ platform: "linux", homeDir: "/home/u", env: {} });
    expect(fallback.folder).toBe("/home/u/.config/youtube-mcp");
  });

  it("Linux: ignores a relative or empty XDG_CONFIG_HOME, as the XDG spec says", () => {
    for (const XDG_CONFIG_HOME of ["relative/dir", "", "   ", "${XDG_CONFIG_HOME}"]) {
      const paths = resolveAppPaths({
        platform: "linux",
        homeDir: "/home/u",
        env: { XDG_CONFIG_HOME },
      });
      expect(paths.folder).toBe("/home/u/.config/youtube-mcp");
    }
  });

  it("macOS: Application Support", () => {
    const paths = resolveAppPaths({ platform: "darwin", homeDir: "/Users/u", env: {} });
    expect(paths.folder).toBe("/Users/u/Library/Application Support/youtube-mcp");
  });

  it("Windows: local (non-roaming) application data, not APPDATA", () => {
    const paths = resolveAppPaths({
      platform: "win32",
      homeDir: "C:\\Users\\u",
      env: {
        LOCALAPPDATA: "C:\\Users\\u\\AppData\\Local",
        APPDATA: "C:\\Users\\u\\AppData\\Roaming",
      },
    });
    expect(paths.folder).toBe("C:\\Users\\u\\AppData\\Local\\youtube-mcp");

    const fallback = resolveAppPaths({ platform: "win32", homeDir: "C:\\Users\\u", env: {} });
    expect(fallback.folder).toBe("C:\\Users\\u\\AppData\\Local\\youtube-mcp");
  });

  it("YOUTUBE_MCP_HOME overrides the whole folder on every platform", () => {
    for (const platform of ["linux", "darwin"] as const) {
      const paths = resolveAppPaths({
        platform,
        homeDir: "/home/u",
        env: { YOUTUBE_MCP_HOME: "/tmp/test-home", XDG_CONFIG_HOME: "/xdg" },
      });
      expect(paths.folder).toBe("/tmp/test-home");
    }
  });

  it("an unexpanded or empty override is ignored", () => {
    const paths = resolveAppPaths({
      platform: "linux",
      homeDir: "/home/u",
      env: { YOUTUBE_MCP_HOME: "${YOUTUBE_MCP_HOME}" },
    });
    expect(paths.folder).toBe("/home/u/.config/youtube-mcp");
  });

  it("builds every file path from the one folder", () => {
    const paths = resolveAppPaths({ platform: "linux", homeDir: "/h", env: {} });
    expect(paths).toEqual({
      folder: "/h/.config/youtube-mcp",
      configFile: "/h/.config/youtube-mcp/config.json",
      tokenFile: "/h/.config/youtube-mcp/token.json",
      quotaFile: "/h/.config/youtube-mcp/quota.json",
      proposalsDir: "/h/.config/youtube-mcp/proposals",
    });
  });
});

describe("ensurePrivateDir (ADR-0003 point 2)", () => {
  let root: string | undefined;
  afterEach(async () => {
    if (root) await rm(root, { recursive: true, force: true });
    root = undefined;
  });

  it.skipIf(process.platform === "win32")("sets mode 0700 even with a loose umask", async () => {
    root = await mkdtemp(path.join(tmpdir(), "youtube-mcp-test-"));
    const dir = path.join(root, "app");
    const previous = process.umask(0o000);
    try {
      await ensurePrivateDir(dir);
    } finally {
      process.umask(previous);
    }
    expect((await stat(dir)).mode & 0o777).toBe(0o700);
  });

  it.skipIf(process.platform === "win32")("tightens a folder that already exists", async () => {
    root = await mkdtemp(path.join(tmpdir(), "youtube-mcp-test-"));
    const { chmod } = await import("node:fs/promises");
    await chmod(root, 0o755);
    await ensurePrivateDir(root);
    expect((await stat(root)).mode & 0o777).toBe(0o700);
  });
});

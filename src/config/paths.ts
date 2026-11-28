// App folder resolution (ADR-0003 point 1). This is the only place that builds these paths.
import { chmod, mkdir } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { usableValue } from "./value.js";

export const APP_NAME = "youtube-mcp";
export const HOME_OVERRIDE_VARIABLE = "YOUTUBE_MCP_HOME";

export interface AppPaths {
  /** The whole application folder. */
  folder: string;
  /** `config.json` (ADR-0003). */
  configFile: string;
  /** `token.json` (ADR-0002). */
  tokenFile: string;
  /** `quota.json`, if Lane B's tracker persists counters. */
  quotaFile: string;
  /** `proposals/` (ADR-0004). */
  proposalsDir: string;
}

export interface PathOptions {
  env?: NodeJS.ProcessEnv;
  platform?: NodeJS.Platform;
  homeDir?: string;
}

export function resolveAppPaths(options: PathOptions = {}): AppPaths {
  const env = options.env ?? process.env;
  const platform = options.platform ?? process.platform;
  const home = options.homeDir ?? os.homedir();
  // Pick the path flavour from the platform so the result is the same on any host (tests).
  const p = platform === "win32" ? path.win32 : path.posix;

  const folder = chooseFolder(env, platform, home, p);
  return {
    folder,
    configFile: p.join(folder, "config.json"),
    tokenFile: p.join(folder, "token.json"),
    quotaFile: p.join(folder, "quota.json"),
    proposalsDir: p.join(folder, "proposals"),
  };
}

function chooseFolder(
  env: NodeJS.ProcessEnv,
  platform: NodeJS.Platform,
  home: string,
  p: path.PlatformPath,
): string {
  const override = usableValue(env[HOME_OVERRIDE_VARIABLE]);
  if (override !== undefined) return p.resolve(override);

  if (platform === "darwin") {
    return p.join(home, "Library", "Application Support", APP_NAME);
  }
  if (platform === "win32") {
    // Local (non-roaming) application data, not %APPDATA% (ADR-0003 point 1).
    const local = usableValue(env["LOCALAPPDATA"]) ?? p.join(home, "AppData", "Local");
    return p.join(local, APP_NAME);
  }
  // Linux and other Unix-like systems. The XDG spec says relative values must be ignored.
  const xdg = usableValue(env["XDG_CONFIG_HOME"]);
  const base = xdg !== undefined && p.isAbsolute(xdg) ? xdg : p.join(home, ".config");
  return p.join(base, APP_NAME);
}

/**
 * Creates a folder that only the current user can use (mode 0700). The mode is set with an
 * explicit chmod, because the process umask can weaken the mode given to mkdir.
 * Windows uses the default per-user ACL as a best effort (ADR-0002, ADR-0003 point 2).
 */
export async function ensurePrivateDir(
  dir: string,
  platform: NodeJS.Platform = process.platform,
): Promise<void> {
  await mkdir(dir, { recursive: true, mode: 0o700 });
  if (platform !== "win32") await chmod(dir, 0o700);
}

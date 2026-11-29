// The `auth` commands (ADR-0002 point 1): login, login --write, status and logout.
//
// This is a command of the server binary, not an MCP tool. It runs in its own process, so its
// output never mixes with MCP messages. Rules this file keeps:
// - Output is fixed text and set/missing states. A key, secret, token, code or state is never
//   printed, and an unexpected error is never printed raw.
// - The authorization URL is printed only when no browser can be opened (ADR-0002 point 6).
// - Exit code 0 means the command did what was asked. Anything else is 1, and usage mistakes 2.
import { realpathSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { ConfigError, ConfigLoader, type ConfigDescription } from "../config/load.js";
import { resolveAppPaths } from "../config/paths.js";
import { AuthService, type AuthStatus } from "./auth-service.js";
import { GoogleOAuthEndpoints } from "./endpoints.js";
import { openInBrowser } from "./open-browser.js";
import { TokenStore } from "./token-store.js";
import { AuthError, satisfies } from "./types.js";

export const USAGE = [
  "Usage: auth <command>",
  "",
  "  login            sign in with read access (youtube.readonly)",
  "  login --write    sign in again with write access, needed to create playlists",
  "  status           show which settings are set and which access you have",
  "  logout           revoke the sign-in and delete the stored token",
].join("\n");

export interface AuthCliDeps {
  service: Pick<AuthService, "login" | "status" | "logout">;
  config: Pick<ConfigLoader, "describe">;
  /** Results of a command. */
  out: (line: string) => void;
  /** Problems and progress messages. */
  err: (line: string) => void;
}

/** `args` are the words after `auth`. Returns the exit code. */
export async function runAuthCli(args: readonly string[], deps: AuthCliDeps): Promise<number> {
  const [command, ...flags] = args;
  try {
    switch (command) {
      case "login": {
        if (flags.length > 1 || (flags.length === 1 && flags[0] !== "--write")) {
          return usageError(deps);
        }
        const access = flags[0] === "--write" ? "write" : "read";
        const status = await deps.service.login(access);
        deps.out(`Signed in. ${describeAccess(status)}`);
        return 0;
      }
      case "status": {
        if (flags.length > 0) return usageError(deps);
        deps.out(describeConfig(await deps.config.describe()));
        deps.out(describeSignIn(await deps.service.status()));
        return 0;
      }
      case "logout": {
        if (flags.length > 0) return usageError(deps);
        await deps.service.logout();
        deps.out("Signed out. The stored token was deleted.");
        return 0;
      }
      default:
        return usageError(deps);
    }
  } catch (error) {
    // AuthError and ConfigError carry fixed text written for the user. Nothing else is shown.
    if (error instanceof AuthError || error instanceof ConfigError) {
      deps.err(error.message);
    } else {
      deps.err("The command failed. Nothing was changed that you need to undo.");
    }
    return 1;
  }
}

function usageError(deps: AuthCliDeps): number {
  deps.err(USAGE);
  return 2;
}

function describeAccess(status: AuthStatus): string {
  if (!status.signedIn) return "You are not signed in.";
  if (satisfies(status.scopes, "write")) return "You have read and write access.";
  if (satisfies(status.scopes, "read")) return "You have read access only.";
  return "You are signed in, but without access this server uses.";
}

function describeSignIn(status: AuthStatus): string {
  return status.signedIn
    ? `Sign-in: ${describeAccess(status)}`
    : "Sign-in: not signed in. Run `auth login`.";
}

/** Settings are shown as set or missing, with where each came from. Never a value. */
export function describeConfig(description: ConfigDescription): string {
  const lines = [`Config file: ${description.configFile} (${description.file})`];
  if (description.testMode) lines.push("Test mode is on: nothing is read from your settings.");
  for (const setting of description.settings) {
    const state = setting.source === "missing" ? "missing" : `set (from ${setting.source})`;
    lines.push(`  ${setting.setting}: ${state}`);
  }
  for (const warning of description.warnings) lines.push(`Warning: ${warning}`);
  return lines.join("\n");
}

/**
 * Opens the browser. If that is not possible, prints the link so the user can open it by hand
 * on this computer: the sign-in page sends the answer back to a listener on this computer only.
 */
export function openOrShow(
  url: string,
  deps: { open: (url: string) => Promise<void>; err: (line: string) => void },
): Promise<void> {
  return deps.open(url).catch(() => {
    deps.err("Could not open a browser. Open this link in a browser on this computer:");
    deps.err(url);
  });
}

/** Wires the real config, token file, Google endpoints and browser. */
export function createAuthCliDeps(env: NodeJS.ProcessEnv = process.env): AuthCliDeps {
  const out = (line: string): void => void process.stdout.write(`${line}\n`);
  const err = (line: string): void => void process.stderr.write(`${line}\n`);
  const paths = resolveAppPaths({ env });
  const config = new ConfigLoader({ paths, env });
  const service = new AuthService({
    config,
    tokens: new TokenStore({ file: paths.tokenFile }),
    endpoints: new GoogleOAuthEndpoints(),
    openBrowser: (url) => openOrShow(url, { open: openInBrowser, err }),
    say: err,
  });
  return { service, config, out, err };
}

function canonical(file: string): string {
  try {
    return realpathSync(file);
  } catch {
    return path.resolve(file);
  }
}

const entry = process.argv[1];
if (entry !== undefined && canonical(entry) === canonical(fileURLToPath(import.meta.url))) {
  // `auth login` and `login` both work, so the same code can sit behind a future `auth` word.
  const words = process.argv.slice(2);
  process.exitCode = await runAuthCli(
    words[0] === "auth" ? words.slice(1) : words,
    createAuthCliDeps(),
  );
}

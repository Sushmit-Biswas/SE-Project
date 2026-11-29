import { describe, expect, it } from "vitest";
import {
  USAGE,
  describeConfig,
  openOrShow,
  runAuthCli,
  type AuthCliDeps,
} from "../../src/auth/cli.js";
import { AuthError, SCOPE_READONLY, SCOPE_WRITE } from "../../src/auth/types.js";
import type { AuthStatus } from "../../src/auth/auth-service.js";
import { ConfigError, ConfigLoader, type ConfigDescription } from "../../src/config/load.js";
import { resolveAppPaths } from "../../src/config/paths.js";

// Fake values only (NFR-01, TQ-5). Nothing here reaches Google or a real browser.
const SECRET_KEY = "api-key-not-real";
const SECRET_CLIENT = "client-secret-not-real";

const DESCRIPTION: ConfigDescription = {
  testMode: false,
  configFile: "/home/user/.config/youtube-mcp/config.json",
  file: "ok",
  settings: [
    { setting: "apiKey", envVar: "YOUTUBE_API_KEY", fileKey: "apiKey", source: "file" },
    {
      setting: "oauthClientId",
      envVar: "YOUTUBE_OAUTH_CLIENT_ID",
      fileKey: "oauthClientId",
      source: "environment",
    },
    {
      setting: "oauthClientSecret",
      envVar: "YOUTUBE_OAUTH_CLIENT_SECRET",
      fileKey: "oauthClientSecret",
      source: "missing",
    },
  ],
  warnings: [],
};

interface Harness {
  deps: AuthCliDeps;
  out: string[];
  err: string[];
  logins: string[];
  logouts: number;
}

function harness(
  options: {
    status?: AuthStatus;
    login?: () => Promise<AuthStatus>;
    logout?: () => Promise<void>;
    describe?: () => Promise<ConfigDescription>;
  } = {},
): Harness {
  const h: Harness = { deps: undefined as never, out: [], err: [], logins: [], logouts: 0 };
  h.deps = {
    service: {
      login: async (access) => {
        h.logins.push(access);
        return (
          options.login?.() ?? {
            signedIn: true,
            scopes: access === "write" ? [SCOPE_READONLY, SCOPE_WRITE] : [SCOPE_READONLY],
          }
        );
      },
      status: async () => options.status ?? { signedIn: false, scopes: [] },
      logout: async () => {
        h.logouts += 1;
        await options.logout?.();
      },
    },
    config: { describe: options.describe ?? (async () => DESCRIPTION) },
    out: (line) => h.out.push(line),
    err: (line) => h.err.push(line),
  };
  return h;
}

describe("auth login (FR-10)", () => {
  it("signs in with read access by default", async () => {
    const h = harness();
    expect(await runAuthCli(["login"], h.deps)).toBe(0);
    expect(h.logins).toEqual(["read"]);
    expect(h.out).toEqual(["Signed in. You have read access only."]);
  });

  it("asks for write access only with --write", async () => {
    const h = harness();
    expect(await runAuthCli(["login", "--write"], h.deps)).toBe(0);
    expect(h.logins).toEqual(["write"]);
    expect(h.out).toEqual(["Signed in. You have read and write access."]);
  });

  it.each([
    ["login", "--print-url"],
    ["login", "--write", "--write"],
    ["login", "write"],
  ])("refuses unknown words after login: %j", async (...words) => {
    const h = harness();
    expect(await runAuthCli(words, h.deps)).toBe(2);
    expect(h.logins).toEqual([]);
    expect(h.err).toEqual([USAGE]);
  });

  it("shows the fixed message of a sign-in problem and exits 1", async () => {
    const h = harness({
      login: async () => {
        throw new AuthError("SIGN_IN_FAILED", "Sign-in failed. Try again.");
      },
    });
    expect(await runAuthCli(["login"], h.deps)).toBe(1);
    expect(h.err).toEqual(["Sign-in failed. Try again."]);
    expect(h.out).toEqual([]);
  });

  it("shows how to fix a missing setting", async () => {
    const h = harness({
      login: async () => {
        throw new ConfigError("CONFIG_MISSING", "oauthClientId is not set.", "oauthClientId");
      },
    });
    expect(await runAuthCli(["login"], h.deps)).toBe(1);
    expect(h.err).toEqual(["oauthClientId is not set."]);
  });

  it("never prints an unexpected error, which could quote a secret", async () => {
    const h = harness({
      login: async () => {
        throw new Error(`boom ${SECRET_CLIENT}`);
      },
    });
    expect(await runAuthCli(["login"], h.deps)).toBe(1);
    expect(h.err.join("\n")).not.toContain(SECRET_CLIENT);
    expect(h.err.join("\n")).not.toContain("boom");
    expect(h.err).toHaveLength(1);
  });
});

describe("auth status (FR-10, NFR-01)", () => {
  it("shows each setting as set or missing with its source, and not signed in", async () => {
    const h = harness();
    expect(await runAuthCli(["status"], h.deps)).toBe(0);
    const text = h.out.join("\n");
    expect(text).toContain("apiKey: set (from file)");
    expect(text).toContain("oauthClientId: set (from environment)");
    expect(text).toContain("oauthClientSecret: missing");
    expect(text).toContain("not signed in. Run `auth login`.");
  });

  it("reports read-only and read-and-write access", async () => {
    const read = harness({ status: { signedIn: true, scopes: [SCOPE_READONLY] } });
    await runAuthCli(["status"], read.deps);
    expect(read.out.join("\n")).toContain("Sign-in: You have read access only.");

    const write = harness({ status: { signedIn: true, scopes: [SCOPE_READONLY, SCOPE_WRITE] } });
    await runAuthCli(["status"], write.deps);
    expect(write.out.join("\n")).toContain("Sign-in: You have read and write access.");
  });

  it("never prints a setting value, even from a real loader", async () => {
    const env = {
      HOME: "/nonexistent-home-for-test",
      YOUTUBE_API_KEY: SECRET_KEY,
      YOUTUBE_OAUTH_CLIENT_SECRET: SECRET_CLIENT,
    };
    const config = new ConfigLoader({ paths: resolveAppPaths({ env, platform: "linux" }), env });
    const h = harness({ describe: () => config.describe() });
    expect(await runAuthCli(["status"], h.deps)).toBe(0);
    const text = [...h.out, ...h.err].join("\n");
    expect(text).toContain("apiKey: set (from environment)");
    expect(text).not.toContain(SECRET_KEY);
    expect(text).not.toContain(SECRET_CLIENT);
  });

  it("says when test mode is on and repeats warnings", () => {
    const text = describeConfig({ ...DESCRIPTION, testMode: true, warnings: ["Loose mode."] });
    expect(text).toContain("Test mode is on");
    expect(text).toContain("Warning: Loose mode.");
  });

  it("refuses extra words", async () => {
    const h = harness();
    expect(await runAuthCli(["status", "--json"], h.deps)).toBe(2);
  });
});

describe("auth logout and usage", () => {
  it("signs out", async () => {
    const h = harness();
    expect(await runAuthCli(["logout"], h.deps)).toBe(0);
    expect(h.logouts).toBe(1);
    expect(h.out).toEqual(["Signed out. The stored token was deleted."]);
  });

  it.each([[[]], [["frobnicate"]], [["logout", "now"]]])("prints usage for %j", async (words) => {
    const h = harness();
    expect(await runAuthCli(words, h.deps)).toBe(2);
    expect(h.err).toEqual([USAGE]);
    expect(h.logouts).toBe(0);
  });
});

describe("openOrShow (ADR-0002 point 6)", () => {
  const URL_TEXT = "https://accounts.google.com/o/oauth2/v2/auth?state=state-not-real";

  it("prints nothing when the browser opens", async () => {
    const err: string[] = [];
    const opened: string[] = [];
    await openOrShow(URL_TEXT, {
      open: async (url) => void opened.push(url),
      err: (line) => err.push(line),
    });
    expect(opened).toEqual([URL_TEXT]);
    expect(err).toEqual([]);
  });

  it("prints the link, on the error stream, when no browser can be opened", async () => {
    const err: string[] = [];
    await openOrShow(URL_TEXT, {
      open: async () => {
        throw new AuthError("SIGN_IN_FAILED", "Could not open a browser on this computer.");
      },
      err: (line) => err.push(line),
    });
    expect(err).toHaveLength(2);
    expect(err[1]).toBe(URL_TEXT);
  });
});

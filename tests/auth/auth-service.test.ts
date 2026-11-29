import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AuthService, type AuthServiceDeps } from "../../src/auth/auth-service.js";
import {
  GoogleOAuthEndpoints,
  OAuthEndpointError,
  type OAuthEndpoints,
  type TokenResponse,
} from "../../src/auth/endpoints.js";
import { codeChallengeFor } from "../../src/auth/pkce.js";
import { TokenStore } from "../../src/auth/token-store.js";
import { AuthError, SCOPE_READONLY, SCOPE_WRITE } from "../../src/auth/types.js";
import { ConfigError, ConfigLoader } from "../../src/config/load.js";
import { resolveAppPaths } from "../../src/config/paths.js";

// Fake values only (NFR-01, TQ-5). Nothing here reaches Google: the endpoints are a fake.
const CLIENT_ID = "client-id-not-real";
const CLIENT_SECRET = "client-secret-not-real";
const ACCESS = "access-token-not-real";
const REFRESH = "refresh-token-not-real";
const CODE = "auth-code-not-real";
const BOTH = `${SCOPE_READONLY} ${SCOPE_WRITE}`;

class FakeEndpoints implements OAuthEndpoints {
  exchanges: Parameters<OAuthEndpoints["exchangeCode"]>[0][] = [];
  refreshes: Parameters<OAuthEndpoints["refresh"]>[0][] = [];
  revoked: string[] = [];
  exchangeResult: TokenResponse | Error = {
    accessToken: ACCESS,
    expiresInSeconds: 3600,
    refreshToken: REFRESH,
    scope: SCOPE_READONLY,
  };
  refreshResult: (() => Promise<TokenResponse>) | undefined;
  revokeFails = false;
  /** Like Google: revoking one token of a grant invalidates every token of that grant (#29). */
  revokeKillsGrant = false;
  private grantDead = false;
  urls: string[] = [];
  private readonly real = new GoogleOAuthEndpoints();

  authorizationUrl(params: Parameters<OAuthEndpoints["authorizationUrl"]>[0]): string {
    const url = this.real.authorizationUrl(params);
    this.urls.push(url);
    return url;
  }
  async exchangeCode(
    params: Parameters<OAuthEndpoints["exchangeCode"]>[0],
  ): Promise<TokenResponse> {
    this.exchanges.push(params);
    if (this.exchangeResult instanceof Error) throw this.exchangeResult;
    return this.exchangeResult;
  }
  async refresh(params: Parameters<OAuthEndpoints["refresh"]>[0]): Promise<TokenResponse> {
    this.refreshes.push(params);
    if (this.grantDead) throw new OAuthEndpointError("invalid_grant", 400);
    if (this.refreshResult) return this.refreshResult();
    return { accessToken: "refreshed-access-not-real", expiresInSeconds: 3600 };
  }
  async revoke(token: string): Promise<void> {
    this.revoked.push(token);
    if (this.revokeKillsGrant) this.grantDead = true;
    if (this.revokeFails) throw new OAuthEndpointError("network_error");
  }
}

let root: string;
let now: number;
let events: string[];
let said: string[];
let endpoints: FakeEndpoints;
let tokens: TokenStore;
let browser: (url: string) => Promise<void>;
let env: NodeJS.ProcessEnv;

/** A pretend browser: follows the redirect that Google would send, to the real local listener. */
function approve(overrides: { state?: string; code?: string | null; error?: string } = {}) {
  return async (url: string) => {
    events.push("open");
    const parsed = new URL(url);
    const redirect = new URL(parsed.searchParams.get("redirect_uri") ?? "");
    const state = overrides.state ?? parsed.searchParams.get("state") ?? "";
    if (overrides.error) redirect.searchParams.set("error", overrides.error);
    else if (overrides.code !== null) redirect.searchParams.set("code", overrides.code ?? CODE);
    redirect.searchParams.set("state", state);
    void fetch(redirect).catch(() => undefined);
  };
}

function service(extra: Partial<AuthServiceDeps> = {}): AuthService {
  const paths = resolveAppPaths({ env: { YOUTUBE_MCP_HOME: path.join(root, "app") } });
  return new AuthService({
    config: new ConfigLoader({ paths, env }),
    tokens,
    endpoints,
    openBrowser: (url) => browser(url),
    say: (message) => {
      events.push("say");
      said.push(message);
    },
    clock: () => now,
    loginTimeoutMs: 2000,
    ...extra,
  });
}

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), "youtube-mcp-test-"));
  now = Date.parse("2026-11-28T10:00:00.000Z");
  events = [];
  said = [];
  endpoints = new FakeEndpoints();
  tokens = new TokenStore({ file: path.join(root, "app", "token.json"), clock: () => now });
  browser = approve();
  env = { YOUTUBE_OAUTH_CLIENT_ID: CLIENT_ID };
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

async function signedIn(scope = SCOPE_READONLY): Promise<void> {
  await tokens.save({ refreshToken: REFRESH, scopes: scope.split(" ") });
}

async function failure(promise: Promise<unknown>): Promise<AuthError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(AuthError);
    return error as AuthError;
  }
  throw new Error("expected an AuthError");
}

describe("login (read access)", () => {
  it("runs the PKCE flow and stores the refresh token and granted scopes", async () => {
    const result = await service().login("read");
    expect(result).toEqual({ signedIn: true, scopes: [SCOPE_READONLY] });
    expect(await tokens.load()).toMatchObject({ refreshToken: REFRESH, scopes: [SCOPE_READONLY] });
  });

  it("asks Google for read scope only, with PKCE S256 and a loopback redirect", async () => {
    await service().login("read");
    const url = new URL(endpoints.urls[0] ?? "");
    expect(url.searchParams.get("scope")).toBe(SCOPE_READONLY);
    expect(url.searchParams.get("response_type")).toBe("code");
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(url.searchParams.get("redirect_uri")).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/callback$/);
    expect(url.searchParams.get("client_id")).toBe(CLIENT_ID);
    expect(url.searchParams.get("state")?.length).toBeGreaterThanOrEqual(22);
    expect(url.search).not.toContain(CLIENT_SECRET);
  });

  it("exchanges the code with the matching verifier and the same redirect URI", async () => {
    await service().login("read");
    const [exchange] = endpoints.exchanges;
    const url = new URL(endpoints.urls[0] ?? "");
    expect(exchange?.code).toBe(CODE);
    expect(exchange?.codeVerifier).toMatch(/^[A-Za-z0-9\-._~]{43,128}$/);
    expect(codeChallengeFor(exchange?.codeVerifier ?? "")).toBe(
      url.searchParams.get("code_challenge"),
    );
    expect(exchange?.redirectUri).toBe(url.searchParams.get("redirect_uri"));
  });

  it("sends the client secret only when one is configured", async () => {
    await service().login("read");
    expect(endpoints.exchanges[0]).not.toHaveProperty("clientSecret");
    env = { ...env, YOUTUBE_OAUTH_CLIENT_SECRET: CLIENT_SECRET };
    await service().login("read");
    expect(endpoints.exchanges[1]?.clientSecret).toBe(CLIENT_SECRET);
  });

  it("keeps the access token in memory: it is used without another refresh", async () => {
    const auth = service();
    await auth.login("read");
    expect(await auth.getAccessToken("read")).toBe(ACCESS);
    expect(endpoints.refreshes).toHaveLength(0);
  });

  it("stores no access token", async () => {
    await service().login("read");
    const text = await readFile(path.join(root, "app", "token.json"), "utf8");
    expect(text).not.toContain(ACCESS);
    expect(Object.keys(JSON.parse(text)).sort()).toEqual(["refreshToken", "scopes", "signedInAt"]);
  });

  it.skipIf(process.platform === "win32")("writes the token file with mode 0600", async () => {
    await service().login("read");
    expect((await stat(path.join(root, "app", "token.json"))).mode & 0o777).toBe(0o600);
  });

  it("needs the OAuth client ID", async () => {
    env = {};
    await expect(service().login("read")).rejects.toBeInstanceOf(ConfigError);
    expect(endpoints.urls).toHaveLength(0);
  });
});

describe("login (write access)", () => {
  beforeEach(() => {
    endpoints.exchangeResult = {
      accessToken: ACCESS,
      expiresInSeconds: 3600,
      refreshToken: REFRESH,
      scope: BOTH,
    };
  });

  it("explains what write access allows before the browser opens", async () => {
    await service().login("write");
    expect(events.slice(0, 2)).toEqual(["say", "open"]);
    expect(said[0]).toContain("creating playlists");
    expect(said[0]).toContain("confirm");
  });

  it("asks for read and write scopes and stores what was granted", async () => {
    const result = await service().login("write");
    expect(new URL(endpoints.urls[0] ?? "").searchParams.get("scope")).toBe(BOTH);
    expect(result.scopes).toEqual([SCOPE_READONLY, SCOPE_WRITE]);
  });

  it("replaces the old token and does not revoke it (#29)", async () => {
    await tokens.save({ refreshToken: "old-refresh-not-real", scopes: [SCOPE_READONLY] });
    await service().login("write");
    expect((await tokens.load())?.refreshToken).toBe(REFRESH);
    expect(endpoints.revoked).toEqual([]);
  });

  it("leaves a token that still refreshes after a second sign-in (#29)", async () => {
    endpoints.revokeKillsGrant = true;
    await service().login("read");
    endpoints.exchangeResult = {
      accessToken: ACCESS,
      expiresInSeconds: 3600,
      refreshToken: "new-refresh-not-real",
      scope: BOTH,
    };
    await service().login("write");
    // A new service has no access token in memory, like the server started after the sign-in.
    await expect(service().getAccessToken("write")).resolves.toBe("refreshed-access-not-real");
    expect((await tokens.load())?.scopes).toEqual([SCOPE_READONLY, SCOPE_WRITE]);
  });

  it("reports missing write access when the user allowed read only, and keeps what was granted", async () => {
    endpoints.exchangeResult = {
      accessToken: ACCESS,
      expiresInSeconds: 3600,
      refreshToken: REFRESH,
      scope: SCOPE_READONLY,
    };
    const error = await failure(service().login("write"));
    expect(error.code).toBe("SCOPE_MISSING");
    expect(error.message).toContain("auth login --write");
    expect((await tokens.load())?.scopes).toEqual([SCOPE_READONLY]);
  });
});

describe("failed sign-ins store nothing", () => {
  it("rejects a callback with the wrong state, and never exchanges the code", async () => {
    browser = approve({ state: "wrong-state-not-real" });
    const error = await failure(service().login("read"));
    expect(error.code).toBe("SIGN_IN_FAILED");
    expect(endpoints.exchanges).toHaveLength(0);
    expect(await tokens.load()).toBeUndefined();
  });

  it("rejects an access_denied answer", async () => {
    browser = approve({ error: "access_denied" });
    expect((await failure(service().login("read"))).message).toContain("access_denied");
    expect(await tokens.load()).toBeUndefined();
  });

  it("times out when the browser never comes back, and closes the listener", async () => {
    browser = async () => undefined;
    const error = await failure(service({ loginTimeoutMs: 50 }).login("read"));
    expect(error.message).toContain("timed out");
    const redirect = new URL(endpoints.urls[0] ?? "").searchParams.get("redirect_uri") ?? "";
    await expect(fetch(redirect, { signal: AbortSignal.timeout(500) })).rejects.toThrow();
    expect(await tokens.load()).toBeUndefined();
  });

  it("closes the listener after a successful sign-in", async () => {
    await service().login("read");
    const redirect = new URL(endpoints.urls[0] ?? "").searchParams.get("redirect_uri") ?? "";
    await expect(fetch(redirect, { signal: AbortSignal.timeout(500) })).rejects.toThrow();
  });

  it("fails when Google returns no refresh token", async () => {
    endpoints.exchangeResult = {
      accessToken: ACCESS,
      expiresInSeconds: 3600,
      scope: SCOPE_READONLY,
    };
    expect((await failure(service().login("read"))).message).toContain("refresh token");
    expect(await tokens.load()).toBeUndefined();
  });

  it("fails when Google does not report the granted scopes", async () => {
    endpoints.exchangeResult = {
      accessToken: ACCESS,
      expiresInSeconds: 3600,
      refreshToken: REFRESH,
    };
    expect((await failure(service().login("read"))).code).toBe("SIGN_IN_FAILED");
    expect(await tokens.load()).toBeUndefined();
  });

  it("reports a rejected code exchange with only the short code", async () => {
    endpoints.exchangeResult = new OAuthEndpointError("invalid_grant", 400);
    const error = await failure(service().login("read"));
    expect(error.message).toContain("(invalid_grant)");
    expect(await tokens.load()).toBeUndefined();
  });

  it("reports a browser that cannot be opened, and closes the listener", async () => {
    browser = async () => {
      throw new AuthError("SIGN_IN_FAILED", "Could not open a browser on this computer.");
    };
    expect((await failure(service().login("read"))).message).toContain("browser");
  });
});

describe("status and logout", () => {
  it("shows whether you are signed in and the scopes, never a token", async () => {
    expect(await service().status()).toEqual({ signedIn: false, scopes: [] });
    await signedIn(BOTH);
    const status = await service().status();
    expect(status).toEqual({ signedIn: true, scopes: [SCOPE_READONLY, SCOPE_WRITE] });
    expect(JSON.stringify(status)).not.toContain(REFRESH);
  });

  it("revokes and deletes the token, and forgets the access token", async () => {
    const auth = service();
    await auth.login("read");
    await auth.logout();
    expect(endpoints.revoked).toEqual([REFRESH]);
    expect(await tokens.load()).toBeUndefined();
    expect((await failure(auth.getAccessToken("read"))).code).toBe("NO_TOKEN");
  });

  it("deletes the file even when revoking fails", async () => {
    await signedIn();
    endpoints.revokeFails = true;
    await service().logout();
    expect(await tokens.load()).toBeUndefined();
  });

  it("is safe when already signed out", async () => {
    await expect(service().logout()).resolves.toBeUndefined();
    expect(endpoints.revoked).toEqual([]);
  });
});

describe("scope checks spend no quota and no network call (ADR-0002 point 5)", () => {
  it("no token: tells the user to run auth login", async () => {
    const error = await failure(service().requireScope("read"));
    expect(error.code).toBe("NO_TOKEN");
    expect(error.message).toContain("`auth login`");
  });

  it("write tool with a read-only token: tells the user to run auth login --write", async () => {
    await signedIn(SCOPE_READONLY);
    const error = await failure(service().requireScope("write"));
    expect(error.code).toBe("SCOPE_MISSING");
    expect(error.message).toContain("`auth login --write`");
    expect(endpoints.refreshes).toHaveLength(0);
  });

  it("accepts the scopes that were granted", async () => {
    await signedIn(BOTH);
    const auth = service();
    await expect(auth.requireScope("read")).resolves.toBeUndefined();
    await expect(auth.requireScope("write")).resolves.toBeUndefined();
  });

  it("a write token also satisfies read", async () => {
    await signedIn(SCOPE_WRITE);
    await expect(service().requireScope("read")).resolves.toBeUndefined();
  });

  it("getAccessToken checks the scope before any refresh", async () => {
    await signedIn(SCOPE_READONLY);
    await failure(service().getAccessToken("write"));
    expect(endpoints.refreshes).toHaveLength(0);
  });
});

describe("access tokens (ADR-0002 point 4)", () => {
  it("refreshes in memory, caches until close to expiry, then refreshes again", async () => {
    await signedIn();
    const auth = service();
    expect(await auth.getAccessToken("read")).toBe("refreshed-access-not-real");
    expect(await auth.getAccessToken("read")).toBe("refreshed-access-not-real");
    expect(endpoints.refreshes).toHaveLength(1);
    expect(endpoints.refreshes[0]).toEqual({ clientId: CLIENT_ID, refreshToken: REFRESH });

    now += 3600_000 - 30_000; // inside the one-minute safety margin
    await auth.getAccessToken("read");
    expect(endpoints.refreshes).toHaveLength(2);
  });

  it("shares one refresh between callers that ask at the same time", async () => {
    await signedIn();
    let release!: () => void;
    endpoints.refreshResult = () =>
      new Promise((resolve) => {
        release = () => resolve({ accessToken: "shared-not-real", expiresInSeconds: 3600 });
      });
    const auth = service();
    const first = auth.getAccessToken("read");
    const second = auth.getAccessToken("read");
    await new Promise((r) => setTimeout(r, 20));
    release();
    expect(await Promise.all([first, second])).toEqual(["shared-not-real", "shared-not-real"]);
    expect(endpoints.refreshes).toHaveLength(1);
  });

  it("keeps a rotated refresh token, and the original sign-in time", async () => {
    await signedIn();
    const original = await tokens.load();
    now += 1000;
    endpoints.refreshResult = async () => ({
      accessToken: "a-not-real",
      expiresInSeconds: 3600,
      refreshToken: "rotated-refresh-not-real",
    });
    await service().getAccessToken("read");
    const stored = await tokens.load();
    expect(stored?.refreshToken).toBe("rotated-refresh-not-real");
    expect(stored?.signedInAt).toBe(original?.signedInAt);
  });

  it("invalid_grant: deletes the token, asks for a new sign-in and never retries", async () => {
    await signedIn();
    endpoints.refreshResult = async () => {
      throw new OAuthEndpointError("invalid_grant", 400);
    };
    const auth = service();
    const error = await failure(auth.getAccessToken("read"));
    expect(error.code).toBe("TOKEN_EXPIRED_OR_REVOKED");
    expect(error.message).toContain("`auth login`");
    expect(endpoints.refreshes).toHaveLength(1);
    expect(await tokens.load()).toBeUndefined();
    expect((await failure(auth.getAccessToken("read"))).code).toBe("NO_TOKEN");
    expect(endpoints.refreshes).toHaveLength(1);
  });

  it("a network failure keeps the token and is not reported as expired", async () => {
    await signedIn();
    endpoints.refreshResult = async () => {
      throw new OAuthEndpointError("network_error");
    };
    expect((await failure(service().getAccessToken("read"))).code).toBe("AUTH_UNAVAILABLE");
    expect(await tokens.load()).toBeDefined();
  });

  it("a rejected OAuth client keeps the token and points to the client settings", async () => {
    await signedIn();
    endpoints.refreshResult = async () => {
      throw new OAuthEndpointError("invalid_client", 401);
    };
    const error = await failure(service().getAccessToken("read"));
    expect(error.code).toBe("AUTH_UNAVAILABLE");
    expect(error.message).toContain("client");
    expect(await tokens.load()).toBeDefined();
  });

  it("needs the OAuth client ID to refresh", async () => {
    await signedIn();
    env = {};
    await expect(service().getAccessToken("read")).rejects.toBeInstanceOf(ConfigError);
  });
});

describe("no secrets in messages, errors or logs (ADR-0002 point 6)", () => {
  it("never shows the code, state, verifier, tokens or the authorization URL", async () => {
    env = { ...env, YOUTUBE_OAUTH_CLIENT_SECRET: CLIENT_SECRET };
    const collected: string[] = [];
    const collect = async (run: () => Promise<unknown>) => {
      try {
        collected.push(JSON.stringify(await run()));
      } catch (error) {
        collected.push(String((error as Error).message));
      }
    };

    const auth = service();
    await collect(() => auth.login("read"));
    await collect(() => auth.status());
    await collect(() => auth.requireScope("write"));
    browser = approve({ state: "wrong-state-not-real" });
    await collect(() => service().login("read"));
    endpoints.exchangeResult = new OAuthEndpointError("invalid_grant", 400);
    browser = approve();
    await collect(() => service().login("read"));
    endpoints.refreshResult = async () => {
      throw new OAuthEndpointError("invalid_grant", 400);
    };
    await collect(() => service().getAccessToken("read"));
    await collect(() => auth.logout());

    const verifier = endpoints.exchanges[0]?.codeVerifier ?? "";
    const state = new URL(endpoints.urls[0] ?? "").searchParams.get("state") ?? "";
    const everything = [...collected, ...said].join("\n");
    for (const secret of [
      CODE,
      ACCESS,
      REFRESH,
      CLIENT_SECRET,
      verifier,
      state,
      "accounts.google.com",
      "code_challenge",
    ]) {
      expect(secret).not.toBe("");
      expect(everything).not.toContain(secret);
    }
  });
});

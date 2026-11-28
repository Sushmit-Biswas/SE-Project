import { describe, expect, it } from "vitest";
import { GoogleOAuthEndpoints, OAuthEndpointError } from "../../src/auth/endpoints.js";

// Fake values only. `fetch` is replaced, so nothing here touches the network.
interface Call {
  url: string;
  init: RequestInit;
}

function fakeFetch(respond: () => Response | Promise<Response>) {
  const calls: Call[] = [];
  const fn = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    return respond();
  }) as typeof fetch;
  return { fn, calls };
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

describe("authorizationUrl", () => {
  it("builds a PKCE S256 authorization-code URL for the loopback redirect", () => {
    const url = new URL(
      new GoogleOAuthEndpoints().authorizationUrl({
        clientId: "client-id-not-real",
        redirectUri: "http://127.0.0.1:5555/callback",
        scopes: ["scope-a", "scope-b"],
        codeChallenge: "challenge-not-real",
        state: "state-not-real",
      }),
    );
    expect(url.origin + url.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      client_id: "client-id-not-real",
      redirect_uri: "http://127.0.0.1:5555/callback",
      response_type: "code",
      scope: "scope-a scope-b",
      code_challenge: "challenge-not-real",
      code_challenge_method: "S256",
      state: "state-not-real",
    });
  });
});

describe("token exchange and refresh", () => {
  it("posts a form body over HTTPS, refuses redirects and sets a timeout", async () => {
    const { fn, calls } = fakeFetch(() =>
      json({
        access_token: "access-not-real",
        expires_in: 3599,
        refresh_token: "refresh-not-real",
        scope: "a b",
      }),
    );
    const result = await new GoogleOAuthEndpoints({ fetch: fn }).exchangeCode({
      clientId: "client-id-not-real",
      clientSecret: "secret-not-real",
      code: "code-not-real",
      codeVerifier: "verifier-not-real",
      redirectUri: "http://127.0.0.1:5555/callback",
    });
    expect(result).toEqual({
      accessToken: "access-not-real",
      expiresInSeconds: 3599,
      refreshToken: "refresh-not-real",
      scope: "a b",
    });

    const [call] = calls;
    expect(call?.url).toBe("https://oauth2.googleapis.com/token");
    expect(call?.init.method).toBe("POST");
    expect(call?.init.redirect).toBe("error");
    expect(call?.init.signal).toBeInstanceOf(AbortSignal);
    const body = new URLSearchParams(String(call?.init.body));
    expect(Object.fromEntries(body)).toEqual({
      client_id: "client-id-not-real",
      client_secret: "secret-not-real",
      code: "code-not-real",
      code_verifier: "verifier-not-real",
      grant_type: "authorization_code",
      redirect_uri: "http://127.0.0.1:5555/callback",
    });
  });

  it("leaves client_secret out when there is none", async () => {
    const { fn, calls } = fakeFetch(() => json({ access_token: "a", expires_in: 10 }));
    await new GoogleOAuthEndpoints({ fetch: fn }).refresh({ clientId: "id", refreshToken: "r" });
    const body = new URLSearchParams(String(calls[0]?.init.body));
    expect(body.has("client_secret")).toBe(false);
    expect(body.get("grant_type")).toBe("refresh_token");
  });

  it("reads the optional refresh token and scope only when present", async () => {
    const { fn } = fakeFetch(() => json({ access_token: "a", expires_in: 10 }));
    expect(
      await new GoogleOAuthEndpoints({ fetch: fn }).refresh({ clientId: "id", refreshToken: "r" }),
    ).toEqual({
      accessToken: "a",
      expiresInSeconds: 10,
    });
  });

  it.each([
    ["no access token", { expires_in: 10 }],
    ["an empty access token", { access_token: "", expires_in: 10 }],
    ["no lifetime", { access_token: "a" }],
    ["a zero lifetime", { access_token: "a", expires_in: 0 }],
    ["not an object", "text"],
  ])("rejects a response with %s", async (_n, body) => {
    const { fn } = fakeFetch(() => json(body));
    await expect(
      new GoogleOAuthEndpoints({ fetch: fn }).refresh({ clientId: "id", refreshToken: "r" }),
    ).rejects.toMatchObject({ code: "invalid_response" });
  });
});

describe("errors carry only a short code (ADR-0002 point 6)", () => {
  it("maps invalid_grant and never includes the body, description or secrets", async () => {
    const { fn } = fakeFetch(() =>
      json(
        {
          error: "invalid_grant",
          error_description: "Bad refresh-token-not-real for secret-not-real",
        },
        400,
      ),
    );
    const error = await new GoogleOAuthEndpoints({ fetch: fn })
      .refresh({
        clientId: "id",
        clientSecret: "secret-not-real",
        refreshToken: "refresh-token-not-real",
      })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(OAuthEndpointError);
    expect(error).toMatchObject({ code: "invalid_grant", status: 400 });
    expect((error as Error).message).not.toContain("not-real");
  });

  it("uses the HTTP status when there is no usable code", async () => {
    for (const body of ["<html>", { error: "Has Spaces And CAPS" }, { error: 5 }]) {
      const { fn } = fakeFetch(
        () => new Response(typeof body === "string" ? body : JSON.stringify(body), { status: 503 }),
      );
      await expect(new GoogleOAuthEndpoints({ fetch: fn }).revoke("t")).rejects.toMatchObject({
        code: "http_503",
      });
    }
  });

  it("reports a network failure and a timeout without the cause", async () => {
    const failing = (async () => {
      throw new TypeError(
        "connect failed for https://oauth2.googleapis.com/token?code=code-not-real",
      );
    }) as typeof fetch;
    const error = await new GoogleOAuthEndpoints({ fetch: failing })
      .refresh({ clientId: "id", refreshToken: "r" })
      .catch((e: unknown) => e);
    expect(error).toMatchObject({ code: "network_error" });
    expect((error as Error).message).not.toContain("code-not-real");

    const slow = ((_url: unknown, init?: RequestInit) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(init.signal?.reason));
      })) as typeof fetch;
    await expect(
      new GoogleOAuthEndpoints({ fetch: slow, timeoutMs: 20 }).refresh({
        clientId: "id",
        refreshToken: "r",
      }),
    ).rejects.toMatchObject({ code: "timeout" });
  });

  it("revoke posts the token to the revoke endpoint", async () => {
    const { fn, calls } = fakeFetch(() => new Response("", { status: 200 }));
    await new GoogleOAuthEndpoints({ fetch: fn }).revoke("refresh-not-real");
    expect(calls[0]?.url).toBe("https://oauth2.googleapis.com/revoke");
    expect(new URLSearchParams(String(calls[0]?.init.body)).get("token")).toBe("refresh-not-real");
  });
});

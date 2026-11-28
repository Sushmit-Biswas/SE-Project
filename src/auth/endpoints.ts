// The Google OAuth endpoints behind a port (ADR-0002 point 7), so tests use a fake.
// The live adapter: HTTPS only, redirects refused, 10-second timeout, and errors that carry
// only a short error code. A response body, token, code or client secret is never put in an
// error message.

export interface TokenResponse {
  accessToken: string;
  expiresInSeconds: number;
  refreshToken?: string;
  /** Space-separated scopes Google granted. Read from the response, never assumed. */
  scope?: string;
}

/** `code` is a short OAuth error such as `invalid_grant`, or one of our own (see below). */
export class OAuthEndpointError extends Error {
  readonly code: string;
  readonly status: number | undefined;

  constructor(code: string, status?: number) {
    super(`OAuth endpoint error: ${code}`);
    this.name = "OAuthEndpointError";
    this.code = code;
    this.status = status;
  }
}

export interface AuthorizationUrlParams {
  clientId: string;
  redirectUri: string;
  scopes: readonly string[];
  codeChallenge: string;
  state: string;
}

export interface OAuthEndpoints {
  authorizationUrl(params: AuthorizationUrlParams): string;
  exchangeCode(params: {
    clientId: string;
    clientSecret?: string;
    code: string;
    codeVerifier: string;
    redirectUri: string;
  }): Promise<TokenResponse>;
  refresh(params: {
    clientId: string;
    clientSecret?: string;
    refreshToken: string;
  }): Promise<TokenResponse>;
  revoke(token: string): Promise<void>;
}

const AUTHORIZE_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const REVOKE_URL = "https://oauth2.googleapis.com/revoke";

export interface GoogleEndpointsOptions {
  fetch?: typeof fetch;
  timeoutMs?: number;
}

export class GoogleOAuthEndpoints implements OAuthEndpoints {
  private readonly doFetch: typeof fetch;
  private readonly timeoutMs: number;

  constructor(options: GoogleEndpointsOptions = {}) {
    this.doFetch = options.fetch ?? fetch;
    this.timeoutMs = options.timeoutMs ?? 10_000;
  }

  authorizationUrl(params: AuthorizationUrlParams): string {
    const url = new URL(AUTHORIZE_URL);
    url.searchParams.set("client_id", params.clientId);
    url.searchParams.set("redirect_uri", params.redirectUri);
    url.searchParams.set("response_type", "code");
    url.searchParams.set("scope", params.scopes.join(" "));
    url.searchParams.set("code_challenge", params.codeChallenge);
    url.searchParams.set("code_challenge_method", "S256");
    url.searchParams.set("state", params.state);
    return url.toString();
  }

  async exchangeCode(params: {
    clientId: string;
    clientSecret?: string;
    code: string;
    codeVerifier: string;
    redirectUri: string;
  }): Promise<TokenResponse> {
    const body = new URLSearchParams({
      client_id: params.clientId,
      code: params.code,
      code_verifier: params.codeVerifier,
      grant_type: "authorization_code",
      redirect_uri: params.redirectUri,
    });
    if (params.clientSecret !== undefined) body.set("client_secret", params.clientSecret);
    return parseTokenResponse(await this.post(TOKEN_URL, body));
  }

  async refresh(params: {
    clientId: string;
    clientSecret?: string;
    refreshToken: string;
  }): Promise<TokenResponse> {
    const body = new URLSearchParams({
      client_id: params.clientId,
      grant_type: "refresh_token",
      refresh_token: params.refreshToken,
    });
    if (params.clientSecret !== undefined) body.set("client_secret", params.clientSecret);
    return parseTokenResponse(await this.post(TOKEN_URL, body));
  }

  async revoke(token: string): Promise<void> {
    await this.post(REVOKE_URL, new URLSearchParams({ token }));
  }

  private async post(url: string, body: URLSearchParams): Promise<unknown> {
    let response: Response;
    try {
      response = await this.doFetch(url, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body,
        redirect: "error",
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (error) {
      const timedOut = error instanceof Error && error.name === "TimeoutError";
      throw new OAuthEndpointError(timedOut ? "timeout" : "network_error");
    }

    let json: unknown;
    try {
      json = await response.json();
    } catch {
      json = undefined;
    }
    if (!response.ok)
      throw new OAuthEndpointError(errorCode(json, response.status), response.status);
    return json;
  }
}

/** Only a short `[a-z_]` code from the response is kept, never the description or the body. */
function errorCode(json: unknown, status: number): string {
  if (typeof json === "object" && json !== null) {
    const code = (json as { error?: unknown }).error;
    if (typeof code === "string" && /^[a-z_]{1,40}$/.test(code)) return code;
  }
  return `http_${status}`;
}

function parseTokenResponse(json: unknown): TokenResponse {
  if (typeof json !== "object" || json === null) throw new OAuthEndpointError("invalid_response");
  const data = json as Record<string, unknown>;
  const accessToken = data["access_token"];
  const expiresIn = data["expires_in"];
  if (typeof accessToken !== "string" || accessToken === "") {
    throw new OAuthEndpointError("invalid_response");
  }
  if (typeof expiresIn !== "number" || !Number.isFinite(expiresIn) || expiresIn <= 0) {
    throw new OAuthEndpointError("invalid_response");
  }
  const result: TokenResponse = { accessToken, expiresInSeconds: expiresIn };
  if (typeof data["refresh_token"] === "string" && data["refresh_token"] !== "") {
    result.refreshToken = data["refresh_token"];
  }
  if (typeof data["scope"] === "string") result.scope = data["scope"];
  return result;
}

// AuthService (ADR-0002): sign-in, status, sign-out, scope checks and access tokens.
//
// Sign-in is a command of the server binary, not an MCP tool. This class holds the logic. The
// command wiring waits for Lane A's CLI layout. Rules this file enforces:
// - Refresh tokens live only in the token file. Access tokens live only in memory.
// - No code, state, verifier, token or authorization URL is ever logged, returned or put in an
//   error message. Messages to the user are fixed text.
// - An expired or revoked token is deleted and never retried automatically.
import type { ConfigLoader } from "../config/load.js";
import { codeChallengeFor, createCodeVerifier, createState } from "./pkce.js";
import { DEFAULT_LOGIN_TIMEOUT_MS, startLoopback, type LoopbackStarter } from "./loopback.js";
import { OAuthEndpointError, type OAuthEndpoints } from "./endpoints.js";
import type { TokenStore } from "./token-store.js";
import { AuthError, satisfies, scopesFor, type Access, type StoredToken } from "./types.js";

/** Commands named in messages. Provisional until the CLI layout is fixed. */
export const LOGIN_COMMAND = "auth login";
export const LOGIN_WRITE_COMMAND = "auth login --write";

const WRITE_EXPLANATION =
  "Write access lets this server manage your YouTube account, including creating playlists. " +
  "It only creates a playlist after you confirm each one.";

/** Refresh a little early so a token never expires in the middle of a call. */
const EXPIRY_SKEW_MS = 60_000;

export interface AuthServiceDeps {
  /** Client ID is required for sign-in, the client secret only if Google asks for it. */
  config: Pick<ConfigLoader, "get" | "tryGet">;
  tokens: TokenStore;
  endpoints: OAuthEndpoints;
  /** Opens the authorization URL. The URL itself is never shown or logged. */
  openBrowser: (url: string) => Promise<void>;
  /** Messages for the user. Must go to stderr, never stdout. */
  say: (message: string) => void;
  startLoopback?: LoopbackStarter;
  clock?: () => number;
  loginTimeoutMs?: number;
}

export interface AuthStatus {
  signedIn: boolean;
  scopes: string[];
}

export class AuthService {
  private readonly deps: AuthServiceDeps;
  private readonly clock: () => number;
  private accessToken: { value: string; expiresAt: number } | undefined;
  private refreshing: Promise<string> | undefined;

  constructor(deps: AuthServiceDeps) {
    this.deps = deps;
    this.clock = deps.clock ?? Date.now;
  }

  /**
   * Signs in with a new full authorization (Google has no incremental consent for desktop
   * apps). The new token replaces the old one in the token file. The old refresh token is left
   * alone, because revoking it made the new token fail in a live test (#29).
   */
  async login(access: Access): Promise<AuthStatus> {
    const clientId = await this.deps.config.get("oauthClientId");
    const clientSecret = await this.deps.config.tryGet("oauthClientSecret");
    const wanted = scopesFor(access);

    const verifier = createCodeVerifier();
    const state = createState();
    const start = this.deps.startLoopback ?? startLoopback;
    const session = await start({
      state,
      timeoutMs: this.deps.loginTimeoutMs ?? DEFAULT_LOGIN_TIMEOUT_MS,
    });

    try {
      this.deps.say(
        access === "write"
          ? `${WRITE_EXPLANATION} Opening your browser to sign in to Google.`
          : "Opening your browser to sign in to Google. This asks for read access only.",
      );
      const url = this.deps.endpoints.authorizationUrl({
        clientId,
        redirectUri: session.redirectUri,
        scopes: wanted,
        codeChallenge: codeChallengeFor(verifier),
        state,
      });
      await this.deps.openBrowser(url);

      const code = await session.waitForCallback();
      const response = await this.exchange({
        clientId,
        clientSecret,
        code,
        codeVerifier: verifier,
        redirectUri: session.redirectUri,
      });

      if (response.refreshToken === undefined) {
        throw new AuthError(
          "SIGN_IN_FAILED",
          "Sign-in failed: Google did not return a refresh token. Try again.",
        );
      }
      if (response.scope === undefined) {
        throw new AuthError(
          "SIGN_IN_FAILED",
          "Sign-in failed: Google did not report the granted access.",
        );
      }
      const granted = response.scope.split(/\s+/).filter((scope) => scope !== "");

      // The old refresh token is not revoked. In the first live write test the new token stopped
      // working right after the old one was revoked (#29). Only `logout` revokes. Old tokens
      // expire on their own (7 days in Testing status).
      await this.deps.tokens.save({ refreshToken: response.refreshToken, scopes: granted });
      this.accessToken = {
        value: response.accessToken,
        expiresAt: this.clock() + response.expiresInSeconds * 1000,
      };

      if (!satisfies(granted, access)) {
        throw new AuthError(
          "SCOPE_MISSING",
          `Write access was not granted. Run \`${LOGIN_WRITE_COMMAND}\` again and allow it.`,
        );
      }
      return { signedIn: true, scopes: granted };
    } finally {
      await session.close();
    }
  }

  /** Never contains a token. */
  async status(): Promise<AuthStatus> {
    const stored = await this.deps.tokens.load();
    return { signedIn: stored !== undefined, scopes: stored?.scopes ?? [] };
  }

  /** Revokes the token (best effort) and deletes the file. Safe to run when signed out. */
  async logout(): Promise<void> {
    const stored = await this.deps.tokens.load();
    this.accessToken = undefined;
    if (stored !== undefined) {
      await this.deps.endpoints.revoke(stored.refreshToken).catch(() => undefined);
    }
    await this.deps.tokens.delete();
  }

  /** Checks token and scope before any API call, so no quota is spent on a doomed call. */
  async requireScope(need: Access): Promise<void> {
    await this.storedFor(need);
  }

  /** The access token, refreshed in memory when needed. Throws AuthError. */
  async getAccessToken(need: Access): Promise<string> {
    await this.storedFor(need);
    const cached = this.accessToken;
    if (cached !== undefined && cached.expiresAt - EXPIRY_SKEW_MS > this.clock()) {
      return cached.value;
    }
    // Two callers at once share one refresh.
    this.refreshing ??= this.refresh().finally(() => {
      this.refreshing = undefined;
    });
    return this.refreshing;
  }

  private async storedFor(need: Access): Promise<StoredToken> {
    const stored = await this.deps.tokens.load();
    if (stored === undefined) {
      throw new AuthError("NO_TOKEN", `You are not signed in. Run \`${LOGIN_COMMAND}\`.`);
    }
    if (!satisfies(stored.scopes, need)) {
      throw new AuthError(
        "SCOPE_MISSING",
        need === "write"
          ? `This needs write access. Run \`${LOGIN_WRITE_COMMAND}\`.`
          : `This needs read access. Run \`${LOGIN_COMMAND}\`.`,
      );
    }
    return stored;
  }

  private async refresh(): Promise<string> {
    const stored = await this.deps.tokens.load();
    if (stored === undefined) {
      throw new AuthError("NO_TOKEN", `You are not signed in. Run \`${LOGIN_COMMAND}\`.`);
    }
    const clientId = await this.deps.config.get("oauthClientId");
    const clientSecret = await this.deps.config.tryGet("oauthClientSecret");

    try {
      const response = await this.deps.endpoints.refresh({
        clientId,
        ...(clientSecret !== undefined && { clientSecret }),
        refreshToken: stored.refreshToken,
      });
      this.accessToken = {
        value: response.accessToken,
        expiresAt: this.clock() + response.expiresInSeconds * 1000,
      };
      // Google may rotate the refresh token. Keep the new one, and the original sign-in time.
      if (response.refreshToken !== undefined && response.refreshToken !== stored.refreshToken) {
        await this.deps.tokens.save(
          { refreshToken: response.refreshToken, scopes: stored.scopes },
          stored.signedInAt,
        );
      }
      return response.accessToken;
    } catch (error) {
      if (error instanceof OAuthEndpointError && error.code === "invalid_grant") {
        // Expired or revoked (Testing mode causes this every 7 days). Never retried.
        this.accessToken = undefined;
        await this.deps.tokens.delete();
        throw new AuthError(
          "TOKEN_EXPIRED_OR_REVOKED",
          `Your sign-in expired or was revoked. Run \`${LOGIN_COMMAND}\` again.`,
        );
      }
      if (
        error instanceof OAuthEndpointError &&
        /^(invalid_client|unauthorized_client)$/.test(error.code)
      ) {
        throw new AuthError(
          "AUTH_UNAVAILABLE",
          "Google rejected the OAuth client settings. Check the client ID and secret.",
        );
      }
      throw new AuthError("AUTH_UNAVAILABLE", "Could not refresh your sign-in. Try again later.");
    }
  }

  private async exchange(params: {
    clientId: string;
    clientSecret: string | undefined;
    code: string;
    codeVerifier: string;
    redirectUri: string;
  }): ReturnType<OAuthEndpoints["exchangeCode"]> {
    try {
      return await this.deps.endpoints.exchangeCode({
        clientId: params.clientId,
        ...(params.clientSecret !== undefined && { clientSecret: params.clientSecret }),
        code: params.code,
        codeVerifier: params.codeVerifier,
        redirectUri: params.redirectUri,
      });
    } catch (error) {
      // Only the short error code is kept, never anything else from the response.
      const code = error instanceof OAuthEndpointError ? ` (${error.code})` : "";
      throw new AuthError(
        "SIGN_IN_FAILED",
        `Sign-in failed: Google did not accept the sign-in${code}.`,
      );
    }
  }
}

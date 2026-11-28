// Shared auth types (ADR-0002). Names such as the `auth login` command are provisional until
// Lane A fixes the CLI layout.

export type Access = "read" | "write";

export const SCOPE_READONLY = "https://www.googleapis.com/auth/youtube.readonly";
export const SCOPE_WRITE = "https://www.googleapis.com/auth/youtube.force-ssl";

/** ADR-0002 point 2: normal use asks for read access only, the write step asks for both. */
export function scopesFor(access: Access): string[] {
  return access === "write" ? [SCOPE_READONLY, SCOPE_WRITE] : [SCOPE_READONLY];
}

/** `youtube.force-ssl` is the broader scope, so it also covers read access. */
export function satisfies(granted: readonly string[], need: Access): boolean {
  if (need === "write") return granted.includes(SCOPE_WRITE);
  return granted.includes(SCOPE_READONLY) || granted.includes(SCOPE_WRITE);
}

/**
 * The first three are the distinct failure states of ADR-0002 point 5, for Lane A's error model.
 * The last two are sign-in problems that are not about a stored token.
 */
export type AuthErrorCode =
  "NO_TOKEN" | "TOKEN_EXPIRED_OR_REVOKED" | "SCOPE_MISSING" | "SIGN_IN_FAILED" | "AUTH_UNAVAILABLE";

/** Messages name the command to run and never contain a token, code, state or URL. */
export class AuthError extends Error {
  readonly code: AuthErrorCode;

  constructor(code: AuthErrorCode, message: string) {
    super(message);
    this.name = "AuthError";
    this.code = code;
  }
}

/** What is kept on disk (ADR-0002 point 4). Access tokens are never stored. */
export interface StoredToken {
  refreshToken: string;
  scopes: string[];
  signedInAt: string;
}

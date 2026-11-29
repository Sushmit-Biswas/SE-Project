// Errors the playlist workflow produces on its own (ADR-0004). Lane A's error model maps the
// codes to its categories. Sign-in problems stay `AuthError` and provider problems stay
// `ProviderFailure`: they pass through unchanged, so each keeps its own category (FR-13).

export type PlaylistErrorCode =
  | "INVALID_INPUT"
  | "PROPOSAL_NOT_FOUND"
  | "CONFIRMATION_UNAVAILABLE"
  | "CONFIRMATION_DECLINED"
  | "NO_CHANNEL"
  | "NO_AVAILABLE_VIDEOS"
  | "QUOTA_TOO_LOW";

/** Messages are fixed text for the user. They never quote video text or any setting. */
export class PlaylistError extends Error {
  readonly code: PlaylistErrorCode;

  constructor(code: PlaylistErrorCode, message: string) {
    super(message);
    this.name = "PlaylistError";
    this.code = code;
  }
}

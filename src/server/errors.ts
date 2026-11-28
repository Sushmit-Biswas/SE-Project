export type ServerErrorCategory =
  | "invalid_input"
  | "missing_data"
  | "missing_configuration"
  | "auth_required"
  | "insufficient_scope"
  | "quota_exceeded"
  | "rate_limited"
  | "timeout"
  | "upstream"
  | "confirmation_required"
  | "confirmation_declined"
  | "proposal_not_found_or_expired"
  | "internal";

export class ServerError extends Error {
  readonly category: ServerErrorCategory;
  readonly reason?: string;

  constructor(category: ServerErrorCategory, message: string, reason?: string) {
    super(message);
    this.name = "ServerError";
    this.category = category;
    if (reason !== undefined) this.reason = reason;
  }
}

export function serverErrorCategory(error: unknown): ServerErrorCategory {
  if (error instanceof ServerError) return error.category;
  if (error instanceof Error && error.name === "AbortError") return "timeout";
  return "internal";
}

export function sanitizeServerError(error: unknown): ServerError {
  if (error instanceof ServerError) {
    if (error.category === "internal") {
      return new ServerError("internal", "An unexpected server error occurred.");
    }
    return error;
  }

  if (error instanceof Error && error.name === "AbortError") {
    return new ServerError("timeout", "The operation timed out. Nothing was created.");
  }

  return new ServerError("internal", "An unexpected server error occurred.");
}

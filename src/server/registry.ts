// src/server/registry.ts
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult, ToolAnnotations } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { ServerError, sanitizeServerError } from "./errors.js";

export interface ToolDefinition<Input> {
  name: string;
  title?: string;
  description?: string;
  inputSchema: z.ZodType<Input>;
  annotations?: ToolAnnotations;
  handler: (input: Input) => unknown | Promise<unknown>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export function mapDomainError(error: unknown): ServerError {
  const sanitized = sanitizeServerError(error);
  if (sanitized.category !== "internal") return sanitized;

  if (!isRecord(error)) return sanitized;

  // If error has a code string, handle PlaylistError and ConfigError via code mapping
  if (typeof error.code === "string") {
    const code = error.code;
    const message = typeof error.message === "string" ? error.message : "Request failed.";
    const playlistMap: Record<string, ServerError["category"]> = {
      INVALID_INPUT: "invalid_input",
      PROPOSAL_NOT_FOUND: "proposal_not_found_or_expired",
      CONFIRMATION_UNAVAILABLE: "confirmation_required",
      CONFIRMATION_DECLINED: "confirmation_declined",
      NO_CHANNEL: "missing_data",
      NO_AVAILABLE_VIDEOS: "missing_data",
      QUOTA_TOO_LOW: "quota_exceeded",
    };
    const mapped = playlistMap[code];
    if (mapped !== undefined) {
      return new ServerError(mapped, message);
    }
    if (code.startsWith("CONFIG_")) {
      return new ServerError("missing_configuration", message);
    }
  }

  // Existing generic category mapping (ProviderFailure etc.)
  if (typeof error.category === "string") {
    const category = error.category;
    const message = typeof error.message === "string" ? error.message : "Provider request failed.";
    const reason = typeof error.reason === "string" ? error.reason : undefined;
    const categoryMap: Partial<Record<string, ServerError["category"]>> = {
      "invalid input": "invalid_input",
      missing: "missing_data",
      auth: "auth_required",
      quota: "quota_exceeded",
      "rate limit": "rate_limited",
      timeout: "timeout",
      upstream: "upstream",
    };
    const mapped = categoryMap[category];
    if (mapped !== undefined) {
      return reason === undefined
        ? new ServerError(mapped, message)
        : new ServerError(mapped, message, reason);
    }
  }

  // AuthError mapping (existing)
  if (typeof error.code === "string") {
    const code = error.code;
    const authMap: Partial<Record<string, ServerError["category"]>> = {
      NO_TOKEN: "auth_required",
      TOKEN_EXPIRED_OR_REVOKED: "auth_required",
      SCOPE_MISSING: "insufficient_scope",
      SIGN_IN_FAILED: "auth_required",
      AUTH_UNAVAILABLE: "auth_required",
    };
    const mapped = authMap[code];
    if (mapped !== undefined) {
      const message = typeof error.message === "string" ? error.message : "Sign-in is required.";
      return new ServerError(mapped, message);
    }
  }

  // Fallback to sanitized error
  return sanitized;
}

function toCallToolResult(value: unknown): CallToolResult {
  if (isRecord(value)) {
    if (Array.isArray(value.content) || value.structuredContent !== undefined) {
      return value as unknown as CallToolResult;
    }
  }

  const text = typeof value === "string" ? value : JSON.stringify(value, null, 2);

  return {
    content: [{ type: "text", text: text ?? "null" }],
  };
}

function toErrorResult(error: ServerError): CallToolResult {
  const text = error.reason === undefined ? error.message : `${error.message} (${error.reason})`;

  return {
    isError: true,
    content: [{ type: "text", text }],
  };
}

export class ToolRegistry {
  private readonly registeredNames = new Set<string>();

  constructor(private readonly server: McpServer) {}

  register<Input extends Record<string, unknown>>(definition: ToolDefinition<Input>): void {
    if (this.registeredNames.has(definition.name)) {
      throw new ServerError("invalid_input", `Tool already registered: ${definition.name}`);
    }

    const inputSchema = definition.inputSchema;

    this.server.registerTool(
      definition.name,
      {
        ...(definition.title === undefined ? {} : { title: definition.title }),
        ...(definition.description === undefined ? {} : { description: definition.description }),
        inputSchema: definition.inputSchema,
        ...(definition.annotations === undefined ? {} : { annotations: definition.annotations }),
      },
      async (args) => {
        const parsed = inputSchema.safeParse(args);
        if (!parsed.success) {
          return toErrorResult(new ServerError("invalid_input", "Invalid tool input."));
        }

        try {
          const value = await definition.handler(parsed.data as Input);
          return toCallToolResult(value);
        } catch (error) {
          return toErrorResult(mapDomainError(error));
        }
      },
    );

    this.registeredNames.add(definition.name);
  }

  has(name: string): boolean {
    return this.registeredNames.has(name);
  }
}

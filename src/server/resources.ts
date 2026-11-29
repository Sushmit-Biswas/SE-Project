// MCP resources (ADR-0009 point 6, FR-14). Two read-only resources:
// - youtube://quota/status   local quota estimate (never exposes credentials)
// - youtube://videos/{id}    validated public video metadata (never exposes account data)
import { ResourceTemplate, type McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { ProviderFailure, type CallContext, type YouTubeProvider } from "../lane-b/provider.js";
import { validateVideoId } from "../lane-b/input.js";
import { ServerError } from "./errors.js";
import { mapDomainError } from "./registry.js";

export const QUOTA_RESOURCE_URI = "youtube://quota/status";
export const VIDEO_RESOURCE_TEMPLATE_URI = "youtube://videos/{id}";

const QUOTA_NOTE = "Local estimate only; does not include calls made outside this server.";

export interface QuotaSnapshot {
  day: string;
  used: { search: number; general: number };
  held: { search: number; general: number };
  remaining: { search: number; general: number };
  resetTimeZone: string;
}

export interface ResourceDependencies {
  quota?: { snapshot(): Promise<QuotaSnapshot> };
  provider?: Pick<YouTubeProvider, "videosByIds">;
}

export interface ResourceRegistry {
  register(): void;
}

function unavailable(what: string): ServerError {
  return new ServerError("missing_configuration", `${what} is not available in this server.`);
}

function jsonContents(uri: URL, payload: unknown) {
  return {
    contents: [
      { uri: uri.href, mimeType: "application/json", text: JSON.stringify(payload, null, 2) },
    ],
  };
}

export function createResourceRegistry(
  server: McpServer,
  deps: ResourceDependencies = {},
): ResourceRegistry {
  let registered = false;

  return {
    register(): void {
      if (registered) return;
      registered = true;

      server.registerResource(
        "quota-status",
        QUOTA_RESOURCE_URI,
        {
          title: "YouTube quota status",
          description: "Local estimated YouTube quota counters (may omit external API usage).",
          mimeType: "application/json",
        },
        async (uri) => {
          if (deps.quota === undefined) throw unavailable("Quota tracking");
          try {
            return jsonContents(uri, { ...(await deps.quota.snapshot()), note: QUOTA_NOTE });
          } catch (error) {
            throw mapDomainError(error);
          }
        },
      );

      server.registerResource(
        "video-details",
        new ResourceTemplate(VIDEO_RESOURCE_TEMPLATE_URI, { list: undefined }),
        {
          title: "YouTube video details",
          description: "Validated public YouTube video metadata. No account data.",
          mimeType: "application/json",
        },
        async (uri, variables) => {
          const raw = variables["id"];
          const id = typeof raw === "string" ? raw : "";
          try {
            validateVideoId(id);
          } catch {
            throw new ServerError("invalid_input", "Invalid YouTube video ID.");
          }
          if (deps.provider === undefined) throw unavailable("The video provider");

          try {
            const ctx: CallContext = { workflow: { searchAttempts: 0 } };
            const video = (await deps.provider.videosByIds([id], ctx))[0];
            if (video === undefined) {
              throw new ProviderFailure("missing", "Requested YouTube resource unavailable");
            }
            return jsonContents(uri, {
              ...video,
              ...(video.description === undefined
                ? {}
                : { description: video.description.slice(0, 500) }),
              source: "YouTube metadata only; no transcript or video analysis",
            });
          } catch (error) {
            throw mapDomainError(error);
          }
        },
      );
    },
  };
}

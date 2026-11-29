// Confirmation through MCP Elicitation, form mode (FR-08, ADR-0004 points 5 and 9).
//
// `Confirmer` is the port the workflow uses. `ElicitationConfirmer` is the adapter for the MCP
// SDK server. It depends only on the small `ElicitationPeer` shape below, so no SDK import is
// needed here and tests use a fake. Target revision: 2025-11-25 (ADR-0004 point 9).
//
// Only an `accept` answer with `confirm === true` counts as yes. Decline, cancel, a missing or
// false value, a timeout and any error mean nothing is created.

export type Confirmation = "accepted" | "declined" | "cancelled" | "unavailable";

export interface Confirmer {
  /** True when the client declared form-mode elicitation. */
  canConfirm(): boolean;
  confirm(message: string, signal?: AbortSignal): Promise<Confirmation>;
}

/** What the adapter needs from the SDK's `Server`. The names match SDK 1.x. */
export interface ElicitationPeer {
  getClientCapabilities(): { elicitation?: Record<string, unknown> } | undefined;
  elicitInput(
    params: {
      message: string;
      requestedSchema: {
        type: "object";
        properties: Record<string, { type: "boolean"; title: string; description: string }>;
        required: string[];
      };
    },
    options?: { timeout?: number; signal?: AbortSignal },
  ): Promise<{ action: "accept" | "decline" | "cancel"; content?: Record<string, unknown> }>;
}

/**
 * The SDK waits 60 seconds by default, which is too short to read a 15-video list. Passed as an
 * explicit timeout (demo client check, finding 1). A timeout means "no answer".
 */
export const DEFAULT_CONFIRM_TIMEOUT_MS = 5 * 60 * 1000;

/**
 * Clients declare form support as `{ form: {} }`, `{ form: {}, url: {} }`, or an empty
 * `elicitation` object (older clients, form only). `url` alone does not allow a form.
 */
export function supportsFormElicitation(
  capabilities: { elicitation?: Record<string, unknown> } | undefined,
): boolean {
  const elicitation = capabilities?.elicitation;
  if (typeof elicitation !== "object" || elicitation === null) return false;
  return "form" in elicitation || Object.keys(elicitation).length === 0;
}

export class ElicitationConfirmer implements Confirmer {
  constructor(
    private readonly peer: ElicitationPeer,
    private readonly timeoutMs: number = DEFAULT_CONFIRM_TIMEOUT_MS,
  ) {}

  canConfirm(): boolean {
    return supportsFormElicitation(this.peer.getClientCapabilities());
  }

  async confirm(message: string, signal?: AbortSignal): Promise<Confirmation> {
    if (!this.canConfirm()) return "unavailable";
    try {
      const options: { timeout: number; signal?: AbortSignal } = { timeout: this.timeoutMs };
      if (signal !== undefined) options.signal = signal;
      const answer = await this.peer.elicitInput(
        {
          message,
          // One boolean with no default. A client may pre-fill defaults, and a default of true
          // would turn a bare "accept" into a yes.
          requestedSchema: {
            type: "object",
            properties: {
              confirm: {
                type: "boolean",
                title: "Create this private playlist",
                description:
                  "Check the box and accept to create it. Anything else creates nothing.",
              },
            },
            required: ["confirm"],
          },
        },
        options,
      );
      if (answer.action === "decline") return "declined";
      if (answer.action === "cancel") return "cancelled";
      if (answer.action === "accept") {
        return answer.content?.["confirm"] === true ? "accepted" : "declined";
      }
      return "unavailable";
    } catch {
      // A timeout, a schema problem or a transport error. The error text is not passed on.
      return "unavailable";
    }
  }
}

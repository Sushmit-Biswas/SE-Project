import { describe, expect, it, vi } from "vitest";
import {
  DEFAULT_CONFIRM_TIMEOUT_MS,
  ElicitationConfirmer,
  supportsFormElicitation,
  type ElicitationPeer,
} from "../../src/playlist/confirmer.js";
import { buildConfirmationMessage } from "../../src/playlist/confirmation-message.js";
import { sampleProposal, videoId } from "./helpers.js";

type Answer = Awaited<ReturnType<ElicitationPeer["elicitInput"]>>;

function peer(
  elicitation: Record<string, unknown> | undefined,
  answer: Answer | Error,
): { peer: ElicitationPeer; elicit: ReturnType<typeof vi.fn> } {
  const elicit = vi.fn(async () => {
    if (answer instanceof Error) throw answer;
    return answer;
  });
  return {
    elicit,
    peer: {
      getClientCapabilities: () => (elicitation === undefined ? {} : { elicitation }),
      elicitInput: elicit as ElicitationPeer["elicitInput"],
    },
  };
}

describe("FR-08 supportsFormElicitation", () => {
  it("accepts the shapes real clients declare", () => {
    expect(supportsFormElicitation({ elicitation: {} })).toBe(true);
    expect(supportsFormElicitation({ elicitation: { form: {} } })).toBe(true);
    expect(supportsFormElicitation({ elicitation: { form: {}, url: {} } })).toBe(true);
  });

  it("refuses a client without the capability, or with url mode only", () => {
    expect(supportsFormElicitation(undefined)).toBe(false);
    expect(supportsFormElicitation({})).toBe(false);
    expect(supportsFormElicitation({ elicitation: { url: {} } })).toBe(false);
  });
});

describe("FR-08 ElicitationConfirmer", () => {
  it("is accepted only for accept with confirm === true", async () => {
    const { peer: p } = peer({ form: {} }, { action: "accept", content: { confirm: true } });
    expect(await new ElicitationConfirmer(p).confirm("message")).toBe("accepted");
  });

  for (const [name, content] of [
    ["confirm false", { confirm: false }],
    ["confirm missing", {}],
    ["confirm as a string", { confirm: "true" }],
    ["confirm as 1", { confirm: 1 }],
    ["no content", undefined],
  ] as const) {
    it(`is declined for accept with ${name}`, async () => {
      const answer: Answer =
        content === undefined ? { action: "accept" } : { action: "accept", content };
      const { peer: p } = peer({ form: {} }, answer);
      expect(await new ElicitationConfirmer(p).confirm("message")).toBe("declined");
    });
  }

  it("maps decline and cancel", async () => {
    expect(
      await new ElicitationConfirmer(peer({ form: {} }, { action: "decline" }).peer).confirm("m"),
    ).toBe("declined");
    expect(
      await new ElicitationConfirmer(peer({ form: {} }, { action: "cancel" }).peer).confirm("m"),
    ).toBe("cancelled");
  });

  it("treats a timeout or any error as no answer", async () => {
    const timeout = new Error("Request timed out");
    const { peer: p } = peer({ form: {} }, timeout);
    expect(await new ElicitationConfirmer(p).confirm("message")).toBe("unavailable");
  });

  it("never asks a client that cannot show a form", async () => {
    const { peer: p, elicit } = peer({ url: {} }, { action: "accept", content: { confirm: true } });
    const confirmer = new ElicitationConfirmer(p);
    expect(confirmer.canConfirm()).toBe(false);
    expect(await confirmer.confirm("message")).toBe("unavailable");
    expect(elicit).not.toHaveBeenCalled();
  });

  it("asks one boolean with no default, required, and passes an explicit timeout", async () => {
    const { peer: p, elicit } = peer({ form: {} }, { action: "decline" });
    await new ElicitationConfirmer(p).confirm("the message");

    const [params, options] = elicit.mock.calls[0] as [
      { message: string; requestedSchema: Record<string, unknown> },
      { timeout: number },
    ];
    expect(params.message).toBe("the message");
    expect(params.requestedSchema).toMatchObject({ type: "object", required: ["confirm"] });
    const properties = params.requestedSchema["properties"] as Record<string, object>;
    expect(Object.keys(properties)).toEqual(["confirm"]);
    expect(properties["confirm"]).not.toHaveProperty("default");
    expect(options.timeout).toBe(DEFAULT_CONFIRM_TIMEOUT_MS);
    expect(DEFAULT_CONFIRM_TIMEOUT_MS).toBeGreaterThan(60_000);
  });
});

describe("FR-08 confirmation message", () => {
  const stored = {
    ...sampleProposal(2),
    id: "00000000-0000-4000-8000-000000000001",
    createdAt: "2026-11-28T10:00:00.000Z",
    expiresAt: "2026-11-28T10:30:00.000Z",
  };

  it("lists the exact proposal, the rules and the total, and says it is private", () => {
    const message = buildConfirmationMessage(stored, stored.videos, []);
    expect(message).toContain("PRIVATE");
    expect(message).toContain(`Proposal: ${stored.id}`);
    expect(message).toContain("Title: rust (30 min)");
    expect(message).toContain('topic "rust", target 30 min, at most 15 videos');
    expect(message).toContain("1. Video 1 about rust (10 min)");
    expect(message).toContain("2. Video 2 about rust (10 min)");
    expect(message).toContain("Total: 20 min, 2 videos.");
    expect(message).toContain("cannot verify who answers");
  });

  it("shows optional rules and the dropped videos", () => {
    const withRules = {
      ...stored,
      rules: { ...stored.rules, maxVideoMinutes: 20, language: "en" },
    };
    const message = buildConfirmationMessage(
      withRules,
      stored.videos.slice(0, 1),
      stored.videos.slice(1),
    );
    expect(message).toContain("each video at most 20 min");
    expect(message).toContain("language en (videos that state no language may be included)");
    expect(message).toContain("Total: 10 min, 1 video.");
    expect(message).toContain("no longer available (1)");
    expect(message).toContain(`- ${stored.videos[1]?.title ?? ""}`);
  });

  it("describes a source-video proposal by the video", () => {
    const fromVideo = {
      ...stored,
      rules: { ...stored.rules, source: { kind: "video" as const, videoId: videoId(7) } },
    };
    expect(buildConfirmationMessage(fromVideo, stored.videos, [])).toContain(
      `similar to video ${videoId(7)}`,
    );
  });
});

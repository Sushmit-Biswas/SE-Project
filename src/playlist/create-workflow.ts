// CreatePlaylistWorkflow (FR-08, FR-09, ADR-0004 points 4 to 8). Turns a saved proposal into a
// private playlist, but only after an explicit confirmation.
//
// Order of steps, cheapest and most likely to fail first. Nothing is spent until the earlier
// checks pass, and nothing is written before the proposal is claimed:
//   1. proposal ID valid, file present and not expired        (no quota)
//   2. signed in with write access                            (no quota)
//   3. client can show a confirmation form                    (no quota)
//   4. reserve the whole cost in the local budget             (no quota)
//   5. the account has a channel                              (1 unit)
//   6. the proposed videos are still available                (1 unit)
//   7. ask the user to confirm the real list
//   8. claim the proposal (single use), then create the playlist and insert the videos
//
// A write is never retried, and the playlist is never deleted, even when it is empty or half
// built. If the process dies after the claim, the proposal is gone on purpose.
import type { AuthService } from "../auth/auth-service.js";
import {
  ProviderFailure,
  type CallContext,
  type FailureCategory,
  type Reservation,
  type WorkflowBudget,
  type YouTubeProvider,
} from "../lane-b/provider.js";
import type { QuotaTracker } from "../lane-b/quota.js";
import { buildConfirmationMessage } from "./confirmation-message.js";
import type { Confirmer } from "./confirmer.js";
import { PlaylistError } from "./errors.js";
import { isValidProposalId, type ProposalStore } from "./proposal-store.js";
import type { Proposal, ProposalVideo } from "./types.js";

/** `playlists.insert` is 50 units, each `playlistItems.insert` is 50, plus two 1-unit reads. */
export function estimateCreateCost(videoCount: number): number {
  return 50 + 50 * videoCount + 2;
}

/**
 * Passed to the provider as the opaque account reference. The provider turns it into an access
 * token through `AuthService`, and no token passes through this workflow.
 */
const ACCOUNT_AUTHORIZATION = Object.freeze({ access: "write" });

/** A per-video error that lets the loop go on. Every other error stops it (ADR-0004 point 7). */
const CONTINUE_REASONS = new Set(["videoNotFound", "videoAlreadyInAnotherSeriesPlaylist"]);

/** Failures that come with an HTTP answer, so the playlist was certainly not created. */
const NOT_CREATED_CATEGORIES = new Set<FailureCategory>([
  "invalid input",
  "missing",
  "auth",
  "quota",
  "rate limit",
]);

const NOT_FOUND_MESSAGE = "Proposal not found, expired or already used.";
const VERIFY_NOTE = "The server cannot verify who answered the confirmation.";

export type VideoResult = "inserted" | "skipped" | "failed" | "not_attempted";

export interface CreateResult {
  status: "created" | "partial" | "not_created" | "outcome_unknown";
  playlistUrl?: string;
  videos: { videoId: string; title: string; result: VideoResult; reason?: string }[];
  notes: string[];
}

export interface CreatePlaylistDeps {
  store: Pick<ProposalStore, "load" | "claim" | "release" | "sweep">;
  auth: Pick<AuthService, "requireScope">;
  confirmer: Confirmer;
  provider: Pick<
    YouTubeProvider,
    "myChannel" | "videosByIds" | "createPrivatePlaylist" | "insertPlaylistItem"
  >;
  quota: Pick<QuotaTracker, "reserve" | "release">;
}

export class CreatePlaylistWorkflow {
  constructor(private readonly deps: CreatePlaylistDeps) {}

  /**
   * `proposalId` is untrusted (it comes from the model). Refusals before the first write throw
   * `PlaylistError`, `AuthError` or `ProviderFailure`. Once the proposal is claimed, the outcome
   * is always a `CreateResult`, so partial progress is never lost in an exception.
   */
  async create(proposalId: unknown, signal?: AbortSignal): Promise<CreateResult> {
    const { store, auth, confirmer, quota } = this.deps;

    if (!isValidProposalId(proposalId)) throw notFound();
    await store.sweep().catch(() => undefined);
    const proposal = await store.load(proposalId);
    if (proposal === undefined) throw notFound();

    await auth.requireScope("write");

    if (!confirmer.canConfirm()) {
      throw new PlaylistError(
        "CONFIRMATION_UNAVAILABLE",
        "This client cannot show the confirmation form, so no playlist can be created.",
      );
    }

    const workflow: WorkflowBudget = { searchAttempts: 0 };
    const cost = estimateCreateCost(proposal.videos.length);
    let reservation: Reservation;
    try {
      reservation = await quota.reserve("general", cost, workflow);
    } catch (error) {
      if (error instanceof ProviderFailure && error.category === "quota") {
        throw new PlaylistError(
          "QUOTA_TOO_LOW",
          `Not enough local YouTube quota left to create this playlist (about ${cost} units). Nothing was created.`,
        );
      }
      throw error;
    }

    try {
      const ctx: CallContext = { workflow, authorization: ACCOUNT_AUTHORIZATION, reservation };
      if (signal !== undefined) ctx.signal = signal;
      return await this.run(proposal, ctx, signal);
    } finally {
      // The unused part of the reservation goes back. A failure here must not hide the result.
      await quota.release(reservation).catch(() => undefined);
    }
  }

  private async run(
    proposal: Proposal,
    ctx: CallContext,
    signal: AbortSignal | undefined,
  ): Promise<CreateResult> {
    const { provider, confirmer, store } = this.deps;

    // Only an empty result means "no channel". Any other failure keeps its own category.
    if ((await provider.myChannel(ctx)) === null) {
      throw new PlaylistError(
        "NO_CHANNEL",
        "Your Google account has no YouTube channel. Create one on YouTube, then try again.",
      );
    }

    // Fresh data, not the cache: this is the "still available" check.
    const returned = await provider.videosByIds(
      proposal.videos.map((video) => video.videoId),
      { ...ctx, bypassCache: true },
    );
    const availableIds = new Set(returned.map((video) => video.id));
    const available = proposal.videos.filter((video) => availableIds.has(video.videoId));
    const dropped = proposal.videos.filter((video) => !availableIds.has(video.videoId));
    if (available.length === 0) {
      throw new PlaylistError(
        "NO_AVAILABLE_VIDEOS",
        "None of the proposed videos are available any more, so nothing was created.",
      );
    }

    const answer = await confirmer.confirm(
      buildConfirmationMessage(proposal, available, dropped),
      signal,
    );
    if (answer === "declined" || answer === "cancelled") {
      throw new PlaylistError(
        "CONFIRMATION_DECLINED",
        "You did not confirm, so nothing was created. The proposal stays open until it expires.",
      );
    }
    if (answer !== "accepted") {
      throw new PlaylistError(
        "CONFIRMATION_UNAVAILABLE",
        "No answer to the confirmation (timeout or error), so nothing was created. The proposal stays open until it expires.",
      );
    }

    // The claim also refuses an expired proposal, for example one that expired while the form
    // was open. It happens before the first write call (FR-08).
    const claimed = await store.claim(proposal.id);
    if (claimed === undefined) throw notFound();
    try {
      return await this.write(claimed.proposal, availableIds, ctx);
    } finally {
      await store.release(claimed).catch(() => undefined);
    }
  }

  private async write(
    proposal: Proposal,
    availableIds: ReadonlySet<string>,
    ctx: CallContext,
  ): Promise<CreateResult> {
    const { provider } = this.deps;
    const outcomes = new Map<string, { result: VideoResult; reason?: string }>();
    const toInsert = proposal.videos.filter((video) => availableIds.has(video.videoId));

    let playlistId: string;
    try {
      playlistId = (await provider.createPrivatePlaylist(proposal.title, ctx)).id;
    } catch (error) {
      const known = error instanceof ProviderFailure && NOT_CREATED_CATEGORIES.has(error.category);
      return assemble(
        proposal,
        outcomes,
        undefined,
        known ? "not_created" : "outcome_unknown",
        known
          ? ["No playlist was created.", "This proposal is now used. Propose again to try again."]
          : [
              "The playlist may or may not exist. Check your YouTube account before trying again.",
              "Nothing was retried. This proposal is now used.",
            ],
      );
    }

    // One call per video, in proposal order. Only a short list of errors lets the loop go on.
    let stopped = false;
    for (const video of toInsert) {
      if (stopped) {
        outcomes.set(video.videoId, { result: "not_attempted" });
        continue;
      }
      try {
        await provider.insertPlaylistItem(playlistId, video.videoId, ctx);
        outcomes.set(video.videoId, { result: "inserted" });
      } catch (error) {
        outcomes.set(video.videoId, { result: "failed", reason: failureReason(error) });
        const continues =
          error instanceof ProviderFailure &&
          error.reason !== undefined &&
          CONTINUE_REASONS.has(error.reason);
        if (!continues) stopped = true;
      }
    }

    const notes: string[] = [];
    const left = proposal.videos.length - toInsert.length;
    if (left > 0)
      notes.push(`${left} video(s) were left out because they are no longer available.`);
    const incomplete = [...outcomes.values()].some(
      (outcome) => outcome.result === "failed" || outcome.result === "not_attempted",
    );
    if (incomplete) {
      notes.push(
        "Some videos were not added. Nothing was retried and the playlist was not deleted.",
      );
    }
    return assemble(proposal, outcomes, playlistId, incomplete ? "partial" : "created", notes);
  }
}

function assemble(
  proposal: Proposal,
  outcomes: ReadonlyMap<string, { result: VideoResult; reason?: string }>,
  playlistId: string | undefined,
  status: CreateResult["status"],
  notes: string[],
): CreateResult {
  const videos = proposal.videos.map((video: ProposalVideo) => {
    const outcome = outcomes.get(video.videoId);
    const result =
      outcome?.result ??
      (status === "created" || status === "partial" ? "skipped" : "not_attempted");
    const entry: CreateResult["videos"][number] = {
      videoId: video.videoId,
      title: video.title,
      result,
    };
    if (outcome?.reason !== undefined) entry.reason = outcome.reason;
    else if (result === "skipped") entry.reason = "no longer available";
    return entry;
  });

  const url = playlistUrl(playlistId);
  const out: CreateResult = { status, videos, notes: [...notes, VERIFY_NOTE] };
  if (url !== undefined) out.playlistUrl = url;
  else if (playlistId !== undefined)
    out.notes.unshift("The playlist was created, but its link is unknown.");
  return out;
}

function playlistUrl(playlistId: string | undefined): string | undefined {
  if (playlistId === undefined || !/^[\w-]{1,150}$/.test(playlistId)) return undefined;
  return `https://www.youtube.com/playlist?list=${playlistId}`;
}

/** YouTube's short `reason` code when it looks like one, else the failure category. */
function failureReason(error: unknown): string {
  if (error instanceof ProviderFailure) {
    if (error.reason !== undefined && /^[A-Za-z0-9_]{1,60}$/.test(error.reason))
      return error.reason;
    return error.category;
  }
  return "error";
}

function notFound(): PlaylistError {
  return new PlaylistError("PROPOSAL_NOT_FOUND", NOT_FOUND_MESSAGE);
}

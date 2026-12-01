// ProposalService (FR-06, FR-07, ADR-0005). Builds an ordered playlist under the user's rules
// and saves it as a proposal. It only reads public data and never touches the account.
//
// - Candidates come from Lane B: a topic search (at most 2 `search.list` calls per workflow, the
//   provider enforces this) or the similar-videos discovery for a source video.
// - The rules are pure functions (`rules.ts`). Nothing here relaxes them to fill the playlist.
// - An empty result saves no proposal, so nothing can be confirmed later.
import { parseVideoId } from "../lane-b/input.js";
import type { CallContext, Video, YouTubeProvider } from "../lane-b/provider.js";
import type { DiscoveryService } from "../lane-b/discovery.js";
import { toCandidate, unavailableCandidate } from "./candidates.js";
import { PlaylistError } from "./errors.js";
import type { ProposalStore } from "./proposal-store.js";
import { plan, validate, type ExclusionCounts } from "./rules.js";
import type { Candidate, ProposalRules, ProposalVideo } from "./types.js";

/** Search results per call and the number of calls. Matches ADR-0005 (at most 2 searches). */
const SEARCH_PAGE_SIZE = 50;
const MAX_SEARCH_PAGES = 2;
/** The similar-videos discovery returns at most 25 (Lane B's limit). */
const SIMILAR_LIMIT = 25;
const LOOKUP_CHUNK = 50;

export interface ProposeResult {
  /** Absent when no video matched: no proposal was saved. */
  proposalId?: string;
  expiresAt?: string;
  title: string;
  rules: ProposalRules;
  videos: ProposalVideo[];
  totalSeconds: number;
  shortfallSeconds: number;
  excluded: ExclusionCounts;
  notes: string[];
}

export interface ProposalServiceDeps {
  provider: Pick<YouTubeProvider, "search" | "videosByIds">;
  discovery: Pick<DiscoveryService, "findSimilarVideos">;
  store: Pick<ProposalStore, "save" | "sweep">;
}

export class ProposalService {
  constructor(private readonly deps: ProposalServiceDeps) {}

  /** `input` is untrusted (it comes from the model), so it is validated here. */
  async propose(input: unknown, signal?: AbortSignal): Promise<ProposeResult> {
    const checked = validate(input);
    if (!checked.ok) throw new PlaylistError("INVALID_INPUT", checked.errors.join(" "));
    const value = checked.value;

    await this.deps.store.sweep().catch(() => undefined);

    const ctx: CallContext = { workflow: { searchAttempts: 0 } };
    if (signal !== undefined) ctx.signal = signal;

    let candidates: Candidate[];
    let sourceVideoId: string | undefined;
    let sourceTitle: string | undefined;
    if (value.topic !== undefined) {
      candidates = await this.topicCandidates(value.topic, value.language, ctx);
    } else {
      sourceVideoId = parseVideoId(value.sourceVideo as string);
      const source = (await this.deps.provider.videosByIds([sourceVideoId], ctx))[0];
      if (source === undefined) {
        throw new PlaylistError(
          "INVALID_INPUT",
          "The source video was not found or is unavailable.",
        );
      }
      sourceTitle = source.title;
      const similar = await this.deps.discovery.findSimilarVideos(
        sourceVideoId,
        SIMILAR_LIMIT,
        ctx,
      );
      candidates = similar.map((video) => toCandidate(video));
    }

    const options: { sourceVideoId?: string; sourceTitle?: string } = {};
    if (sourceVideoId !== undefined) options.sourceVideoId = sourceVideoId;
    if (sourceTitle !== undefined) options.sourceTitle = sourceTitle;
    const result = plan(value, candidates, options);

    const base = {
      title: result.title,
      rules: result.rules,
      videos: result.videos,
      totalSeconds: result.totalSeconds,
      shortfallSeconds: result.shortfallSeconds,
      excluded: result.excluded,
      notes: result.notes,
    };
    if (!result.saveProposal) return base;

    const saved = await this.deps.store.save({
      title: result.title,
      rules: result.rules,
      videos: result.videos,
      totalSeconds: result.totalSeconds,
    });
    return { ...base, proposalId: saved.id, expiresAt: saved.expiresAt };
  }

  /** Search order is kept. An ID that `videos.list` does not return counts as unavailable. */
  private async topicCandidates(
    topic: string,
    language: string | undefined,
    ctx: CallContext,
  ): Promise<Candidate[]> {
    const ids: string[] = [];
    let pageToken: string | undefined;
    for (let page = 0; page < MAX_SEARCH_PAGES; page += 1) {
      const result = await this.deps.provider.search(
        {
          query: topic,
          type: "video",
          // A requested language is passed on as a hint so the candidates are not mostly in
          // another language. The language rule still checks each video (ADR-0005).
          ...(language === undefined ? {} : { relevanceLanguage: language }),
          pageSize: SEARCH_PAGE_SIZE,
          ...(pageToken === undefined ? {} : { pageToken }),
        },
        ctx,
      );
      for (const hit of result.items) {
        if (hit.type === "video" && !ids.includes(hit.id)) ids.push(hit.id);
      }
      pageToken = result.nextToken;
      if (pageToken === undefined) break;
    }

    const found = new Map<string, Video>();
    for (let start = 0; start < ids.length; start += LOOKUP_CHUNK) {
      const chunk = ids.slice(start, start + LOOKUP_CHUNK);
      for (const video of await this.deps.provider.videosByIds(chunk, ctx)) {
        found.set(video.id, video);
      }
    }
    return ids.map((id) => {
      const video = found.get(id);
      return video === undefined ? unavailableCandidate(id) : toCandidate(video);
    });
  }
}

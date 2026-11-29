// Shared playlist types (ADR-0004, ADR-0005). Names are provisional until Lane A fixes the
// server layout and Lane B fixes the provider's video type.

export const MAX_VIDEOS = 15;
export const MAX_TITLE_LENGTH = 100;
export const MAX_TOPIC_LENGTH = 200;
/**
 * Videos shorter than this are never proposed (ADR-0005 point 3). It keeps Shorts and clips
 * out of playlists. A smaller target or maximum video length lowers it, see `effectiveMinSeconds`.
 */
export const MIN_VIDEO_SECONDS = 120;
export const MIN_TARGET_MINUTES = 1;
export const MAX_TARGET_MINUTES = 180;

/** What the user's playlist was built from. Public input only, no account data. */
export type ProposalSource = { kind: "topic"; topic: string } | { kind: "video"; videoId: string };

/** The rules a proposal was built under (SRS §3.5). */
export interface ProposalRules {
  source: ProposalSource;
  targetMinutes: number;
  maxVideoMinutes?: number;
  language?: string;
  maxVideos: typeof MAX_VIDEOS;
}

export interface ProposalVideo {
  videoId: string;
  title: string;
  durationSeconds: number;
}

export interface NewProposal {
  title: string;
  rules: ProposalRules;
  videos: ProposalVideo[];
  totalSeconds: number;
}

export interface Proposal extends NewProposal {
  id: string;
  createdAt: string;
  expiresAt: string;
}

export type Availability = "available" | "unavailable" | "private";
export type LiveState = "none" | "live" | "upcoming";

/**
 * A candidate video with its details already loaded. A missing field means the provider did not
 * return it. This is a local shape until Lane B's provider type exists.
 */
export interface Candidate {
  videoId: string;
  title: string;
  durationSeconds?: number;
  liveState?: LiveState;
  availability?: Availability;
  audioLanguage?: string;
  defaultLanguage?: string;
}

export type EligibleCandidate = Candidate & { durationSeconds: number };

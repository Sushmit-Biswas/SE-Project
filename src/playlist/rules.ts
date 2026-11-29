// Playlist rules and video selection (ADR-0005). Pure functions: no I/O, no clock, no network,
// so every rule can be tested with plain data (ADR-0005 point 8).
import { ISO_639_1_CODES } from "./iso-639-1.js";
import { charLength, sanitizeText } from "./sanitize.js";
import {
  MAX_TARGET_MINUTES,
  MAX_TITLE_LENGTH,
  MAX_TOPIC_LENGTH,
  MAX_VIDEOS,
  MIN_TARGET_MINUTES,
  MIN_VIDEO_SECONDS,
  type Candidate,
  type EligibleCandidate,
  type ProposalRules,
  type ProposalVideo,
} from "./types.js";

/** Longest input accepted for a source video (an ID or a link). Lane B's parser checks the rest. */
const MAX_SOURCE_VIDEO_LENGTH = 2048;

// --- 1. Input checks (ADR-0005 point 1) ---------------------------------------------------

export interface ValidatedInput {
  topic?: string;
  /** The raw ID or link. Lane B's input parser turns it into a video ID. */
  sourceVideo?: string;
  targetMinutes: number;
  maxVideoMinutes?: number;
  language?: string;
}

export type ValidationResult =
  { ok: true; value: ValidatedInput } | { ok: false; errors: string[] };

const ALLOWED_FIELDS = new Set([
  "topic",
  "sourceVideo",
  "targetMinutes",
  "maxVideoMinutes",
  "language",
]);

export function validate(input: unknown): ValidationResult {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    return { ok: false, errors: ["Input must be an object."] };
  }
  const raw = input as Record<string, unknown>;
  const errors: string[] = [];

  for (const key of Object.keys(raw)) {
    if (!ALLOWED_FIELDS.has(key)) errors.push(`Unknown field: ${key}.`);
  }

  const hasTopic = raw["topic"] !== undefined;
  const hasSource = raw["sourceVideo"] !== undefined;
  if (hasTopic === hasSource) errors.push("Provide exactly one of topic or sourceVideo.");

  let topic: string | undefined;
  if (hasTopic) {
    const checked = checkTopic(raw["topic"]);
    if (checked === undefined) {
      errors.push(`topic must be text of 1 to ${MAX_TOPIC_LENGTH} characters.`);
    } else {
      topic = checked;
    }
  }

  let sourceVideo: string | undefined;
  if (hasSource) {
    const checked = checkSourceVideo(raw["sourceVideo"]);
    if (checked === undefined) {
      errors.push("sourceVideo must be a video ID or link.");
    } else {
      sourceVideo = checked;
    }
  }

  const targetMinutes = raw["targetMinutes"];
  if (
    typeof targetMinutes !== "number" ||
    !Number.isInteger(targetMinutes) ||
    targetMinutes < MIN_TARGET_MINUTES ||
    targetMinutes > MAX_TARGET_MINUTES
  ) {
    errors.push(
      `targetMinutes must be a whole number from ${MIN_TARGET_MINUTES} to ${MAX_TARGET_MINUTES}.`,
    );
  }

  const maxVideoMinutes = raw["maxVideoMinutes"];
  if (
    maxVideoMinutes !== undefined &&
    (typeof maxVideoMinutes !== "number" ||
      !Number.isInteger(maxVideoMinutes) ||
      maxVideoMinutes < 1)
  ) {
    errors.push("maxVideoMinutes must be a whole number of at least 1.");
  }

  const language = raw["language"];
  if (
    language !== undefined &&
    (typeof language !== "string" || !/^[a-z]{2}$/.test(language) || !ISO_639_1_CODES.has(language))
  ) {
    errors.push("language must be a lower-case two-letter ISO 639-1 code.");
  }

  if (errors.length > 0) return { ok: false, errors };

  const value: ValidatedInput = { targetMinutes: targetMinutes as number };
  if (topic !== undefined) value.topic = topic;
  if (sourceVideo !== undefined) value.sourceVideo = sourceVideo;
  if (maxVideoMinutes !== undefined) value.maxVideoMinutes = maxVideoMinutes as number;
  if (language !== undefined) value.language = language as string;
  return { ok: true, value };
}

function checkTopic(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const cleaned = sanitizeText(value, Number.MAX_SAFE_INTEGER);
  const length = charLength(cleaned);
  return length >= 1 && length <= MAX_TOPIC_LENGTH ? cleaned : undefined;
}

function checkSourceVideo(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  if (trimmed === "" || trimmed.length > MAX_SOURCE_VIDEO_LENGTH) return undefined;
  if (/[\p{Cc}\p{Cf}\p{Cs}\p{Co}\s]/u.test(trimmed)) return undefined;
  return trimmed;
}

// --- 2. Hard rules (ADR-0005 point 3) -----------------------------------------------------

export type DropReason =
  | "duplicate"
  | "unavailable"
  | "live_or_upcoming"
  | "unknown_duration"
  | "too_short"
  | "too_long"
  | "language_mismatch";

export type ExclusionReason = DropReason | "did_not_fit" | "over_limit";

export type ExclusionCounts = Record<ExclusionReason, number>;

export function emptyCounts(): ExclusionCounts {
  return {
    duplicate: 0,
    unavailable: 0,
    live_or_upcoming: 0,
    unknown_duration: 0,
    too_short: 0,
    too_long: 0,
    language_mismatch: 0,
    did_not_fit: 0,
    over_limit: 0,
  };
}

/**
 * The shortest video a playlist may hold. It is `MIN_VIDEO_SECONDS`, but never more than the
 * user's own target or maximum video length, so the fixed rule cannot contradict the user's.
 */
export function effectiveMinSeconds(
  input: Pick<ValidatedInput, "targetMinutes" | "maxVideoMinutes">,
): number {
  const limits = [MIN_VIDEO_SECONDS, input.targetMinutes * 60];
  if (input.maxVideoMinutes !== undefined) limits.push(input.maxVideoMinutes * 60);
  return Math.min(...limits);
}

export interface FilterRules {
  /** Videos shorter than this many seconds are dropped as `too_short`. No minimum when absent. */
  minVideoSeconds?: number;
  maxVideoMinutes?: number;
  language?: string;
  /** IDs that must not appear, such as the source video. Counted as `duplicate`. */
  excludeVideoIds?: readonly string[];
}

export interface FilterResult {
  eligible: EligibleCandidate[];
  dropped: Record<DropReason, number>;
}

/**
 * Drops every candidate that breaks a hard rule. Each dropped candidate is counted once, under
 * the first reason that applies. A repeated video ID is `duplicate` and is checked first. The
 * rules are never relaxed to fill the playlist (FR-07).
 */
export function filter(candidates: readonly Candidate[], rules: FilterRules = {}): FilterResult {
  const dropped: Record<DropReason, number> = {
    duplicate: 0,
    unavailable: 0,
    live_or_upcoming: 0,
    unknown_duration: 0,
    too_short: 0,
    too_long: 0,
    language_mismatch: 0,
  };
  const eligible: EligibleCandidate[] = [];
  const seen = new Set<string>(rules.excludeVideoIds ?? []);
  const maxSeconds = rules.maxVideoMinutes === undefined ? undefined : rules.maxVideoMinutes * 60;

  for (const candidate of candidates) {
    const reason = dropReason(candidate, seen, rules.minVideoSeconds, maxSeconds, rules.language);
    seen.add(candidate.videoId);
    if (reason !== undefined) {
      dropped[reason] += 1;
    } else {
      eligible.push({ ...candidate, durationSeconds: candidate.durationSeconds as number });
    }
  }
  return { eligible, dropped };
}

function dropReason(
  candidate: Candidate,
  seen: ReadonlySet<string>,
  minSeconds: number | undefined,
  maxSeconds: number | undefined,
  language: string | undefined,
): DropReason | undefined {
  if (seen.has(candidate.videoId)) return "duplicate";
  if (candidate.availability === "unavailable" || candidate.availability === "private") {
    return "unavailable";
  }
  // An unknown live state counts as live, and a zero length is a live stream (ADR-0005).
  if (candidate.liveState !== "none" || candidate.durationSeconds === 0) return "live_or_upcoming";
  const duration = candidate.durationSeconds;
  if (duration === undefined || !Number.isFinite(duration) || duration < 0) {
    return "unknown_duration";
  }
  if (minSeconds !== undefined && duration < minSeconds) return "too_short";
  if (maxSeconds !== undefined && duration > maxSeconds) return "too_long";
  // Only a language the video states and that differs breaks the rule. A video that states none
  // is kept, and the result says so (ADR-0005 point 3).
  if (language !== undefined) {
    const declared = videoLanguage(candidate);
    if (declared !== undefined && declared !== language) return "language_mismatch";
  }
  return undefined;
}

/** Audio language first, then default language, primary subtag only. Unknown is undefined. */
function videoLanguage(candidate: Candidate): string | undefined {
  for (const tag of [candidate.audioLanguage, candidate.defaultLanguage]) {
    const primary = tag?.trim().split(/[-_]/)[0]?.toLowerCase();
    if (primary) return primary;
  }
  return undefined;
}

// --- 3. Selection (ADR-0005 point 4) ------------------------------------------------------

export interface Selection {
  videos: ProposalVideo[];
  totalSeconds: number;
  shortfallSeconds: number;
  didNotFit: number;
  overLimit: number;
}

/**
 * Greedy in candidate order. The target is a ceiling: a video is added only if the running total
 * stays within it. A video that does not fit is skipped, because a later, shorter one may still
 * fit. Stops adding at 15 videos. The result keeps the candidate order.
 */
export function select(
  eligible: readonly EligibleCandidate[],
  rules: { targetMinutes: number },
): Selection {
  const targetSeconds = rules.targetMinutes * 60;
  const videos: ProposalVideo[] = [];
  let total = 0;
  let didNotFit = 0;
  let overLimit = 0;

  for (const candidate of eligible) {
    if (videos.length >= MAX_VIDEOS) {
      overLimit += 1;
    } else if (total + candidate.durationSeconds > targetSeconds) {
      didNotFit += 1;
    } else {
      total += candidate.durationSeconds;
      videos.push({
        videoId: candidate.videoId,
        title: displayTitle(candidate.title),
        durationSeconds: candidate.durationSeconds,
      });
    }
  }

  return {
    videos,
    totalSeconds: total,
    shortfallSeconds: Math.max(0, targetSeconds - total),
    didNotFit,
    overLimit,
  };
}

function displayTitle(title: string): string {
  return sanitizeText(title, MAX_TITLE_LENGTH) || "(untitled)";
}

// --- 4. Title (ADR-0005 point 6) ----------------------------------------------------------

/**
 * Built by the server, never typed by the user: the topic, or the source video's title with a
 * "Like:" prefix, followed by the target in minutes. At most 100 characters in total.
 */
export function buildTitle(
  input: Pick<ValidatedInput, "topic" | "targetMinutes">,
  sourceTitle?: string,
): string {
  const suffix = ` (${input.targetMinutes} min)`;
  const room = MAX_TITLE_LENGTH - suffix.length;
  const base =
    input.topic !== undefined
      ? sanitizeText(input.topic, room)
      : sanitizeText(`Like: ${sourceTitle ?? ""}`, room);
  const name = base === "" || base === "Like:" ? "Playlist" : base;
  return `${name}${suffix}`;
}

// --- 5. Putting it together ---------------------------------------------------------------

export interface PlanOptions {
  /** Required when the input has a `sourceVideo`: the ID Lane B's parser resolved. */
  sourceVideoId?: string;
  sourceTitle?: string;
}

export interface PlaylistPlan {
  title: string;
  rules: ProposalRules;
  videos: ProposalVideo[];
  totalSeconds: number;
  shortfallSeconds: number;
  excluded: ExclusionCounts;
  notes: string[];
  /** False for an empty result: no proposal is saved, so nothing can be confirmed (FR-06). */
  saveProposal: boolean;
}

export function plan(
  input: ValidatedInput,
  candidates: readonly Candidate[],
  options: PlanOptions = {},
): PlaylistPlan {
  const rules = proposalRules(input, options);

  const filterRules: FilterRules = { minVideoSeconds: effectiveMinSeconds(input) };
  if (input.maxVideoMinutes !== undefined) filterRules.maxVideoMinutes = input.maxVideoMinutes;
  if (input.language !== undefined) filterRules.language = input.language;
  if (options.sourceVideoId !== undefined) filterRules.excludeVideoIds = [options.sourceVideoId];

  const { eligible, dropped } = filter(candidates, filterRules);
  const selection = select(eligible, { targetMinutes: input.targetMinutes });

  const notes: string[] = [];
  if (selection.videos.length === 0) {
    notes.push("No matching videos. No proposal was saved.");
  } else if (selection.shortfallSeconds > 0) {
    notes.push(`Shorter than requested by ${formatDuration(selection.shortfallSeconds)}.`);
  }
  const unknownLanguage = countUnknownLanguage(input.language, eligible, selection.videos);
  if (unknownLanguage > 0) {
    notes.push(
      `${unknownLanguage} ${unknownLanguage === 1 ? "video states" : "videos state"} no language, ` +
        `so the language rule could not be checked for ${unknownLanguage === 1 ? "it" : "them"}.`,
    );
  }

  return {
    title: buildTitle(input, options.sourceTitle),
    rules,
    videos: selection.videos,
    totalSeconds: selection.totalSeconds,
    shortfallSeconds: selection.shortfallSeconds,
    excluded: { ...dropped, did_not_fit: selection.didNotFit, over_limit: selection.overLimit },
    notes,
    saveProposal: selection.videos.length > 0,
  };
}

/** How many chosen videos state no language, when the user asked for one. */
function countUnknownLanguage(
  language: string | undefined,
  eligible: readonly EligibleCandidate[],
  chosen: readonly ProposalVideo[],
): number {
  if (language === undefined) return 0;
  const ids = new Set(chosen.map((video) => video.videoId));
  return eligible.filter((c) => ids.has(c.videoId) && videoLanguage(c) === undefined).length;
}

function proposalRules(input: ValidatedInput, options: PlanOptions): ProposalRules {
  let source: ProposalRules["source"];
  if (input.topic !== undefined) {
    source = { kind: "topic", topic: input.topic };
  } else {
    if (options.sourceVideoId === undefined) {
      throw new Error("plan() needs sourceVideoId when the input has a sourceVideo.");
    }
    source = { kind: "video", videoId: options.sourceVideoId };
  }
  const rules: ProposalRules = {
    source,
    targetMinutes: input.targetMinutes,
    maxVideos: MAX_VIDEOS,
  };
  if (input.maxVideoMinutes !== undefined) rules.maxVideoMinutes = input.maxVideoMinutes;
  if (input.language !== undefined) rules.language = input.language;
  return rules;
}

/** "2 min", "1 min 30 s" or "45 s". */
export function formatDuration(totalSeconds: number): string {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  if (minutes === 0) return `${seconds} s`;
  return seconds === 0 ? `${minutes} min` : `${minutes} min ${seconds} s`;
}

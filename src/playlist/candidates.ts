// Turns Lane B's `Video` into the rules' `Candidate` (ADR-0005). Lane B reports one language
// field, so it goes into `defaultLanguage`. An unknown live state stays unknown, and the rules
// treat unknown as live.
import type { Video } from "../lane-b/provider.js";
import type { Candidate, LiveState } from "./types.js";

export function toCandidate(video: Video): Candidate {
  const candidate: Candidate = { videoId: video.id, title: video.title };
  if (video.durationSeconds !== undefined) candidate.durationSeconds = video.durationSeconds;
  const live = liveStateOf(video.liveState);
  if (live !== undefined) candidate.liveState = live;
  if (video.language !== undefined) candidate.defaultLanguage = video.language;
  return candidate;
}

/** A video ID that the provider did not return. YouTube leaves out deleted and private videos. */
export function unavailableCandidate(videoId: string): Candidate {
  return { videoId, title: "", availability: "unavailable" };
}

function liveStateOf(value: string | undefined): LiveState | undefined {
  return value === "none" || value === "live" || value === "upcoming" ? value : undefined;
}

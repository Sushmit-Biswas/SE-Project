// The text shown in the confirmation form (ADR-0004 point 5). The form is flat and cannot hold a
// list, so the exact proposal goes into the message. It is built only from the stored,
// validated proposal. Titles were sanitised when the proposal was built and are shown as text.
import { formatDuration } from "./rules.js";
import type { Proposal, ProposalVideo } from "./types.js";

export function buildConfirmationMessage(
  proposal: Proposal,
  videos: readonly ProposalVideo[],
  dropped: readonly ProposalVideo[],
): string {
  const total = videos.reduce((sum, video) => sum + video.durationSeconds, 0);
  const lines: string[] = [
    "Create this PRIVATE playlist on your YouTube account?",
    "",
    `Proposal: ${proposal.id}`,
    `Title: ${proposal.title}`,
    `Rules: ${describeRules(proposal)}`,
    "",
    ...videos.map(
      (video, index) => `${index + 1}. ${video.title} (${formatDuration(video.durationSeconds)})`,
    ),
    "",
    `Total: ${formatDuration(total)}, ${videos.length} ${videos.length === 1 ? "video" : "videos"}.`,
  ];

  if (dropped.length > 0) {
    lines.push(
      "",
      `Left out because they are no longer available (${dropped.length}):`,
      ...dropped.map((video) => `- ${video.title}`),
    );
  }

  lines.push(
    "",
    "Nothing is created unless you accept and tick the box. The server cannot verify who answers.",
  );
  return lines.join("\n");
}

function describeRules(proposal: Proposal): string {
  const rules = proposal.rules;
  const parts: string[] = [
    rules.source.kind === "topic"
      ? `topic "${rules.source.topic}"`
      : `similar to video ${rules.source.videoId}`,
    `target ${rules.targetMinutes} min`,
  ];
  if (rules.maxVideoMinutes !== undefined)
    parts.push(`each video at most ${rules.maxVideoMinutes} min`);
  if (rules.language !== undefined) {
    parts.push(`language ${rules.language} (videos that state no language may be included)`);
  }
  parts.push(`at most ${rules.maxVideos} videos`);
  return parts.join(", ");
}

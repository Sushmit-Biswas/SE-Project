// Proposal store (ADR-0004 points 2, 3 and 6). One JSON file per proposal in `proposals/`.
//
// - The proposal ID is untrusted input. It must match the UUID pattern before any file access,
//   and file names are only ever built as `<uuid>.json`, `.used`, `.claim` or `.tmp`.
// - Files are written atomically (temp file, then rename) with mode 0600.
// - Single use: `claim` first creates `<uuid>.claim` with exclusive create (`wx`), which succeeds
//   for exactly one caller on every platform. Only then does it rename `<uuid>.json` to
//   `<uuid>.used`. A rename alone is not enough: on Windows it is a replacing move, so two
//   concurrent renames can both succeed (issue #20).
// - Cleanup is best effort, with no background process (see `sweep`).
import { randomUUID } from "node:crypto";
import { chmod, readdir, readFile, rename, stat, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { ensurePrivateDir } from "../config/paths.js";
import { charLength, sanitizeText } from "./sanitize.js";
import {
  MAX_TARGET_MINUTES,
  MAX_TITLE_LENGTH,
  MAX_TOPIC_LENGTH,
  MAX_VIDEOS,
  MIN_TARGET_MINUTES,
  type NewProposal,
  type Proposal,
  type ProposalRules,
  type ProposalSource,
  type ProposalVideo,
} from "./types.js";

const UUID_SOURCE = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
export const PROPOSAL_ID_PATTERN = new RegExp(`^${UUID_SOURCE}$`);
const FILE_NAME_PATTERN = new RegExp(`^(${UUID_SOURCE})\\.(json|used|claim|tmp)$`);
const VIDEO_ID_PATTERN = /^[A-Za-z0-9_-]{11}$/;

export const PROPOSAL_TTL_MS = 30 * 60 * 1000;
export const MAX_OPEN_PROPOSALS = 20;
/** `.used`, `.claim` and `.tmp` files younger than this may belong to another running process. */
export const STALE_FILE_MS = 60 * 1000;

export interface ProposalStoreOptions {
  /** The `proposals/` folder (from `resolveAppPaths`). */
  dir: string;
  /** Milliseconds since the epoch. Injected so tests control expiry. */
  clock?: () => number;
  ttlMs?: number;
  maxOpen?: number;
  newId?: () => string;
}

/** A proposal that this caller won the right to use. It is already marked used on disk. */
export interface ClaimedProposal {
  readonly proposal: Proposal;
}

export function isValidProposalId(id: unknown): id is string {
  return typeof id === "string" && PROPOSAL_ID_PATTERN.test(id);
}

export class ProposalStore {
  private readonly dir: string;
  private readonly clock: () => number;
  private readonly ttlMs: number;
  private readonly maxOpen: number;
  private readonly newId: () => string;

  constructor(options: ProposalStoreOptions) {
    this.dir = options.dir;
    this.clock = options.clock ?? Date.now;
    this.ttlMs = options.ttlMs ?? PROPOSAL_TTL_MS;
    this.maxOpen = options.maxOpen ?? MAX_OPEN_PROPOSALS;
    this.newId = options.newId ?? randomUUID;
  }

  /** Saves a new proposal. Oldest open proposals are deleted to stay within the limit. */
  async save(input: NewProposal): Promise<Proposal> {
    if (
      !hasExactKeys(input as unknown as Record<string, unknown>, [
        "title",
        "rules",
        "videos",
        "totalSeconds",
      ])
    ) {
      throw new Error("Refusing to save an invalid proposal.");
    }
    await ensurePrivateDir(this.dir);

    const now = this.clock();
    const proposal: Proposal = {
      id: this.newId(),
      title: input.title,
      createdAt: new Date(now).toISOString(),
      expiresAt: new Date(now + this.ttlMs).toISOString(),
      rules: input.rules,
      videos: input.videos,
      totalSeconds: input.totalSeconds,
    };
    // The same strict check as on read, so a bad proposal (or an extra field that could carry
    // account data) is refused before it reaches the disk.
    const checked = parseProposal(JSON.stringify(proposal), proposal.id);
    if (checked === undefined) throw new Error("Refusing to save an invalid proposal.");

    await this.enforceOpenLimit();

    const temp = this.file(proposal.id, "tmp");
    await writeFile(temp, `${JSON.stringify(checked, null, 2)}\n`, { flag: "wx", mode: 0o600 });
    try {
      if (process.platform !== "win32") await chmod(temp, 0o600);
      await rename(temp, this.file(proposal.id, "json"));
    } catch (error) {
      await removeQuietly(temp);
      throw error;
    }
    return checked;
  }

  /**
   * Reads an open proposal. Returns undefined when the ID is malformed (the disk is not touched),
   * the file is missing, invalid or expired. Invalid and expired files are deleted.
   */
  async load(id: string): Promise<Proposal | undefined> {
    if (!isValidProposalId(id)) return undefined;
    const file = this.file(id, "json");
    const text = await readIfPresent(file);
    if (text === undefined) return undefined;

    const proposal = parseProposal(text, id);
    if (proposal === undefined || this.isExpired(proposal)) {
      await removeQuietly(file);
      return undefined;
    }
    return proposal;
  }

  /**
   * Claims a proposal for use. Returns undefined for a malformed ID, a missing file, a proposal
   * that is already claimed or was claimed before, and one that expired (including while a form
   * was open). Any other error is thrown, nothing is created, and the proposal stays as it was.
   *
   * The claim is an exclusive-create lock file, because a rename alone can succeed twice on
   * Windows (issue #20). The winner then renames the proposal to `.used`, so it can never be
   * claimed again even after the lock file is gone.
   */
  async claim(id: string): Promise<ClaimedProposal | undefined> {
    if (!isValidProposalId(id)) return undefined;
    const lock = this.file(id, "claim");
    try {
      await writeFile(lock, "", { flag: "wx", mode: 0o600 });
    } catch (error) {
      // Already claimed by someone else, or the proposals folder does not exist yet.
      if (isErrno(error, "EEXIST") || isErrno(error, "ENOENT")) return undefined;
      throw error;
    }

    let claimed: ClaimedProposal | undefined;
    try {
      const used = this.file(id, "used");
      try {
        await rename(this.file(id, "json"), used);
      } catch (error) {
        if (isErrno(error, "ENOENT")) return undefined; // not found, expired or used before
        throw error;
      }
      const text = await readIfPresent(used);
      const proposal = text === undefined ? undefined : parseProposal(text, id);
      if (proposal === undefined || this.isExpired(proposal)) {
        await removeQuietly(used);
        return undefined;
      }
      claimed = { proposal };
      return claimed;
    } finally {
      // Every way out except a successful claim gives the lock back.
      if (claimed === undefined) await bestEffortRemove(lock);
    }
  }

  /** Deletes the used file and the lock once the workflow ends, whether it succeeded or failed. */
  async release(claimed: ClaimedProposal): Promise<void> {
    await removeQuietly(this.file(claimed.proposal.id, "used"));
    await removeQuietly(this.file(claimed.proposal.id, "claim"));
  }

  /**
   * Best-effort cleanup: expired or invalid proposals, and leftover `.used` and `.tmp` files.
   * Called when the server starts and before each propose or create call. Only files with the
   * exact names above are ever touched. A `.used` or `.tmp` file younger than STALE_FILE_MS is
   * kept, because another server process may still be using it.
   */
  async sweep(): Promise<void> {
    await this.scan();
  }

  private async scan(): Promise<Proposal[]> {
    let names: string[];
    try {
      names = await readdir(this.dir);
    } catch (error) {
      if (isErrno(error, "ENOENT")) return [];
      throw error;
    }

    const open: Proposal[] = [];
    for (const name of names) {
      const match = FILE_NAME_PATTERN.exec(name);
      const id = match?.[1];
      const kind = match?.[2];
      if (id === undefined || kind === undefined) continue; // not ours, left alone

      const file = path.join(this.dir, name);
      if (kind === "json") {
        const text = await readIfPresent(file);
        if (text === undefined) continue;
        const proposal = parseProposal(text, id);
        if (proposal === undefined || this.isExpired(proposal)) {
          await bestEffortRemove(file);
        } else {
          open.push(proposal);
        }
      } else if (await isStale(file)) {
        await bestEffortRemove(file);
      }
    }
    return open;
  }

  private async enforceOpenLimit(): Promise<void> {
    const open = await this.scan();
    // Room for the new one: keep at most maxOpen - 1 of the existing proposals.
    const excess = open.length - (this.maxOpen - 1);
    if (excess <= 0) return;
    open.sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
    for (const oldest of open.slice(0, excess)) {
      await bestEffortRemove(this.file(oldest.id, "json"));
    }
  }

  private isExpired(proposal: Proposal): boolean {
    return Date.parse(proposal.expiresAt) <= this.clock();
  }

  /** The only place a proposal file name is built. The ID has been checked by the caller. */
  private file(id: string, kind: "json" | "used" | "claim" | "tmp"): string {
    if (!PROPOSAL_ID_PATTERN.test(id)) throw new Error("Invalid proposal ID.");
    return path.join(this.dir, `${id}.${kind}`);
  }
}

// --- Strict schema check (ADR-0004 point 3) -----------------------------------------------

/**
 * Parses and validates a proposal file. Unknown fields are rejected, so a file can never carry
 * extra data such as account details. Titles must already be sanitised.
 */
export function parseProposal(text: string, expectedId: string): Proposal | undefined {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return undefined;
  }
  if (
    !isRecord(data) ||
    !hasExactKeys(data, [
      "id",
      "title",
      "createdAt",
      "expiresAt",
      "rules",
      "videos",
      "totalSeconds",
    ])
  ) {
    return undefined;
  }

  const { id, title, createdAt, expiresAt, rules, videos, totalSeconds } = data;
  if (id !== expectedId || !isValidProposalId(id)) return undefined;
  if (!isCleanText(title, MAX_TITLE_LENGTH)) return undefined;
  if (typeof createdAt !== "string" || typeof expiresAt !== "string") return undefined;
  const created = Date.parse(createdAt);
  const expires = Date.parse(expiresAt);
  if (!Number.isFinite(created) || !Number.isFinite(expires) || expires <= created)
    return undefined;

  const checkedRules = parseRules(rules);
  if (checkedRules === undefined) return undefined;

  if (!Array.isArray(videos) || videos.length < 1 || videos.length > MAX_VIDEOS) return undefined;
  const checkedVideos: ProposalVideo[] = [];
  for (const video of videos) {
    const checked = parseVideo(video);
    if (checked === undefined) return undefined;
    checkedVideos.push(checked);
  }
  const sum = checkedVideos.reduce((acc, video) => acc + video.durationSeconds, 0);
  if (totalSeconds !== sum) return undefined;

  return {
    id,
    title,
    createdAt,
    expiresAt,
    rules: checkedRules,
    videos: checkedVideos,
    totalSeconds: sum,
  };
}

function parseVideo(value: unknown): ProposalVideo | undefined {
  if (!isRecord(value) || !hasExactKeys(value, ["videoId", "title", "durationSeconds"])) {
    return undefined;
  }
  const { videoId, title, durationSeconds } = value;
  if (typeof videoId !== "string" || !VIDEO_ID_PATTERN.test(videoId)) return undefined;
  if (!isCleanText(title, MAX_TITLE_LENGTH)) return undefined;
  if (!isPositiveInteger(durationSeconds)) return undefined;
  return { videoId, title, durationSeconds };
}

function parseRules(value: unknown): ProposalRules | undefined {
  if (!isRecord(value)) return undefined;
  const optional = ["maxVideoMinutes", "language"].filter((key) => key in value);
  if (!hasExactKeys(value, ["source", "targetMinutes", "maxVideos", ...optional])) return undefined;

  const { source, targetMinutes, maxVideoMinutes, language, maxVideos } = value;
  const checkedSource = parseSource(source);
  if (checkedSource === undefined) return undefined;
  if (
    typeof targetMinutes !== "number" ||
    !Number.isInteger(targetMinutes) ||
    targetMinutes < MIN_TARGET_MINUTES ||
    targetMinutes > MAX_TARGET_MINUTES
  ) {
    return undefined;
  }
  if (maxVideos !== MAX_VIDEOS) return undefined;

  const rules: ProposalRules = { source: checkedSource, targetMinutes, maxVideos: MAX_VIDEOS };
  if ("maxVideoMinutes" in value) {
    if (!isPositiveInteger(maxVideoMinutes)) return undefined;
    rules.maxVideoMinutes = maxVideoMinutes;
  }
  if ("language" in value) {
    if (typeof language !== "string" || !/^[a-z]{2}$/.test(language)) return undefined;
    rules.language = language;
  }
  return rules;
}

function parseSource(value: unknown): ProposalSource | undefined {
  if (!isRecord(value)) return undefined;
  if (value["kind"] === "topic" && hasExactKeys(value, ["kind", "topic"])) {
    const topic = value["topic"];
    return isCleanText(topic, MAX_TOPIC_LENGTH) ? { kind: "topic", topic } : undefined;
  }
  if (value["kind"] === "video" && hasExactKeys(value, ["kind", "videoId"])) {
    const videoId = value["videoId"];
    return typeof videoId === "string" && VIDEO_ID_PATTERN.test(videoId)
      ? { kind: "video", videoId }
      : undefined;
  }
  return undefined;
}

/** Non-empty text that sanitising would leave unchanged: no control or bidi characters. */
function isCleanText(value: unknown, maxLength: number): value is string {
  return (
    typeof value === "string" &&
    charLength(value) >= 1 &&
    charLength(value) <= maxLength &&
    sanitizeText(value, maxLength) === value
  );
}

function isPositiveInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 1;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasExactKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  const actual = Object.keys(value);
  return actual.length === keys.length && keys.every((key) => actual.includes(key));
}

// --- File helpers -------------------------------------------------------------------------

function isErrno(error: unknown, code: string): boolean {
  return typeof error === "object" && error !== null && (error as { code?: unknown }).code === code;
}

/** The file text, or undefined when it does not exist. Other errors are thrown. */
async function readIfPresent(file: string): Promise<string | undefined> {
  try {
    return await readFile(file, "utf8");
  } catch (error) {
    if (isErrno(error, "ENOENT")) return undefined;
    throw error;
  }
}

async function removeQuietly(file: string): Promise<void> {
  try {
    await unlink(file);
  } catch (error) {
    if (!isErrno(error, "ENOENT")) throw error;
  }
}

/** Cleanup must never fail a call, so any error (for example a Windows sharing violation) is ignored. */
async function bestEffortRemove(file: string): Promise<void> {
  try {
    await unlink(file);
  } catch {
    // Left for the next sweep.
  }
}

async function isStale(file: string): Promise<boolean> {
  try {
    const { mtimeMs } = await stat(file);
    return Date.now() - mtimeMs >= STALE_FILE_MS;
  } catch (error) {
    if (isErrno(error, "ENOENT")) return false;
    throw error;
  }
}

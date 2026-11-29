// Shared fakes for the playlist workflow tests. Synthetic data only, no network, no real account.
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { FixtureProvider, type Fixtures } from "../../src/lane-b/fixture.js";
import {
  ProviderFailure,
  type CallContext,
  type Reservation,
  type Video,
} from "../../src/lane-b/provider.js";
import type { Confirmation, Confirmer } from "../../src/playlist/confirmer.js";
import { ProposalStore } from "../../src/playlist/proposal-store.js";
import type { NewProposal } from "../../src/playlist/types.js";

export const START = Date.parse("2026-11-28T10:00:00.000Z");
export const CHANNEL_ID = "UCaaaaaaaaaaaaaaaaaaaaaa";

/** A valid 11-character video ID. */
export function videoId(n: number): string {
  return `vid${String(n).padStart(8, "0")}`;
}

export function makeVideo(n: number, overrides: Partial<Video> = {}): Video {
  return {
    id: videoId(n),
    channelId: CHANNEL_ID,
    title: `Video ${n} about rust`,
    durationSeconds: 600,
    liveState: "none",
    language: "en",
    ...overrides,
  };
}

/** Three-video proposal: 10 + 10 + 10 minutes. */
export function sampleProposal(count = 3): NewProposal {
  const videos = Array.from({ length: count }, (_, i) => ({
    videoId: videoId(i + 1),
    title: `Video ${i + 1} about rust`,
    durationSeconds: 600,
  }));
  return {
    title: "rust (30 min)",
    rules: { source: { kind: "topic", topic: "rust" }, targetMinutes: 30, maxVideos: 15 },
    videos,
    totalSeconds: videos.length * 600,
  };
}

/** The fixture provider plus switches to make single calls fail or videos disappear. */
export class TestProvider extends FixtureProvider {
  readonly calls: string[] = [];
  readonly hidden = new Set<string>();
  readonly lookupContexts: CallContext[] = [];
  readonly insertFailures = new Map<string, ProviderFailure>();
  createFailure: ProviderFailure | undefined;
  channelFailure: ProviderFailure | undefined;
  /** Runs when `playlists.insert` is called, before it does anything. */
  onCreate: (() => Promise<void> | void) | undefined;

  constructor(data: Fixtures) {
    super(data);
  }

  override async videosByIds(ids: readonly string[], ctx: CallContext) {
    this.calls.push("videos.list");
    this.lookupContexts.push(ctx);
    const found = await super.videosByIds(ids, ctx);
    return found.filter((video) => !this.hidden.has(video.id));
  }

  override async myChannel(ctx: CallContext) {
    this.calls.push("channels.list");
    if (this.channelFailure) throw this.channelFailure;
    return super.myChannel(ctx);
  }

  override async createPrivatePlaylist(title: string, ctx: CallContext) {
    this.calls.push("playlists.insert");
    await this.onCreate?.();
    if (this.createFailure) throw this.createFailure;
    return super.createPrivatePlaylist(title, ctx);
  }

  override async insertPlaylistItem(playlistId: string, id: string, ctx: CallContext) {
    this.calls.push(`playlistItems.insert:${id}`);
    const failure = this.insertFailures.get(id);
    if (failure) throw failure;
    return super.insertPlaylistItem(playlistId, id, ctx);
  }

  get writes(): string[] {
    return this.calls.filter((call) => call.includes(".insert"));
  }
}

export function fixtureProvider(count = 3, myChannel = true): TestProvider {
  return new TestProvider({
    videos: Array.from({ length: count }, (_, i) => makeVideo(i + 1)),
    channels: [{ id: CHANNEL_ID, title: "Test channel" }],
    ...(myChannel ? { myChannelId: CHANNEL_ID } : {}),
  });
}

/** Answers with a fixed value. `onConfirm` can move the clock while the "form is open". */
export class FakeConfirmer implements Confirmer {
  readonly messages: string[] = [];
  capable = true;
  answer: Confirmation = "accepted";
  onConfirm: (() => void) | undefined;

  canConfirm(): boolean {
    return this.capable;
  }

  async confirm(message: string): Promise<Confirmation> {
    this.messages.push(message);
    this.onConfirm?.();
    return this.answer;
  }
}

/** Records reservations. `fail` makes `reserve` refuse the way the real tracker does. */
export class FakeQuota {
  readonly reserved: { bucket: string; units: number }[] = [];
  released = 0;
  fail = false;
  private counter = 0;

  async reserve(bucket: string, units: number): Promise<Reservation> {
    if (this.fail) throw new ProviderFailure("quota", "Quota unavailable or budget exceeded");
    this.reserved.push({ bucket, units });
    return { id: `r${++this.counter}` };
  }

  async release(): Promise<void> {
    this.released += 1;
  }
}

export interface Workspace {
  root: string;
  dir: string;
  clock: { now: number };
  store: ProposalStore;
  files(): Promise<string[]>;
  cleanup(): Promise<void>;
}

export async function makeWorkspace(): Promise<Workspace> {
  const root = await mkdtemp(path.join(tmpdir(), "playlist-workflow-"));
  const dir = path.join(root, "proposals");
  const clock = { now: START };
  const store = new ProposalStore({ dir, clock: () => clock.now });
  return {
    root,
    dir,
    clock,
    store,
    files: async () => readdir(dir).catch(() => []),
    cleanup: () => rm(root, { recursive: true, force: true }),
  };
}

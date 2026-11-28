import { mkdir, open, readFile, rename, unlink, chmod, lstat } from "node:fs/promises";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { ProviderFailure, type Reservation, type WorkflowBudget } from "./provider.js";
export type Bucket = "search" | "general";
export type Method =
  | "search.list"
  | "videos.list"
  | "channels.list"
  | "playlistItems.list"
  | "subscriptions.list"
  | "playlists.list"
  | "playlists.insert"
  | "playlistItems.insert";
export function methodCost(method: Method): { bucket: Bucket; units: number } {
  return method === "search.list"
    ? { bucket: "search", units: 1 }
    : { bucket: "general", units: method.endsWith(".insert") ? 50 : 1 };
}
type Counters = Record<Bucket, number>;
interface State {
  day: string;
  used: Counters;
  held: Counters;
}
interface Hold {
  bucket: Bucket;
  remaining: number;
  day: string;
  workflow: WorkflowBudget;
}
function day(now: number): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Los_Angeles",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(now));
}
function fail(): never {
  throw new ProviderFailure("quota", "Quota unavailable or budget exceeded");
}
export class QuotaTracker {
  private queue: Promise<unknown> = Promise.resolve();
  private serial<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.queue.then(fn);
    this.queue = next.catch(() => undefined);
    return next;
  }
  private readonly holds = new Map<Reservation, Hold>();
  private readonly limits: Counters;
  constructor(
    private readonly folder: string,
    limits: Counters = { search: 100, general: 10000 },
    private readonly now = Date.now,
    private readonly verifyWindowsFolder?: (folder: string) => Promise<boolean>,
  ) {
    if (Object.values(limits).some((n) => !Number.isSafeInteger(n) || n < 0)) fail();
    this.limits = { ...limits };
  }
  private async transaction<T>(fn: (s: State) => T): Promise<T> {
    const lock = join(this.folder, "quota.lock");
    const file = join(this.folder, "quota.json");
    let acquired = false;
    try {
      await mkdir(this.folder, { recursive: true, mode: 0o700 });
      const st = await lstat(this.folder);
      if (!st.isDirectory() || st.isSymbolicLink()) fail();
      if (process.platform === "win32") {
        // ADR-0003: the caller supplies the private per-user app folder (or a test temp folder).
        // Windows inherits its ACL; an explicitly supplied verifier can enforce stricter checks.
        if (this.verifyWindowsFolder && !(await this.verifyWindowsFolder(this.folder))) fail();
      } else {
        if (st.uid !== process.getuid?.()) fail();
        await chmod(this.folder, 0o700);
      }
      for (let i = 0; i < 40; i++) {
        try {
          const fd = await open(lock, "wx", 0o600);
          acquired = true;
          await fd.close();
          break;
        } catch (e) {
          if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
          await delay(25);
        }
      }
      if (!acquired) fail();
      const today = day(this.now());
      let s: State;
      try {
        const info = await lstat(file);
        if (!info.isFile() || info.isSymbolicLink()) fail();
        s = JSON.parse(await readFile(file, "utf8")) as State;
        if (!/^\d{4}-\d{2}-\d{2}$/.test(s.day)) fail();
        for (const b of ["search", "general"] as const) {
          if (
            !Number.isSafeInteger(s.used[b]) ||
            !Number.isSafeInteger(s.held[b]) ||
            s.held[b] < 0 ||
            s.used[b] < s.held[b]
          )
            fail();
        }
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
        s = { day: today, used: { search: 0, general: 0 }, held: { search: 0, general: 0 } };
      }
      if (s.day !== today)
        s = { day: today, used: { search: 0, general: 0 }, held: { search: 0, general: 0 } };
      const result = fn(s);
      const tmp = join(this.folder, `quota-${randomUUID()}.tmp`);
      try {
        const fd = await open(tmp, "wx", 0o600);
        try {
          await fd.writeFile(JSON.stringify(s));
          await fd.sync();
        } finally {
          await fd.close();
        }
        await rename(tmp, file);
      } finally {
        await unlink(tmp).catch(() => undefined);
      }
      return result;
    } catch (e) {
      if (e instanceof ProviderFailure) throw e;
      return fail();
    } finally {
      if (acquired) await unlink(lock).catch(() => undefined);
    }
  }
  reserve(bucket: Bucket, units: number, workflow: WorkflowBudget): Promise<Reservation> {
    return this.serial(async () => {
      if (!Number.isSafeInteger(units) || units < 1) fail();
      const handle = { id: randomUUID() };
      let h: Hold | undefined;
      await this.transaction((s) => {
        if (
          s.used[bucket] + units > this.limits[bucket] ||
          (bucket === "search" && workflow.searchAttempts + units > 2)
        )
          fail();
        s.used[bucket] += units;
        s.held[bucket] += units;
        h = { bucket, remaining: units, day: s.day, workflow };
      });
      if (!h) fail();
      this.holds.set(handle, h);
      if (bucket === "search") workflow.searchAttempts += units;
      return handle;
    });
  }
  consume(handle: Reservation, method: Method, workflow?: WorkflowBudget): Promise<void> {
    return this.serial(async () => {
      const h = this.holds.get(handle);
      const c = methodCost(method);
      if (!h || h.bucket !== c.bucket || (workflow && workflow !== h.workflow)) fail();
      await this.transaction((s) => {
        if (h.day !== s.day || h.remaining < c.units || s.held[h.bucket] < c.units) fail();
        s.held[h.bucket] -= c.units;
      });
      h.remaining -= c.units;
    });
  }
  release(handle: Reservation): Promise<void> {
    return this.serial(async () => {
      const h = this.holds.get(handle);
      if (!h) return;
      await this.transaction((s) => {
        if (h.day === s.day) {
          if (s.held[h.bucket] < h.remaining) fail();
          s.used[h.bucket] -= h.remaining;
          s.held[h.bucket] -= h.remaining;
        }
      });
      if (h.bucket === "search") h.workflow.searchAttempts -= h.remaining;
      this.holds.delete(handle);
    });
  }
  async snapshot() {
    return this.transaction((s) => ({
      day: s.day,
      used: { ...s.used },
      held: { ...s.held },
      remaining: {
        search: Math.max(0, this.limits.search - s.used.search),
        general: Math.max(0, this.limits.general - s.used.general),
      },
      resetTimeZone: "America/Los_Angeles",
    }));
  }
}

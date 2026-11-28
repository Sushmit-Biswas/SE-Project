import { invalid } from "./provider.js";
const videoPattern = /^[A-Za-z0-9_-]{11}$/;
const channelPattern = /^UC[A-Za-z0-9_-]{22}$/;
const hosts = new Set(["youtube.com", "www.youtube.com", "m.youtube.com"]);
function input(value: string): string {
  if (typeof value !== "string" || value.length > 2048 || !value.trim())
    invalid("Invalid input length");
  return value.trim();
}
function url(value: string): URL {
  try {
    const u = new URL(value);
    if (
      u.protocol !== "https:" ||
      u.username ||
      u.password ||
      u.port ||
      (!hosts.has(u.hostname) && u.hostname !== "youtu.be")
    )
      invalid("Unsupported YouTube URL");
    if (/%(?![\da-f]{2})/i.test(value)) invalid("Malformed URL encoding");
    return u;
  } catch {
    return invalid("Invalid YouTube URL");
  }
}
export function parseVideoId(value: string): string {
  const s = input(value);
  if (videoPattern.test(s)) return s;
  const u = url(s);
  let id: string | null | undefined;
  if (u.hostname === "youtu.be" && !u.searchParams.has("v"))
    id = /^\/([^/]+)\/?$/.exec(u.pathname)?.[1];
  else if (
    hosts.has(u.hostname) &&
    u.pathname === "/watch" &&
    u.searchParams.getAll("v").length === 1
  )
    id = u.searchParams.get("v");
  else if (hosts.has(u.hostname) && !u.searchParams.has("v"))
    id = /^\/(?:shorts|live|embed)\/([^/]+)\/?$/.exec(u.pathname)?.[1];
  if (!id || !videoPattern.test(id)) invalid("Invalid video ID");
  return id;
}
export function validateVideoId(id: string): void {
  if (!videoPattern.test(id)) invalid("Invalid video ID");
}
export function validateChannelId(id: string): void {
  if (!channelPattern.test(id)) invalid("Invalid channel ID");
}
export type ChannelInput = { id: string } | { handle: string };
function handle(s: string): ChannelInput {
  if (!/^@[^\s\p{C}/\\?#@%]+$/u.test(s) || s.length > 101) invalid("Invalid channel handle");
  return { handle: s };
}
export function parseChannel(value: string): ChannelInput {
  const s = input(value);
  if (channelPattern.test(s)) return { id: s };
  if (s.startsWith("@")) return handle(s);
  const u = url(s);
  if (!hosts.has(u.hostname)) invalid("Unsupported channel URL");
  const id = /^\/channel\/([^/]+)\/?$/.exec(u.pathname)?.[1];
  if (id) {
    validateChannelId(id);
    return { id };
  }
  try {
    return handle(decodeURIComponent(u.pathname.replace(/^\//, "").replace(/\/$/, "")));
  } catch {
    return invalid("Invalid channel URL");
  }
}
export function parseDuration(value: string): number {
  const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?)?$/.exec(value);
  if (!m || !m.slice(1).some((x) => x !== undefined) || value.endsWith("T"))
    invalid("Invalid ISO duration");
  const n =
    Number(m[1] ?? 0) * 86400 +
    Number(m[2] ?? 0) * 3600 +
    Number(m[3] ?? 0) * 60 +
    Number(m[4] ?? 0);
  if (!Number.isFinite(n) || n > Number.MAX_SAFE_INTEGER) invalid("Duration out of range");
  return n;
}
export function readableDuration(seconds: number): string {
  const n = Math.floor(seconds);
  const m = Math.floor(n / 60);
  return m >= 60
    ? `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}:${String(n % 60).padStart(2, "0")}`
    : `${m}:${String(n % 60).padStart(2, "0")}`;
}
export function resultLimit(n: number, max: number): number {
  if (!Number.isInteger(n) || n < 1 || n > max) invalid(`Limit must be 1–${max}`);
  return n;
}

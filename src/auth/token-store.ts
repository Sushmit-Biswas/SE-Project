// Token file (ADR-0002 point 4): one JSON file in the app folder, outside the project.
// Holds the refresh token, granted scopes and sign-in time. Mode 0600 (folder 0700), written
// atomically. Access tokens stay in memory. No account data is ever stored here (NFR-02).
import { randomBytes } from "node:crypto";
import { chmod, readFile, rename, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { ensurePrivateDir } from "../config/paths.js";
import type { StoredToken } from "./types.js";

export interface TokenStoreOptions {
  /** `token.json` from `resolveAppPaths`. */
  file: string;
  /** Milliseconds since the epoch. Injected for tests. */
  clock?: () => number;
}

export class TokenStore {
  private readonly file: string;
  private readonly clock: () => number;

  constructor(options: TokenStoreOptions) {
    this.file = options.file;
    this.clock = options.clock ?? Date.now;
  }

  /** The stored token, or undefined when missing or not valid. Errors never quote the file. */
  async load(): Promise<StoredToken | undefined> {
    let text: string;
    try {
      text = await readFile(this.file, "utf8");
    } catch (error) {
      if (isErrno(error, "ENOENT")) return undefined;
      throw new Error("Cannot read the stored sign-in.", { cause: error });
    }
    return parseStoredToken(text);
  }

  async save(
    token: Pick<StoredToken, "refreshToken" | "scopes">,
    signedInAt?: string,
  ): Promise<StoredToken> {
    const stored: StoredToken = {
      refreshToken: token.refreshToken,
      scopes: [...token.scopes],
      signedInAt: signedInAt ?? new Date(this.clock()).toISOString(),
    };
    if (parseStoredToken(JSON.stringify(stored)) === undefined) {
      throw new Error("Refusing to store an invalid sign-in.");
    }

    await ensurePrivateDir(path.dirname(this.file));
    const temp = `${this.file}.${randomBytes(6).toString("hex")}.tmp`;
    await writeFile(temp, `${JSON.stringify(stored)}\n`, { flag: "wx", mode: 0o600 });
    try {
      if (process.platform !== "win32") await chmod(temp, 0o600);
      await rename(temp, this.file);
    } catch (error) {
      await unlink(temp).catch(() => undefined);
      throw error;
    }
    return stored;
  }

  async delete(): Promise<void> {
    try {
      await unlink(this.file);
    } catch (error) {
      if (!isErrno(error, "ENOENT")) throw error;
    }
  }
}

/** Strict: unknown fields make the file invalid, so it can never carry extra data. */
export function parseStoredToken(text: string): StoredToken | undefined {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return undefined;
  }
  if (typeof data !== "object" || data === null || Array.isArray(data)) return undefined;
  const record = data as Record<string, unknown>;
  const keys = Object.keys(record);
  if (
    keys.length !== 3 ||
    !["refreshToken", "scopes", "signedInAt"].every((k) => keys.includes(k))
  ) {
    return undefined;
  }

  const { refreshToken, scopes, signedInAt } = record;
  if (typeof refreshToken !== "string" || refreshToken.trim() === "") return undefined;
  if (
    !Array.isArray(scopes) ||
    scopes.length < 1 ||
    scopes.length > 10 ||
    !scopes.every((s) => typeof s === "string" && s !== "" && !/\s/.test(s))
  ) {
    return undefined;
  }
  if (typeof signedInAt !== "string" || !Number.isFinite(Date.parse(signedInAt))) return undefined;
  return { refreshToken, scopes: scopes as string[], signedInAt };
}

function isErrno(error: unknown, code: string): boolean {
  return typeof error === "object" && error !== null && (error as { code?: unknown }).code === code;
}

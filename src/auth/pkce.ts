// PKCE and `state` helpers (ADR-0002 point 3, RFC 7636). Method S256 only.
import { createHash, randomBytes } from "node:crypto";

function base64url(bytes: Buffer): string {
  return bytes.toString("base64url");
}

/** 32 random bytes give a 43-character verifier from [A-Za-z0-9-_], within the 43 to 128 limit. */
export function createCodeVerifier(): string {
  return base64url(randomBytes(32));
}

export function codeChallengeFor(verifier: string): string {
  return base64url(createHash("sha256").update(verifier, "ascii").digest());
}

/** A fresh random `state` for each sign-in attempt. */
export function createState(): string {
  return base64url(randomBytes(24));
}

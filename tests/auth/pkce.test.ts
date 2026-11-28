import { describe, expect, it } from "vitest";
import { codeChallengeFor, createCodeVerifier, createState } from "../../src/auth/pkce.js";

describe("PKCE (ADR-0002 point 3)", () => {
  it("matches the RFC 7636 appendix B example for S256", () => {
    expect(codeChallengeFor("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk")).toBe(
      "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
    );
  });

  it("makes a verifier of 43 to 128 allowed characters, different every time", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 50; i += 1) {
      const verifier = createCodeVerifier();
      expect(verifier).toMatch(/^[A-Za-z0-9\-._~]{43,128}$/);
      seen.add(verifier);
    }
    expect(seen.size).toBe(50);
  });

  it("makes a random state of at least 128 bits, different every time", () => {
    const first = createState();
    expect(first).toMatch(/^[A-Za-z0-9_-]{22,}$/);
    expect(createState()).not.toBe(first);
  });
});

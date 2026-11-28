// Sanitising of untrusted text (ADR-0004 point 3, NFR-03). Video titles, topics and playlist
// titles are data. They are only ever displayed, never read as instructions.

/**
 * Normalises whitespace, removes all Unicode "other" characters (Cc, Cf, Cs, Co: control
 * characters, bidirectional overrides, zero-width characters) and caps the length in
 * characters (code points, so a surrogate pair is never cut in half).
 */
export function sanitizeText(text: string, maxLength: number): string {
  const spaced = text.replace(/\s+/gu, " ");
  const cleaned = spaced.replace(/[\p{Cc}\p{Cf}\p{Cs}\p{Co}]/gu, "");
  const collapsed = cleaned.replace(/ {2,}/g, " ").trim();
  const chars = Array.from(collapsed);
  return chars.length <= maxLength ? collapsed : chars.slice(0, maxLength).join("").trimEnd();
}

export function charLength(text: string): number {
  return Array.from(text).length;
}

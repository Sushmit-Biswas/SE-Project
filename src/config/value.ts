// Shared rule from ADR-0003 point 4: a setting counts as missing when it is empty, only
// whitespace, or still looks like an unexpanded `${...}` reference (some MCP clients pass the
// literal text through when a variable is unset).

/** Returns the trimmed value, or undefined when it must be treated as missing. */
export function usableValue(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  if (trimmed === "") return undefined;
  if (/\$\{[^}]*\}/.test(trimmed)) return undefined;
  return trimmed;
}

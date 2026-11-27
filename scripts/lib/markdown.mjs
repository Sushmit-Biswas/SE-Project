// Shared helpers for the repository validators (skills, brain notes, ADRs).
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parse as parseYaml } from "yaml";

export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
export const BRAIN_DIR = path.join(REPO_ROOT, "brain");

/** Recursively list files under `dir`, skipping directory names in `skip`. */
export function walk(dir, skip = new Set()) {
  const out = [];
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) {
      if (!skip.has(entry)) out.push(...walk(full, skip));
    } else {
      out.push(full);
    }
  }
  return out;
}

/** Split a Markdown file into YAML frontmatter (object or null) and body. */
export function readFrontmatter(file) {
  const text = readFileSync(file, "utf8");
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(text);
  if (!match) return { data: null, body: text, error: "missing YAML frontmatter" };
  try {
    const data = parseYaml(match[1]) ?? {};
    if (typeof data !== "object" || Array.isArray(data)) {
      return { data: null, body: text, error: "frontmatter is not a YAML mapping" };
    }
    return { data, body: text.slice(match[0].length), error: null };
  } catch (err) {
    return { data: null, body: text, error: `invalid YAML frontmatter: ${err.message}` };
  }
}

/** Remove fenced code blocks and inline code so example links inside them are ignored. */
export function stripCode(markdown) {
  return markdown.replace(/^(```|~~~)[\s\S]*?^\1/gm, "").replace(/`[^`\n]*`/g, "");
}

/** Return the targets of [[wikilinks]] (alias and heading removed). */
export function wikilinks(markdown) {
  const out = [];
  for (const m of stripCode(markdown).matchAll(/!?\[\[([^\]]+)\]\]/g)) {
    const target = m[1].split("|")[0].split("#")[0].trim();
    out.push({ raw: m[0], target });
  }
  return out;
}

/** Return local (non-URL, non-anchor) targets of [text](target) Markdown links. */
export function localMarkdownLinks(markdown) {
  const out = [];
  for (const m of stripCode(markdown).matchAll(/!?\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
    const target = m[1];
    if (/^[a-z][a-z0-9+.-]*:/i.test(target) || target.startsWith("#")) continue;
    out.push({ raw: m[0], target: decodeURI(target.split("#")[0]) });
  }
  return out;
}

/**
 * Build an Obsidian-style resolver for the brain vault.
 * Links resolve by vault-relative path, or by unique file name (".md" implied).
 */
export function brainResolver() {
  const files = walk(BRAIN_DIR, new Set([".obsidian", ".trash"]));
  const byName = new Map();
  for (const f of files) {
    const rel = path.relative(BRAIN_DIR, f);
    const names = [path.basename(rel)];
    if (rel.endsWith(".md")) names.push(path.basename(rel, ".md"));
    for (const n of names) byName.set(n, [...(byName.get(n) ?? []), rel]);
  }
  return (target) => {
    if (target === "") return { ok: true }; // same-note heading link
    if (target.includes("/")) {
      const candidates = [target, `${target}.md`];
      const hit = candidates.find((c) => existsSync(path.join(BRAIN_DIR, c)));
      return hit ? { ok: true, path: hit } : { ok: false, reason: "no such note" };
    }
    const hits = byName.get(target) ?? [];
    if (hits.length === 1) return { ok: true, path: hits[0] };
    if (hits.length === 0) return { ok: false, reason: "no such note" };
    return { ok: false, reason: `ambiguous, matches: ${hits.join(", ")}` };
  };
}

/** True if `markdown` (located in `fromFile`) links to at least one existing note under brain/. */
export function citesBrainNote(markdown, fromFile) {
  const resolve = brainResolver();
  for (const { target } of localMarkdownLinks(markdown)) {
    const abs = path.resolve(path.dirname(fromFile), target);
    if (abs.startsWith(BRAIN_DIR + path.sep) && abs.endsWith(".md") && existsSync(abs)) return true;
  }
  return wikilinks(markdown).some(({ target }) => target !== "" && resolve(target).ok);
}

/** Collects errors and exits non-zero at the end if there were any. */
export function reporter(label) {
  const errors = [];
  return {
    error(file, message) {
      errors.push(`${path.relative(REPO_ROOT, file)}: ${message}`);
    },
    finish(checkedCount) {
      if (errors.length) {
        console.error(`✖ ${label}: ${errors.length} problem(s)\n`);
        for (const e of errors) console.error(`  - ${e}`);
        process.exit(1);
      }
      console.log(`✔ ${label}: ${checkedCount} file(s) OK`);
    },
  };
}

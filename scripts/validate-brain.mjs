#!/usr/bin/env node
// Validates the Second Brain vault and ADRs:
//  - every note has the required frontmatter schema
//  - every [[wikilink]] and relative Markdown link resolves (no broken links)
//  - every ADR in docs/adr/ cites at least one brain note (SB-3)
import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import {
  BRAIN_DIR,
  REPO_ROOT,
  brainResolver,
  citesBrainNote,
  localMarkdownLinks,
  readFrontmatter,
  reporter,
  walk,
  wikilinks,
} from "./lib/markdown.mjs";

const NOTE_TYPES = new Set([
  "index",
  "log",
  "project",
  "area",
  "resource",
  "research",
  "ai-session",
  "review",
]);
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const ADR_DIR = path.join(REPO_ROOT, "docs", "adr");

const report = reporter("validate-brain");
const resolve = brainResolver();
let checked = 0;

function checkLinks(file, body) {
  for (const { raw, target } of wikilinks(body)) {
    const res = resolve(target);
    if (!res.ok) report.error(file, `broken wikilink ${raw} (${res.reason})`);
  }
  for (const { raw, target } of localMarkdownLinks(body)) {
    const abs = path.resolve(path.dirname(file), target);
    if (!existsSync(abs)) report.error(file, `broken link ${raw}`);
  }
}

// 1. Brain notes (templates are skipped: they contain placeholders by design)
const notes = walk(BRAIN_DIR, new Set([".obsidian", ".trash", "_templates"])).filter((f) =>
  f.endsWith(".md"),
);

for (const file of notes) {
  checked++;
  const { data, body, error } = readFrontmatter(file);
  if (error) {
    report.error(file, error);
    checkLinks(file, body);
    continue;
  }

  for (const field of ["title", "author"]) {
    if (typeof data[field] !== "string" || data[field].trim() === "") {
      report.error(file, `frontmatter "${field}" is required`);
    }
  }
  if (!NOTE_TYPES.has(data.type)) {
    report.error(file, `frontmatter "type" must be one of: ${[...NOTE_TYPES].join(", ")}`);
  }
  const created =
    data.created instanceof Date ? data.created.toISOString().slice(0, 10) : data.created;
  if (typeof created !== "string" || !DATE_RE.test(created)) {
    report.error(file, `frontmatter "created" must be a YYYY-MM-DD date`);
  }
  if (!Array.isArray(data.tags)) report.error(file, `frontmatter "tags" must be a list`);

  const rel = path.relative(BRAIN_DIR, file);
  if (rel === "index.md" && data.type !== "index")
    report.error(file, `index.md must have type "index"`);
  if (rel === "log.md" && data.type !== "log") report.error(file, `log.md must have type "log"`);

  checkLinks(file, body);
}

for (const required of ["index.md", "log.md"]) {
  if (!existsSync(path.join(BRAIN_DIR, required))) {
    report.error(path.join(BRAIN_DIR, required), "required vault file is missing");
  }
}

// 2. ADRs must cite at least one brain note and have no broken links
if (existsSync(ADR_DIR)) {
  for (const name of readdirSync(ADR_DIR)) {
    if (!name.endsWith(".md") || name.startsWith("0000-")) continue;
    const file = path.join(ADR_DIR, name);
    checked++;
    const { body } = readFrontmatter(file);
    checkLinks(file, body);
    if (!citesBrainNote(body, file)) {
      report.error(file, "ADR must cite at least one existing brain note (SB-3)");
    }
  }
}

report.finish(checked);

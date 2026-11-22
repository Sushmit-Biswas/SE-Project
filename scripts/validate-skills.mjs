#!/usr/bin/env node
// Validates every skills/<name>/SKILL.md against the Agent Skills format (agentskills.io)
// and the course rule SB-3 (every skill cites at least one distilled brain note).
import { existsSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { REPO_ROOT, citesBrainNote, readFrontmatter, reporter } from "./lib/markdown.mjs";

const SKILLS_DIR = path.join(REPO_ROOT, "skills");
const NAME_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const ALLOWED_FIELDS = new Set([
  "name",
  "description",
  "license",
  "compatibility",
  "metadata",
  "allowed-tools",
]);

const report = reporter("validate-skills");
let checked = 0;

const dirs = existsSync(SKILLS_DIR)
  ? readdirSync(SKILLS_DIR).filter((d) => statSync(path.join(SKILLS_DIR, d)).isDirectory())
  : [];

for (const dir of dirs) {
  const file = path.join(SKILLS_DIR, dir, "SKILL.md");
  if (!existsSync(file)) {
    report.error(path.join(SKILLS_DIR, dir), "skill directory has no SKILL.md");
    continue;
  }
  checked++;
  const { data, body, error } = readFrontmatter(file);
  if (error) {
    report.error(file, error);
    continue;
  }

  for (const key of Object.keys(data)) {
    if (!ALLOWED_FIELDS.has(key)) report.error(file, `unknown frontmatter field "${key}"`);
  }

  const { name, description, compatibility, metadata } = data;
  if (typeof name !== "string" || name.length === 0) {
    report.error(file, `"name" is required`);
  } else {
    if (name.length > 64) report.error(file, `"name" must be at most 64 characters`);
    if (!NAME_RE.test(name)) {
      report.error(file, `"name" must be lowercase letters, digits and single hyphens`);
    }
    if (name !== dir) report.error(file, `"name" (${name}) must match its directory (${dir})`);
  }

  if (typeof description !== "string" || description.trim().length === 0) {
    report.error(file, `"description" is required`);
  } else if (description.length > 1024) {
    report.error(file, `"description" must be at most 1024 characters`);
  }

  if (
    compatibility !== undefined &&
    (typeof compatibility !== "string" || compatibility.length > 500)
  ) {
    report.error(file, `"compatibility" must be a string of at most 500 characters`);
  }
  if (metadata !== undefined && (typeof metadata !== "object" || Array.isArray(metadata))) {
    report.error(file, `"metadata" must be a mapping`);
  }

  if (body.trim().length === 0) report.error(file, "SKILL.md has no instructions body");
  if (!citesBrainNote(body, file)) {
    report.error(file, "must cite at least one existing brain note (SB-3)");
  }
}

report.finish(checked);

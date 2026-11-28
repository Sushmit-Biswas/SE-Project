import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  BRAIN_DIR,
  citesBrainNote,
  localMarkdownLinks,
  readFrontmatter,
  stripCode,
  walk,
  wikilinks,
} from "../../scripts/lib/markdown.mjs";

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = mkdtempSync(path.join(os.tmpdir(), "yt-mcp-md-test-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

describe("scripts/lib/markdown.mjs", () => {
  it("parses valid YAML frontmatter across LF and CRLF line endings", () => {
    const dir = makeTempDir();
    const lfFile = path.join(dir, "lf.md");
    const crlfFile = path.join(dir, "crlf.md");

    writeFileSync(lfFile, "---\ntitle: LF Note\ntags: [a, b]\n---\n\nBody text\n", "utf8");
    writeFileSync(
      crlfFile,
      "---\r\ntitle: CRLF Note\r\ntags: [c]\r\n---\r\n\r\nCRLF body\r\n",
      "utf8",
    );

    expect(readFrontmatter(lfFile)).toEqual({
      data: { title: "LF Note", tags: ["a", "b"] },
      body: "\nBody text\n",
      error: null,
    });
    expect(readFrontmatter(crlfFile)).toEqual({
      data: { title: "CRLF Note", tags: ["c"] },
      body: "\r\nCRLF body\r\n",
      error: null,
    });
  });

  it("reports missing, non-mapping, and invalid YAML frontmatter", () => {
    const dir = makeTempDir();
    const missing = path.join(dir, "missing.md");
    const listYaml = path.join(dir, "list.md");
    const broken = path.join(dir, "broken.md");

    writeFileSync(missing, "# No frontmatter\n", "utf8");
    writeFileSync(listYaml, "---\n- one\n- two\n---\nbody\n", "utf8");
    writeFileSync(broken, "---\ntitle: [unclosed\n---\nbody\n", "utf8");

    expect(readFrontmatter(missing).error).toBe("missing YAML frontmatter");
    expect(readFrontmatter(listYaml).error).toBe("frontmatter is not a YAML mapping");
    expect(readFrontmatter(broken).error).toMatch(/^invalid YAML frontmatter:/);
  });

  it("strips fenced and inline code before extracting wikilinks", () => {
    const md = [
      "See [[second-brain-method|alias]] and ![[stage-1-requirements#Goal]].",
      "Ignore `[[inline-ignored]]`.",
      "```md",
      "[[fenced-ignored]]",
      "```",
    ].join("\n");

    expect(stripCode(md)).not.toContain("inline-ignored");
    expect(stripCode(md)).not.toContain("fenced-ignored");
    expect(wikilinks(md)).toEqual([
      { raw: "[[second-brain-method|alias]]", target: "second-brain-method" },
      { raw: "![[stage-1-requirements#Goal]]", target: "stage-1-requirements" },
    ]);
  });

  it("extracts decoded local Markdown links while ignoring URLs and fragments", () => {
    const md = [
      "External [Google](https://developers.google.com/youtube) and [Mail](mailto:a@example.com).",
      "Same page [Top](#top).",
      'Local [Spec](docs/My%20Spec.md#sec "Spec") and [Note](./note.md).',
      "Inline `[ignored](./nope.md)`.",
    ].join("\n");

    expect(localMarkdownLinks(md)).toEqual([
      { raw: '[Spec](docs/My%20Spec.md#sec "Spec")', target: "docs/My Spec.md" },
      { raw: "[Note](./note.md)", target: "./note.md" },
    ]);
  });

  it("walks directories recursively while skipping excluded names", () => {
    const dir = makeTempDir();
    mkdirSync(path.join(dir, "keep", "nested"), { recursive: true });
    mkdirSync(path.join(dir, "_templates"), { recursive: true });
    writeFileSync(path.join(dir, "root.md"), "a", "utf8");
    writeFileSync(path.join(dir, "keep", "nested", "deep.md"), "b", "utf8");
    writeFileSync(path.join(dir, "_templates", "skip.md"), "c", "utf8");

    const found = walk(dir, new Set(["_templates"])).map((p) => path.relative(dir, p));
    expect(found.sort()).toEqual([path.join("keep", "nested", "deep.md"), "root.md"]);
    expect(walk(path.join(dir, "does-not-exist"))).toEqual([]);
  });

  it("verifies SB-3 brain-note citations for real vault notes and rejects missing ones", () => {
    const fakeSkill = path.join(BRAIN_DIR, "..", "skills", "example", "SKILL.md");

    expect(citesBrainNote("See [[second-brain-method]].", fakeSkill)).toBe(true);
    expect(
      citesBrainNote("See [Method](../../brain/resources/second-brain-method.md).", fakeSkill),
    ).toBe(true);
    expect(
      citesBrainNote("See [[nonexistent-note-xyz]] and [Doc](../../README.md).", fakeSkill),
    ).toBe(false);
  });
});

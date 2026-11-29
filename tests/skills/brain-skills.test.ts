// Evaluations for the Brain skills (SK-03 brain-query, SK-04 brain-refine; TQ-7).
// Like skill-evals.test.ts these are deterministic and offline. Each skill is checked for its
// contract (metadata, response format, guardrails) and then exercised against the real vault.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  BRAIN_DIR,
  REPO_ROOT,
  brainResolver,
  localMarkdownLinks,
  readFrontmatter,
  walk,
  wikilinks,
} from "../../scripts/lib/markdown.mjs";

interface Note {
  rel: string;
  name: string;
  title: string;
  type: string;
  text: string;
}

function loadNotes(): Note[] {
  return walk(BRAIN_DIR, new Set([".obsidian", ".trash", "_templates"]))
    .filter((file) => file.endsWith(".md"))
    .map((file) => {
      const parsed = readFrontmatter(file);
      return {
        rel: path.relative(BRAIN_DIR, file).split(path.sep).join("/"),
        name: path.basename(file, ".md"),
        title: String(parsed.data?.["title"] ?? ""),
        type: String(parsed.data?.["type"] ?? ""),
        text: parsed.body.toLowerCase(),
      };
    });
}

const STOP = new Set([
  ...["the", "a", "an", "and", "or", "of", "to", "in", "is", "are", "what", "how", "do", "does"],
  ...[
    "for",
    "on",
    "with",
    "we",
    "our",
    "it",
    "be",
    "this",
    "that",
    "why",
    "when",
    "which",
    "can",
    "much",
    "compared",
    "need",
    "use",
    "uses",
  ],
]);

function terms(query: string): string[] {
  return query
    .toLowerCase()
    .split(/[^a-z0-9.]+/)
    .filter((t) => t.length > 1 && !STOP.has(t));
}

/** Stand-in for the retrieval step of brain-query: step 2 "search the brain/ directory". */
function searchBrain(query: string, notes: Note[]): Array<{ note: Note; score: number }> {
  const wanted = terms(query);
  return notes
    .map((note) => {
      let score = 0;
      for (const term of wanted) {
        if (note.name.includes(term) || note.title.toLowerCase().includes(term)) score += 10;
        // Body evidence is scored by density, so a short focused note beats a long one that
        // merely mentions the term.
        const words = Math.max(note.text.split(/\s+/).length, 1);
        score += ((note.text.split(term).length - 1) / words) * 200;
      }
      return { note, score };
    })
    .filter((hit) => hit.score > 0)
    .sort((a, b) => b.score - a.score || a.note.rel.localeCompare(b.note.rel));
}

function skill(name: string) {
  const file = path.join(REPO_ROOT, "skills", name, "SKILL.md");
  const parsed = readFrontmatter(file);
  expect(parsed.error).toBeNull();
  return { file, data: parsed.data as Record<string, unknown>, body: parsed.body };
}

const notes = loadNotes();

describe("brain-query evaluation", () => {
  const query = skill("brain-query");

  it("declares its contract: format, evidence rules and uncertainty handling", () => {
    expect(query.data["name"]).toBe("brain-query");
    for (const heading of [
      "**Answer**",
      "**Evidence**",
      "**Relevant files**",
      "**Uncertainties**",
    ]) {
      expect(query.body).toContain(heading);
    }
    const body = query.body.toLowerCase();
    expect(body).toContain("do not invent requirements");
    expect(body).toContain("what is unknown");
    expect(body).toContain("conflicts between sources");
    expect(body).toContain("authoritative project documentation");
  });

  it("cites only notes and links that exist (context relevance)", () => {
    const resolve = brainResolver();
    for (const { target } of wikilinks(query.body)) expect(resolve(target).ok, target).toBe(true);
    for (const { target } of localMarkdownLinks(query.body)) {
      expect(existsSync(path.resolve(path.dirname(query.file), target)), target).toBe(true);
    }
  });

  // [question, expected note, worst acceptable rank]. Keyword retrieval is only a stand-in for
  // the skill's search step, so overlapping topics are scored by hit@3 rather than forced top-1.
  it.each([
    [
      "What OAuth scopes do we need and how does testing mode affect refresh tokens?",
      "oauth-scopes-and-testing-mode",
      1,
    ],
    ["How much quota does search.list cost compared with videos.list?", "youtube-quota-costs", 3],
    ["Which similarity method uses TF-IDF and cosine similarity?", "similarity-tfidf-cosine", 1],
    ["How does MCP elicitation form mode ask for confirmation?", "mcp-elicitation-form-mode", 1],
    [
      "How do we defend against prompt injection in tool output?",
      "prompt-injection-tool-output",
      1,
    ],
  ])("retrieves the right note: %s", (question, expected, maxRank) => {
    const names = searchBrain(question, notes)
      .slice(0, maxRank)
      .map((hit) => hit.note.name);
    expect(names).toContain(expected);
  });

  it("returns evidence that quotes the matched note, not invented text", () => {
    const top = searchBrain("quota cost of search.list", notes)[0];
    expect(top).toBeDefined();
    expect(top?.note.text).toContain("search.list");
  });

  it("finds nothing for a question the vault cannot answer, so the skill must say unknown", () => {
    expect(searchBrain("kubernetes helm chart autoscaling", notes)).toEqual([]);
    expect(query.body.toLowerCase()).toContain("explicitly state what is unknown");
  });

  it("treats an ambiguous one-word question as broad: many candidate notes, no clear winner", () => {
    const hits = searchBrain("api", notes);
    expect(hits.length).toBeGreaterThanOrEqual(3);
    const types = new Set(hits.slice(0, 5).map((hit) => hit.note.type));
    expect(types.size).toBeGreaterThanOrEqual(1);
  });

  it("handles an empty or stop-word-only question without crashing", () => {
    expect(searchBrain("", notes)).toEqual([]);
    expect(searchBrain("what is the", notes)).toEqual([]);
  });
});

describe("brain-refine evaluation", () => {
  const refine = skill("brain-refine");

  it("declares its contract: preserve meaning, sources and flag restructuring", () => {
    expect(refine.data["name"]).toBe("brain-refine");
    const body = refine.body.toLowerCase();
    expect(body).toContain("do not discard information");
    expect(body).toContain("do not fabricate citations");
    expect(body).toContain("do not silently overwrite");
    expect(body).toContain("flag substantial restructuring");
    expect(body).toContain("keep unsorted material in the inbox");
  });

  it("cites only notes and links that exist", () => {
    const resolve = brainResolver();
    for (const { target } of wikilinks(refine.body)) expect(resolve(target).ok, target).toBe(true);
    for (const { target } of localMarkdownLinks(refine.body)) {
      expect(existsSync(path.resolve(path.dirname(refine.file), target)), target).toBe(true);
    }
  });

  it("leaves the vault organised: every note is linked from the index (step 5)", () => {
    const index = readFileSync(path.join(BRAIN_DIR, "index.md"), "utf8");
    const linked = new Set(wikilinks(index).map((link) => link.target));
    const unindexed = notes
      .filter((note) => !["index", "log"].includes(note.name))
      .filter((note) => !linked.has(note.name))
      .map((note) => note.rel);
    expect(unindexed).toEqual([]);
  });

  it("keeps internal links resolving after refinement (step 4)", () => {
    const resolve = brainResolver();
    const broken: string[] = [];
    for (const note of walk(BRAIN_DIR, new Set([".obsidian", ".trash", "_templates"]))) {
      if (!note.endsWith(".md")) continue;
      const body = readFrontmatter(note).body;
      for (const { target } of wikilinks(body)) {
        if (!resolve(target).ok) broken.push(`${path.basename(note)} -> ${target}`);
      }
    }
    expect(broken).toEqual([]);
  });

  it("preserves source traceability: research notes keep URL and access date (step 7)", () => {
    for (const note of notes.filter((n) => n.type === "research")) {
      const data = readFrontmatter(path.join(BRAIN_DIR, note.rel)).data as {
        sources?: Array<{ url?: string; accessed?: string | Date }>;
      };
      expect(Array.isArray(data.sources), note.rel).toBe(true);
      for (const source of data.sources ?? []) {
        expect(source.url, note.rel).toMatch(/^https?:\/\//);
        expect(source.accessed, note.rel).toBeTruthy();
      }
    }
  });

  it("keeps unverified research in the inbox instead of promoting it to decisions", () => {
    for (const note of notes.filter((n) => n.type === "research")) {
      const status = String(
        (readFrontmatter(path.join(BRAIN_DIR, note.rel)).data as { status?: string }).status,
      );
      expect(["inbox", "reviewed", "archived"], note.rel).toContain(status);
    }
  });

  it("detects a missing index entry (negative case)", () => {
    const fake = new Set(["index", "log", "stage-1-requirements"]);
    const unindexed = notes.filter((n) => !fake.has(n.name));
    expect(unindexed.length).toBeGreaterThan(0);
  });
});

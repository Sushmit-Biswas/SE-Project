import { describe, expect, it, vi } from "vitest";
import {
  REDACTED,
  createLogger,
  createRedactor,
  sanitizeForLog,
  stripUrlQueries,
} from "../../src/config/redact.js";

// A fake with characters that change when URL-encoded, to prove the encoded form is masked.
const FAKE = "test/key+not=real&x y";

describe("createRedactor (ADR-0003 point 8)", () => {
  it("masks a secret in its plain form", () => {
    const redact = createRedactor([FAKE]);
    expect(redact(`failed with ${FAKE} inside`)).toBe(`failed with ${REDACTED} inside`);
  });

  it("masks the URL-encoded form (encodeURIComponent)", () => {
    const redact = createRedactor([FAKE]);
    const encoded = encodeURIComponent(FAKE);
    expect(encoded).not.toBe(FAKE);
    expect(redact(`GET /v3?key=${encoded}&part=id`)).toBe(`GET /v3?key=${REDACTED}&part=id`);
  });

  it("masks the form-encoded form (URLSearchParams) too", () => {
    const redact = createRedactor([FAKE]);
    const body = new URLSearchParams({ client_secret: FAKE }).toString();
    expect(redact(body)).toBe(`client_secret=${REDACTED}`);
  });

  it("masks every occurrence and every secret", () => {
    const redact = createRedactor(["secret-one-not-real", "secret-two-not-real"]);
    expect(redact("secret-one-not-real secret-two-not-real secret-one-not-real")).toBe(
      `${REDACTED} ${REDACTED} ${REDACTED}`,
    );
  });

  it("masks a longer secret that contains a shorter one without leaving a fragment", () => {
    const redact = createRedactor(["abcd-not-real", "abcd-not-real-and-longer"]);
    expect(redact("x abcd-not-real-and-longer y")).toBe(`x ${REDACTED} y`);
  });

  it("does nothing for no secrets, and ignores empty ones", () => {
    expect(createRedactor([])("plain text")).toBe("plain text");
    expect(createRedactor([""])("plain text")).toBe("plain text");
  });

  it("does not treat a secret as a pattern", () => {
    const redact = createRedactor(["a.b*c(d"]);
    expect(redact("a.b*c(d and axbbbc")).toBe(`${REDACTED} and axbbbc`);
  });
});

describe("stripUrlQueries (ADR-0003 point 8)", () => {
  it("removes the query string from a logged URL, including the key", () => {
    expect(
      stripUrlQueries("GET https://www.googleapis.com/youtube/v3/videos?part=id&key=abc failed"),
    ).toBe("GET https://www.googleapis.com/youtube/v3/videos failed");
  });

  it("handles several URLs, quotes and fragments", () => {
    const text = `a "https://x.test/p?key=1" b 'http://y.test/q?key=2#frag' c`;
    expect(stripUrlQueries(text)).toBe(`a "https://x.test/p" b 'http://y.test/q' c`);
  });

  it("leaves a URL without a query alone, and plain text alone", () => {
    expect(stripUrlQueries("see https://x.test/path ok")).toBe("see https://x.test/path ok");
    expect(stripUrlQueries("what? yes")).toBe("what? yes");
  });
});

describe("sanitizeForLog and the logger", () => {
  const redact = createRedactor(["test-api-key-not-real"]);

  it("strips the query first, then masks known secrets elsewhere", () => {
    const message =
      "HTTP 403 for https://www.googleapis.com/youtube/v3/search?key=test-api-key-not-real; " +
      "header test-api-key-not-real";
    const clean = sanitizeForLog(message, redact);
    expect(clean).not.toContain("test-api-key-not-real");
    expect(clean).toBe(
      `HTTP 403 for https://www.googleapis.com/youtube/v3/search header ${REDACTED}`,
    );
  });

  it("writes to the injected writer, one line per message, with a level", () => {
    const lines: string[] = [];
    const logger = createLogger({ redact, write: (line) => lines.push(line) });
    logger.info("started");
    logger.warn("key test-api-key-not-real leaked");
    logger.error("https://x.test/a?key=1");
    expect(lines).toEqual([
      "[info] started\n",
      `[warn] key ${REDACTED} leaked\n`,
      "[error] https://x.test/a\n",
    ]);
  });

  it("writes to stderr by default and never to stdout (stdout is MCP messages only)", () => {
    const stdout = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    const stderr = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    try {
      createLogger({ redact }).info("hello test-api-key-not-real");
      expect(stdout).not.toHaveBeenCalled();
      expect(stderr).toHaveBeenCalledWith(`[info] hello ${REDACTED}\n`);
    } finally {
      stdout.mockRestore();
      stderr.mockRestore();
    }
  });
});

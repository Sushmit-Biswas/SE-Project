import { describe, expect, it } from "vitest";

describe("scaffold", () => {
  it("loads the server entry module", async () => {
    const entry = await import("../src/index.js");
    expect(entry).toBeDefined();
  });
});

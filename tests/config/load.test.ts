import { chmod, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ConfigError, ConfigLoader } from "../../src/config/load.js";
import { resolveAppPaths, type AppPaths } from "../../src/config/paths.js";

// Obvious fakes only, as ADR-0003 point 8 requires. No real key ever appears in this repo.
const FAKE_KEY = "test-api-key-not-real";
const FAKE_ID = "test-client-id-not-real";
const FAKE_SECRET = "test-client-secret-not-real";

let root: string;
let paths: AppPaths;

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), "youtube-mcp-test-"));
  paths = resolveAppPaths({ env: { YOUTUBE_MCP_HOME: path.join(root, "app") } });
  await mkdir(paths.folder, { recursive: true });
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

function loader(env: NodeJS.ProcessEnv = {}, testMode = false): ConfigLoader {
  return new ConfigLoader({ paths, env, testMode });
}

async function writeConfig(content: unknown): Promise<void> {
  await writeFile(
    paths.configFile,
    typeof content === "string" ? content : JSON.stringify(content),
  );
}

async function thrown(promise: Promise<unknown>): Promise<ConfigError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(ConfigError);
    return error as ConfigError;
  }
  throw new Error("expected a ConfigError");
}

describe("resolution order (ADR-0003 point 4)", () => {
  it("prefers the environment variable over config.json", async () => {
    await writeConfig({ apiKey: "from-file-not-real" });
    expect(await loader({ YOUTUBE_API_KEY: FAKE_KEY }).get("apiKey")).toBe(FAKE_KEY);
  });

  it("falls back to config.json", async () => {
    await writeConfig({ apiKey: FAKE_KEY, oauthClientId: FAKE_ID, oauthClientSecret: FAKE_SECRET });
    const config = loader();
    expect(await config.get("apiKey")).toBe(FAKE_KEY);
    expect(await config.get("oauthClientId")).toBe(FAKE_ID);
    expect(await config.get("oauthClientSecret")).toBe(FAKE_SECRET);
  });

  it("has no defaults: a missing setting is an error", async () => {
    const error = await thrown(loader().get("apiKey"));
    expect(error.code).toBe("CONFIG_MISSING");
    expect(error.setting).toBe("apiKey");
  });

  it("tryGet returns undefined for a missing setting", async () => {
    expect(await loader().tryGet("oauthClientSecret")).toBeUndefined();
  });

  it("works with no config.json when the environment has the value", async () => {
    expect(await loader({ YOUTUBE_API_KEY: FAKE_KEY }).get("apiKey")).toBe(FAKE_KEY);
  });

  it("trims whitespace around a value", async () => {
    expect(await loader({ YOUTUBE_API_KEY: `  ${FAKE_KEY}\n` }).get("apiKey")).toBe(FAKE_KEY);
  });

  it.each(["", "   ", "${YOUTUBE_API_KEY}", "prefix-${YOUTUBE_API_KEY}"])(
    "treats %j in the environment as missing",
    async (value) => {
      const error = await thrown(loader({ YOUTUBE_API_KEY: value }).get("apiKey"));
      expect(error.code).toBe("CONFIG_MISSING");
    },
  );

  it("treats an unexpanded reference in config.json as missing, then uses nothing", async () => {
    await writeConfig({ apiKey: "${YOUTUBE_API_KEY}" });
    expect((await thrown(loader().get("apiKey"))).code).toBe("CONFIG_MISSING");
  });

  it("an unexpanded environment value falls through to config.json", async () => {
    await writeConfig({ apiKey: FAKE_KEY });
    expect(await loader({ YOUTUBE_API_KEY: "${YOUTUBE_API_KEY}" }).get("apiKey")).toBe(FAKE_KEY);
  });
});

describe("error messages (ADR-0003 points 6 and 8)", () => {
  it("names the setting and both ways to set it, and no value", async () => {
    const error = await thrown(loader().get("apiKey"));
    expect(error.message).toContain("YOUTUBE_API_KEY");
    expect(error.message).toContain("`apiKey`");
    expect(error.message).toContain(paths.configFile);
  });

  it("a public tool needing only the API key is not blocked by a missing client ID", async () => {
    await writeConfig({ apiKey: FAKE_KEY });
    const config = loader();
    expect(await config.get("apiKey")).toBe(FAKE_KEY);
    expect((await thrown(config.get("oauthClientId"))).message).toContain(
      "YOUTUBE_OAUTH_CLIENT_ID",
    );
  });

  it.each([
    ["not JSON, with a secret in it", `{"apiKey": "${FAKE_KEY}", oops`],
    ["a JSON array holding a secret", `["${FAKE_KEY}"]`],
    ["a JSON string", `"${FAKE_KEY}"`],
  ])("a config.json that is %s gives an error with no snippet of the file", async (_n, content) => {
    await writeConfig(content);
    const error = await thrown(loader().get("apiKey"));
    expect(error.code).toBe("CONFIG_FILE_INVALID");
    expect(error.message).not.toContain(FAKE_KEY);
    expect(error.message).not.toContain("oops");
    expect(error.message).not.toMatch(/position|token|line \d/i);
  });

  it("rejects a non-string value by key name only, never the value", async () => {
    await writeConfig({ apiKey: 12345678 });
    const error = await thrown(loader().get("apiKey"));
    expect(error.code).toBe("CONFIG_FILE_INVALID");
    expect(error.message).toContain("`apiKey`");
    expect(error.message).not.toContain("12345678");
  });

  it("an unreadable config.json is its own error", async () => {
    await mkdir(paths.configFile); // a folder where the file should be
    expect((await thrown(loader().get("apiKey"))).code).toBe("CONFIG_FILE_UNREADABLE");
  });

  it("a broken config.json does not matter while the environment has the value", async () => {
    await writeConfig("{oops");
    expect(await loader({ YOUTUBE_API_KEY: FAKE_KEY }).get("apiKey")).toBe(FAKE_KEY);
  });
});

describe("test mode never reads real settings (FR-14, ADR-0003 point 3)", () => {
  it("ignores the environment and config.json", async () => {
    await writeConfig({ apiKey: FAKE_KEY });
    const config = loader({ YOUTUBE_API_KEY: FAKE_KEY, YOUTUBE_OAUTH_CLIENT_ID: FAKE_ID }, true);
    expect(await config.tryGet("apiKey")).toBeUndefined();
    expect(await config.tryGet("oauthClientId")).toBeUndefined();
    const error = await thrown(config.get("apiKey"));
    expect(error.code).toBe("CONFIG_TEST_MODE");
    expect(await config.knownSecrets()).toEqual([]);
  });

  it("does not even open a broken config.json", async () => {
    await writeConfig("{oops");
    expect(await loader({}, true).tryGet("apiKey")).toBeUndefined();
  });

  it("describes every setting as missing", async () => {
    const description = await loader({ YOUTUBE_API_KEY: FAKE_KEY }, true).describe();
    expect(description.testMode).toBe(true);
    expect(description.settings.every((s) => s.source === "missing")).toBe(true);
  });
});

describe("describe (ADR-0003 point 7)", () => {
  it("shows where each setting comes from, never a value", async () => {
    await writeConfig({ oauthClientId: FAKE_ID });
    const description = await loader({ YOUTUBE_API_KEY: FAKE_KEY }).describe();
    expect(description.file).toBe("ok");
    expect(Object.fromEntries(description.settings.map((s) => [s.setting, s.source]))).toEqual({
      apiKey: "environment",
      oauthClientId: "file",
      oauthClientSecret: "missing",
    });
    const text = JSON.stringify(description);
    for (const secret of [FAKE_KEY, FAKE_ID]) expect(text).not.toContain(secret);
  });

  it("reports a broken file without throwing", async () => {
    await writeConfig("{oops");
    const description = await loader().describe();
    expect(description.file).toBe("invalid");
    expect(description.settings.every((s) => s.source === "missing")).toBe(true);
  });

  it("reports an absent file", async () => {
    expect((await loader().describe()).file).toBe("absent");
  });

  it.skipIf(process.platform === "win32")("warns when other users can read the file", async () => {
    await writeConfig({ apiKey: FAKE_KEY });
    await chmod(paths.configFile, 0o644);
    await chmod(paths.folder, 0o700);
    const warnings = (await loader().describe()).warnings;
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain("config.json");
    expect(warnings[0]).not.toContain(FAKE_KEY);
  });

  it.skipIf(process.platform === "win32")("no warning when the modes are private", async () => {
    await writeConfig({ apiKey: FAKE_KEY });
    await chmod(paths.configFile, 0o600);
    await chmod(paths.folder, 0o700);
    expect((await loader().describe()).warnings).toEqual([]);
  });
});

describe("knownSecrets", () => {
  it("collects values from both sources and ignores a broken file", async () => {
    await writeConfig({ oauthClientId: FAKE_ID });
    expect((await loader({ YOUTUBE_API_KEY: FAKE_KEY }).knownSecrets()).sort()).toEqual(
      [FAKE_ID, FAKE_KEY].sort(),
    );
    await writeConfig("{oops");
    expect(await loader({ YOUTUBE_API_KEY: FAKE_KEY }).knownSecrets()).toEqual([FAKE_KEY]);
  });
});

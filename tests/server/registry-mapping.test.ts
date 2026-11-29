import { describe, expect, it } from "vitest";
import { z } from "zod";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { createLogger } from "../../src/config/redact.js";
import { connectServer, createServer } from "../../src/server/server.js";
import { mapDomainError } from "../../src/server/registry.js";
import { PlaylistError, type PlaylistErrorCode } from "../../src/playlist/errors.js";
import { ConfigError, type ConfigErrorCode } from "../../src/config/load.js";
import { AuthError } from "../../src/auth/types.js";
import { ProviderFailure } from "../../src/lane-b/provider.js";

const playlistCases: Array<[PlaylistErrorCode, string]> = [
  ["INVALID_INPUT", "invalid_input"],
  ["PROPOSAL_NOT_FOUND", "proposal_not_found_or_expired"],
  ["CONFIRMATION_UNAVAILABLE", "confirmation_required"],
  ["CONFIRMATION_DECLINED", "confirmation_declined"],
  ["NO_CHANNEL", "missing_data"],
  ["NO_AVAILABLE_VIDEOS", "missing_data"],
  ["QUOTA_TOO_LOW", "quota_exceeded"],
];

const configCases: ConfigErrorCode[] = [
  "CONFIG_MISSING",
  "CONFIG_FILE_UNREADABLE",
  "CONFIG_FILE_INVALID",
  "CONFIG_TEST_MODE",
];

describe("registry error mapping", () => {
  it.each(playlistCases)("maps PlaylistError %s to %s", (code, category) => {
    expect(mapDomainError(new PlaylistError(code, "Fixed message.")).category).toBe(category);
  });

  it.each(configCases)("maps ConfigError %s to missing_configuration", (code) => {
    expect(mapDomainError(new ConfigError(code, "Fixed message.")).category).toBe(
      "missing_configuration",
    );
  });

  it("maps AuthError codes", () => {
    expect(mapDomainError(new AuthError("NO_TOKEN", "Sign in.")).category).toBe("auth_required");
    expect(mapDomainError(new AuthError("SCOPE_MISSING", "Write.")).category).toBe(
      "insufficient_scope",
    );
  });

  it("maps ProviderFailure categories", () => {
    expect(mapDomainError(new ProviderFailure("quota", "Quota")).category).toBe("quota_exceeded");
    expect(mapDomainError(new ProviderFailure("missing", "Gone")).category).toBe("missing_data");
    expect(mapDomainError(new ProviderFailure("invalid input", "Bad")).category).toBe(
      "invalid_input",
    );
  });

  it("hides the message of unexpected errors", () => {
    const mapped = mapDomainError(new Error("secret-token-123 leaked"));
    expect(mapped.category).toBe("internal");
    expect(mapped.message).not.toContain("secret-token-123");
  });
});

describe("registry tool results", () => {
  async function connect(register: (core: ReturnType<typeof createServer>) => void) {
    const [serverTransport, clientTransport] = InMemoryTransport.createLinkedPair();
    const core = createServer({
      logger: createLogger({ redact: (text) => text, write: () => undefined }),
    });
    register(core);
    await connectServer(core, serverTransport);
    const client = new Client({ name: "registry-mapping-client", version: "0.0.0" });
    await client.connect(clientTransport);
    return { core, client };
  }

  it("rejects invalid input before the handler runs and formats results as text", async () => {
    let calls = 0;
    const { core, client } = await connect((c) => {
      c.tools.register({
        name: "echo",
        inputSchema: z.object({ text: z.string().min(1) }),
        handler: ({ text }) => {
          calls += 1;
          return { echoed: text };
        },
      });
      c.tools.register({
        name: "declined",
        inputSchema: z.object({}),
        handler: () => {
          throw new PlaylistError("CONFIRMATION_DECLINED", "You declined. Nothing was created.");
        },
      });
    });

    const bad = await client.callTool({ name: "echo", arguments: { text: "" } });
    expect(bad.isError).toBe(true);
    expect(calls).toBe(0);

    const good = await client.callTool({ name: "echo", arguments: { text: "hi" } });
    expect(good.isError).toBeFalsy();
    expect(JSON.stringify(good.content)).toContain("echoed");

    const declined = await client.callTool({ name: "declined", arguments: {} });
    expect(declined.isError).toBe(true);
    expect(JSON.stringify(declined.content)).toContain("Nothing was created");

    await client.close();
    await core.close();
  });
});

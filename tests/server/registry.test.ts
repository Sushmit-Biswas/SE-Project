import { describe, expect, it } from "vitest";
import { z } from "zod";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { createLogger } from "../../src/config/redact.js";
import { connectServer, createServer } from "../../src/server/server.js";
import { mapDomainError } from "../../src/server/registry.js";
import { ProviderFailure } from "../../src/lane-b/provider.js";
import { AuthError } from "../../src/auth/types.js";
import { PlaylistError, type PlaylistErrorCode } from "../../src/playlist/errors.js";
import { ConfigError } from "../../src/config/load.js";

function loggerWith(output: string[] = []) {
  return createLogger({
    redact: (text) => text,
    write: (line) => output.push(line),
  });
}

async function withConnectedCore(register?: (core: ReturnType<typeof createServer>) => void) {
  const [serverTransport, clientTransport] = InMemoryTransport.createLinkedPair();
  const core = createServer({ logger: loggerWith() });
  if (register) register(core);
  await connectServer(core, serverTransport);

  const client = new Client({ name: "registry-test-client", version: "0.0.0" });
  await client.connect(clientTransport);
  return { core, client };
}

describe("MCP tool registry", () => {
  it("registers a tool once and exposes it through tools/list", async () => {
    const { core, client } = await withConnectedCore((core) => {
      core.tools.register({
        name: "echo_test",
        description: "Echo a test value.",
        inputSchema: z.object({ value: z.string().min(1) }),
        annotations: { readOnlyHint: true, openWorldHint: false },
        handler: async (input) => ({ value: input.value }),
      });
    });
    expect(core.tools.has("echo_test")).toBe(true);
    const listed = await client.listTools();
    expect(listed.tools.map((t) => t.name)).toContain("echo_test");
    await client.close();
    await core.close();
  });

  it("rejects duplicate tool registration", () => {
    const core = createServer({ logger: loggerWith() });
    core.tools.register({
      name: "duplicate_test",
      inputSchema: z.object({}),
      handler: () => "ok",
    });
    expect(() =>
      core.tools.register({
        name: "duplicate_test",
        inputSchema: z.object({}),
        handler: () => "again",
      }),
    ).toThrow("Tool already registered: duplicate_test");
  });

  it("validates input and invokes a registered handler", async () => {
    const { core, client } = await withConnectedCore((core) => {
      core.tools.register({
        name: "echo_test",
        inputSchema: z.object({ value: z.string().min(1) }),
        handler: (input) => ({ value: input.value }),
      });
    });
    const valid = await client.callTool({
      name: "echo_test",
      arguments: { value: "hello" },
    });
    expect(valid.isError).not.toBe(true);
    const invalid = await client.callTool({
      name: "echo_test",
      arguments: { value: "" },
    });
    expect(invalid.isError).toBe(true);
    await client.close();
    await core.close();
  });

  it("maps ProviderFailure and AuthError values to MCP tool errors", async () => {
    const { core, client } = await withConnectedCore((core) => {
      core.tools.register({
        name: "provider_error_test",
        inputSchema: z.object({}),
        handler: () => {
          throw new ProviderFailure("quota", "Quota limit reached", "quotaExceeded");
        },
      });
      core.tools.register({
        name: "auth_error_test",
        inputSchema: z.object({}),
        handler: () => {
          throw new AuthError("SCOPE_MISSING", "Write access is required.");
        },
      });
    });
    const provider = await client.callTool({ name: "provider_error_test", arguments: {} });
    expect(provider.isError).toBe(true);
    const auth = await client.callTool({ name: "auth_error_test", arguments: {} });
    expect(auth.isError).toBe(true);
    await client.close();
    await core.close();
  });

  it("sanitizes unexpected handler errors", async () => {
    const { core, client } = await withConnectedCore((core) => {
      core.tools.register({
        name: "unexpected_error_test",
        inputSchema: z.object({}),
        handler: () => {
          throw new Error("sensitive stack and secret");
        },
      });
    });
    const result = await client.callTool({ name: "unexpected_error_test", arguments: {} });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("An unexpected server error occurred.");

    const sanitized = mapDomainError(new Error("sensitive stack and secret"));
    expect(sanitized.category).toBe("internal");
    expect(sanitized.message).toBe("An unexpected server error occurred.");

    await client.close();
    await core.close();
  });

  it("maps PlaylistError codes to correct ServerError categories", async () => {
    const { core, client } = await withConnectedCore((core) => {
      const mapping = {
        INVALID_INPUT: "invalid_input",
        PROPOSAL_NOT_FOUND: "proposal_not_found_or_expired",
        CONFIRMATION_UNAVAILABLE: "confirmation_required",
        CONFIRMATION_DECLINED: "confirmation_declined",
        NO_CHANNEL: "missing_data",
        NO_AVAILABLE_VIDEOS: "missing_data",
        QUOTA_TOO_LOW: "quota_exceeded",
      } as const;
      // register a tool for each error code
      for (const code of Object.keys(mapping) as PlaylistErrorCode[]) {
        core.tools.register({
          name: `playlist_${code}`,
          inputSchema: z.object({}),
          handler: () => {
            throw new PlaylistError(code, `msg-${code}`);
          },
        });
      }
    });

    const mapping = {
      INVALID_INPUT: "invalid_input",
      PROPOSAL_NOT_FOUND: "proposal_not_found_or_expired",
      CONFIRMATION_UNAVAILABLE: "confirmation_required",
      CONFIRMATION_DECLINED: "confirmation_declined",
      NO_CHANNEL: "missing_data",
      NO_AVAILABLE_VIDEOS: "missing_data",
      QUOTA_TOO_LOW: "quota_exceeded",
    } as const;

    for (const [code, expected] of Object.entries(mapping)) {
      const err = new PlaylistError(code as PlaylistErrorCode, `msg-${code}`);
      const domainError = mapDomainError(err);
      expect(domainError.category).toBe(expected);
      expect(domainError.message).toBe(`msg-${code}`);

      const result = await client.callTool({ name: `playlist_${code}`, arguments: {} });
      expect(result.isError).toBe(true);
      expect(result.content[0].text).toContain(`msg-${code}`);
    }

    await client.close();
    await core.close();
  });

  it("maps ConfigError codes to missing_configuration", async () => {
    const { core, client } = await withConnectedCore((core) => {
      const codes = [
        "CONFIG_MISSING",
        "CONFIG_FILE_UNREADABLE",
        "CONFIG_FILE_INVALID",
        "CONFIG_TEST_MODE",
      ] as const;
      for (const code of codes) {
        core.tools.register({
          name: `config_${code}`,
          inputSchema: z.object({}),
          handler: () => {
            throw new ConfigError(code, `cfg-${code}`);
          },
        });
      }
    });

    const codes = [
      "CONFIG_MISSING",
      "CONFIG_FILE_UNREADABLE",
      "CONFIG_FILE_INVALID",
      "CONFIG_TEST_MODE",
    ] as const;
    for (const code of codes) {
      const err = new ConfigError(code, `cfg-${code}`);
      const domainError = mapDomainError(err);
      expect(domainError.category).toBe("missing_configuration");
      expect(domainError.message).toBe(`cfg-${code}`);

      const result = await client.callTool({ name: `config_${code}`, arguments: {} });
      expect(result.isError).toBe(true);
      expect(result.content[0].text).toContain(`cfg-${code}`);
    }
    await client.close();
    await core.close();
  });
});

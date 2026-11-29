import { describe, expect, it } from "vitest";
import { z } from "zod";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { createLogger } from "../../src/config/redact.js";
import { connectServer, createServer } from "../../src/server/server.js";
import { ProviderFailure } from "../../src/lane-b/provider.js";
import { AuthError } from "../../src/auth/types.js";

function loggerWith(output: string[] = []) {
  return createLogger({
    redact: (text) => text,
    write: (line) => output.push(line),
  });
}

async function withConnectedCore(register?: (core: ReturnType<typeof createServer>) => void) {
  const [serverTransport, clientTransport] = InMemoryTransport.createLinkedPair();
  const core = createServer({ logger: loggerWith() });
  register?.(core);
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
    expect(listed.tools.map((tool) => tool.name)).toContain("echo_test");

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

    await client.close();
    await core.close();
  });
});

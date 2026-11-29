import { PassThrough } from "node:stream";
import { describe, expect, it, vi } from "vitest";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { createLogger } from "../../src/config/redact.js";
import { connectServer, createServer } from "../../src/server/server.js";
import { createStdioTransport } from "../../src/server/stdio.js";
import { ServerError, sanitizeServerError } from "../../src/server/errors.js";
import { runCli, createShutdownHandler, parseCliArgs, startServer } from "../../src/index.js";

function loggerWith(output: string[] = []) {
  return createLogger({
    redact: (text) => text,
    write: (line) => output.push(line),
  });
}

describe("core MCP server", () => {
  it("constructs an MCP server and closes idempotently", async () => {
    const output: string[] = [];
    const core = createServer({ logger: loggerWith(output) });

    expect(core.server).toBeDefined();

    await core.close();
    await core.close();

    expect(output).toEqual(["[info] MCP server created\n", "[info] MCP server closing\n"]);
  });

  it("connects and closes an in-memory transport", async () => {
    const [serverTransport, clientTransport] = InMemoryTransport.createLinkedPair();
    const core = createServer({ logger: loggerWith() });

    await connectServer(core, serverTransport);

    expect(serverTransport).toBeDefined();
    expect(clientTransport).toBeDefined();

    await core.close();
    await clientTransport.close();
  });

  it("creates a stdio transport with injected streams", () => {
    const stdin = new PassThrough();
    const stdout = new PassThrough();

    const transport = createStdioTransport({ stdin, stdout, maxBufferSize: 1024 });

    expect(transport).toBeDefined();
  });

  it("maps server errors without exposing unexpected details", () => {
    const known = new ServerError("quota_exceeded", "Quota limit reached", "quotaExceeded");
    const sanitized = sanitizeServerError(known);

    expect(sanitized.category).toBe("quota_exceeded");
    expect(sanitized.message).toBe("Quota limit reached");
    expect(sanitized.reason).toBe("quotaExceeded");
    expect(sanitizeServerError(new Error("sensitive detail")).message).toBe(
      "An unexpected server error occurred.",
    );
  });

  it("does not expose internal ServerError messages", () => {
    const sanitized = sanitizeServerError(
      new ServerError("internal", "database password and stack trace"),
    );

    expect(sanitized.category).toBe("internal");
    expect(sanitized.message).toBe("An unexpected server error occurred.");
  });

  it("uses stderr through the existing logger seam", () => {
    const write = vi.fn();
    const logger = createLogger({ redact: (text) => text, write });

    logger.error("A diagnostic message");

    expect(write).toHaveBeenCalledWith("[error] A diagnostic message\n");
  });

  it("performs an MCP handshake and basic ping interaction", async () => {
    const [serverTransport, clientTransport] = InMemoryTransport.createLinkedPair();
    const core = createServer({ logger: loggerWith() });

    await connectServer(core, serverTransport);

    const client = new Client({ name: "core-test-client", version: "0.0.0" });
    await client.connect(clientTransport);

    expect(client.getServerCapabilities()).toBeDefined();
    await expect(client.ping()).resolves.toBeDefined();

    await client.close();
    await core.close();
  });

  it("cleans up when transport connection fails", async () => {
    const output: string[] = [];
    const core = createServer({ logger: loggerWith(output) });
    const closeSpy = vi.spyOn(core, "close");
    const transport = {
      start: vi.fn(async () => undefined),
      send: vi.fn(async () => undefined),
      close: vi.fn(async () => undefined),
    };

    vi.spyOn(core.server, "connect").mockRejectedValue(new Error("sensitive startup detail"));

    await expect(connectServer(core, transport)).rejects.toThrow("sensitive startup detail");
    expect(closeSpy).toHaveBeenCalledTimes(1);
    expect(output).toContain("[info] MCP server closing\n");
  });

  it("runCli handles startup failure safely", async () => {
    const write = vi.fn();
    const logger = createLogger({ redact: (text) => text, write });

    await expect(
      runCli({
        logger,
        transportFactory: () => {
          throw new Error("sensitive startup detail");
        },
      }),
    ).resolves.toBeUndefined();

    expect(write).toHaveBeenCalledWith("[error] MCP server startup failed\n");
  });

  it("shares one idempotent shutdown when both signals occur", async () => {
    const close = vi.fn(async () => undefined);
    const write = vi.fn();
    const logger = createLogger({ redact: (text) => text, write });
    const shutdown = createShutdownHandler({ close }, logger);

    shutdown();
    shutdown();

    await Promise.resolve();
    expect(close).toHaveBeenCalledTimes(1);
  });

  it("logs shutdown close failures safely", async () => {
    const write = vi.fn();
    const logger = createLogger({ redact: (text) => text, write });
    const close = vi.fn(async () => {
      throw new Error("sensitive stack trace");
    });
    const shutdown = createShutdownHandler({ close }, logger);

    shutdown();
    await Promise.resolve();

    expect(write).toHaveBeenCalledWith("[error] MCP server shutdown failed\n");
  });

  it("parses --test-mode from CLI arguments", () => {
    expect(parseCliArgs([])).toEqual({ testMode: false });
    expect(parseCliArgs(["--test-mode"])).toEqual({ testMode: true });
  });

  it("logs test mode startup when testMode is enabled", async () => {
    const output: string[] = [];
    const running = await startServer({
      logger: loggerWith(output),
      testMode: true,
      transportFactory: () =>
        ({
          start: async () => undefined,
          close: async () => undefined,
          send: async () => undefined,
        }) as unknown as ReturnType<typeof createStdioTransport>,
    });

    expect(output).toContain("[info] MCP server starting in test mode\n");
    await running.close();
  });
});

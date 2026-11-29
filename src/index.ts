import process from "node:process";
import { resolve } from "node:path";
import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Readable, Writable } from "node:stream";
import type { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import type { Logger } from "./config/redact.js";
import { createLogger, sanitizeForLog } from "./config/redact.js";
import { connectServer, createServer } from "./server/server.js";
import { createStdioTransport, type StdioTransportOptions } from "./server/stdio.js";

export interface StartServerOptions {
  stdin?: Readable;
  stdout?: Writable;
  logger?: Logger;
  transportFactory?: (options: StdioTransportOptions) => StdioServerTransport;
}

export async function startServer(options: StartServerOptions = {}): Promise<{
  close(): Promise<void>;
}> {
  const logger =
    options.logger ??
    createLogger({
      redact: (text) => sanitizeForLog(text, (value) => value),
    });
  const core = createServer({ logger });

  try {
    const transportFactory = options.transportFactory ?? createStdioTransport;
    const transport = transportFactory({
      ...(options.stdin === undefined ? {} : { stdin: options.stdin }),
      ...(options.stdout === undefined ? {} : { stdout: options.stdout }),
    });

    await connectServer(core, transport);
  } catch (error) {
    try {
      await core.close();
    } catch {
      // Preserve the startup error; cleanup failure is secondary.
    }
    throw error;
  }

  return {
    close: () => core.close(),
  };
}

export function createShutdownHandler(
  running: { close(): Promise<void> },
  logger: Logger,
): () => void {
  let shutdownPromise: Promise<void> | undefined;

  return () => {
    shutdownPromise ??= running.close().catch(() => {
      logger.error("MCP server shutdown failed");
    });
  };
}

export async function runCli(options: StartServerOptions = {}): Promise<void> {
  const logger =
    options.logger ??
    createLogger({
      redact: (text) => sanitizeForLog(text, (value) => value),
    });

  let running: Awaited<ReturnType<typeof startServer>>;
  try {
    running = await startServer(options);
  } catch {
    logger.error("MCP server startup failed");
    return;
  }

  const shutdown = createShutdownHandler(running, logger);

  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
}

function canonicalPath(path: string): string {
  try {
    return realpathSync(path);
  } catch {
    return resolve(path);
  }
}

const entryPath = process.argv[1] === undefined ? undefined : canonicalPath(process.argv[1]);
const modulePath = canonicalPath(fileURLToPath(import.meta.url));

if (entryPath === modulePath) {
  await runCli();
}

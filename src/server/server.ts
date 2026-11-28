import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { Transport } from "@modelcontextprotocol/sdk/shared/transport.js";
import type { Logger } from "../config/redact.js";
import { ToolRegistry } from "./registry.js";

export interface CoreServerDependencies {
  logger: Logger;
}

export interface CoreServer {
  server: McpServer;
  tools: ToolRegistry;
  close(): Promise<void>;
}

export function createServer(deps: CoreServerDependencies): CoreServer {
  const server = new McpServer({
    name: "youtube-intelligence-mcp",
    version: "0.0.0",
  });

  deps.logger.info("MCP server created");

  const tools = new ToolRegistry(server);
  let closePromise: Promise<void> | undefined;
  return {
    server,
    tools,
    close() {
      closePromise ??= (async () => {
        deps.logger.info("MCP server closing");
        await server.close();
      })();
      return closePromise;
    },
  };
}

export async function connectServer(core: CoreServer, transport: Transport): Promise<void> {
  try {
    await core.server.connect(transport);
  } catch (error) {
    try {
      await core.close();
    } catch {
      // Preserve the startup error; close failures are secondary.
    }
    throw error;
  }
}

export { ToolRegistry };

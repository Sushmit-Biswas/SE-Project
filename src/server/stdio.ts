import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import type { Readable, Writable } from "node:stream";

export interface StdioTransportOptions {
  stdin?: Readable;
  stdout?: Writable;
  maxBufferSize?: number;
}

export function createStdioTransport(options: StdioTransportOptions = {}): StdioServerTransport {
  return new StdioServerTransport(options.stdin, options.stdout, {
    ...(options.maxBufferSize === undefined ? {} : { maxBufferSize: options.maxBufferSize }),
  });
}

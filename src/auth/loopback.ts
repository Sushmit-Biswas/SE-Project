// Temporary local listener for Google's redirect (ADR-0002 point 3).
//
// - Bound to 127.0.0.1 only, on a random free port.
// - Accepts exactly one callback on /callback, checks `state`, answers with a short page and
//   closes. A second callback is refused. It also closes after a timeout (120 s by default).
// - A request with an unexpected Host header (DNS rebinding) or another path never counts.
// - The listener carries no MCP traffic, and nothing from the request is logged or echoed.
import { timingSafeEqual } from "node:crypto";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { AuthError } from "./types.js";

export interface LoopbackOptions {
  /** The `state` this attempt must see back. */
  state: string;
  timeoutMs?: number;
}

export interface LoopbackSession {
  readonly port: number;
  readonly redirectUri: string;
  /** Resolves with the authorization code, or rejects with an AuthError (SIGN_IN_FAILED). */
  waitForCallback(): Promise<string>;
  close(): Promise<void>;
}

export type LoopbackStarter = (options: LoopbackOptions) => Promise<LoopbackSession>;

export const DEFAULT_LOGIN_TIMEOUT_MS = 120_000;
const CALLBACK_PATH = "/callback";

const PAGE_OK =
  "<!doctype html><meta charset=utf-8><title>Signed in</title><p>Signed in. You can close this tab.</p>";
const PAGE_FAILED =
  "<!doctype html><meta charset=utf-8><title>Sign-in failed</title><p>Sign-in failed. You can close this tab and try again.</p>";

export const startLoopback: LoopbackStarter = async (options) => {
  const timeoutMs = options.timeoutMs ?? DEFAULT_LOGIN_TIMEOUT_MS;
  const server = http.createServer();
  let settled = false;
  let consumed = false;
  let finish!: (outcome: { code: string } | { failure: string }) => void;

  const result = new Promise<string>((resolve, reject) => {
    finish = (outcome) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if ("code" in outcome) resolve(outcome.code);
      else reject(new AuthError("SIGN_IN_FAILED", `Sign-in failed: ${outcome.failure}.`));
    };
  });
  result.catch(() => undefined); // the caller may not be waiting yet

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const port = (server.address() as AddressInfo).port;

  const closeServer = (): Promise<void> =>
    new Promise((resolve) => {
      server.close(() => resolve());
      server.closeAllConnections();
    });

  server.on("request", (req, res) => {
    const reply = (status: number, body: string, after?: () => void): void => {
      res.writeHead(status, {
        "content-type": "text/html; charset=utf-8",
        "cache-control": "no-store",
        "referrer-policy": "no-referrer",
        connection: "close",
      });
      res.end(body, after);
    };

    const host = req.headers.host;
    if (host !== `127.0.0.1:${port}` && host !== `localhost:${port}`) {
      reply(400, "Bad request");
      return;
    }
    const url = new URL(req.url ?? "/", `http://127.0.0.1:${port}`);
    if (url.pathname !== CALLBACK_PATH) {
      reply(404, "Not found");
      return;
    }
    if (req.method !== "GET") {
      reply(405, "Method not allowed");
      return;
    }
    if (consumed) {
      reply(410, "Already used");
      return;
    }
    consumed = true;

    const failWith = (failure: string): void => {
      reply(400, PAGE_FAILED, () => void closeServer());
      finish({ failure });
    };

    const state = url.searchParams.get("state");
    if (state === null || !sameString(state, options.state)) {
      failWith("the response did not match this sign-in attempt");
      return;
    }
    const error = url.searchParams.get("error");
    if (error !== null) {
      failWith(
        /^[a-z_]{1,40}$/.test(error) ? `Google returned ${error}` : "Google returned an error",
      );
      return;
    }
    const code = url.searchParams.get("code");
    if (code === null || code === "") {
      failWith("no authorization code was returned");
      return;
    }
    reply(200, PAGE_OK, () => void closeServer());
    finish({ code });
  });

  const timer = setTimeout(() => {
    finish({ failure: "timed out waiting for the browser" });
    void closeServer();
  }, timeoutMs);
  timer.unref();

  return {
    port,
    redirectUri: `http://127.0.0.1:${port}${CALLBACK_PATH}`,
    waitForCallback: () => result,
    close: async () => {
      finish({ failure: "cancelled" });
      await closeServer();
    },
  };
};

function sameString(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

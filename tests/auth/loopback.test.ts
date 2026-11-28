import { afterEach, describe, expect, it } from "vitest";
import { startLoopback, type LoopbackSession } from "../../src/auth/loopback.js";
import { AuthError } from "../../src/auth/types.js";

const STATE = "state-not-real-0123456789";
const open: LoopbackSession[] = [];

async function start(timeoutMs?: number): Promise<LoopbackSession> {
  const session = await startLoopback({
    state: STATE,
    ...(timeoutMs !== undefined && { timeoutMs }),
  });
  open.push(session);
  return session;
}

afterEach(async () => {
  await Promise.all(open.splice(0).map((s) => s.close()));
});

async function reachable(session: LoopbackSession): Promise<boolean> {
  try {
    await fetch(`http://127.0.0.1:${session.port}/callback`, { signal: AbortSignal.timeout(500) });
    return true;
  } catch {
    return false;
  }
}

describe("loopback listener (ADR-0002 point 3)", () => {
  it("binds to 127.0.0.1 on a random port and builds the redirect URI from it", async () => {
    const session = await start();
    expect(session.port).toBeGreaterThan(0);
    expect(session.redirectUri).toBe(`http://127.0.0.1:${session.port}/callback`);
    const other = await start();
    expect(other.port).not.toBe(session.port);
  });

  it("returns the code for one valid callback and then closes", async () => {
    const session = await start();
    const wait = session.waitForCallback();
    const response = await fetch(`${session.redirectUri}?code=code-not-real&state=${STATE}`);
    expect(response.status).toBe(200);
    expect(await response.text()).toContain("You can close this tab");
    expect(await wait).toBe("code-not-real");
    expect(await reachable(session)).toBe(false);
  });

  it("refuses a second callback while the first is being answered", async () => {
    const session = await start();
    const wait = session.waitForCallback();
    const url = `${session.redirectUri}?code=code-not-real&state=${STATE}`;
    const [first, second] = await Promise.all([fetch(url), fetch(url).catch(() => undefined)]);
    expect(first.status).toBe(200);
    if (second !== undefined) expect(second.status).toBe(410);
    expect(await wait).toBe("code-not-real");
  });

  it("rejects a callback with the wrong state and closes", async () => {
    const session = await start();
    const wait = session.waitForCallback();
    const response = await fetch(`${session.redirectUri}?code=code-not-real&state=other`);
    expect(response.status).toBe(400);
    await expect(wait).rejects.toMatchObject({ code: "SIGN_IN_FAILED" });
    expect(await reachable(session)).toBe(false);
  });

  it("rejects a callback with no state", async () => {
    const session = await start();
    const wait = session.waitForCallback();
    await fetch(`${session.redirectUri}?code=code-not-real`);
    await expect(wait).rejects.toBeInstanceOf(AuthError);
  });

  it("rejects an error answer from Google, naming only the short code", async () => {
    const session = await start();
    const wait = session.waitForCallback();
    await fetch(`${session.redirectUri}?error=access_denied&state=${STATE}`);
    await expect(wait).rejects.toThrow("access_denied");
  });

  it("rejects a callback without a code", async () => {
    const session = await start();
    const wait = session.waitForCallback();
    await fetch(`${session.redirectUri}?state=${STATE}`);
    await expect(wait).rejects.toBeInstanceOf(AuthError);
  });

  it("closes after the timeout", async () => {
    const session = await start(50);
    await expect(session.waitForCallback()).rejects.toThrow("timed out");
    await new Promise((r) => setTimeout(r, 20));
    expect(await reachable(session)).toBe(false);
  });

  it("does not count other paths, other methods or a foreign Host header", async () => {
    const session = await start();
    const base = `http://127.0.0.1:${session.port}`;
    expect((await fetch(`${base}/favicon.ico`)).status).toBe(404);
    expect((await fetch(`${base}/`)).status).toBe(404);
    expect((await fetch(session.redirectUri, { method: "POST" })).status).toBe(405);
    // A browser cannot set Host, so use a raw request to prove a rebinding host is refused.
    const { request } = await import("node:http");
    const status = await new Promise<number>((resolve, reject) => {
      const req = request(
        {
          host: "127.0.0.1",
          port: session.port,
          path: `/callback?code=x&state=${STATE}`,
          headers: { host: "evil.example" },
        },
        (res) => {
          res.resume();
          resolve(res.statusCode ?? 0);
        },
      );
      req.on("error", reject);
      req.end();
    });
    expect(status).toBe(400);

    // None of that used up the one callback.
    const wait = session.waitForCallback();
    await fetch(`${session.redirectUri}?code=code-not-real&state=${STATE}`);
    expect(await wait).toBe("code-not-real");
  });

  it("does not echo anything from the request into the page", async () => {
    const session = await start();
    const wait = session.waitForCallback().catch(() => undefined);
    const response = await fetch(`${session.redirectUri}?code=<script>x</script>&state=nope`);
    const text = await response.text();
    expect(text).not.toContain("script");
    expect(text).not.toContain("nope");
    await wait;
  });

  it("close() before any callback ends the wait", async () => {
    const session = await start();
    const wait = session.waitForCallback();
    await session.close();
    await expect(wait).rejects.toThrow("cancelled");
    await session.close();
  });
});

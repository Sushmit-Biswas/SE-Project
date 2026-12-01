# Demo MCP client check (SRS §9)

Owner: Het Chavadia (Lane C). Settles the SRS §9 open decision "select and test the demo MCP client used for demonstrations, including its confirmation UX". It also answers two open items in [ADR-0004](../adr/0004-playlist-proposals-and-confirmation.md): the SDK timeout, and what a client declares. Requirements: [FR-08](../srs/SRS.md#fr-08--confirm-before-creating), [FR-14](../srs/SRS.md#fr-14--mcp-and-test-mode).

Date of the checks: 2026-11-28. Everything below was run with synthetic data. No YouTube call, token or real account was involved.

## What was tested

A throwaway server (appendix A) exposes one tool, `demo_confirm`. It builds a synthetic proposal message (title, rules, up to 15 numbered videos, total, "creates a private playlist") and asks the user with `elicitation/create` in form mode. The form has one boolean field, `confirm`, with no default, as in ADR-0004 point 5. The server reports what the client declared and what it answered.

It was run against two clients:

1. **A programmatic client** built with the MCP TypeScript SDK 1.32.2 (appendix B), which can give every answer on demand.
2. **Claude Code 2.1.332 in headless mode** (`claude -p`).

## Results

| Case | Result |
| --- | --- |
| Client answers `accept` with `confirm: true` | Server receives `accept` and `{confirm: true}` |
| `accept` with `confirm: false` | Server receives it unchanged, so the server must check the value |
| `accept` with no content | Server receives `content` missing, so the server must handle that |
| `decline`, `cancel` | Server receives the action and no content |
| Client without the `elicitation` capability | Server sees no capability and asks nothing |
| Answer takes longer than the request timeout | The server's request fails with MCP error `-32001`, "Request timed out", after exactly the timeout |
| Claude Code headless (`claude -p`) | Declares `elicitation: {form: {}, url: {}}`. The answer is `cancel`, in about 13 ms, with no prompt shown |
| Message length | A 15-video message is about 680 characters (counted by the server). The programmatic client received it. Claude Code headless was run with 3 videos and cancelled without showing it |

## Findings that change the design

1. **The SDK waits 60 seconds by default.** In `@modelcontextprotocol/sdk` 1.32.2, `DEFAULT_REQUEST_TIMEOUT_MSEC` is 60000, and `elicitInput` uses it unless a `timeout` option is passed. A person reading 15 videos may need longer. A timeout is safe (nothing is created) but would make the feature unusable. **`create_playlist` should pass an explicit timeout**, and a timeout must be reported as "no answer, nothing created". Whether the client has its own tool-call limit is not checked here.
2. **What a client declares varies in shape.** The SDK client turned `capabilities: { elicitation: {} }` into `{ form: {} }`, and Claude Code declares both `form` and `url`. The spec says an empty `elicitation: {}` means form mode only. The server should accept `form` present or an empty `elicitation` object, and refuse when only `url` is declared.
3. **Headless Claude Code always cancels.** This confirms the Claude Code documentation. End-to-end tests that need an `accept` cannot use `claude -p`. They use a fake client in process, as ADR-0006 already plans. A headless run is still useful for one negative test: a `cancel` creates nothing.
4. **`accept` is not enough.** The server must create only on `accept` and `content.confirm === true`. The cases above show `accept` can arrive with `false` or with no content.

## Not yet checked (needs a person at the keyboard)

- **Interactive Claude Code:** how the dialog looks, whether a 15-video message is readable, whether the user can scroll, review and answer, and whether the proposal ID and title show clearly.
- **A second client** (for example VS Code Copilot, Cursor, Claude Desktop or MCP Inspector), to see whether form mode and a long message work there. The research note lists these as unconfirmed.

To check interactive Claude Code, save appendix A as `server.mjs` in an empty folder, run `npm install @modelcontextprotocol/sdk@1.32.2 zod` there, and add the server for that folder only:

```text
claude mcp add --scope local demo -- node /absolute/path/to/server.mjs
```

Start Claude Code in that folder and ask it to "call the demo_confirm tool with count 15". Answer the form three times (yes, no, cancel). Note what the dialog shows and what the tool reports. Remove it afterwards with `claude mcp remove demo`.

## Decision (provisional)

Use **Claude Code, interactive,** as the demo client, because it is the only client confirmed to declare form-mode elicitation. The headless result and the SDK behaviour above are verified. The interactive dialog and any second client are not, so this decision becomes final after the check above. If the dialog cannot show a 15-video message readably, the fallback is to show fewer details in the message and rely on the playlist link, or to choose another client.

## Effect on other documents

- ADR-0004 open items: the SDK timeout is answered (finding 1), and the capability check is defined (finding 2).
- The `Confirmer` port should take a timeout, and return `accepted` only for `accept` with `confirm === true`.

## Appendix A: throwaway server

Not part of the repository's code. Save it as `server.mjs`.

```js
// Throwaway demo server for the SRS §9 client check. Synthetic data only. Not part of the repo.
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

const server = new McpServer({ name: "elicitation-demo", version: "0.0.0" });
const timeoutMs = Number(process.env.DEMO_TIMEOUT_MS ?? "") || undefined; // SDK default is 60000

function message(count) {
  const lines = Array.from({ length: count }, (_, i) => {
    const n = i + 1;
    return `${n}. Synthetic video ${n} (${10 + (n % 7)} min)`;
  });
  return [
    "Proposal 00000000-0000-4000-8000-000000000000",
    `Playlist title: Demo playlist (${count * 12} min)`,
    "Rules: target 180 min, language en, at most 15 videos",
    "",
    ...lines,
    "",
    `Total: ${count * 12} min`,
    "This creates a **private** playlist on your YouTube account.",
  ].join("\n");
}

server.registerTool(
  "demo_confirm",
  {
    description: "Asks the user to confirm a synthetic playlist with an elicitation form.",
    inputSchema: { count: z.number().int().min(1).max(15).default(15) },
  },
  async ({ count }) => {
    const caps = server.server.getClientCapabilities() ?? {};
    const text = message(count);
    const report = { clientName: server.server.getClientVersion()?.name, elicitationCapability: caps.elicitation ?? null, messageLength: text.length };
    if (!caps.elicitation) {
      return { content: [{ type: "text", text: JSON.stringify({ ...report, outcome: "no elicitation capability, nothing asked" }) }] };
    }
    const started = Date.now();
    try {
      const result = await server.server.elicitInput(
        {
          message: text,
          requestedSchema: {
            type: "object",
            properties: { confirm: { type: "boolean", title: "Create this playlist?", description: "Choose yes to create it. No default." } },
            required: ["confirm"],
          },
        },
        timeoutMs ? { timeout: timeoutMs } : undefined,
      );
      return { content: [{ type: "text", text: JSON.stringify({ ...report, action: result.action, content: result.content ?? null, waitedMs: Date.now() - started }) }] };
    } catch (error) {
      return { content: [{ type: "text", text: JSON.stringify({ ...report, error: String(error?.message ?? error), code: error?.code ?? null, waitedMs: Date.now() - started }) }] };
    }
  },
);

await server.connect(new StdioServerTransport());
console.error("elicitation-demo ready");
```

## Appendix B: programmatic client

Save it next to `server.mjs` as `client-test.mjs` and run `node client-test.mjs`.

```js
// Programmatic client: checks the server's behaviour against each answer a client can give.
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { ElicitRequestSchema } from "@modelcontextprotocol/sdk/types.js";

async function run(label, { capability, handler, env = {}, count = 15 }) {
  const client = new Client({ name: "demo-client", version: "0.0.0" }, { capabilities: capability ? { elicitation: {} } : {} });
  let seen;
  if (handler) client.setRequestHandler(ElicitRequestSchema, async (req) => { seen = req.params; return handler(req.params); });
  const transport = new StdioClientTransport({ command: "node", args: ["server.mjs"], env: { ...process.env, ...env }, stderr: "ignore" });
  await client.connect(transport);
  const res = await client.callTool({ name: "demo_confirm", arguments: { count } });
  await client.close();
  const out = JSON.parse(res.content[0].text);
  console.log(`${label}\n  server saw: ${JSON.stringify(out)}${seen ? `\n  client got mode=${seen.mode ?? "form"}, schema keys=${Object.keys(seen.requestedSchema?.properties ?? {})}, required=${JSON.stringify(seen.requestedSchema?.required)}` : ""}`);
}

await run("accept + confirm=true", { capability: true, handler: () => ({ action: "accept", content: { confirm: true } }) });
await run("accept + confirm=false", { capability: true, handler: () => ({ action: "accept", content: { confirm: false } }) });
await run("accept with no content", { capability: true, handler: () => ({ action: "accept" }) });
await run("decline", { capability: true, handler: () => ({ action: "decline" }) });
await run("cancel", { capability: true, handler: () => ({ action: "cancel" }) });
await run("no elicitation capability", { capability: false });
await run("slow answer (3 s) with a 1 s timeout on the server", {
  capability: true, env: { DEMO_TIMEOUT_MS: "1000" },
  handler: async () => { await new Promise((r) => setTimeout(r, 3000)); return { action: "accept", content: { confirm: true } }; },
});
```

## Update 2026-12-01: interactive check in another client

The interactive check was run against the real server in **GitHub Copilot in VS Code**, not in Claude Code. The client showed the form-mode dialog ("Create this private playlist"), and an accepted answer with the box ticked created the private playlist. The server's refusal to create without confirmation was reported for the decline, cancel and unticked cases, but those were not recorded one by one. Whether a 15-video message is readable and scrollable was **not** recorded, and the dialog in interactive Claude Code was **not** checked. See [the client test record](../client-test-copilot-vscode.md).

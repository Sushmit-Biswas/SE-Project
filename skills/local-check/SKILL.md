---
name: local-check
description: Verify the YouTube Video Intelligence MCP server locally by building, running automated tests, starting the server in offline test mode, invoking one read-only tool (summarise_video), and reporting pass/fail results.
license: UNLICENSED
metadata:
  project: youtube-intelligence-mcp
  stage: "2"
  requirements: "SK-01, FR-14, TQ-7"
---

# local-check

Run a fast, completely offline verification of the repository and MCP server (`SK-01`, [FR-14](../../docs/srs/SRS.md#fr-14--mcp-and-test-mode)). Design references: [Testing MCP servers](../../brain/inbox/testing-mcp-servers.md) and [SDLC course requirements](../../brain/areas/sdlc-course-requirements.md).

## Inputs

- **Sample video input** (optional): synthetic video ID or fixture URL accepted by `summarise_video` in `--test-mode`. Default: the fixture video defined in `tests/fixtures/`.

## Steps

1. **Confirm environment.** Verify Node.js 22 (`node -v` matches `.nvmrc`) and ensure dependencies are installed (`node_modules/` present). Do not export or read `YOUTUBE_API_KEY` or real OAuth tokens; `local-check` is strictly offline (`TQ-5`, `NFR-01`).
2. **Build the project.** Run `npm run build` (`tsc -p tsconfig.json`). Stop and report TypeScript errors if compilation fails.
3. **Run the automated test suite and repo checks.** Run `npm test` (`vitest run`). Also run `npm run lint`, `npm run format:check`, `npm run validate:skills`, and `npm run validate:brain` so code and vault state are checked together.
4. **Start test mode (`FR-14`).** Check whether `dist/index.js` exists and implements `--test-mode`:
   - If the server entrypoint is not yet implemented (Stage 2 Design, before Implementation begins), report this step as **BLOCKED / PENDING IMPLEMENTATION** and skip Step 5 rather than guessing or faking output.
   - Once implemented, start `node dist/index.js --test-mode` over `stdio` (or connect via an in-process MCP client script using `--test-mode` fixtures), ensuring no real network calls are made and no non-JSON-RPC output appears on `stdout` (`SRS §3.1`).
5. **Call one read-only tool (`summarise_video`).**
   - Send `tools/list` and verify `summarise_video` is registered with read-only annotations.
   - Send `tools/call` for `summarise_video` with the sample fixture video ID.
   - Verify the response returns expected synthetic fields (title, channel, duration in seconds and formatted string, description note stating it uses video details only per `FR-01`) without errors, then shut down the server cleanly.
6. **Report results.** Print a concise summary table covering:
   - `build` (pass/fail)
   - `tests` (pass/fail + test count)
   - `test-mode startup` (pass/fail/pending)
   - `summarise_video` check (pass/fail/pending + key observed fields)

## Rules

- Never call the live YouTube Data API v3, load personal OAuth tokens, or write real user data (`NFR-01`, `NFR-02`, `TQ-5`).
- Report only command output and tool responses directly observed in this run.
- Do not modify source files during a check; fix failures in a separate edit step and re-run `local-check`.

## Output

Report the pass/fail table for build, tests, test-mode startup, `summarise_video` invocation, and any observed error messages.

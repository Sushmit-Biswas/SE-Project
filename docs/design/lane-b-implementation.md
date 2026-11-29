# Lane B implementation handoff

Owner: Sasipreetam Sajja (BT2024124). Implementation of ADRs 0010–0013, subject to PR review. MCP registration and OAuth remain Lane A/C work.

## Imports and assembly

Import the public port, classes and types from `src/lane-b/index.ts` (ESM `.js` imports in TypeScript). A server factory should construct one `QuotaTracker` per process and pass the app folder resolved by Lane C. On Windows the tracker follows ADR-0003 and relies on the inherited ACL of the trusted per-user app folder supplied by Lane C (or an isolated test temporary directory). It rejects non-directories and symbolic links. An optional `verifyWindowsFolder` callback can enforce stricter ACL checks; a rejection fails closed. Default behavior is best effort and does not independently audit ACLs. On POSIX the tracker checks ownership and enforces mode 0700/0600 for its directory and newly written files.

```ts
const quota = new QuotaTracker(appFolder, { search: 100, general: 10000 }, Date.now);
const provider = new LiveProvider({
  quota,
  apiKey: () => config.apiKey,
  accessToken: (_reference, write) => auth.getAccessToken(write ? "write" : "read"),
});
const discovery = new DiscoveryService(provider);
```

`appFolder`, `config` and `auth` above are provided by server integration, not globals. API key/token callbacks must use the approved configuration/auth flow. Pass an explicit opaque authorization reference for account methods. In test mode construct `FixtureProvider` with synthetic data instead; do not read real credentials. The public methods use API-key context; `playlistItems` uses OAuth when an authorization reference is supplied. Keep public discovery contexts separate from account contexts.

## Lane A tool registration

- `summarise_video` → `discovery.summariseVideo(input, context)` (FR-01).
- `find_similar_videos` → `discovery.findSimilarVideos(input, limit, context)` (FR-02).
- `find_similar_channels` → `discovery.findSimilarChannels(input, limit, context)` (FR-03).

Create a new workflow object `{ searchAttempts: 0 }` for each top-level tool and share it with nested provider calls. Map `ProviderFailure.category`, `reason` and `httpStatus` into the canonical MCP error envelope without raw exceptions. The service uses literal shared-word ordering, preserves metadata, returns rank/reasons, and exposes no numeric live similarity score (ADR-0011). Fixture cosine is a synthetic-only baseline. Account source record limits (200 per source; four engagement playlists) are enforced by Lane A's pagination orchestration, not one provider page. For live production discovery the policy interpretation in ADR-0011 still requires team acceptance; native search ordering is the design fallback if required.

## Lane C confirmed save

After confirmation and local validation, reserve `50 + 50 * videoCount + 2` general units once. Attach the reservation and same workflow to every provider call in the approved save workflow. For fresh video availability use `bypassCache: true`. Release in `finally`; only unused units return. Do not retry writes. Provider does not itself perform elicitation and must never be exposed directly as a write tool. Ensure a timeout after write dispatch is treated as outcome unknown by Lane C.

## Validation and limitations

Run `npm ci`, format only `src/lane-b` and `tests/lane-b`, then `npm run check`. Tests use fixture data and injected fetch responses only. No real API calls or credentials. Independent Node test run and TypeScript 5.8 type check used here because repository-locked dependencies were unavailable; exact Vitest/ESLint/Prettier/TypeScript 6 CI still needs to run. Cross-process lock implementation uses exclusive file creation; tests exercise separate tracker instances, not spawned processes. Independent Windows ACL auditing, crash/stale-lock recovery procedure, live API/OAuth, MCP-level integration and team review remain outstanding. No claim of end-to-end completion.

## Final verification and CI handoff

The reusable `verifyWindowsAcl` export may be passed as the fourth argument to `QuotaTracker` on Windows by the server factory. Use the resolved private app folder. This conservative check requires current-user ownership and rejects allow rules for principals other than the current user, SYSTEM and local Administrators. It does not alter ACLs or constitute a complete effective-permissions audit; the default inherited-ACL behavior remains unchanged pending server integration. The standalone Windows check initializes the app directory through `ensurePrivateDir`, audits it, and exercises and audits an isolated quota file without touching real counters.

After `npm run build`, run `node scripts/lane-b-final-check.mjs --acl-only` on Windows. On 2026-11-28 the predecessor standalone diagnostic passed twice on the contributor's Windows laptop. The repository-integrated version must be rerun before claiming verification of this revision.

Run `node scripts/lane-b-final-check.mjs --live` only with an authorized restricted `YOUTUBE_API_KEY` in the process environment. It uses the live provider for one search, one video lookup and one channel lookup, verifies returned IDs and quota totals, and performs no account calls or writes. The isolated per-run caps are 1 search and 2 general units, below ADR-0007's caps. No metadata or credentials are logged or retained. A missing key fails the explicit live command; live execution is pending authorized access. The regression test uses an injected synthetic fetch, never the real network.

Lane A owns the scheduled/manual workflow in ADR-0007. After PR #22 lands, replace its placeholder echo with `node scripts/lane-b-final-check.mjs --live` in the live step, with the API key scoped to that step. Keep the workflow separate from PR CI; a missing-secret skip is not a successful live test. This provider-level smoke check does not replace the remaining MCP tool-level live checks or final server integration.

---
title: AI session — Lane C playlist workflow
type: ai-session
author: Het Chavadia
created: 2026-11-28
tags: [ai-session, stage-3, lane-c]
tool: Claude Code (Claude Sonnet 5.5)
related: [FR-06, FR-07, FR-08, FR-09, NFR-03, ADR-0004, ADR-0005]
---

# AI session — Lane C playlist workflow

## Goal
Build the playlist workflow that does not need Lane A's server: propose, confirm and create, as plain services behind ports. The MCP tool wrappers and the `video-to-playlist` skill wait for Lane A.

## What was done
- The human approved the plan: services first, tools and skill later.
- `ProposalService` builds a proposal from a topic (at most two search pages, then a lookup) or a source video (Lane B's similar videos), runs the existing rules and saves it. An empty result saves nothing.
- `Confirmer` port, with an MCP elicitation adapter that depends only on a small `ElicitationPeer` shape. Only `accept` with `confirm === true` is a yes. The adapter passes a 5-minute timeout.
- `CreatePlaylistWorkflow` follows ADR-0004 point 4: ID, sign-in scope, client capability, quota reservation, channel check, availability re-check, confirmation, claim, creation, per-video report. No retry, no delete.
- 81 new tests. One test runs the workflow against Lane B's real `LiveProvider` and `QuotaTracker` with a fake `fetch` and checks that the quota used equals the estimate.
- Mutation checks: accepting without `confirm === true`, never stopping after an error, treating a timeout as "not created", never releasing the reservation, ignoring an empty channel list, a url-only client counted as form, and dropping the cache bypass were each caught by a test. The cache-bypass mutation was first missed, so a test was added.
- ADR-0004 got an implementation-notes section.

## What worked
- Reading Lane B's `LiveProvider` first: it consumes from a reservation passed in the call context, so the workflow reserves once and the accounting needs no extra code.

## What failed or was changed
- A first mutation (duplicating the video IDs) did not break anything and was a poor mutation, not a missing test. The real gap was the cache bypass.

## Not covered
- The two MCP tools, the error mapping to Lane A's envelope and the `video-to-playlist` skill: they wait for Lane A's server core.
- A real elicitation round trip with a client: the adapter is tested with a fake peer. The interactive Claude Code check from the demo client check is still open.
- A live write test (about 452 units for 8 videos).

## Human review
Pending: the pull request.

## Related
- [[2026-11-28-lane-c-config-playlist-core]]
- [[2026-11-28-lane-c-auth-core]]
- [[2026-11-28-proposal-claim-fix]]

---
title: AI session — playlist rule quality (minimum length, unknown language)
type: ai-session
author: Het Chavadia
created: 2026-11-29
tags: [ai-session, stage-3, lane-c]
tool: Claude Code (Claude Sonnet 5.5)
related: [FR-06, FR-07, FR-08, NFR-03, ADR-0005]
---

# AI session — playlist rule quality (minimum length, unknown language)

## Goal
Improve the playlists `propose_playlist` builds, after the first live proposals looked poor.

## What was done
- Live proposals showed three problems: Shorts of 5 to 35 seconds as padding, a Telugu video passing an `en` request, and no result at all for `hi`.
- The cause of the empty `hi` result was in ADR-0005: a video with no language metadata was dropped when a language was requested, and most videos have none.
- The human approved the plan, and the ADR was amended first (AGENTS.md rule 1), then the code.
- `too_short` is a new hard rule: under 120 seconds, lowered to the user's own target or maximum video length when that is smaller, so a 1-minute target still works.
- A video that states no language is kept, the result says the rule could not be checked for N videos, and the confirmation dialog carries a fixed reminder. The stored proposal keeps its exact-key schema, so it does not hold the count.
- Tests (TQ-8): boundaries at 35, 119 and 120 seconds, the lowered minimum, a stated wrong language still dropped, unknown language kept with singular and plural notes, no note when no language was requested, and no note for a video that was not chosen.

## What worked
- The rules are pure functions (ADR-0005 point 8), so every case needed only plain data.

## What failed or was changed
- The first draft cited an issue number in code comments before any issue existed. They were removed.
- A wrong language in a video's metadata cannot be found by any rule. The warning in the dialog is the only protection.

## Not covered
- Keeping unknown-language videos is a reading of FR-07 that the team still has to confirm (ADR-0005 open items).
- No live run yet with the new rules.
- Fewer, longer videos (a ranking change) was left out on purpose: it would break the candidate-order guarantee.

## Human review
Pending: the pull request.

## Related
- [[2026-11-28-lane-c-playlist-workflow]]
- [[2026-11-29-login-revoke-fix]]

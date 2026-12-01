---
title: AI session — pass the requested language to the search
type: ai-session
author: Het Chavadia
created: 2026-12-01
tags: [ai-session, stage-4, lane-b, lane-c, client-test]
tool: Claude Code (Claude Sonnet 5.5)
related: [FR-06, FR-07, FR-11, ADR-0005, ADR-0010]
---

# AI session — pass the requested language to the search

## Goal
Make playlist requests in a language other than English return more than nothing, after the Hindi proposal in the client test came back empty.

## What was done
- The counts from the empty Hindi proposal showed the rules were right: the topic search was not told the language, so most candidates were English or Shorts.
- Added an optional `relevanceLanguage` to the search query type, sent by the live provider as a validated two-letter code, and passed by the proposal service only when a language was requested. No extra quota.
- Tests (TQ-8): the request carries the parameter only when given, a bad code is refused with no API call, and the proposal service passes the language only when one was asked for. Removing either line made a test fail.
- Checked live, with counts only. Same Hindi request for a broad topic, with and without the hint: 1 video (2 minutes) without, 3 videos (18 minutes) with. A language-neutral topic ("F1") still returned no videos.
- Reworded the trailer rule in `CONTRIBUTING.md` at the human's request, keeping the AI disclosure in the PR template and in these notes.

## What worked
- A controlled before and after on one topic showed the effect without guessing.

## What failed or was changed
- The first live check, on the topic that had been empty, did not improve. The hint is not enough for a language-neutral topic. The claim in the changelog was written to match: it says more candidates, not that it fixes language requests.

## Not covered
- One run per case, so the 1 to 3 video change is evidence, not proof. Search results vary.
- Shorts are 76 to 83 of 100 candidates for a broad topic and still dominate. A `videoDuration` filter would change the candidate order, so it is left as an open item in ADR-0005.

## Human review
Pending: the pull request.

## Related
- [[2026-12-01-copilot-client-test]]

---
title: AI session — find_similar_channels returned an empty list (#34)
type: ai-session
author: Het Chavadia
created: 2026-12-01
tags: [ai-session, stage-4, lane-b, defect, client-test]
tool: Claude Code (Claude Sonnet 5.5)
related: [FR-03, FR-13, FR-11, ADR-0011]
---

# AI session — find_similar_channels returned an empty list (#34)

## Goal
Find out why `find_similar_channels` returned nothing in the first MCP client test (GitHub Copilot in VS Code), and fix it.

## What was done
- The client test showed an empty result for a real channel, with no explanation.
- A script replayed the discovery steps against the real provider and printed only counts. The source channel and its three recent uploads were found. The search query began with the channel's own name, YouTube returned one result (the source channel), the source was removed, and nothing was left.
- Fix: search words come from the most common words in the recent uploads. If that finds only the source, one broader retry uses up to three words without the channel's name. Both stay within two searches (FR-11).
- An empty result is now a plain sentence from the tool layer, for both similar tools, instead of `[]` (FR-13).
- The `video` and `channel` input formats are named in three tool descriptions, because the client model guessed wrong at first.
- Verified live: the channel that returned nothing now returns three channels, for a channel ID and for a channel URL.

## What worked
- Printing counts per step located the empty result in one run, with no titles or account data in the output.
- A fake provider that behaves like YouTube did (the name finds only the source) made the regression test small. Without the retry the test fails.

## What failed or was changed
- The first version dropped every word of the channel's name from the query. An existing test showed that this also drops real topic words (a channel called "Digital Circuits"). The final version keeps them in the first search and drops them only in the retry.

## Not covered
- Quality of the three live results beyond "not empty".
- A channel with no recent uploads or no description.
- Copilot cannot read MCP resources on its own. The quota resource has to be attached by hand. That is a client behaviour, not a defect.

## Human review
Pending: the pull request.

## Related
- [[2026-11-29-playlist-rule-quality]]

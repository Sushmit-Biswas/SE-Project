---
title: AI session — improve language-neutral playlist search
type: ai-session
author: Sushmit Biswas
created: 2026-12-01
tags: [ai-session, stage-4, lane-c]
tool: Copilot SDK in VS Code
related: [FR-06, FR-07, ADR-0005, "#37"]
---

# AI session — improve language-neutral playlist search

## Goal

Improve the `F1` + Hindi playlist case with a small, explainable change while preserving hard rules and the two-search workflow limit.

## What was done

- Reviewed YouTube's [`search.list` reference](https://developers.google.com/youtube/v3/docs/search/list): `relevanceLanguage` is a relevance hint, not a language filter. The API supports query operators, but no community solution was found that warranted adding a more complex matching system.
- Reviewed community search results: the [Stack Overflow question](https://stackoverflow.com/questions/75320697/how-does-the-search-list-youtube-api-work-with-relevancelanguage-and-date-filter) is unanswered; no directly applicable GitHub discussion was found, and Reddit could not be accessed through the available path.
- After human approval, changed topic proposals to evaluate the first page, then use at most one second search when the playlist remains short. For a requested language, that search appends its English display name to the topic; it keeps the original ranking first, deduplicates IDs, and reapplies the existing rules. Without a language request, the fallback remains the next page.
- Updated ADR-0005, the changelog and traceability matrix. Added offline tests for query expansion, duplicate handling, no unnecessary fallback, and the two-call ceiling.

## What worked

- The fallback is a bounded query-word heuristic using the existing YouTube provider; it adds no dependency, translation service, ranking model, or extra search beyond the existing two-call maximum.

## What failed or was changed

- A language hint alone did not address a neutral topic such as `F1`. The fallback adds a language word only when the first selection is short.
- Search results remain controlled by YouTube and the existing metadata rules. This is a mitigation, not a guarantee of matching videos.
- Local test execution was blocked because Node.js is unavailable in this environment, and VS Code has no test controller. The Problems tool reported no TypeScript errors; `git diff --check` passed.

## Human review

Pending: pull request review.

## Related

- [ADR-0005](../../../docs/adr/0005-playlist-rules-and-selection.md)
- [Traceability matrix](../../../docs/traceability.md)

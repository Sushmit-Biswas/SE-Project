---
title: "YouTube input identifiers and API errors"
type: research
author: Sasipreetam Sajja
created: 2026-11-27
tags: [research, lane-b]
status: inbox
sources:
  - url: https://developers.google.com/youtube/data/reference/rest/v3/channels/list
    accessed: 2026-11-27
  - url: https://developers.google.com/youtube/data/reference/rest/v3/errors
    accessed: 2026-11-27
  - url: https://developers.google.com/youtube/data/reference/rest/v3/core_errors
    accessed: 2026-11-27
  - url: https://developers.google.com/youtube/data/reference/rest/v3/videos/list
    accessed: 2026-11-27
requirements: [FR-01, FR-03, FR-13, NFR-04, NFR-06]
---

# YouTube input identifiers and API errors

## Summary

Validate user input locally before spending quota. Resolve handles using the official channels endpoint. Preserve the distinction between invalid syntax, an unavailable resource and an unsuccessful API request.

## Key points

- Proposed conservative parser: video ID `[A-Za-z0-9_-]{11}`; channel ID `UC[A-Za-z0-9_-]{22}`; these are conventional patterns, not a documented guarantee of future identifier formats.
- Accept HTTPS watch links with one `v`, youtu.be links, `/shorts/`, `/live/`, `/embed/`, channel `/channel/ID` and `/@handle`. Exact host allowlist; reject credentials, nonstandard ports, duplicate selectors, unsupported legacy/custom paths and malformed encodings. Never fetch the supplied URL.
- Handle validation: nonempty bounded Unicode string, reject whitespace/control characters and separators; let `channels.list(forHandle=...)` determine existence. Do not assume ASCII-only handles.
- `quotaExceeded` indicates quota exhaustion; `youtubeSignupRequired` signals an account without a YouTube channel; `videoNotFound` or empty ID lookup means unavailable video, not a successful summary.
- Map 401/insufficient permission, 403 reasons, 429, timeouts and 5xx separately; never return raw credential-bearing request URLs or error bodies.

## Relevance to the project

[FR-01](../../docs/srs/SRS.md#fr-01--video-summary), [FR-03](../../docs/srs/SRS.md#fr-03--similar-channels), [FR-13](../../docs/srs/SRS.md#fr-13--errors), [NFR-04](../../docs/srs/SRS.md#nfr-04--limit-requests), [NFR-06](../../docs/srs/SRS.md#nfr-06--reliability)

- FR-01/03: normalize IDs and handles before provider calls.
- FR-13: typed failures with actionable messages; coordinate canonical envelope with Lane A.
- NFR-04/06: input size limits, timeout, negative tests, no automatic write retry.

## Open questions / to verify

- Confirm supported URL variants with team; use fixture tests for malicious hosts, missing IDs, empty responses and each error category.

## Related

- [[stage-1-requirements]]
- [[youtube-api-read-methods]]

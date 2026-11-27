---
title: "YouTube API read methods"
type: research
author: Sasipreetam Sajja
created: 2026-11-27
tags: [research, lane-b]
status: inbox
sources:
  - url: https://developers.google.com/youtube/data/reference/rest/v3/videos/list
    accessed: 2026-11-27
  - url: https://developers.google.com/youtube/data/reference/rest/v3/search/list
    accessed: 2026-11-27
  - url: https://developers.google.com/youtube/data/reference/rest/v3/channels/list
    accessed: 2026-11-27
  - url: https://developers.google.com/youtube/data/reference/rest/v3/playlistItems/list
    accessed: 2026-11-27
requirements: [FR-01, FR-02, FR-03, NFR-04, NFR-05]
---

# YouTube API read methods

## Summary

Search returns candidate IDs and snippets, not complete video details. Hydrate candidates with videos.list and use channels.list for channel metadata. The uploads playlist offers a bounded way to inspect recent uploads without spending search calls.

## Key points

- `videos.list`: request `snippet,contentDetails,status`; select ID, title, channel, description, tags, publish date, live status, language, duration and availability fields. Batch up to 50 IDs as a proposed application bound; do not use `maxResults` with the ID filter.
- `search.list`: `part=snippet`, `type=video` or `channel`, `q`, `maxResults` up to 50, `pageToken` for additional pages. Search IDs appear in `id.videoId` or `id.channelId`.
- `channels.list`: `snippet,contentDetails`; use `id` or `forHandle`, not both. The uploads playlist ID is in `contentDetails.relatedPlaylists.uploads`.
- `playlistItems.list`: `contentDetails,snippet`, `playlistId`, up to 50 items per page, `nextPageToken`; use video IDs to obtain authoritative video metadata.
- Use `fields` projections to reduce payload, not as a quota discount. Empty successful results and transport/API failures are distinct.

## Relevance to the project

[FR-01](../../docs/srs/SRS.md#fr-01--video-summary), [FR-02](../../docs/srs/SRS.md#fr-02--similar-videos), [FR-03](../../docs/srs/SRS.md#fr-03--similar-channels), [NFR-04](../../docs/srs/SRS.md#nfr-04--limit-requests), [NFR-05](../../docs/srs/SRS.md#nfr-05--easy-testing)

- FR-01: retrieve one video and label the summary metadata-only.
- FR-02: search with at most five title/tag words, hydrate at most 50 candidates, remove source and live/upcoming videos.
- FR-03: retrieve candidate channels and sample uploads; exclude the source channel.
- NFR-04/05: cap pages and payloads; normalize responses behind a mockable provider.

## Open questions / to verify

- Confirm exact field projections and missing-field fixtures before integration.

## Related

- [[stage-1-requirements]]
- [[youtube-quota-costs]]

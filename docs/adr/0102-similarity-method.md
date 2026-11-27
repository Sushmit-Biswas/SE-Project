# ADR-0102: Metadata similarity method

- **Date:** 2026-11-27
- **Requirements:** FR-02, FR-03, FR-04, NFR-03, NFR-04
- **Issue / PR:** Pending assignment (Lane B design PR)

## Context

The SRS and development plan require Lane B to document this decision before implementation. This is a proposed design for team review; ADR number is provisional to avoid conflicting with parallel work.

## Decision

Propose deterministic text matching, with TF-IDF cosine as an experimental synthetic-fixture baseline. **Live ranking blocked pending policy review:** YouTube Developer Policies III.E.4.h restrict derived data/metrics. Do not treat disclosure alone as permission. Team must obtain a compliant interpretation or agree a scope revision with instructor; do not silently weaken the SRS.

Video pipeline: parse source, load metadata, choose at most five distinct informative title/tag words (stable order), query type=video, at most two search pages per workflow. Deduplicate and exclude source, hydrate at most 50 candidates, reject live/upcoming and unavailable videos. Tokenize normalized Unicode lowercase title/tags/description; rank by proposed cosine with ID tie-break and shared-term explanation. Return default 10, maximum 25. Summary uses metadata only.

Channel pipeline: resolve ID/handle; use channel title/description and up to three recent uploads (proposed bound) as text. Search type=channel, deduplicate, exclude source, hydrate bounded candidate pool (proposed 10), sample up to three uploads each from uploads playlists, batch video metadata and compare text. Return 1–10; missing uploads fall back to channel text and disclose reduced evidence. At most 50 candidate videos per request; avoid search-per-channel. Account recommendations reuse ranking interface only in request memory. No claims of YouTube-related results, transcripts, or quality. Zero overlap may return no matches; empty search is not upstream failure.

## Options considered

| Option | Pros | Cons |
| --- | --- | --- |
| Proposed design | Bounded, testable, traceable | Requires integration and review |
| YouTube search order only|Low complexity|Does not satisfy documented custom comparison by itself |

## Consequences

Synthetic tests for ties, no overlap, source exclusion, live exclusion and caps; resolve policy before live implementation.

## Brain notes cited (SB-3)

- [similarity-tfidf-cosine](../../brain/inbox/similarity-tfidf-cosine.md)
- [Quota costs](../../brain/inbox/youtube-quota-costs.md)
- [Input and errors](../../brain/inbox/youtube-ids-and-errors.md)

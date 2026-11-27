# ADR-0102: Metadata similarity method

- **Date:** 2026-11-27
- **Requirements:** FR-02, FR-03, FR-04, NFR-03, NFR-04
- **Issue / PR:** Pending assignment (Lane B design PR)

## Context

The SRS and development plan require Lane B to document this decision before implementation. This is a proposed design for team review; ADR number is provisional to avoid conflicting with parallel work.

## Decision

Propose deterministic text matching for discovery, with TF-IDF cosine as an internal ordering heuristic. Under the team review interpretation (PR #8), FR-02/FR-03 implementation can proceed as search and discovery rather than analytics. Return ordered results and matched words only; preserve original YouTube metadata and identify the ordering as local, not YouTube-provided. Do not expose, persist or reuse numerical similarity scores as analytics. YouTube Developer Policies III.E.4.h also restrict creation of derived data or metrics from API data; disclosure alone is not an exemption. The proposed internal ordering interpretation is not confirmed by YouTube. If it cannot be justified under the policy, fall back to native YouTube search ordering and discuss any SRS impact with the instructor. No Analytics & Reporting amendment is assumed or pursued.

Video pipeline: parse source, load metadata, choose at most five distinct informative title/tag words (stable order), query type=video, at most two search pages per workflow. Deduplicate and exclude source, hydrate at most 50 candidates, reject live/upcoming and unavailable videos. Tokenize normalized Unicode lowercase title/tags/description; order using internal cosine with ID tie-break and shared-term explanation, subject to the discovery-only policy boundary above. Return default 10, maximum 25. Summary uses metadata only.

Channel pipeline: resolve ID/handle; use channel title/description and up to three recent uploads (proposed bound) as text. Search type=channel, deduplicate, exclude source, hydrate bounded candidate pool (proposed 10), sample up to three uploads each from uploads playlists, batch video metadata and compare text. Return 1–10; missing uploads fall back to channel text and disclose reduced evidence. At most 50 candidate videos per request; avoid search-per-channel. Account recommendations reuse ranking interface only in request memory. No claims of YouTube-related results, transcripts, or quality. Zero overlap may return no matches; empty search is not upstream failure.

## Options considered

| Option | Pros | Cons |
| --- | --- | --- |
| Proposed design | Bounded, testable, traceable | Requires integration and review |
| YouTube search order only|Low complexity|Does not satisfy documented custom comparison by itself |

## Consequences

Use synthetic tests for ties, no overlap, source exclusion, live exclusion and caps. Implement discovery independently of analytics; verify the live ordering boundary before release and use native search ordering if necessary. Do not expose numeric scores.

## Brain notes cited (SB-3)

- [similarity-tfidf-cosine](../../brain/inbox/similarity-tfidf-cosine.md)
- [Quota costs](../../brain/inbox/youtube-quota-costs.md)
- [Input and errors](../../brain/inbox/youtube-ids-and-errors.md)

---
title: "TF-IDF and cosine similarity for discovery"
type: research
author: Sasipreetam Sajja
created: 2026-11-27
tags: [research, lane-b]
status: inbox
sources:
  - url: https://scikit-learn.org/stable/modules/feature_extraction.html#text-feature-extraction
    accessed: 2026-11-27
  - url: https://scikit-learn.org/stable/modules/generated/sklearn.metrics.pairwise.cosine_similarity.html
    accessed: 2026-11-27
  - url: https://developers.google.com/youtube/terms/developer-policies
    accessed: 2026-11-27
requirements: [FR-02, FR-03, FR-04]
---

# TF-IDF and cosine similarity for discovery

## Summary

A bag-of-words representation can compare documents by word overlap. TF-IDF downweights common corpus terms and cosine compares normalized vectors. This is a proposed internal discovery-ordering algorithm, evaluated using synthetic fixtures. The PR #8 review distinguishes discovery ordering from analytics; FR-02/FR-03 implementation can proceed under that design interpretation.

## Key points

- Proposed smoothed IDF: log((1+N)/(1+df))+1. Multiply term count by IDF and normalize each vector to unit L2 norm.
- Cosine = dot(a,b)/(norm(a) norm(b)); define zero-vector similarity as zero. Nonnegative text vectors give scores from 0 to 1.
- Fit vocabulary and IDF on source plus bounded candidates; use the same vocabulary for all vectors in a request.
- Example with unweighted vectors (1,1,0) and (1,0,1): cosine = 0.5. A disjoint vector scores zero.
- Use deterministic tie-breaking by ID. Explain shared terms, not unsupported judgments of video quality.
- Both scikit-learn references were retrieved and checked on 2026-11-27: the feature-extraction guide confirms smoothed IDF and L2 normalization, and the cosine reference confirms the normalized dot product and zero-vector example.
- Policy III.E.4.h prohibits substituting independently computed values for API data and restricts derived data or metrics from API data. Use local text matching solely for discovery ordering; return ordered results and matched words, preserve YouTube metadata, and do not publish or persist scores. The team interpretation is not formal YouTube approval, and disclosure alone does not establish permission.

## Relevance to the project

[FR-02](../../docs/srs/SRS.md#fr-02--similar-videos), [FR-03](../../docs/srs/SRS.md#fr-03--similar-channels), [FR-04](../../docs/srs/SRS.md#fr-04--recommendations)

- FR-02: compare metadata text, not transcripts.
- FR-03: compare channel descriptions and recent-video text.
- FR-04: share ranking interface with Lane A; do not persist account profiles.

## Open questions / to verify

- Confirm the discovery-only interpretation before live release. If the internal ordering is not permitted, use native search ordering and discuss SRS impact with the instructor. No Analytics & Reporting amendment is assumed.

## Related

- [[stage-1-requirements]]
- [[youtube-ids-and-errors]]

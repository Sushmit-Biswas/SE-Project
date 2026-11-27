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

TF-IDF weights terms by frequency and rarity; cosine compares normalized vectors. Use this mathematical method as a synthetic-fixture baseline. For live discovery, compare literal shared words to order bounded candidates and explain matches, without exposing numeric similarity scores or changing API metadata.

## Key points

- Smoothed IDF: log((1+N)/(1+df))+1. Multiply term count by IDF and normalize each vector to unit L2 norm.
- Cosine = dot(a,b)/(norm(a) norm(b)); define zero-vector similarity as zero. Nonnegative text vectors give scores from 0 to 1.
- Fit vocabulary and IDF on source plus bounded candidates; use the same vocabulary for all vectors in a request.
- Example with unweighted vectors (1,1,0) and (1,0,1): cosine = 0.5. A disjoint vector scores zero.
- For live comparison, use stable source-term priority order and compare the presence of each literal term; the first differing match determines order, with ID as the tie-break. Explain actual shared words, not unsupported judgments of video quality. The fixture baseline uses cosine and ID tie-breaking.
- Both scikit-learn references were retrieved and rechecked with AI assistance on 2026-11-27: the feature-extraction guide confirms smoothed IDF and L2 normalization, and the cosine reference confirms the normalized dot product and zero-vector example.
- YouTube Developer Policies III.E.4.h prohibits replacing API data and using API data to create new or derived data or metrics; its disclosure rule applies to information not based on API data. The discovery design treats literal text matching, filtering and ordering as result selection rather than an analytics output. Preserve the API metadata unchanged, identify the order and matched words as local discovery, and return no numeric similarity score, rating, popularity metric, or persisted ranking profile. This is a design interpretation, not an explicit authorization from YouTube. Implement FR-02/FR-03 discovery now; use TF-IDF/cosine on synthetic fixtures as a reproducible comparison baseline, and use direct literal matching (not numerical derived scores) for live discovery. If custom live ordering is found to be incompatible with the policy, retain native search ordering and raise the resulting SRS comparison limitation with the team/instructor. Do not assume or pursue an Analytics & Reporting amendment.

## Relevance to the project

[FR-02](../../docs/srs/SRS.md#fr-02--similar-videos), [FR-03](../../docs/srs/SRS.md#fr-03--similar-channels), [FR-04](../../docs/srs/SRS.md#fr-04--recommendations)

- FR-02: compare metadata text, not transcripts.
- FR-03: compare channel descriptions and recent-video text.
- FR-04: share discovery comparison interface with Lane A; do not persist account profiles or expose derived scores.

## Open questions / to verify

- Validate the live discovery behavior against the documented boundary. If custom live ordering is found incompatible, use native search ordering and record the SRS comparison limitation with the team/instructor.

## Related

- [[stage-1-requirements]]
- [[youtube-ids-and-errors]]

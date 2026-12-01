# ADR-0011: Metadata similarity method

- **Date:** 2026-11-27
- **Requirements:** FR-02, FR-03, FR-04, NFR-03, NFR-04
- **Issue / PR:** [#8](https://github.com/Sushmit-Biswas/SE-Project/pull/8)

## Context

FR-02/03 require bounded discovery, comparison with a source and a short explanation for each result; FR-04 reuses the discovery strategy. Native search is useful for candidate retrieval but does not compare every candidate with the source. The two-search and 50-candidate caps favor inexpensive, deterministic text processing over embeddings or another service. YouTube Developer Policies III.E.4.h also constrain derived data and metrics, so internal comparison must not become a published analytics product.

## Decision

YouTube Developer Policies III.E.4.h prohibits replacing API data and using API data to create new or derived data or metrics; its disclosure rule applies to information not based on API data. The discovery design treats literal text matching, filtering and ordering as result selection rather than an analytics output. Preserve the API metadata unchanged, identify the order and matched words as local discovery, and return no numeric similarity score, rating, popularity metric, or persisted ranking profile. This is a design interpretation, not an explicit authorization from YouTube. Implement FR-02/FR-03 discovery now; use TF-IDF/cosine on synthetic fixtures as a reproducible comparison baseline, and use direct literal matching (not numerical derived scores) for live discovery. If custom live ordering is found to be incompatible with the policy, retain native search ordering and raise the resulting SRS comparison limitation with the team/instructor. Do not assume or pursue an Analytics & Reporting amendment.

Video pipeline: parse source, load metadata, choose at most five distinct informative title/tag words (stable order), query type=video, at most two search pages per workflow. Deduplicate and exclude source, hydrate at most 50 candidates, reject live/upcoming and unavailable videos. Tokenize normalized Unicode lowercase title/tags/description; order by literal shared-word presence: compare candidates in stable source-term priority order, putting a candidate with the first differing matched term ahead of one without it; break ties by canonical ID. Return the actual matched words as the explanation; TF-IDF/cosine is evaluated on synthetic fixtures. Return default 10, maximum 25. Summary uses metadata only.

Channel pipeline: resolve ID/handle; use channel title/description and up to three recent uploads as text. Search type=channel with the up-to-five words most common in the recent uploads' titles and tags (ties keep first-seen order; channel text only when there are no uploads), never starting from the channel's name, because a query led by the name finds only the source channel and leaves nothing after the source is excluded (#34). If that search finds nothing but the source, one broader retry uses up to three words without the words of the channel's name (still at most two searches, FR-11). Deduplicate, exclude source, hydrate bounded candidate pool (10), sample up to three uploads each from uploads playlists, batch video metadata and compare literal text matches. Return 1–10; missing uploads fall back to channel text and disclose reduced evidence. At most 50 candidate videos per request; avoid search-per-channel. Account recommendations reuse the discovery comparison interface only in request memory and follow the same policy boundary. No claims of YouTube-related results, transcripts, or quality. Zero overlap may return no matches; empty search is not upstream failure. The MCP tools do not return a bare empty list: they say in one sentence that nothing similar was found and why (FR-13, #34).

## Options considered

| Option | Pros | Cons |
| --- | --- | --- |
| Local text matching for discovery; TF-IDF/cosine on fixtures (chosen) | Explains shared terms, compares bounded candidate sets and is deterministic; no published derived metric | Lexical overlap misses synonyms; live policy boundary must be respected |
| YouTube search order only | Simplest live path; preserves native order and avoids independent numerical ranking | Does not alone fulfill the SRS source-comparison requirement |
| Embedding/vector similarity | Can recognize semantically related words | Extra dependencies, latency and policy/retention complexity; less transparent reasons |

## Consequences

Use synthetic tests for ties, no overlap, source exclusion, live exclusion and caps. Implement discovery independently of analytics, with native search ordering as the fallback if the policy boundary cannot be justified. Do not expose numeric scores. Document the chosen live ordering and fixture baseline in tests; raise any SRS comparison limitation rather than claiming an unsupported feature.

## Brain notes cited (SB-3)

- [similarity-tfidf-cosine](../../brain/inbox/similarity-tfidf-cosine.md)
- [Quota costs](../../brain/inbox/youtube-quota-costs.md)
- [Input and errors](../../brain/inbox/youtube-ids-and-errors.md)

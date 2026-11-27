# Lane B — Provider and discovery design

Owner: Sasipreetam Sajja (BT2024124). Proposed for review; no implementation or live API calls.

## Component/class view (SE-2)

```mermaid
classDiagram
  class DiscoveryService {
    +summariseVideo(input)
    +findSimilarVideos(input, limit)
    +findSimilarChannels(input, limit)
  }
  class YouTubeProvider {
    <<interface>>
    +videosByIds(ids, ctx)
    +search(query, ctx)
    +channelsByIds(ids, ctx)
    +channelByHandle(handle, ctx)
    +playlistItems(id, page, ctx)
  }
  class LiveProvider
  class FixtureProvider
  class QuotaTracker {
    +reserve(method, workflow)
    +snapshot()
  }
  class PublicCache {
    +get(key)
    +put(key, value)
    +clear()
  }
  class InputParser
  class RankingStrategy
  DiscoveryService --> InputParser
  DiscoveryService --> YouTubeProvider
  DiscoveryService --> RankingStrategy
  YouTubeProvider <|.. LiveProvider
  YouTubeProvider <|.. FixtureProvider
  LiveProvider --> QuotaTracker
  LiveProvider --> PublicCache
```

## Similar-video sequence (FR-02)

```mermaid
sequenceDiagram
  participant T as MCP tool (A)
  participant D as Discovery (B)
  participant P as Provider (B)
  participant Q as Quota (B)
  participant Y as YouTube API
  T->>D: input, result limit
  D->>D: validate and normalize
  D->>P: source metadata
  alt public cache hit
    P-->>D: cached source
  else cache miss
    P->>Q: reserve general unit
    Q-->>P: allowed or typed failure
    P->>Y: videos.list
    Y-->>P: metadata or API error
    P-->>D: normalized metadata
  end
  D->>D: select up to five words
  D->>P: search candidates
  P->>Q: reserve search + workflow slot
  Q-->>P: allowed or typed failure
  P->>Y: search.list
  Y-->>P: candidate IDs
  P-->>D: candidate IDs
  D->>P: hydrate bounded distinct IDs
  P-->>D: normalized metadata
  D->>D: filter and order for discovery (ADR-0102 boundary)
  D-->>T: ranked results or typed error
```

Any denied reservation or API error ends the affected operation with a typed failure; no silent empty success. Hydration uses the same cache/reservation boundary. Similar-channel flow resolves the source, searches channels, reads recent uploads via playlistItems.list and hydrates video IDs in batches. Public cache never holds OAuth account results.

## Data model (conceptual ER)

```mermaid
erDiagram
  CHANNEL ||--o{ VIDEO : publishes
  CHANNEL ||--o| UPLOADS_PLAYLIST : has
  UPLOADS_PLAYLIST ||--o{ VIDEO : references
  WORKFLOW ||--o{ API_ATTEMPT : counts
  QUOTA_DAY ||--o{ API_ATTEMPT : charges
  CHANNEL {
    string id PK
    string title
    string uploadsPlaylistId
  }
  VIDEO {
    string id PK
    string channelId FK
    int durationSeconds
    string liveState
  }
  QUOTA_DAY {
    string pacificDate PK
    int searchUsed
    int generalUsed
  }
  WORKFLOW {
    string id PK
    int searchAttempts
  }
```

Conceptual entities, not a database schema. Persist only quota counters; public metadata is temporary memory, account data request-scoped. API_ATTEMPT represents transient reservation bookkeeping, not a log of account activity.

## Input and integration contract

- SRS §3.2 bounds: videos default 10 / max 25; channels default/max 10; candidate videos max 50; two searches per workflow; account records max 200 per source; engagement playlists max 4; proposals max 15 videos, 1–180 minutes.
- Proposed input cap 2048 characters, timeout 10 seconds per live request, no retry by default. Reject malformed input before provider. Parse ISO 8601 duration into seconds; accept nonnegative day/hour/minute/second components, reject unsupported calendar months/years and malformed values; missing duration stays unknown. Lane C excludes unknown durations when enforcing hard constraints.
- Lane A integrates tools, error model, recommendations/engagement; Lane C owns OAuth and playlist confirmation. Shared provider contracts in [ADR-0101](../adr/0101-provider-interface.md).
- Planned tests: invalid URL/host, IDs, handle resolution, zero results, upstream error, missing duration, live exclusion, duplicate/source exclusion, ranking ties, cache expiry, quota pre-check, Pacific reset and concurrent requests. PR CI uses synthetic fixtures. Live ordering follows ADR-0102; native search ordering is the fallback if the policy boundary cannot be justified.

## Related decisions

- [Similarity](../adr/0102-similarity-method.md)
- [Quota](../adr/0103-quota-tracker.md)
- [Caching](../adr/0104-caching.md)

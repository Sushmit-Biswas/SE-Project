# Lane B — Provider and discovery design

Owner: Sasipreetam Sajja (BT2024124). Design documentation for review; no implementation or live API calls.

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
    +myChannel(ctx)
    +createPrivatePlaylist(title, ctx)
    +insertPlaylistItem(playlistId, videoId, ctx)
  }
  class ProviderFailure {
    +category
    +reason
    +httpStatus
  }
  class LiveProvider
  class FixtureProvider
  class QuotaTracker {
    +reserve(bucket, units, workflow)
    +consume(reservation, method)
    +release(reservation)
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
  YouTubeProvider ..> ProviderFailure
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
    P->>Q: reserve general 1 unit
    Q-->>P: reservation or typed failure
    P->>Q: consume reserved unit before dispatch
    Q-->>P: consumed or typed failure
    P->>Y: videos.list
    Y-->>P: metadata or API error
    P-->>D: normalized metadata
  end
  D->>D: select up to five words
  D->>P: search candidates
  P->>Q: reserve search 1 unit + workflow slot
  Q-->>P: reservation or typed failure
  P->>Q: consume reserved unit before dispatch
  Q-->>P: consumed or typed failure
  P->>Y: search.list
  Y-->>P: candidate IDs
  P-->>D: candidate IDs
  D->>P: hydrate bounded distinct IDs
  P-->>D: normalized metadata
  D->>D: filter and order by literal shared words (ADR-0011)
  D-->>T: ordered results and matched words or typed error
```

Only successful reservations/consumption continue to the API calls shown. Any denial or API error ends the affected operation with a typed failure; no silent empty success. Each single-call reservation releases any unused units in `finally`; a playlist workflow owns and releases its shared reservation. Hydration uses the same cache/reservation boundary. Similar-channel flow resolves the source, builds search words from its recent uploads (not its name, with one broader retry, #34), searches channels, reads recent uploads via playlistItems.list and hydrates video IDs in batches. Public cache never holds OAuth account results.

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
    int heldSearch
    int heldGeneral
  }
  WORKFLOW {
    string id PK
    int searchAttempts
  }
```

Conceptual entities, not a database schema. Persist only quota counters; public metadata is temporary memory, account data request-scoped. API_ATTEMPT represents transient reservation bookkeeping, not a log of account activity. The used counters include held and consumed units; held counters track the outstanding subset. The quota file uses the same protected app-data folder as token/config. A cross-process lock protects atomic counter updates. Lane C reserves `50 + 50 * videoCount + 2` general units once before the confirmed save workflow; all calls consume from that reservation, and `release` in `finally` returns only undispatched units.

## Input and integration contract

- SRS §3.2 bounds: videos default 10 / max 25; channels default/max 10; candidate videos max 50; two searches per workflow; account records max 200 per source; engagement playlists max 4; proposals max 15 videos, 1–180 minutes.
- Input cap 2048 characters, timeout 10 seconds per live request, no retry by default. Reject malformed input before provider. Parse ISO 8601 duration into seconds; accept nonnegative day/hour/minute/second components, reject unsupported calendar months/years and malformed values; missing duration stays unknown. Lane C excludes unknown durations when enforcing hard constraints.
- Lane A integrates tools, error model, recommendations/engagement; Lane C owns OAuth and playlist confirmation. Shared provider contracts in [ADR-0010](../adr/0010-provider-interface.md).
- Planned tests: invalid URL/host, IDs, handle resolution, zero results, upstream error, missing duration, live exclusion, duplicate/source exclusion, ranking ties, cache expiry, quota pre-check, Pacific reset and concurrent requests. PR CI uses synthetic fixtures. Live ordering follows ADR-0011: literal shared-word comparison, no numeric derived scores, TF-IDF/cosine fixture baseline; native search ordering is the fallback if custom ordering is incompatible. Test whole-workflow quota reservations, partial failure release and typed provider reasons.

## Related decisions

- [Similarity](../adr/0011-similarity-method.md)
- [Quota](../adr/0012-quota-tracker.md)
- [Caching](../adr/0013-caching.md)

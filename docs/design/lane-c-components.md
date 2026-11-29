# Lane C components, contracts and playlist selection

Design for Lane C's area (SE-2). Owner: Het Chavadia. It ties together [ADR-0002](../adr/0002-oauth-flow-and-token-storage.md) (sign-in), [ADR-0003](../adr/0003-config-and-secrets.md) (configuration), [ADR-0004](../adr/0004-playlist-proposals-and-confirmation.md) (proposals and confirmation) and [ADR-0005](../adr/0005-playlist-rules-and-selection.md) (rules and selection). Requirements: [FR-06](../srs/SRS.md#fr-06--proposal) to [FR-11](../srs/SRS.md#fr-11--quota), [NFR-01](../srs/SRS.md#nfr-01--keep-keys-and-local-data-safe), [NFR-05](../srs/SRS.md#nfr-05--easy-testing).

Names and the folder layout are provisional until Lane A fixes the server layout and the CLI.

## 1. Components

```mermaid
classDiagram
  class ToolLayer {
    <<Lane A>>
    propose_playlist
    create_playlist
    auth commands
  }
  class ConfigLoader {
    +get(setting)
    +describe()
  }
  class AppPaths {
    +appFolder()
  }
  class AuthService {
    +login(access)
    +status()
    +logout()
    +requireScope(need)
    +getAccessToken(need)
  }
  class TokenStore
  class LoopbackListener
  class OAuthEndpoints {
    <<port>>
  }
  class ProposalService {
    +propose(input)
  }
  class PlaylistRules {
    <<pure functions>>
    +validate(input)
    +filter(candidates, rules)
    +select(eligible, rules)
    +title(input)
  }
  class ProposalStore {
    +save(proposal)
    +load(id)
    +claim(id)
    +release(claimed)
    +sweep()
  }
  class CreatePlaylistWorkflow {
    +create(proposalId)
  }
  class Confirmer {
    <<port>>
    +canConfirm()
    +confirm(message)
  }
  class YouTubeProvider {
    <<Lane B>>
  }
  class QuotaTracker {
    <<Lane B>>
  }
  class DiscoveryService {
    <<Lane B>>
  }
  ToolLayer --> ProposalService
  ToolLayer --> CreatePlaylistWorkflow
  ToolLayer --> AuthService
  ProposalService --> PlaylistRules
  ProposalService --> DiscoveryService
  ProposalService --> YouTubeProvider
  ProposalService --> ProposalStore
  CreatePlaylistWorkflow --> ProposalStore
  CreatePlaylistWorkflow --> AuthService
  CreatePlaylistWorkflow --> Confirmer
  CreatePlaylistWorkflow --> QuotaTracker
  CreatePlaylistWorkflow --> YouTubeProvider
  YouTubeProvider --> AuthService
  AuthService --> TokenStore
  AuthService --> LoopbackListener
  AuthService --> OAuthEndpoints
  AuthService --> ConfigLoader
  TokenStore --> AppPaths
  ProposalStore --> AppPaths
  ConfigLoader --> AppPaths
```

Everything outside Lane C is behind a port, so tests use fakes (NFR-05): a fake OAuth endpoint, a fake provider, a fake confirmer and a temporary app folder (`YOUTUBE_MCP_HOME`).

## 2. Contracts (TypeScript notation, not implemented)

**Auth, used by Lane B's provider and by the workflow** (ADR-0002):

```ts
type Access = "read" | "write";
type AuthErrorCode = "NO_TOKEN" | "TOKEN_EXPIRED_OR_REVOKED" | "SCOPE_MISSING";

interface AuthService {
  login(access: Access): Promise<void>; // CLI command, opens the browser
  status(): Promise<{ signedIn: boolean; scopes: string[] }>; // never a token
  logout(): Promise<void>;
  requireScope(need: Access): Promise<void>; // throws AuthError, spends no quota
  getAccessToken(need: Access): Promise<string>; // refreshes in memory, throws AuthError
}
```

The provider's `CallContext` carries an opaque reference. The live adapter calls `getAccessToken` and never stores the token.

**Confirmation** (ADR-0004):

```ts
type Confirmation = "accepted" | "declined" | "cancelled" | "unavailable";

interface Confirmer {
  canConfirm(): boolean; // client declared form-mode elicitation
  confirm(message: string): Promise<Confirmation>; // "accepted" only for accept AND confirm === true
}
```

**Proposal store** (ADR-0004):

```ts
interface ProposalStore {
  save(p: NewProposal): Promise<Proposal>;
  load(id: string): Promise<Proposal | undefined>; // UUID check, schema check, expiry; deletes expired
  claim(id: string): Promise<ClaimedProposal | undefined>; // atomic rename, undefined if already used
  release(c: ClaimedProposal): Promise<void>; // deletes the used file
  sweep(): Promise<void>;
}
```

**Tool shapes for Lane A's schema ADR** (provisional names):

```ts
// propose_playlist (read-only)
interface ProposeInput {
  topic?: string;
  sourceVideo?: string;
  targetMinutes: number;
  maxVideoMinutes?: number;
  language?: string;
}
interface ProposeResult {
  proposalId?: string; // absent when there are no matches
  expiresAt?: string;
  title: string;
  rules: { source: unknown; targetMinutes: number; maxVideoMinutes?: number; language?: string; maxVideos: 15 };
  videos: { videoId: string; title: string; durationSeconds: number }[];
  totalSeconds: number;
  shortfallSeconds: number;
  excluded: Record<string, number>;
  notes: string[];
}

// create_playlist (changes the account)
interface CreateInput {
  proposalId: string;
}
interface CreateResult {
  status: "created" | "partial" | "not_created" | "outcome_unknown";
  playlistUrl?: string;
  videos: { videoId: string; result: "inserted" | "skipped" | "failed" | "not_attempted"; reason?: string }[];
  notes: string[];
}
```

**Error types Lane C produces** for Lane A's error model: invalid input, sign-in required, sign-in expired, write access needed, configuration missing, proposal not found or expired, confirmation unavailable, confirmation declined, no channel, quota too low, outcome unknown, partial failure.

**Needed from other lanes:**

- *Lane A:* the CLI layout for `auth` commands, a server factory that injects these dependencies, the error envelope and the tool registration.
- *Lane B:* `myChannel` returning null only for an empty result, `videosByIds`, `createPrivatePlaylist`, `insertPlaylistItem`, typed failures that carry YouTube's `reason`, and a quota tracker with a unit-based `reserve` and a `release`.

## 3. Playlist selection (ADR-0005)

```mermaid
flowchart TD
    start(["propose_playlist input"]) --> validate{"Valid input?<br/>one of topic or source video,<br/>target 1 to 180, language code"}
    validate -- no --> bad["Invalid-input error<br/>(no API call)"]
    validate -- yes --> cand["Load candidates through Lane B<br/>(topic search or similar videos,<br/>at most 2 searches)"]
    cand --> filter["Drop by reason:<br/>unavailable, live or upcoming,<br/>unknown duration, too short,<br/>too long, language mismatch<br/>(stated and different), duplicate"]
    filter --> walk["Walk eligible videos in order"]
    walk --> fit{"Total plus this video<br/>within target and fewer than 15?"}
    fit -- yes --> add["Add video"]
    fit -- no --> skip["Skip, count as did not fit"]
    add --> more{"More videos and<br/>total below target?"}
    skip --> more
    more -- yes --> walk
    more -- no --> any{"Any videos selected?"}
    any -- no --> none["Result: no matching videos<br/>(no proposal saved)"]
    any -- yes --> save["Save proposal (ADR-0004)<br/>and return result with<br/>shortfall and dropped counts"]
```

**Worked example.** Target 60 minutes, maximum video length 20 minutes, language `en`. Candidates in order:

| # | Video | Length | Language | Outcome | Running total |
| --- | --- | --- | --- | --- | --- |
| 1 | A | 25 min | en | dropped, too long | 0 |
| 2 | B | 12 min | en | added | 12 |
| 3 | C | 18 min | en | added | 30 |
| 4 | D | 15 min | fr | dropped, language mismatch | 30 |
| 5 | E | 20 min | en | added | 50 |
| 6 | F | 14 min | en | skipped, would reach 64 | 50 |
| 7 | G | 8 min | en | added | 58 |
| 8 | H | 5 min | en | skipped, would reach 63 | 58 |

The playlist is B, C, E, G for 58 minutes. The result says it is 2 minutes short, with one video dropped as too long, one for language and two that did not fit.

## 4. Proposed code layout

Provisional, until Lane A fixes the server layout.

```text
src/config/    config loader, app paths, redaction
src/auth/      auth service, token store, loopback listener, OAuth endpoints port
src/playlist/  rules (pure), proposal service, proposal store, confirmer, create workflow
```

Start tomorrow with the parts that need no other lane: the app paths and config loader, `PlaylistRules`, and `ProposalStore`. OAuth waits for the CLI layout. `create_playlist` waits for Lane B's provider.

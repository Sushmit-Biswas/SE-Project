# OAuth sign-in sequence

Design diagram for [ADR-0002](../adr/0002-oauth-flow-and-token-storage.md). Requirements: [FR-10](../srs/SRS.md#fr-10--sign-in), [NFR-01](../srs/SRS.md#nfr-01--keep-keys-and-local-data-safe). Source notes: [OAuth PKCE and loopback](../../brain/inbox/oauth-pkce-loopback.md), [OAuth scopes and Testing mode](../../brain/inbox/oauth-scopes-and-testing-mode.md).

Names such as `auth login` are provisional until the CLI layout is fixed.

## 1. First sign-in (read access)

```mermaid
sequenceDiagram
    autonumber
    actor U as User
    participant CLI as Server binary (auth login)
    participant L as Local listener (127.0.0.1, random port)
    participant B as Browser
    participant G as Google (accounts and token endpoints)
    participant F as Token file (app-data folder)

    U->>CLI: auth login
    CLI->>CLI: create code_verifier, code_challenge (S256), random state
    CLI->>L: start listener on a free port
    CLI->>B: open authorization URL (scope youtube.readonly)
    B->>G: user signs in and consents
    G->>B: redirect to 127.0.0.1:port with code and state
    B->>L: GET callback
    L->>CLI: code and state
    alt state matches and first callback
        CLI->>G: POST token endpoint (code, code_verifier)
        G-->>CLI: access token, refresh token, granted scope
        CLI->>F: write refresh token and scopes (mode 0600)
        L-->>B: page - you can close this tab
        CLI->>L: close listener
        CLI-->>U: signed in (scopes shown, no token shown)
    else state mismatch, error, second request or 120 s timeout
        CLI->>L: close listener
        CLI-->>U: sign-in failed, nothing stored
    end
```

## 2. Using a tool (token refresh and failure states)

```mermaid
sequenceDiagram
    autonumber
    actor U as User
    participant C as MCP client
    participant S as MCP server (stdio)
    participant F as Token file
    participant G as Google token endpoint
    participant Y as YouTube API

    U->>C: ask for recommendations
    C->>S: tools/call get_recommendations
    S->>F: read stored token and scopes
    alt no token file
        S-->>C: error - sign-in required, run auth login
    else scope too small for this tool
        S-->>C: error - write access needed, run auth login --write
    else token present
        S->>G: refresh (access token kept in memory only)
        alt refresh succeeds
            G-->>S: access token, expires_in
            S->>Y: API call
            Y-->>S: data
            S-->>C: result
        else invalid_grant (expired or revoked, 7 days in Testing mode)
            S->>F: delete stored token
            S-->>C: error - sign-in expired, run auth login
        end
    end
    C-->>U: show result or the instruction
```

## 3. Adding write access (second full sign-in)

```mermaid
sequenceDiagram
    autonumber
    actor U as User
    participant CLI as Server binary (auth login --write)
    participant G as Google
    participant F as Token file

    U->>CLI: auth login --write
    CLI-->>U: explains what write access allows
    CLI->>G: new authorization with youtube.readonly and youtube.force-ssl (same flow as diagram 1)
    G-->>CLI: new refresh token and granted scopes
    CLI->>F: replace stored token
    CLI->>G: revoke previous refresh token (best effort)
    CLI-->>U: write access enabled
```

Incremental authorization is not available to desktop apps, so step 3 repeats the whole sign-in with the full scope list.

## 4. Sign out

```mermaid
sequenceDiagram
    autonumber
    actor U as User
    participant CLI as Server binary (auth logout)
    participant G as Google revoke endpoint
    participant F as Token file

    U->>CLI: auth logout
    CLI->>G: revoke refresh token
    CLI->>F: delete token file
    CLI-->>U: signed out
```

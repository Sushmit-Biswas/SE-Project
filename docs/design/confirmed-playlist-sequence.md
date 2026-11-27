# Confirmed playlist creation

Design diagrams for [ADR-0004](../adr/0004-playlist-proposals-and-confirmation.md). Requirements: [FR-06](../srs/SRS.md#fr-06--proposal), [FR-07](../srs/SRS.md#fr-07--playlist-rules), [FR-08](../srs/SRS.md#fr-08--confirm-before-creating), [FR-09](../srs/SRS.md#fr-09--check-before-creating), [FR-11](../srs/SRS.md#fr-11--quota), [NFR-03](../srs/SRS.md#nfr-03--treat-video-details-as-data). Source notes: [MCP Elicitation](../../brain/inbox/mcp-elicitation-form-mode.md), [YouTube playlist write API](../../brain/inbox/youtube-playlist-write-api.md).

Tool names are provisional until the tool list is fixed.

## 1. Proposing a playlist (no change to the account)

```mermaid
sequenceDiagram
    autonumber
    actor U as User
    participant C as MCP client
    participant S as MCP server
    participant Y as YouTube API
    participant P as proposals folder

    U->>C: ask for a playlist (topic or source video, target length, optional limits)
    C->>S: tools/call propose_playlist
    S->>Y: public reads (search, videos.list)
    Y-->>S: video details (treated as data)
    S->>S: apply rules (at most 2 search calls), drop live and upcoming videos, sanitise titles, build ordered list
    S->>P: sweep expired files, then save proposal atomically (uuid id, title, 30 minute expiry)
    S-->>C: proposal id, title, rules used, ordered videos with lengths, total length
    C-->>U: show the proposal
```

## 2. Creating the playlist after confirmation

```mermaid
sequenceDiagram
    autonumber
    actor U as User
    participant C as MCP client
    participant S as MCP server
    participant P as proposals folder
    participant Y as YouTube API

    U->>C: create this playlist (proposal id)
    C->>S: tools/call create_playlist (proposal id only)
    S->>S: id must match the UUID pattern (else not found, no disk access)
    S->>P: read and validate proposal
    alt missing, invalid or expired (expired file is deleted)
        S-->>C: error - not found or expired, propose again
    else valid
        S->>S: check token and write scope (else run auth login --write)
        S->>S: check client declared form-mode elicitation
        S->>S: estimate cost 50 + 50 x videos + 2 and reserve it in the local budget
        alt a check fails
            S-->>C: error naming the problem and the next step (nothing spent)
        else all pass
            S->>Y: channels.list mine=true
            alt API error (sign-in, quota, timeout)
                S-->>C: error in its own category, stop
            else empty result (no channel)
                S-->>C: error - create a YouTube channel first
            else channel found
                S->>Y: videos.list (re-check availability)
                Y-->>S: which videos are still available
                alt none available
                    S-->>C: error - no available videos, nothing created
                else some or all available
                    S->>C: elicitation/create (message with id, title, exact list, private playlist, schema confirm without default)
                    C->>U: show form
                    U-->>C: accept, decline or cancel
                    C-->>S: action and content (or timeout)
                    alt accept and confirm is true
                        S->>S: is expiresAt still in the future
                        alt expired while the form was open
                            S->>P: delete proposal file
                            S-->>C: error - expired, propose again
                        else still valid
                            S->>P: claim proposal (rename to used)
                            alt claim fails with file missing (already used)
                                S-->>C: error - not found, expired or already used
                            else claim fails for another reason
                                S-->>C: error - could not claim, nothing created
                            else claim succeeds
                                S->>Y: playlists.insert (private)
                                alt insert fails or times out
                                    S->>P: delete used proposal file
                                    S-->>C: outcome unknown, check your YouTube account, no retry
                                else playlist id returned
                                    loop each video in order
                                        S->>Y: playlistItems.insert
                                        Y-->>S: inserted or error
                                    end
                                    S->>P: delete used proposal file
                                    S-->>C: playlist link and per-video result (inserted, skipped, failed, not attempted)
                                end
                            end
                        end
                    else decline, cancel, confirm false, invalid answer or timeout
                        S-->>C: not created, proposal stays open until it expires
                    end
                end
            end
        end
    end
    C-->>U: show the result
```

Inside the loop, only `videoNotFound` and `videoAlreadyInAnotherSeriesPlaylist` let the loop continue. Any other error, such as quota, sign-in or network, stops it, and the remaining videos are reported as not attempted. The playlist is never deleted and no write is retried automatically.

## 3. Life of a proposal file

```mermaid
stateDiagram-v2
    [*] --> Open: propose_playlist saves file atomically
    Open --> Open: decline or cancel (kept)
    Open --> Claimed: accepted and still valid, rename to used (before any write)
    Open --> Deleted: expired (removed when read, at start, or at the next sweep)
    Claimed --> Deleted: workflow ends (success or failure)
    Claimed --> Deleted: leftover found at next sweep (process died)
    Deleted --> [*]
```

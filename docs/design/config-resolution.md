# Configuration resolution

Design diagram for [ADR-0003](../adr/0003-config-and-secrets.md). Requirements: [NFR-01](../srs/SRS.md#nfr-01--keep-keys-and-local-data-safe), [FR-10](../srs/SRS.md#fr-10--sign-in), [FR-13](../srs/SRS.md#fr-13--errors). Source note: [MCP server configuration and secrets](../../brain/inbox/mcp-server-config-and-secrets.md).

Setting names and the app folder name are provisional until the team confirms them.

## 1. Where one setting comes from

The same steps run for each setting (API key, OAuth client ID, OAuth client secret).

```mermaid
flowchart TD
    start(["A tool or command needs a setting"]) --> env{"Environment variable set,<br/>not empty, not an unexpanded placeholder?"}
    env -- yes --> useEnv["Use the environment value<br/>(source = environment)"]
    env -- no --> file{"config.json exists and has<br/>a usable value?"}
    file -- yes --> useFile["Use the file value<br/>(source = file)"]
    file -- no --> missing["Setting is missing"]
    missing --> err["Return a configuration error:<br/>name the setting and both ways to set it<br/>(never print a value)"]
    useEnv --> ok(["Continue"])
    useFile --> ok
```

## 2. What each step needs

```mermaid
sequenceDiagram
    autonumber
    actor U as User
    participant C as MCP client
    participant S as MCP server
    participant P as Path helper and config loader
    participant F as App folder (config.json, token.json)

    U->>C: use a public tool (video summary)
    C->>S: tools/call
    S->>P: need apiKey
    P->>F: read config.json (only if env variable is not usable)
    alt apiKey found
        S-->>C: result (key never in output or logs)
    else missing
        S-->>C: error - API key missing, set YOUTUBE_API_KEY or apiKey in config path
    end

    U->>S: auth status (command)
    S->>P: read all settings and file permissions
    S-->>U: each setting is set or missing, with its source (no values)
    opt folder or file readable by other users (Linux, macOS)
        S-->>U: warning - tighten permissions
    end
```

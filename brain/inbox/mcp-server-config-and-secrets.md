---
title: MCP server configuration, environment variables and local config folders
type: research
author: Het Chavadia
created: 2026-11-26
tags: [research, mcp, configuration, secrets, api-key]
status: inbox
sources:
  - url: https://code.claude.com/docs/en/mcp
    accessed: 2026-11-26
    section: "Add a local stdio server, environment variables"
  - url: https://specifications.freedesktop.org/basedir/latest/
    accessed: 2026-11-26
  - url: https://developers.google.com/youtube/registering_an_application
    accessed: 2026-11-26
requirements: [NFR-01, NFR-02, FR-10]
---

# MCP server configuration, environment variables and local config folders

## Summary

An MCP client starts our stdio server as a child process. The two usual ways to give it settings are environment variables set in the client's server entry, or a config file the server reads itself. Environment variables are easy but end up in the client's own config file, often in plain text and sometimes inside a project, which is where NFR-01 says keys must not be. A file in the user's application folder keeps keys outside the project and next to the token file. This note records what the sources say, so ADR-0003 can pick between the two.

## Key points

**How clients pass environment variables (Claude Code docs)**

- Command line: `claude mcp add --env KEY=value --transport stdio <name> -- <command>`. JSON form: an `env` object in `add-json`. Project file form: an `env` field in `.mcp.json`.
- `.mcp.json` values can reference the shell with `${VAR}` or `${VAR:-default}`. That file is meant to be **shared with teammates** (project scope), so a literal key there would be committed.
- An unset `${VAR}` with no default does **not** stop the server from loading. Claude Code warns, and passes the **literal text** `${VAR}` through. Our server must treat a value that still looks like `${...}` as missing.
- A setting can make stdio servers start with only a safe baseline environment plus the entry's own `env` (`CLAUDE_CODE_MCP_ALLOWLIST_ENV`). So variables from the user's shell may **not** reach the server in some setups. A config file does not depend on this.
- Other clients were **not checked**. (UNVERIFIED)

**Where to keep a config file**

- Linux: the XDG Base Directory spec says `$XDG_CONFIG_HOME` is the base for user-specific configuration and defaults to `$HOME/.config` when unset or empty.
- macOS (`~/Library/Application Support/`) and Windows (`%APPDATA%`) are the usual per-user locations from general knowledge. Not read from an official source in this session. (UNVERIFIED)

**API key versus OAuth client (YouTube docs)**

- An API key is for requests that only read public data. Private user data needs an OAuth 2.0 client ID.
- Google advises restricting a key before production use (application or API restrictions). The details of each restriction type were not retrieved.

## Relevance to the project

- [NFR-01](../../docs/srs/SRS.md#nfr-01--keep-keys-and-local-data-safe) and [SRS §3.3](../../docs/srs/SRS.md#33-authorization-and-configuration): keys and tokens stay on the user's computer, never in project files, logs or tool results. A shared `.mcp.json` with a literal key would break this, so documentation must warn against it.
- A config file in the app folder (same place as the token, see [[oauth-pkce-loopback]]) works with every client and does not depend on how the client forwards its environment.
- The "missing key" error test in SRS §7 needs a clear message for an unset or placeholder value.
- Restricting the API key to the YouTube Data API v3 limits the damage if it leaks.

## Open questions / to verify

- Do VS Code Copilot, Cursor and Claude Desktop pass `env` the same way? Check each client's docs.
- Confirm the exact per-user config paths for macOS and Windows from an official source, or use a small helper library and check what it returns.
- Is a restricted API key (API restriction to YouTube Data API v3) accepted by the live API without other settings?

## Related

- [[oauth-pkce-loopback]]
- [[oauth-scopes-and-testing-mode]]
- [[stage-1-requirements]]

# Credentials guide

How to set up the Google credentials the server needs, and where to keep them. This guide contains **no real keys, secrets or tokens**, and you must never add any to the repository, an issue, a chat message or an AI prompt. See [ADR-0003](adr/0003-config-and-secrets.md) for the design and [SRS §3.3](srs/SRS.md#33-authorization-and-configuration) for the requirement.

Until the server has its own command layout, run the commands below as `npm run auth -- <command>` (for example `npm run auth -- status`). Command and setting names may still change. The Google Cloud Console wording changes over time, so check the current screens if a step does not match.

## What you need

| Credential | Used for | Needed for |
| --- | --- | --- |
| API key | Public data: video details, search, channel details | Tools that need no sign-in |
| OAuth client ID (and client secret, if Google shows one) | Signing in to your Google account | Recommendations, engagement analysis, playlist creation |

An API key only reads public data. Anything private, and every change to your account, needs sign-in.

## 1. One Google Cloud project for the team

The team shares one Google Cloud project, so everyone uses the same API quota (10,000 units a day, with `search.list` counted separately). Agree who owns it and schedule live tests and demos so nobody uses up the day's quota.

1. Open the [Google Cloud Console](https://console.cloud.google.com/) and create a project, or select the team's project.
2. In the API Library, enable **YouTube Data API v3**.

## 2. Create and restrict the API key

1. Go to **Credentials**, then **Create credentials**, then **API key**.
2. Open the key's settings and restrict it to **YouTube Data API v3** only. A restricted key does much less harm if it leaks.
3. Copy the key into your local config (step 5). Do not paste it anywhere else.

## 3. Set up sign-in (OAuth)

1. Open the OAuth consent screen. While the project is in **Testing** status, only listed test users can sign in. Add every team member's Google account as a test user.
2. Go to **Credentials**, then **Create credentials**, then **OAuth client ID**, and choose the type **Desktop app**.
3. Copy the client ID, and the client secret if one is shown. Whether the secret is required for a desktop client is still being checked (ADR-0002, open items).

**Testing status has limits:** a sign-in expires after about 7 days, and an account can hold at most 100 sign-ins for one client. If a tool says your sign-in expired, run the sign-in command again. Plan a fresh sign-in shortly before each demo.

## 4. Share the values safely

Pass the shared key and client values to teammates through a private channel the team has agreed on. Never use the repository, issues, pull requests, shared chat history or an AI assistant. If a value is ever exposed, rotate it in the Cloud Console and tell the team.

## 5. Put the values in your local config

The server reads settings from environment variables first, then from `config.json` in its app folder. There are no built-in defaults.

| Platform | App folder |
| --- | --- |
| Linux | `$XDG_CONFIG_HOME/youtube-mcp/` (usually `~/.config/youtube-mcp/`) |
| macOS | `~/Library/Application Support/youtube-mcp/` |
| Windows | `%LOCALAPPDATA%\youtube-mcp\` |

Create `config.json` in that folder with your own values:

```json
{
  "apiKey": "<your API key>",
  "oauthClientId": "<your OAuth client ID>",
  "oauthClientSecret": "<your OAuth client secret, only if required>"
}
```

- The folder should be readable only by you (mode `0700`, file `0600` on Linux and macOS). The server warns if it is not.
- Environment variable names: `YOUTUBE_API_KEY`, `YOUTUBE_OAUTH_CLIENT_ID`, `YOUTUBE_OAUTH_CLIENT_SECRET`. Use them for quick trials, tests and CI.
- **Do not put a literal key in a shared `.mcp.json`.** That file is meant to be committed and shared, so the key would be published.
- If an environment variable is set to an unexpanded `${NAME}` placeholder, the server treats it as missing.

## 6. Sign in and out

| Command | What it does |
| --- | --- |
| `auth login` | Opens your browser for read access (`youtube.readonly`). If no browser can be opened, it prints a link to open by hand on the same computer. |
| `auth login --write` | A second, full sign-in that adds write access (`youtube.force-ssl`), needed only to create playlists. The command first explains what write access allows. |
| `auth status` | Shows which settings are set or missing, where each came from, and which access you have. It never prints a value or token. |
| `auth logout` | Revokes the sign-in and deletes the stored token. |

Sign-in uses a temporary page on your own computer (`127.0.0.1`, a random port) that closes after one use. Tokens are stored in the same app folder, never in the project.

## 7. If something goes wrong

| Message says | What to do |
| --- | --- |
| API key missing | Set `YOUTUBE_API_KEY` or `apiKey` in `config.json`. |
| OAuth client missing | Set the client ID, and the secret if required. |
| Sign-in required | Run `auth login`. |
| Sign-in expired or revoked | Run `auth login` again. This happens about every 7 days in Testing status. |
| Write access needed | Run `auth login --write`. |
| "Required YouTube authorization is unavailable" | Your build is older than the sign-in fix (#29). Update, rebuild, restart the client's server, then run `auth login --write` again. |
| `config.json` is not valid JSON | Fix the file. The message never quotes its contents. |

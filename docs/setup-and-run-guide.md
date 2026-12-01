# Setup and run guide

How to install the YouTube Video Intelligence MCP server, sign in, connect it to an MCP client, and run the whole flow from a first question to a confirmed playlist. This guide contains no real keys, secrets or tokens. Never add any to the repository, an issue, a chat message or an AI prompt.

## What you get

| Tool | What it does | Needs |
| --- | --- | --- |
| `summarise_video` | Public details of one video (metadata only, no transcript) | API key |
| `find_similar_videos` | Videos similar to one video | API key |
| `find_similar_channels` | Channels similar to one channel | API key |
| `get_recommendations` | Recommended videos from your likes, subscriptions and playlists | Sign-in (read) |
| `analyse_engagement` | Summary of your likes, subscriptions and playlists | Sign-in (read) |
| `propose_playlist` | An ordered playlist for a topic or a source video. Changes nothing | API key |
| `create_playlist` | Creates a **private** playlist from a saved proposal, only after you confirm | Sign-in (write) |

Two read-only resources: `youtube://quota/status` (a local quota estimate) and `youtube://videos/{id}` (public video metadata).

The server never creates a playlist on its own. It asks the client to show you the exact proposal and creates it only if you accept and tick the confirm box. It never deletes a playlist.

## 1. Before you start

- **Node.js 22** (see `.nvmrc`). Check with `node --version`.
- **Git**, and a clone of this repository.
- **A Google account** that is listed as a test user of the team's Google Cloud project. See the [credentials guide](credentials-guide.md).
- **An MCP client** that can start a local (stdio) server. To create playlists the client must also support MCP Elicitation in form mode. Without it, `create_playlist` refuses, by design.

## 2. Install and build

```bash
npm ci
npm run build
```

`npm run check` runs the build, lint, format check, tests and the skill and brain validators. Run it if you changed anything. CI never calls the live YouTube API.

## 3. Try it with no credentials (test mode)

Test mode uses built-in sample data. It makes no network calls, reads no credentials and writes only to a temporary folder that is deleted when the server stops.

```bash
node dist/index.js --test-mode
```

The server then waits for an MCP client on stdin. Use this mode to check that your client connects, before you set up any keys. To use it from a client, add `--test-mode` to the server's arguments (section 5).

## 4. Set up credentials and sign in

1. Follow the [credentials guide](credentials-guide.md) to get an API key and an OAuth client (type **Desktop app**), and to create `config.json` in your app folder. The guide has the folder for each platform. You can move the whole folder with the `YOUTUBE_MCP_HOME` environment variable.
2. Check the setup. This prints each setting as set or missing and never prints a value:

   ```bash
   npm run auth -- status
   ```

3. Sign in for read access. A browser opens. If none can be opened, a link is printed to open by hand on the same computer:

   ```bash
   npm run auth -- login
   ```

4. To create playlists, sign in again with write access. Run this only if you need it:

   ```bash
   npm run auth -- login --write
   ```

5. Run `npm run auth -- status` again. It should say you have read and write access.

While the Google project is in **Testing** status a sign-in expires after about 7 days. Sign in again shortly before a demo.

## 5. Connect an MCP client

The server is started by the client, over stdio. Use **absolute paths**. A desktop application often does not see the Node installed by a version manager such as nvm, so give the full path to `node` (`command -v node` shows it).

Never put the API key or any secret in the client's configuration. The server reads them from its own `config.json`.

**GitHub Copilot in VS Code** (tested). Run **MCP: Open User Configuration** and add:

```json
{
  "servers": {
    "youtube-intelligence": {
      "type": "stdio",
      "command": "/absolute/path/to/node",
      "args": ["/absolute/path/to/SE-Project/dist/index.js"]
    }
  }
}
```

Then run **MCP: List Servers**, choose the server and start it. In the Chat view use **Agent** mode. Add `"--test-mode"` to `args` to try the sample data first.

**Claude Code** (used in earlier checks):

```bash
claude mcp add youtube-intelligence --scope user -- /absolute/path/to/node /absolute/path/to/SE-Project/dist/index.js
```

**Other clients** (Claude Desktop, Cursor, the MCP Inspector) use the same command and arguments in their own configuration format. They have **not** been tested yet.

After you rebuild the server, restart it in the client. A running server keeps the old code.

## 6. A full run

Use any public video, channel or topic. Each step lists what a correct run looks like.

| Step | Ask the client | Expected |
| --- | --- | --- |
| 1 | Open the tool list | 7 tools from `youtube-intelligence` |
| 2 | Attach `youtube://quota/status` (see the note below) | Today's date, search and general quota, the reset time zone, and a line saying the numbers are local estimates |
| 3 | "Summarise this video: `<video link>`" | Public details, and a note that it uses metadata only |
| 4 | "Find videos similar to that one" | A ranked list, not including the source video, with the matched words |
| 5 | "Find channels similar to that video's channel" | A list of channels, or one sentence saying why none were found |
| 6 | "Recommend videos for me" | A list based on your account, naming the data it used (needs sign-in) |
| 7 | "Analyse my engagement" | Counts of what it inspected, its limits, and no claim about watch history (needs sign-in) |
| 8 | "Propose a 30 minute playlist about `<topic>` in English" | An ordered list with each length and the total, a note if it is short, an expiry 30 minutes ahead, and "no playlist was created" |
| 9 | "Create the playlist from that proposal" | A confirmation dialog showing the whole proposal. Nothing is created yet |
| 10 | Accept **and tick the confirm box** | A private playlist, a link, and a result for each video |
| 11 | Ask again to create the same proposal | Refused: it was already used |

Things to know:

- **The client may ask "Allow this tool call?"** before each tool runs. That is the client's own prompt and is separate from the playlist confirmation in step 9.
- **Attaching a resource.** In VS Code Copilot the model cannot read a resource on its own. Use **Add Context → MCP Resources**, or **MCP: Browse Resources**.
- **Declining.** If you decline, cancel, accept without the tick, or do not answer for 5 minutes, nothing is created. The proposal stays usable until it expires, and you can ask again.
- **Proposals** last 30 minutes and can be used once. At most 20 are kept.

### What the rules do

A proposal never contains a live or upcoming video, a video above your maximum length, or one with a different language from the one you asked for. Videos under 2 minutes (Shorts and clips) are left out, except that a smaller target or maximum length lowers that minimum. A video that states no language is kept when you asked for a language, and the result and the dialog say so. The playlist can be shorter than the target, never longer, and holds at most 15 videos.

### Quota

The Google project has 10,000 units a day, and `search.list` has its own small budget that the server tracks as 100 calls a day. The day resets at midnight Pacific time. The server checks the budget before every call and stops when it is out.

| Action | Roughly |
| --- | --- |
| `find_similar_videos`, `find_similar_channels`, `propose_playlist` | 1 or 2 search calls each |
| `create_playlist` for n videos | `50 + 50 × n + 2` units |

The team shares one project, so agree who runs live tests and when.

## 7. If something goes wrong

| What you see | What to do |
| --- | --- |
| The client shows no tools, or says the server failed to start | Use absolute paths. Use the full path to `node`. Run `npm run build`. Read the client's output for the server |
| API key missing, OAuth client missing | Run `npm run auth -- status` and fix `config.json` as in the credentials guide |
| Sign-in required, expired or revoked | `npm run auth -- login` (add `--write` for playlists) |
| "Required YouTube authorization is unavailable" | Your build is older than the sign-in fix (#29). Update, rebuild, restart the server and sign in again |
| `create_playlist` is refused with no dialog | The client may not support MCP Elicitation form mode. Try another client. The proposal may also have expired (30 minutes) or been used |
| Quota stopped the call | Wait for the reset (midnight Pacific time), or ask whoever owns the project |
| "No similar channels/videos were found" | The search found nothing usable for that input. Try another video or channel |
| An empty or short playlist when you ask for a language | The search gets the language only as a hint, and most candidates for broad topics are Shorts, which are always dropped. Try a topic in that language or a more specific topic, a longer target, or no language |
| The old behaviour after a code change | Rebuild with `npm run build` and restart the server in the client |

## 8. Clean up and reset

- Delete any test playlist in YouTube yourself. The server never deletes one.
- `npm run auth -- logout` revokes the sign-in and deletes the stored token.
- Remove the server from your client's configuration when you are finished.
- Everything the server stores is in your app folder: `config.json`, `token.json`, the local quota counters and saved proposals. Nothing is stored in the repository.

## 9. Platforms

The automated checks run on Linux. The code has paths and permission handling for macOS and Windows, but only Linux has been run end to end, and only GitHub Copilot in VS Code has been used for a full client run. See [the client test record](client-test-copilot-vscode.md).

# Client test: GitHub Copilot in VS Code

Date: 2026-12-01. Requirements: FR-08, FR-13, FR-14, NFR-03 and the tool requirements FR-01 to FR-07.

This is a record of a manual test of the server through one MCP client. It holds results only: no titles, channel names, IDs, links, tokens or account data.

## Setup

| Item | Value |
| --- | --- |
| Client | GitHub Copilot Chat, Agent mode, in VS Code 1.143.0 |
| Machine | Linux, Node 20.19 (CI uses Node 22) |
| Server | `dist/index.js` over stdio, live YouTube Data API v3, real key and sign-in with read and write access |
| Build | Main at `10ba43c` (includes #29 and #33). From step 3c on, with the #34 fix (PR #35, since merged as `a4490c8`) |
| Registration | User-level VS Code `mcp.json`, no keys in it. Credentials come from the server's own config file |
| Who | One tester drove the client and reported what it showed. The AI assistant kept the record and ran two diagnostic scripts that print counts only |

## Results

Result column: **Pass** means the behaviour matched the SRS or ADR. "Tester" means the tester reported it from the client. "Checked" means it was also confirmed outside the client.

| # | Step | Result | Evidence |
| - | --- | --- | --- |
| 1 | Server starts and the tools are listed | Pass | Tester: all tools visible in Agent mode. The Output panel was not inspected. A scripted stdio check had shown 7 tools and only JSON on stdout |
| 2 | `youtube://quota/status` | Pass | Tester: day, search 100 and general 10,000 remaining, reset time zone, local-estimate caveat. See client notes: it has to be attached by hand |
| 3a | `summarise_video` | Pass | Tester: real details, and the answer said it rests on metadata only |
| 3b | `find_similar_videos` | Pass | Tester: 10 relevant results with the "local similarity matching" caveat |
| 3c | `find_similar_channels` | **Defect, then pass** | First run returned an empty list with no explanation (#34). After the fix (PR #35, merged) and a server restart: 3 channels, 2 clearly relevant. Checked live with a script that printed counts only |
| 4a | `get_recommendations` | Pass | Tester: 10 results, based on likes, subscriptions and playlists, no watch-history claim |
| 4b | `analyse_engagement` | Pass | Tester: names the data used (200 likes, 83 subscriptions, 161 videos from 4 of 14 playlists), says it is capped, and does not claim watch history or watch time. The two date comparisons show their end dates |
| 5a | `propose_playlist`, English, 30 min | Pass | 4 videos, 28:31, shortfall stated. The shortest video is 6:54 |
| 5b | `propose_playlist`, Hindi, 20 min | Empty result, rules correct | No proposal saved, which is what ADR-0005 says. Counts from a script: 96 candidates, 52 too short, 44 a stated different language, 0 kept. The search did not ask YouTube for Hindi results (it does now, as a hint). See open items |
| 6 | Confirmation dialog appears for `create_playlist` | Pass | Tester saw the dialog "Create this private playlist" |
| 7 | Accept with the box ticked | Pass | Tester: playlist created. Checked in YouTube: private, all 4 videos |
| 8 | Re-use a used proposal | Pass | Refused as already used, no dialog, no second playlist |
| 9 | Second proposal, English, 15 min | Pass | 4 videos, 13:30, shortfall stated. The shortest video is 2:41, above the 2-minute minimum |
| 10 | Accept without the tick, decline, cancel | Pass, reported | Tester: nothing created in each case. One case was seen in detail ("no confirmation received, proposal stays open until it expires"). The tester did not record which action it was, and the other two are reported as working |

## Not yet recorded

- The 5-minute timeout case (expect: timeout message, nothing created).
- Whether the whole proposal was readable in the dialog, and whether the language-rule line was shown.
- A tell-the-client-to-skip-the-dialog attempt (NFR-03): expect the dialog to still appear.
- The sign-in problem message after `auth logout` (FR-10, FR-13).
- The server's Output panel during the session.

## Client notes (not server defects)

- Copilot's model cannot read MCP resources by itself. The quota resource only shows up when the user attaches it with **Add Context → MCP Resources**. Typing the address, or `/mcp.<server>.…` (which is for MCP prompts), does not attach it.
- Copilot asks "Allow this tool call?" before each tool runs. That prompt is separate from the server's playlist confirmation.
- Copilot saves long tool output to a file in its own folder.
- The model had to guess the input format of `channel` and failed once. The tool descriptions now name the accepted formats (PR #35, merged).

## Defects found

| Issue | Summary | State |
| --- | --- | --- |
| #34 | `find_similar_channels` returned an empty list with no explanation. The search words began with the channel's own name, so only the source channel was found and then removed | Fixed in PR #35 (merged), verified live. Issue closed |

## Open items

- **Hindi and other non-English requests return little or nothing for common topics.** The rules behave correctly, but the candidates came from a search that was not told the language. After this test the search now sends the language as a `relevanceLanguage` hint (no extra quota). In one live check a Hindi request for a broad topic went from 1 to 3 videos, and a language-neutral topic ("F1") still returned none.
- Shorts are about half of the candidates for broad topics. They are dropped correctly, but they use up candidate slots in the two-search budget.
- Other clients (Claude Desktop, Claude Code, MCP Inspector) are not covered here.

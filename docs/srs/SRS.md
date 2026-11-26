# Software Requirements Specification — YouTube Video Intelligence MCP Server

> Markdown copy of [SRS-Final-Revision.docx](SRS-Final-Revision.docx) (v1.1), made so notes and the traceability matrix can link to individual requirement IDs. The submitted `.docx` is the authoritative version; if the two disagree, the `.docx` wins. Changes to requirements must be made in both and recorded in the revision history.

**Final SRS Revision** | 12 November 2026

| **Member** | **Name & Roll Number**        |
|------------|-------------------------------|
| Member 1   | Sushmit Biswas — BT2024038    |
| Member 2   | Sasipreetam Sajja — BT2024124 |
| Member 3   | Het Chavadia — BT2024052      |
| Member 4   | Muawiyah Surve — BT2024068    |

## Revision history

| **Version** | **Date**         | **Author**                    | **Change**                                                                                                                               |
|-------------|------------------|-------------------------------|------------------------------------------------------------------------------------------------------------------------------------------|
| 0.1         | 7 November 2026  | Team                          | Initial version                                                                                                                          |
| 0.2         | 9 November 2026  | Het Chavadia (BT2024052)      | Updated the project scope and API details. Added requirements for quota, OAuth, playlist confirmation, MCP resources, and course stages. |
| 0.3         | 9 November 2026  | Sasipreetam Sajja (BT2024124) | Checked API support, inputs, similarity, validation, and errors. Updated the quota estimates.                                            |
| 0.4         | 9 November 2026  | Muawiyah Surve (BT2024068)    | Made quality requirements easier to test. Added security tests, requirement links, and a review of design choices.                       |
| 1.0         | 9 November 2026  | Sushmit Biswas (BT2024038)    | Combined the team reviews. Checked Sections 1 and 2 and Appendix A. Finalized the project scope and confirmation requirements.           |
| 1.1         | 12 November 2026 | Project team                  | Kept the required project features, shortened the SRS, and replaced the detailed diagrams with four simpler UML diagrams.                |

## 1. Introduction

### 1.1 Purpose

This SRS describes a local Model Context Protocol (MCP) server. It helps an AI client find and review YouTube videos using the official YouTube Data API v3. The team will use this document to build and test the project.

In this document, **shall** means required, **should** means recommended, and **may** means optional. Required features come from the project brief or course work.

### 1.2 Scope

The server shall support five main tasks. It shall find similar videos and channels, recommend videos using account data, analyse available account activity, and suggest and create a playlist after the user confirms it. It shall also provide video summaries for the `video-to-playlist` skill. Summaries use video details, not the video itself.

The server uses public video and channel details. With permission, it can also use liked videos, subscriptions, and playlists. It cannot access YouTube watch history. Similarity and recommendations are estimates. They are not YouTube's own related-video results and do not guarantee quality.

### 1.3 Intended users

| **User**              | **Need**                                                                      |
|-----------------------|-------------------------------------------------------------------------------|
| YouTube account owner | Authorise access, review a playlist proposal, and choose whether to create it |
| MCP client user       | Request discovery and analysis, understand results and limitations            |
| Project team          | Implement, test, document, and demonstrate the server and required skills     |

The MCP client is a separate application. It shows results and asks the user before it calls the tool that creates a playlist.

### 1.4 References

1. *Project Statement: YouTube Video Intelligence MCP Server*, supplied project brief.
2. *The AI-Assisted Software Development Life Cycle (SDLC)*, supplied course brief.
3. YouTube Data API v3 (<https://developers.google.com/youtube/v3>) and quota costs (<https://developers.google.com/youtube/v3/determine_quota_cost>).
4. YouTube API Services policies (<https://developers.google.com/youtube/terms/developer-policies>).
5. Model Context Protocol (<https://modelcontextprotocol.io/specification>) and Agent Skills (<https://agentskills.io>).
6. Google OAuth 2.0 for installed applications (<https://developers.google.com/identity/protocols/oauth2/native-app>).
7. MCP elicitation (<https://modelcontextprotocol.io/specification/2025-11-25/client/elicitation>).
8. YouTube `channels.list` method (<https://developers.google.com/youtube/v3/docs/channels/list>).
9. YouTube `playlists.insert` method (<https://developers.google.com/youtube/v3/docs/playlists/insert>).

Before building the project, the team shall check the latest API details, quota costs, OAuth permissions, and data rules. These details can change.

### 1.5 Team review responsibility

| **Member**                    | **Review focus**                                 |
|-------------------------------|--------------------------------------------------|
| Sushmit Biswas (BT2024038)    | Scope, users, assumptions, and final integration |
| Sasipreetam Sajja (BT2024124) | Public API inputs, discovery, and error handling |
| Het Chavadia (BT2024052)      | Account access and playlist workflow             |
| Muawiyah Surve (BT2024068)    | Quality, testing, security, and documentation    |

## 2. System overview

### 2.1 Product and operating environment

The product is a local TypeScript/Node.js server. It talks to an MCP client over `stdio`, checks tool inputs, calls the YouTube API, and returns results. Tests shall use a mock API provider and sample data.

The project shall first support Node.js 22 LTS. Automated checks for pull requests shall run on Linux. The team shall only claim Windows and macOS support after testing them.

### 2.2 Constraints and assumptions

- The project shall use only the official YouTube Data API v3. It shall not scrape YouTube, use unofficial APIs, or create extra Google Cloud projects to get more quota.
- Google's current default quota gives `search.list` up to 100 calls per day. Other API methods share a different daily budget of 10,000 units. Each search call uses one call from its own budget. The team shall check the quota for its project before building.
- The API does not provide watch history or related-video and related-channel methods.
- Public information uses an API key. Account information and playlist creation need OAuth permission.
- Google OAuth refresh tokens in Testing mode can expire after seven days. The user must be able to sign in again.
- Playlist creation needs a YouTube channel and enough API quota.
- The user is assumed to own the Google account or have permission to use it.
- The MCP client asks the user to confirm a playlist. The server cannot know for sure whether a person saw or approved the request.

### 2.3 Out of scope

The first version will not provide transcripts, full video understanding, watch-history analysis, guaranteed quality ratings, channel recommendations, public or unlisted playlists, or tools to edit and delete playlists. It will support one local user only, not a hosted service.

## 3. External interfaces

### 3.1 MCP tools and resources

The server shall provide these tools. Their input and output fields shall be listed in the developer guide and shared through MCP.

| **Tool**                | **Purpose**                                                | **Access**      |
|-------------------------|------------------------------------------------------------|-----------------|
| `summarise_video`       | Return available video details and part of the description | Public read     |
| `find_similar_videos`   | Rank videos similar to an input video                      | Public read     |
| `find_similar_channels` | Rank channels similar to an input channel                  | Public read     |
| `get_recommendations`   | Suggest videos using selected account data                 | Account read    |
| `analyse_engagement`    | Summarize likes, subscriptions, and playlist activity      | Account read    |
| `propose_playlist`      | Return a playlist proposal without changing the account    | Public read     |
| `create_playlist`       | Create a private playlist from a proposal                  | Changes account |

The server shall provide read-only resources for quota status and video details. It shall mark read-only tools as read-only and `create_playlist` as a tool that changes the user's account. These labels help the client but do not replace the confirmation step.

The server shall use `stdio` to talk to the MCP client. Standard output shall contain only MCP messages. Other messages shall go to standard error. Calls to Google shall use HTTPS. During sign-in, a temporary local web listener shall receive Google's redirect. It shall not carry MCP messages.

### 3.2 Inputs and practical limits

The server shall accept video IDs and common YouTube video links. It shall accept channel IDs, handles, and supported channel links. It shall reject invalid input before calling the API.

To keep requests small and control quota use, the first version shall use these limits:

| **Input or operation**        | **Initial bound**                                                              |
|-------------------------------|--------------------------------------------------------------------------------|
| Similar-video results         | 10 by default, allow 1 to 25                                                   |
| Similar-channel results       | 10 by default, allow 1 to 10                                                   |
| Candidate videos scored       | At most 50 per request                                                         |
| `search.list` requests        | At most 2 per workflow. These use a separate daily quota from other methods.   |
| Account records read          | At most 200 per source                                                         |
| Playlists read for engagement | At most 4                                                                      |
| Proposed playlist             | At most 15 videos, target length 1 to 180 minutes                              |

The team may change these limits after testing and shall record any changes. The server shall not weaken a user's hard limits to fill a playlist.

### 3.3 Authorization and configuration

The server shall explain how to set up the API key and sign in with OAuth. It shall request read access for account analysis and write access for playlist creation. It shall ask for write access as a separate step and explain why it is needed.

The server shall explain how to sign in, allow playlist creation, and sign out. It shall store keys and tokens on the user's computer. It shall not put them in the project files, logs, or tool results.

Public information shall use an API key. Account reads shall request the `youtube.readonly` permission. Playlist creation shall request `youtube.force-ssl` in the separate write-permission step. The user shall be told what each permission allows.

For OAuth, the server shall use Google's installed-app sign-in with PKCE. While signing in, it shall open a temporary local web listener on an available port. The browser shall return the sign-in result to this listener. The server shall then close it. MCP shall continue to use `stdio`. OAuth tokens shall be stored in the user's local application data, not in the project folder.

### 3.4 YouTube API operations

The server shall use only the official API calls needed for each task. Before building, the team shall check the latest API details and quota costs.

| **API operation**                         | **Use**                                                                                |
|-------------------------------------------|----------------------------------------------------------------------------------------|
| `videos.list`                             | Retrieve public video metadata and re-check proposed videos                            |
| `search.list`                             | Find candidate videos                                                                  |
| `channels.list`                           | Find channels, check the signed-in user's channel, and retrieve public channel details |
| `playlistItems.list`                      | Read playlist items or channel uploads                                                 |
| `subscriptions.list`                      | Read authorised subscriptions                                                          |
| `playlists.list`                          | Read the account's playlists                                                           |
| `videos.list` with `myRating=like`        | Read authorised liked videos                                                           |
| `playlists.insert`, `playlistItems.insert`| Create a private playlist and add its videos                                           |

### 3.5 Result content

Tool responses shall use a clear format and include only information needed for the request.

| **Result**              | **Required content**                                                                            |
|-------------------------|-------------------------------------------------------------------------------------------------|
| Video/channel discovery | ID, title, channel where applicable, score or rank, and a short reason                          |
| Recommendation          | Video ID, title, channel, rank, explanation, and profile sources used                           |
| Engagement report       | Measures and date ranges, sources used, and any missing or truncated data                       |
| Playlist proposal       | Proposal ID, title, applied constraints, ordered videos, per-video duration, and total duration |
| Playlist creation       | Playlist link and inserted, skipped, or failed video IDs                                        |

Durations shall be returned in seconds and in a readable form such as `m:ss` or `h:mm:ss`.

## 4. Functional requirements

### 4.1 Video and channel discovery

#### FR-01 — Video summary

The server shall accept a video ID or supported link. It shall return available details such as title, channel, length, publish date, tags, and part of the description. It shall say that the summary uses video details only. It shall give a clear error for invalid input or unavailable videos.

#### FR-02 — Similar videos

Given a video ID or link, the server shall use up to five words from its title and tags to search for similar videos. It shall rank distinct results using video details and a simple documented method, such as matching words. It shall leave out the original video and live or upcoming videos. It shall give a short reason for each result. It shall not claim that YouTube supplied a related-video result.

#### FR-03 — Similar channels

Given a channel ID, handle, or supported link, the server shall return up to 10 similar channels. It shall compare channel and recent-video details, leave out the original channel, and briefly explain each result. It shall not claim that YouTube supplied a related-channel result.

### 4.2 Account recommendations and engagement

#### FR-04 — Recommendations

After the user signs in, the server shall use available liked videos, subscriptions, and playlists to suggest and rank videos. It shall briefly explain each suggestion and name the account data it used. It shall leave out videos already in the selected account data when possible. It shall follow the limits in Section 3.2. If there is not enough account data, it shall say so.

#### FR-05 — Engagement analysis

After the user signs in, the server shall summarize top channels and categories, changes in subscriptions and playlists, and preferred video lengths using available account data. It shall compare time periods only when the data has dates. It shall group liked videos by their publish date, not by the date they were liked. The report shall name the data it used and explain missing or limited results. It shall not suggest that it can see watch history or watch time.

### 4.3 Playlist proposal and creation

#### FR-06 — Proposal

The server shall accept either a topic or a source video, but not both. The user shall provide a target playlist length and may set a maximum video length or language. The target shall be between 1 and 180 minutes. Language shall use a two-letter ISO 639-1 code. The result shall show the rules used, the ordered videos, each video's length, and the total length. It shall say if the playlist is shorter than requested or if there are no matches. This tool shall not change the user's account.

#### FR-07 — Playlist rules

The server shall check the user's playlist settings before calling the API. It shall not include videos that break the user's maximum length or language choice. It shall not include live or upcoming videos. If too few videos match, it shall return a shorter playlist rather than ignore the user's rules.

#### FR-08 — Confirm before creating

Before creating a playlist, the server shall use MCP Elicitation (`elicitation/create` in form mode) to show the exact proposal and ask the user to confirm. The server shall create the playlist only when the client supports form mode and returns an accepted response with a clear yes. If the client does not support form mode, or the user declines or cancels, the server shall not create the playlist. Elicitation asks the client for a user response. The server still cannot prove who gave the response or whether the person saw it. The server shall accept only a proposal that is valid, has not expired, and has not been used. It shall create a private playlist with the available videos in the same order. Proposals shall be saved locally for 30 minutes and marked as used before creation starts.

#### FR-09 — Check before creating

Before creating a playlist, the server shall call `channels.list` with `mine=true` to check that the signed-in user has a YouTube channel. If no channel is returned, it shall stop and tell the user to create a channel. It shall also check that the proposed videos are still available. If none are available, it shall not create a playlist. It shall report the playlist link and the result for each video. It shall report partial failures clearly and shall not delete a playlist automatically.

### 4.4 Common service behavior

#### FR-10 — Sign-in

Account tools shall require valid OAuth permission. If permission is missing, expired, revoked, or too limited, the server shall explain the problem and how to sign in again. Sign-in shall use the temporary local callback described in Section 3.3. Public video details shall not require sign-in.

#### FR-11 — Quota

The server shall track search calls separately from the quota used by other API methods. Before each call, it shall check the matching local budget and stop if there is not enough quota. Each workflow may make at most two search calls. Failed API calls still use quota. The quota resource shall say that its numbers are local estimates and may not include calls from other apps.

#### FR-12 — Data use

The server may save public video details only as long as YouTube's current rules allow. It shall not save personal account data. A saved result does not count as a new API call.

#### FR-13 — Errors

When a tool fails, the server shall say what failed, why, and what the user can do next when known. It shall clearly tell the difference between invalid input, missing data, sign-in problems, quota limits, timeouts, and API errors. It shall not hide an API error by returning an empty successful result.

#### FR-14 — MCP and test mode

The server shall share and check its tool definitions through MCP. It shall provide a test mode that uses sample data and does not need real sign-in or YouTube API calls.

## 5. Data and security requirements

The server uses public video and channel details, account data for the current request, playlist proposals, quota counts, and OAuth keys. It shall use account data only for the requested task and remove it when finished. Tests shall use sample data.

| **Data**        | **Examples**                           | **Handling**                                                                       |
|-----------------|----------------------------------------|------------------------------------------------------------------------------------|
| Public details  | Video ID, title, channel, length, tags | Save only as long as YouTube's rules allow                                         |
| Account data    | Likes, subscriptions, playlist items   | Use for the current request only. Do not save or log it                            |
| Proposal        | Rules, video IDs, expiry time          | Save locally until it expires or is used. Do not include account data              |
| Quota           | Date, API method, estimated cost       | Track search calls separately from other API quota. Label the numbers as estimates |
| Sign-in details | API key, OAuth tokens                  | Store locally. Never log or return them                                            |

#### NFR-01 — Keep keys and local data safe

The team shall not commit, log, or include keys and tokens in test data or tool results. The server shall store sign-in tokens and short-lived proposals in the user's local application folder, outside the project. It shall protect these files from other users where possible. Proposal files shall contain no account data and shall be removed when expired or used.

#### NFR-02 — Privacy

The server shall not save likes, subscriptions, or playlist contents. Logs and automated test output shall not contain real user data.

#### NFR-03 — Treat video details as data

Titles, descriptions, tags, and channel text from YouTube shall not change the user's settings or count as approval.

#### NFR-04 — Limit requests

The server shall limit input size, result count, and number of API pages. It shall request only needed data and use a timeout for live API calls.

#### NFR-05 — Easy testing

YouTube API calls shall use a shared provider so tests can replace live calls with sample responses.

#### NFR-06 — Reliability

Important bug fixes shall have tests to prevent the bug from returning. The server shall show API errors and shall not automatically repeat playlist changes.

## 6. Project skills and engineering deliverables

The course also requires these project tasks. They are not features of the server.

| **ID** | **Requirement**                                                                                                                                                                                                                                                                                                                                                               |
|--------|-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| SK-01  | Create a `local-check` skill that builds the project, runs tests, starts test mode, tries one read-only tool, and reports the results.                                                                                                                                                                                                                                        |
| SK-02  | Create a `video-to-playlist` skill that helps the user summarize a video, find similar videos, review a playlist suggestion, confirm it, create it, and summarize the result. It shall not claim to understand a transcript.                                                                                                                                                    |
| SK-03  | Create `brain-ingest`, `brain-refine`, and `brain-query` skills to add, organize, and find project notes. Save them in `skills/<name>/SKILL.md` using the Agent Skills format.                                                                                                                                                                                                |
| PR-01  | Keep a PARA Second Brain with an index and log. Link notes to each other and to requirements, issues, and pull requests. Add at least 10 research notes by the end of Stage 1 and review the notes at the end of each stage.                                                                                                                                                  |
| PR-02  | Keep project instructions, a development plan, user and developer guides, UML/ER diagrams, design decision records in `docs/adr/`, and a table that links requirements to issues, pull requests, tests, skills, and brain notes. Each design record and skill shall link to at least one brain note.                                                                            |
| PR-03  | Make small, clear commits from each member. Record the branch plan, use GitHub Issues and reviewed pull requests, and show each member's contribution in the Git history. A team member shall review every change made with AI. Record important AI sessions without secrets. Keep a change log and make a release tag.                                                       |
| PR-04  | Pull request checks shall build and lint the project, run tests with sample data, scan for secrets, check skills, and check Second Brain links. Live API checks shall run separately from pull request checks. They may run on a schedule or by hand and shall have a small budget of 500 general quota units and 5 `search.list` calls each time. Run account checks by hand before demos. |
| PR-05  | Check and record the skills before each stage submission. Keep a bug log and link important bugs to tests. Provide the Stage 3 CI plan and results. In Stage 4, demo the project tasks and the `video-to-playlist`, `local-check`, and `brain-query` skills. Trace one requirement from a brain note to a design record, code, and test.                                            |

The team shall not commit secrets or paste sign-in details into AI tools. Each member shall understand the code and documents they approve.

## 7. Verification and acceptance

### 7.1 Required tests

The tests shall cover:

- Unit tests for input checks, video lengths, ranking, playlist rules, and quota use. Include failed API calls.
- Workflow tests using a mock YouTube provider. Include cases where adding some playlist videos fails.
- MCP tests for each of the five project tasks.
- Error tests for bad IDs, missing videos or details, empty account data, bad date ranges, quota limits, expired sign-in, rate limits, and missing API keys.
- Playlist tests for no matches, short results, missing YouTube channel, unavailable videos, and declined confirmation.
- Tests that proposals survive a server restart until they expire and cannot be used after expiry or once used.
- OAuth tests that check the callback stays local, accepts the response once, and closes the listener.
- Security tests for keys, OAuth permissions, untrusted video details, confirmation requests, and test logs without real account data.

Pull-request CI shall use mocks or fixtures and shall not call the live YouTube API.

### 7.2 Acceptance

The first version is ready to demo when:

1. The documented build, lint, and automated test commands pass in CI.
2. Each required feature has a test or can be checked in a demo.
3. A compatible MCP client can discover and invoke the tools and resources.
4. The five project workflows run through the MCP interface using mock data.
5. A playlist is not created from a suggestion alone. The server asks for confirmation through MCP Elicitation and creates it only after an affirmative reply. The client handles the user interface. The server cannot prove who gave the reply.
6. Before an API call, the server checks the right local quota count. Search calls have their own daily limit. Other API calls use the general quota. No keys or real account data appear in the code, test data, or logs.
7. The required skills and project-process deliverables for the current stage have been checked.

## 8. Requirement links

| **Project brief requirement**     | **SRS requirement**            | **Main verification**                            |
|-----------------------------------|--------------------------------|--------------------------------------------------|
| FR-1: Similar videos              | FR-02                          | Ranking unit and MCP end-to-end tests            |
| FR-2: Similar channels            | FR-03                          | Channel ranking and MCP end-to-end tests         |
| FR-3: Recommendations             | FR-04, FR-10                   | Mock account-data and MCP end-to-end tests       |
| FR-4: Engagement analysis         | FR-05, FR-10                   | Aggregation/period tests and MCP end-to-end test |
| FR-5: Playlist creation           | FR-06 to FR-09                 | Playlist rule tests and full propose/create test |
| TQ-1 to TQ-8: testing and quality | Sections 6 and 7               | CI results, skill checks, and bug-fix tests      |
| SDLC and Second Brain tasks       | SK-01 to SK-03, PR-01 to PR-05 | Project review and stage records                 |

The project tracking table shall link requirements to issues, pull requests, tests, skills, and related brain notes.

## 9. Open decisions

| **Decision**                                                                          | **Owner** | **Due**                    |
|---------------------------------------------------------------------------------------|-----------|----------------------------|
| Verify current API quota costs, OAuth scopes, and metadata-retention rules            | Member 2  | Before implementation      |
| Select and test the demo MCP client used for demonstrations, including its confirmation UX | Member 3  | Before Stage 2             |
| Record the reference machine for any performance measurements                         | Member 4  | Before performance testing |

## Appendix A. UML diagrams

These four diagrams show the system, its main tasks and data, and how playlist creation works. They include the OAuth sign-in, quota check, and saved proposal.

### A.1 System context

![a1-system-context](img/a1-system-context.png)

*System context diagram*

### A.2 Use cases

![a2-use-cases](img/a2-use-cases.png)

*Use-case diagram*

### A.3 Main data entities

![a3-data-entities](img/a3-data-entities.png)

*Main data entities*

### A.4 Confirmed playlist workflow

![a4-playlist-workflow](img/a4-playlist-workflow.png)

*Confirmed playlist workflow*

# YouTube Video Intelligence MCP Server

A local [Model Context Protocol](https://modelcontextprotocol.io) server. It lets an AI client discover, analyse and curate YouTube videos for an authorised user through the official YouTube Data API v3. Playlists are created only after explicit user confirmation.

> **Status:** the server is implemented (seven tools, two resources, confirmed playlist creation). To install and run it, see the [setup and run guide](docs/setup-and-run-guide.md).

## Documents

- Requirements: [docs/srs/SRS.md](docs/srs/SRS.md) (Markdown copy of the submitted [SRS v1.1](docs/srs/SRS-Final-Revision.docx))
- Course briefs: [docs/course/](docs/course/)
- Architecture decisions: [docs/adr/](docs/adr/)
- Traceability matrix: [docs/traceability.md](docs/traceability.md)
- Setup and full run guide: [docs/setup-and-run-guide.md](docs/setup-and-run-guide.md)
- Credentials setup: [docs/credentials-guide.md](docs/credentials-guide.md)
- Client test record: [docs/client-test-copilot-vscode.md](docs/client-test-copilot-vscode.md)
- Development plan and work split: [docs/development-plan.md](docs/development-plan.md)
- Second Brain (Obsidian vault): [brain/index.md](brain/index.md)
- Agent and contributor rules: [AGENTS.md](AGENTS.md), [CONTRIBUTING.md](CONTRIBUTING.md)

## Development

Requires Node.js 22 (see `.nvmrc`).

```bash
npm ci
npm run check   # build, lint, format check, tests, skill + brain validation
```

To browse the Second Brain, open the `brain/` folder as a vault in [Obsidian](https://obsidian.md).

## Team

| Member            | Roll no.  | SRS review focus                          |
| ----------------- | --------- | ----------------------------------------- |
| Sushmit Biswas    | BT2024038 | Scope, users, assumptions, integration    |
| Sasipreetam Sajja | BT2024124 | Public API inputs, discovery, errors      |
| Het Chavadia      | BT2024052 | Account access and playlist workflow      |
| Muawiyah Surve    | BT2024068 | Quality, testing, security, documentation |

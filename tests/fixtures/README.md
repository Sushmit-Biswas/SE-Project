# Synthetic Test Fixtures

All files in this directory contain **100% synthetic, scrubbed data** for offline Vitest suites and `--test-mode` (`NFR-01`, `NFR-02`, `NFR-05`, `TQ-5`).

- `videos.json`: Public-like synthetic videos spanning multiple topics, edge durations (`< 1 min`, `> 180 min`, missing `durationSeconds`), a `liveState: "live"` item, and an adversarial prompt-injection title/description/tags sample (`NFR-03`).
- `channels.json`: Synthetic channels and handles matching `videos.json`, including an adversarial channel description (`NFR-03`).
- `account.json`: Mock account data (`myChannel`, `likedVideoIds`, `subscriptionChannelIds`, `accountPlaylists`) with zero real user data, API keys, or OAuth tokens (`NFR-01`, `NFR-02`).

# Reference machine for performance measurements

Records the reference development machine for [SRS §9](../srs/SRS.md#9-open-decisions) and [SRS §2.1](../srs/SRS.md#21-product-and-operating-environment) before performance testing and Stage 3 measurements.

- **Recorded:** 2026-11-27
- **Owner:** Sushmit Biswas (Lane A)
- **Requirements:** PR-02, TQ-3, TQ-5

## Reference local machine (Windows)

| Component | Value |
| --- | --- |
| CPU | 13th Gen Intel(R) Core(TM) i7-1355U (12 logical processors) |
| Memory (RAM) | 31.70 GB |
| Operating system | Windows 11 Home Single Language (`win32`, build `10.0.26300`, `x64`) |
| Node.js runtime | `v22.23.5` (`.nvmrc` pins Node `22`) |

## Automated CI runner (Linux)

| Component | Value |
| --- | --- |
| Runner | GitHub Actions `ubuntu-latest` (see [ci.yml](../../.github/workflows/ci.yml)) |
| Node.js runtime | `.nvmrc` (`22`) via `actions/setup-node@v4` |
| Network mode | Offline (`InMemoryTransport` and fixture provider only, no live YouTube API calls) |

## Measurement rules

1. Any timing or latency claim in Stage 3 test results or Stage 4 demos must specify whether it ran on the **Reference local machine (Windows)** or the **CI runner (Linux)**, and whether it used the mock fixture provider or the live YouTube Data API v3.
2. Live YouTube Data API v3 calls include network round-trip latency outside our control; unit and MCP E2E timings measure local server overhead only using `InMemoryTransport` and deterministic fixtures.

# Multi-exchange Connors RSI v0.1.0

## Goal

Provide a keyless TypeScript ESM library and CLI for comparing closed BTC or ETH candles on Gate.io, KuCoin, Coinbase, Hyperliquid, Kraken, HTX, Binance, Bybit, OKX and Bitget.

## Decisions

- Call the ten published Siebly REST clients directly with SDK defaults. Use public candles only. Default to BTC and hourly candles. Allow venue subsets and 1m, 5m, 15m or 1h intervals. Fetch up to 200 closed buckets per scan.
- Fix one UTC cutoff per scan. Normalize timestamps to bucket opens, sort, deduplicate, discard forming bars and compare the latest common closed bucket. Require consecutive history and report unusable venues or alignment failures explicitly.
- Use Wilder RSI with an arithmetic seed on closes (3) and signed streaks (2). Start streaks at zero. Use 50 for flat RSI. Rank the latest simple return against exactly 100 preceding returns with strict comparisons. Average the components before applying strict thresholds.
- Provide human-readable and JSON results, typed exports, npm packaging and a gated live runner.

## Acceptance criteria

All ten adapters handle their response formats, including descending Coinbase data. A comparison uses one closed timestamp and at least 102 consecutive closes per reading. Readings expose components and flag values above 90 or below 10. Failures are visible and cause a nonzero CLI exit. The packed package installs and runs in isolation.

## Test plan

Test known sequences, ties, thresholds, gaps and alignment. Intercept network traffic below the real SDKs in offline tests. Run typecheck, lint, build, tests and package verification including a private path and secret scan. Provide a RUN_LIVE_TESTS=1 public check with individual venue results. Standing rule 6 precludes running production calls during implementation.

# multi-exchange-connors-rsi-cli

Compare Connors RSI (3, 2, 100) on the same closed candle across ten venues. The CLI and ESM library use only public market data. They need no credentials and have no order path.

## Install and run

Use Node.js 22 or newer and npm. From the project root, install the locked dependencies and build the CLI.

```sh
npm ci
npm run build
node dist/cli.js --help
```

These commands read public production candles. The first uses BTC, hourly bars and all ten venues.

```sh
node dist/cli.js
node dist/cli.js --asset BTC --interval 15m --venues coinbase,kraken
node dist/cli.js --asset ETH --interval 5m --venues binance,bybit,okx --json
```

To install the built release locally in a separate directory, run the following from the project root.

```sh
npm pack
mkdir -p .local-tmp/example
cd .local-tmp/example
npm init -y
npm install ../../multi-exchange-connors-rsi-cli-0.1.0.tgz
npx --no-install connors-rsi --version
npx --no-install connors-rsi --asset BTC --interval 1h --venues coinbase,binance
```

Select `BTC` or `ETH` with `--asset` and `1m`, `5m`, `15m` or `1h` with `--interval`. Pass a comma-separated subset to `--venues`. The table rounds RSI values to two decimals. `--json` returns the full result with millisecond timestamps, unrounded readings and per-venue errors. Exit status is 0 for success, 1 for any venue failure and 2 for invalid arguments.

## Reproducible output

From a built checkout, run this offline example. The fixture fixes the clock and intercepts the SDKs' network requests. This is actual CLI output on synthetic candles.

```sh
node --import ./test/cli-fixture.mjs dist/cli.js --venues coinbase,binance
```

```text
BTC 1h | Closed 2026-01-10T12:00:00.000Z
Venue     Close  RSI(3)  Streak RSI(2)  Rank   CRSI  Signal
coinbase  50000   35.78          33.30     0  23.03  -
binance   50001    0.00           0.00     0   0.00  oversold
```

## ESM library

In a project with the tarball installed, save this as `example.mjs` and run `node example.mjs`. The `scan` call reads public production data.

```js
import { connorsRsi, scan } from "multi-exchange-connors-rsi-cli";

const closes = Array.from({ length: 102 }, (_, i) => 50000 + i);
console.log(connorsRsi(closes));

const result = await scan({ asset: "BTC", interval: "1h", venues: ["coinbase", "kraken"] });
if (result.closeTime !== null) {
  console.log(new Date(result.closeTime).toISOString(), result.readings);
}
for (const error of result.errors) console.error(error.venue, error.message);
```

`connorsRsi(closes)` expects at least 102 consecutive positive, finite closes in oldest-first order. It returns `closeRsi`, `streakRsi`, `percentRank`, `value` and `signal`. Each scan reading adds `venue`, `close` and `bars`. Invalid options reject the scan. Failed venues appear in `errors`, and the scan returns null timestamps if no readings are available.

## Candle alignment and calculation

Each scan takes one UTC clock snapshot and considers up to 200 closed buckets. It indexes candles by opening timestamp, so newest-first and oldest-first responses work the same way. It excludes forming, off-grid and invalid candles. Identical duplicates collapse into one bucket. Conflicting closes fail that venue.

After excluding failed or undersized feeds, the scan uses the latest bucket shared by the remaining venues. A delayed venue can move the whole comparison back. Check the printed UTC close time, which is the exclusive end of the bucket. A gap cuts off earlier history. The venue needs at least 102 consecutive closes ending at the shared bucket.

- Close RSI uses period 3. Streak RSI uses period 2. Both start with arithmetic mean gains and losses and use Wilder smoothing thereafter. RSI is 50 when both averages are zero.
- Streak starts at zero. Consecutive rises count up from +1 and consecutive falls count down from −1. A flat close resets it to zero.
- One-bar return is `close / previousClose - 1`. Percent rank counts how many of the 100 preceding returns are strictly smaller than the current return. Ties contribute zero.
- Connors RSI is the arithmetic mean of those three components. Values above 90 flag `overbought`, values below 10 flag `oversold`, and all others have a null signal. Flags use unrounded values.

## Markets and SDKs

This project uses the Siebly SDKs because their typed REST clients make venue-specific requests easy to construct and check. The SDKs handle request serialization and signing for authenticated methods. This CLI calls only public methods and preserves SDK defaults for broker and referral parameters.

Prices reflect different quote currencies and contract types. Hyperliquid uses the native perpetual market.

| Venue | Market | npm | GitHub |
| --- | --- | --- | --- |
| gateio | USDT spot | [gateio-api](https://www.npmjs.com/package/gateio-api) | [Source](https://github.com/sieblyio/gateio-api) |
| kucoin | USDT spot | [kucoin-api](https://www.npmjs.com/package/kucoin-api) | [Source](https://github.com/sieblyio/kucoin-api) |
| coinbase | USD spot | [coinbase-api](https://www.npmjs.com/package/coinbase-api) | [Source](https://github.com/sieblyio/coinbase-api) |
| hyperliquid | Perpetual | [@siebly/hyperliquid-api](https://www.npmjs.com/package/@siebly/hyperliquid-api) | [Source](https://github.com/sieblyio/hyperliquid-api) |
| kraken | USD spot | [@siebly/kraken-api](https://www.npmjs.com/package/@siebly/kraken-api) | [Source](https://github.com/sieblyio/kraken-api) |
| htx | USDT spot | [@siebly/htx-api](https://www.npmjs.com/package/@siebly/htx-api) | [Source](https://github.com/sieblyio/htx-api) |
| binance | USDT spot | [binance](https://www.npmjs.com/package/binance) | [Source](https://github.com/sieblyio/binance) |
| bybit | USDT spot | [bybit-api](https://www.npmjs.com/package/bybit-api) | [Source](https://github.com/sieblyio/bybit-api) |
| okx | USDT spot | [okx-api](https://www.npmjs.com/package/okx-api) | [Source](https://github.com/sieblyio/okx-api) |
| bitget | USDT spot | [bitget-api](https://www.npmjs.com/package/bitget-api) | [Source](https://github.com/sieblyio/bitget-api) |

## Verification

Run the following from the project root. Offline tests intercept HTTP below the real SDKs. Package verification packs the release, scans its contents for credentials and private paths, and checks the installed binary and ESM exports in a temporary project. Installation needs npm registry access.

```sh
npm run typecheck
npm run build
npm run lint
npm test
npm run verify:package
```

The optional live check contacts all ten public production venues, prints PASS or FAIL per venue and exits nonzero on any failure. It skips unless explicitly enabled.

```sh
RUN_LIVE_TESTS=1 npm run test:live
```

## License

[MIT](LICENSE)

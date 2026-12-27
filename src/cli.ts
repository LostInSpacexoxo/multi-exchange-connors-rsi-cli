#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { type Asset, type Interval, type ScanResult, scan, type Venue, venues } from "./index.js";

const help = `Usage: connors-rsi [options]

Compare closed-candle Connors RSI (3, 2, 100) on public markets.

  --asset BTC|ETH           Base asset (default BTC)
  --interval 1m|5m|15m|1h  Candle size (default 1h)
  --venues LIST             Comma-separated venues (default all)
  --json                    Print the complete result as JSON
  -h, --help                Show this help
  -v, --version             Show the installed version

Venues: ${venues.join(", ")}
Coinbase and Kraken use USD spot, Hyperliquid uses the perpetual,
and the remaining venues use USDT spot.`;

function printTable(result: ScanResult) {
  if (result.closeTime !== null) {
    console.log(
      `${result.asset} ${result.interval} | Closed ${new Date(result.closeTime).toISOString()}`,
    );
    const rows = [
      ["Venue", "Close", "RSI(3)", "Streak RSI(2)", "Rank", "CRSI", "Signal"],
      ...result.readings.map((r) => [
        r.venue,
        String(r.close),
        r.closeRsi.toFixed(2),
        r.streakRsi.toFixed(2),
        String(r.percentRank),
        r.value.toFixed(2),
        r.signal ?? "-",
      ]),
    ];
    const widths = rows[0].map((_, i) => Math.max(...rows.map((row) => row[i].length)));
    for (const row of rows) {
      console.log(
        row
          .map((cell, i) => {
            if (i === 0) return cell.padEnd(widths[i]);
            if (i === row.length - 1) return cell;
            return cell.padStart(widths[i]);
          })
          .join("  "),
      );
    }
  }
  for (const { venue, message } of result.errors) console.error(`${venue}: ${message}`);
}

async function main() {
  const { values } = parseArgs({
    options: {
      help: { type: "boolean", short: "h" },
      version: { type: "boolean", short: "v" },
      asset: { type: "string" },
      interval: { type: "string" },
      venues: { type: "string" },
      json: { type: "boolean" },
    },
  });
  if (values.help) return console.log(help);
  if (values.version) {
    const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
    return console.log(pkg.version);
  }

  // scan validates the runtime values for both CLI and JavaScript callers.
  const result = await scan({
    asset: values.asset?.toUpperCase() as Asset | undefined,
    interval: values.interval as Interval | undefined,
    venues: values.venues?.split(",").map((v) => v.trim().toLowerCase() as Venue),
  });
  if (values.json) console.log(JSON.stringify(result, null, 2));
  else printTable(result);
  if (result.errors.length) process.exitCode = 1;
}

try {
  await main();
} catch (error) {
  console.error(error instanceof Error ? error.message : "Scan failed");
  console.error("Run connors-rsi --help for usage.");
  process.exitCode = 2;
}

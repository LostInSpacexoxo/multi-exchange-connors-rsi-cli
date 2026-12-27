import { connorsRsi, MIN_CLOSES } from "./indicator.js";
import {
  type Asset,
  fetchCandles,
  HISTORY,
  type Interval,
  intervals,
  type Venue,
  venues,
} from "./venues.js";

export type { Asset, Interval, Venue };
export { connorsRsi, MIN_CLOSES, venues };

export interface ScanOptions {
  asset?: Asset;
  interval?: Interval;
  venues?: readonly Venue[];
}

export interface Reading extends ReturnType<typeof connorsRsi> {
  venue: Venue;
  close: number;
  bars: number;
}
export interface ScanResult {
  asset: Asset;
  interval: Interval;
  /** UTC bucket open and exclusive end in milliseconds, null if no reading is available. */
  openTime: number | null;
  closeTime: number | null;
  readings: Reading[];
  errors: { venue: Venue; message: string }[];
}

interface Series {
  venue: Venue;
  prices: Map<number, number>;
}

function normalize(
  rows: Awaited<ReturnType<typeof fetchCandles>>,
  first: number,
  cutoff: number,
  step: number,
): Map<number, number> | string {
  const prices = new Map<number, number>();
  for (const { openTime, close } of rows) {
    if (openTime < first || openTime >= cutoff || openTime % step !== 0) continue;
    if (!Number.isFinite(close) || close <= 0) continue;
    if (prices.has(openTime) && prices.get(openTime) !== close) {
      return "Conflicting closes for the same bucket";
    }
    prices.set(openTime, close);
  }
  if (prices.size < MIN_CLOSES) return `Need ${MIN_CLOSES} closed candles, received ${prices.size}`;
  return prices;
}

function consecutiveCloses({ prices }: Series, end: number, step: number) {
  const closes: number[] = [];
  for (let time = end; time > end - HISTORY * step; time -= step) {
    const price = prices.get(time);
    if (price === undefined) break;
    closes.push(price);
  }
  return closes.reverse();
}

/** Fetch public candles concurrently using a single clock snapshot. */
export async function scan(options: ScanOptions = {}): Promise<ScanResult> {
  const { asset = "BTC", interval = "1h", venues: requested = venues } = options;
  if (asset !== "BTC" && asset !== "ETH") throw new RangeError("Asset must be BTC or ETH");
  if (!Object.hasOwn(intervals, interval))
    throw new RangeError("Interval must be 1m, 5m, 15m or 1h");
  if (
    !Array.isArray(requested) ||
    !requested.length ||
    requested.some((v) => !venues.includes(v))
  ) {
    throw new RangeError(`Choose venues from ${venues.join(", ")}`);
  }

  const step = intervals[interval].minutes * 60000;
  const cutoff = Math.floor(Date.now() / step) * step;
  const first = cutoff - HISTORY * step;
  const result: ScanResult = {
    asset,
    interval,
    openTime: null,
    closeTime: null,
    readings: [],
    errors: [],
  };
  const selected = [...new Set(requested)];
  const responses = await Promise.allSettled(
    selected.map((venue) => fetchCandles(venue, asset, interval, cutoff)),
  );
  const series: Series[] = [];
  responses.forEach((response, i) => {
    const venue = selected[i];
    if (response.status === "rejected") {
      // Only include safe error codes. SDK exceptions may contain the entire request.
      const code = response.reason?.status ?? response.reason?.code;
      const suffix = /^(?:[1-5]\d{2}|E[A-Z_]{2,24})$/.test(String(code)) ? ` (${code})` : "";
      result.errors.push({
        venue,
        message: `Public candle request failed or returned an invalid response${suffix}`,
      });
      return;
    }
    const normalized = normalize(response.value, first, cutoff, step);
    if (typeof normalized === "string") result.errors.push({ venue, message: normalized });
    else series.push({ venue, prices: normalized });
  });
  if (!series.length) return result;

  // Walk the UTC grid, never the positions of rows in a venue's response.
  let end = cutoff - step;
  while (end >= first && !series.every((s) => s.prices.has(end))) end -= step;
  for (const s of series) {
    const closes = consecutiveCloses(s, end, step);
    if (closes.length < MIN_CLOSES) {
      result.errors.push({
        venue: s.venue,
        message: `Need ${MIN_CLOSES} consecutive candles at the common close, found ${closes.length}`,
      });
      continue;
    }
    result.openTime = end;
    result.closeTime = end + step;
    result.readings.push({
      venue: s.venue,
      close: closes[closes.length - 1],
      bars: closes.length,
      ...connorsRsi(closes),
    });
  }
  return result;
}

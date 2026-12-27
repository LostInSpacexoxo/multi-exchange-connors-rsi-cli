import { SpotClient as Htx } from "@siebly/htx-api";
import { RestClient as Hyperliquid } from "@siebly/hyperliquid-api";
import { SpotClient as Kraken } from "@siebly/kraken-api";
import { MainClient as Binance } from "binance";
import { RestClientV3 as Bitget } from "bitget-api";
import { RestClientV5 as Bybit } from "bybit-api";
import { CBAdvancedTradeClient as Coinbase } from "coinbase-api";
import { RestClient as Gate } from "gateio-api";
import { SpotClient as Kucoin } from "kucoin-api";
import { RestClient as Okx } from "okx-api";

export const venues = [
  "gateio",
  "kucoin",
  "coinbase",
  "hyperliquid",
  "kraken",
  "htx",
  "binance",
  "bybit",
  "okx",
  "bitget",
] as const;
export type Venue = (typeof venues)[number];
export type Asset = "BTC" | "ETH";
export const intervals = {
  "1m": { minutes: 1, coinbase: "ONE_MINUTE", kucoin: "1min", htx: "1min", bybit: "1" },
  "5m": { minutes: 5, coinbase: "FIVE_MINUTE", kucoin: "5min", htx: "5min", bybit: "5" },
  "15m": { minutes: 15, coinbase: "FIFTEEN_MINUTE", kucoin: "15min", htx: "15min", bybit: "15" },
  "1h": { minutes: 60, coinbase: "ONE_HOUR", kucoin: "1hour", htx: "60min", bybit: "60" },
} as const;
export type Interval = keyof typeof intervals;

export const HISTORY = 200;
const network = { timeout: 15000 };

function candle(time: string | number, price: string | number, timeUnit = 1) {
  return { openTime: Number(time) * timeUnit, close: Number(price) };
}
const seconds = 1000;
const ohlc = (row: readonly (string | number)[]) => candle(row[0], row[4]);

export async function fetchCandles(venue: Venue, asset: Asset, interval: Interval, cutoff: number) {
  const bar = intervals[interval];
  const start = cutoff - HISTORY * bar.minutes * 60000;
  const limit = HISTORY + 1; // Some endpoints include the in-progress bucket.
  const symbol = `${asset}USDT`;
  const upperInterval = interval === "1h" ? "1H" : interval;
  switch (venue) {
    case "gateio": {
      const rows = await new Gate({}, network).getSpotCandles({
        currency_pair: `${asset}_USDT`,
        interval,
        limit,
      });
      return rows
        .filter((row) => String(row[7]) !== "false")
        .map((row) => candle(row[0], row[2], seconds));
    }
    case "kucoin": {
      const { data } = await new Kucoin({}, network).getKlines({
        symbol: `${asset}-USDT`,
        type: bar.kucoin,
        startAt: start / seconds,
        endAt: cutoff / seconds,
      });
      return data.map((row) => candle(row[0], row[2], seconds));
    }
    case "coinbase": {
      const { candles } = await new Coinbase({}, network).getPublicProductCandles({
        product_id: `${asset}-USD`,
        granularity: bar.coinbase,
        start: String(start / seconds),
        end: String(cutoff / seconds),
        limit,
      });
      return candles.map((row) => candle(row.start, row.close, seconds));
    }
    case "hyperliquid": {
      const rows = await new Hyperliquid({}, network).getCandles({
        coin: asset,
        interval,
        startTime: start,
        endTime: cutoff - 1,
      });
      return rows.map((row) => candle(row.t, row.c));
    }
    case "kraken": {
      const { result } = await new Kraken({}, network).getCandles({
        pair: asset === "BTC" ? "XBTUSD" : "ETHUSD",
        interval: bar.minutes,
        since: start / seconds,
      });
      // Kraken uses a canonical pair key alongside the numeric "last" cursor.
      const rows = Object.values(result).find((value) => Array.isArray(value));
      if (!rows) throw new Error("Missing OHLC rows");
      return rows.map((row) => candle(row[0], row[4], seconds));
    }
    case "htx": {
      const { data } = await new Htx({}, network).getKlines({
        symbol: symbol.toLowerCase(),
        period: bar.htx,
        size: limit,
      });
      return data.map((row) => candle(row.id, row.close, seconds));
    }
    case "binance": {
      const rows = await new Binance({}, network).getKlines({ symbol, interval, limit });
      return rows.map(ohlc);
    }
    case "bybit": {
      const response = await new Bybit({}, network).getKline({
        category: "spot",
        symbol,
        interval: bar.bybit,
        limit,
      });
      if (response.retCode !== 0) throw new Error("Kline request failed");
      return response.result.list.map(ohlc);
    }
    case "okx": {
      const rows = await new Okx({}, network).getCandles({
        instId: `${asset}-USDT`,
        bar: upperInterval,
        limit: String(limit),
      });
      return rows.filter((row) => row[8] === "1").map(ohlc);
    }
    case "bitget": {
      const { data } = await new Bitget({}, network).getCandles({
        category: "SPOT",
        symbol,
        interval: upperInterval,
        limit: String(limit),
      });
      return data.map(ohlc);
    }
  }
}

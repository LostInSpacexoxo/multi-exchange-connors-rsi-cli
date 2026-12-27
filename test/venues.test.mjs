import assert from "node:assert/strict";
import { after, afterEach, before, test } from "node:test";
import nock from "nock";
import { scan, venues } from "../dist/index.js";

const hour = 3600000;
const cutoff = Date.UTC(2026, 0, 10, 12);
const seconds = cutoff / 1000;
const bars = Array.from({ length: 201 }, (_, i) => ({
  t: cutoff - (200 - i) * hour,
  c: i === 200 ? "777" : String(100 + (i % 7)),
}));
const tuples = bars.map(({ t, c }) => [String(t), "105", "110", "90", c, "1", "2"]);
const cb = bars
  .map(({ t, c }) => ({
    start: String(t / 1000),
    low: "90",
    high: "110",
    open: "105",
    close: c,
    volume: "1",
  }))
  .reverse();

before(() => {
  nock.disableNetConnect();
});
afterEach(() => {
  nock.cleanAll();
});
after(() => {
  nock.enableNetConnect();
});

function clock(t) {
  t.mock.method(Date, "now", () => cutoff + 60_000);
}
function get(host, path, query, body) {
  nock(`https://${host}`).get(path).query(query).reply(200, body);
}
function coinbase(candles) {
  get(
    "api.coinbase.com",
    "/api/v3/brokerage/market/products/BTC-USD/candles",
    {
      start: String(seconds - 200 * 3600),
      end: String(seconds),
      granularity: "ONE_HOUR",
      limit: "201",
    },
    { candles },
  );
}
function binance() {
  get(
    "api.binance.com",
    "/api/v3/klines",
    { symbol: "BTCUSDT", interval: "1h", limit: "201" },
    tuples.map(([t, ...rest]) => [
      Number(t),
      ...rest.slice(0, 5),
      Number(t) + hour - 1,
      "2",
      1,
      "1",
      "1",
      "0",
    ]),
  );
}

test("all ten SDKs parse their public market responses at the same closed candle", async (t) => {
  clock(t);
  coinbase([...cb, cb[2]]);
  binance();
  get(
    "api.gateio.ws",
    "/api/v4/spot/candlesticks",
    { currency_pair: "BTC_USDT", interval: "1h", limit: "201" },
    bars.map(({ t, c }) => [String(t / 1000), "2", c, "110", "90", "105", "1", t < cutoff]),
  );
  get(
    "api.kucoin.com",
    "/api/v1/market/candles",
    {
      symbol: "BTC-USDT",
      type: "1hour",
      startAt: String(seconds - 200 * 3600),
      endAt: String(seconds),
    },
    {
      code: "200000",
      data: bars.map(({ t, c }) => [String(t / 1000), "105", c, "110", "90", "1", "2"]).reverse(),
    },
  );
  const hyper = nock("https://api.hyperliquid.xyz");
  hyper
    .post("/info", { type: "allPerpMetas" })
    .reply(200, [{ universe: [{ name: "BTC", szDecimals: 5 }] }]);
  hyper.post("/info", { type: "spotMeta" }).reply(200, { tokens: [], universe: [] });
  hyper.post("/info", { type: "perpDexs" }).reply(200, [null]);
  hyper
    .post("/info", {
      type: "candleSnapshot",
      req: { coin: "BTC", interval: "1h", startTime: cutoff - 200 * hour, endTime: cutoff - 1 },
    })
    .reply(
      200,
      bars.map(({ t, c }) => ({ t, T: t + hour - 1, c, s: "BTC", i: "1h" })),
    );
  get(
    "api.kraken.com",
    "/0/public/OHLC",
    { pair: "XBTUSD", interval: "60", since: String(seconds - 200 * 3600) },
    {
      error: [],
      result: {
        last: seconds,
        XXBTZUSD: bars.map(({ t, c }) => [t / 1000, "105", "110", "90", c, "103", "1", 1]),
      },
    },
  );
  get(
    "api-aws.huobi.pro",
    "/market/history/kline",
    { symbol: "btcusdt", period: "60min", size: "201" },
    { status: "ok", data: bars.map(({ t, c }) => ({ id: t / 1000, close: Number(c) })).reverse() },
  );
  get(
    "api.bybit.com",
    "/v5/market/kline",
    { category: "spot", symbol: "BTCUSDT", interval: "60", limit: "201" },
    { retCode: 0, retMsg: "OK", result: { list: tuples.toReversed() } },
  );
  get(
    "www.okx.com",
    "/api/v5/market/candles",
    { instId: "BTC-USDT", bar: "1H", limit: "201" },
    { code: "0", msg: "", data: tuples.map((row) => [...row, "3", "1"]).reverse() },
  );
  get(
    "api.bitget.com",
    "/api/v3/market/candles",
    { category: "SPOT", symbol: "BTCUSDT", interval: "1H", limit: "201" },
    { code: "00000", msg: "success", data: tuples },
  );
  const result = await scan();
  assert.deepEqual(nock.pendingMocks(), []);
  assert.deepEqual(result.errors, []);
  assert.equal(result.closeTime, cutoff);
  assert.equal(result.openTime, cutoff - hour);
  assert.deepEqual(
    result.readings.map((r) => r.venue),
    venues,
  );
  for (const reading of result.readings) {
    assert.equal(reading.close, 103);
    assert.equal(reading.bars, 200);
    assert.deepEqual(reading, { ...result.readings[0], venue: reading.venue });
  }
});

test("a delayed, newest-first Coinbase response moves both venues to the latest shared close", async (t) => {
  clock(t);
  coinbase(cb.slice(2));
  binance();
  const result = await scan({ venues: ["binance", "coinbase"] });
  assert.deepEqual(result.errors, []);
  assert.equal(result.closeTime, cutoff - hour);
  assert.deepEqual(
    result.readings.map((r) => r.close),
    [102, 102],
  );
});

test("gaps break streaks and returns instead of bridging missing history", async (t) => {
  clock(t);
  coinbase(cb.toSpliced(50, 1));
  binance();
  const result = await scan({ venues: ["coinbase", "binance"] });
  assert.deepEqual(
    result.readings.map((r) => r.venue),
    ["binance"],
  );
  assert.match(result.errors[0].message, /consecutive/);
  coinbase(cb.toSpliced(150, 1));
  const recovered = await scan({ venues: ["coinbase"] });
  assert.equal(recovered.readings[0].bars, 149);
});

test("bad venue responses and conflicting duplicates are isolated", async (t) => {
  clock(t);
  coinbase([...cb, { ...cb[2], close: "10101" }]);
  nock("https://api.binance.com").get("/api/v3/klines").query(true).reply(503);
  const result = await scan({ venues: ["coinbase", "binance"] });
  assert.equal(result.closeTime, null);
  assert.deepEqual(
    result.errors.map((e) => e.venue),
    ["coinbase", "binance"],
  );
  assert.match(result.errors[0].message, /Conflicting/);
});

test("validate options before fetching and use the selected asset and interval", async (t) => {
  clock(t);
  for (const options of [
    { venues: [] },
    { venues: ["unknown"] },
    { interval: "3d" },
    { asset: "bad" },
  ]) {
    await assert.rejects(scan(options), RangeError);
  }
  get(
    "api.coinbase.com",
    "/api/v3/brokerage/market/products/ETH-USD/candles",
    {
      start: String(seconds - 200 * 300),
      end: String(seconds),
      granularity: "FIVE_MINUTE",
      limit: "201",
    },
    { candles: cb.map((row, i) => ({ ...row, start: String(seconds - i * 300) })) },
  );
  const result = await scan({ asset: "ETH", interval: "5m", venues: ["coinbase"] });
  assert.equal(result.openTime, cutoff - 300000);
  assert.equal(result.readings[0].close, 103);
});

test("invalid and unconfirmed candles cannot fill the minimum history", async (t) => {
  clock(t);
  coinbase([
    ...cb.slice(0, 102),
    { ...cb[102], close: "NaN" },
    { ...cb[103], start: String(seconds - 1) },
  ]);
  get(
    "www.okx.com",
    "/api/v5/market/candles",
    { instId: "BTC-USDT", bar: "1H", limit: "201" },
    {
      code: "0",
      msg: "",
      data: tuples.slice(-103).map((row, i) => [...row, "3", i === 101 ? "0" : "1"]),
    },
  );
  const result = await scan({ venues: ["coinbase", "okx"] });
  assert.equal(result.errors.length, 2);
  for (const error of result.errors) assert.match(error.message, /received 101/);
});

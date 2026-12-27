// Preload with node --import to reproduce the README example without a connection.
import nock from "nock";

nock.disableNetConnect();
const hour = 3600000;
const cutoff = Date.UTC(2026, 0, 10, 12);
Date.now = () => cutoff + 60000;

const candles = Array.from({ length: 200 }, (_, i) => ({
  start: String((cutoff - (i + 1) * hour) / 1000),
  close: String(50000 + ((i * 17) % 31)),
}));
nock("https://api.coinbase.com")
  .get("/api/v3/brokerage/market/products/BTC-USD/candles")
  .query(true)
  .reply(200, { candles });

nock("https://api.binance.com")
  .get("/api/v3/klines")
  .query(true)
  .reply(
    200,
    candles
      .toReversed()
      .map(({ start }, i) => [
        Number(start) * 1000,
        "50000",
        "51000",
        "49000",
        String(50200 - i),
        "1",
        Number(start) * 1000 + hour - 1,
        "50000",
        1,
        "1",
        "50000",
        "0",
      ]),
  );
nock("https://api.kraken.com").get("/0/public/OHLC").query(true).reply(503);

import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { afterEach, beforeEach, test } from "node:test";
import nock from "nock";
import { exportCsv } from "../src/export.js";
import { venues } from "../src/venues.js";
import { mockAll, mockCoinbaseTicker, mockGate, start, trade } from "./fixtures.js";

let dir: string;
beforeEach(async () => {
  nock.disableNetConnect();
  await mkdir(".scratch", { recursive: true });
  dir = await mkdtemp(".scratch/test-");
});
afterEach(async () => {
  nock.cleanAll();
  await rm(dir, { recursive: true, force: true });
});

async function lines(name: string) {
  return (await readFile(`${dir}/${name}.csv`, "utf8")).trimEnd().split("\r\n");
}

test("all ten SDKs export matching rows through their public HTTP transports", async (t) => {
  t.mock.method(Date, "now", () => start + 30000);
  mockAll();
  const results = await exportCsv({ dir, venues, limit: 1 });
  assert.deepEqual(nock.pendingMocks(), []);
  assert.equal(results.length, 10);
  const tickers = await lines("tickers");
  const funding = await lines("funding");
  const candles = await lines("candles");
  assert.equal(tickers[0], "venue,symbol,requested_at_utc,price_type,price");
  assert.equal(funding[0], "venue,symbol,requested_at_utc,unit,rate");
  assert.equal(candles[0], "venue,symbol,interval,open_time_utc,open,high,low,close,volume_native");
  for (const [i, venue] of venues.entries()) {
    assert.deepEqual(results[i], { venue, tickers: 1, funding: 1, candles: 1 });
    const prefix = `${venue},${tickers[i + 1].split(",")[1]},`;
    assert.ok(tickers[i + 1].startsWith(prefix));
    assert.ok(tickers[i + 1].endsWith(venue === "hyperliquid" ? ",mark,100" : ",last,100"));
    assert.ok(funding[i + 1].startsWith(prefix));
    assert.ok(
      funding[i + 1].endsWith(venue === "kraken" ? ",absolute,-0.0001" : ",fraction,-0.0001"),
    );
    assert.equal(candles[i + 1], `${prefix}1h,2026-01-01T00:00:00.000Z,90,110,80,100,3`);
  }
});

test("partial failures preserve good rows, reject malformed decimals and sort before limiting", async () => {
  mockGate();
  nock("https://fapi.binance.com")
    .get("/fapi/v2/ticker/price")
    .query(true)
    .reply(503)
    .get("/fapi/v1/premiumIndex")
    .query(true)
    .reply(200, { lastFundingRate: "=1+2" })
    .get("/fapi/v1/klines")
    .query(true)
    .reply(200, [
      [start + 3600000, 1, 2, 1, 2, 3],
      [start, 1, 2, 1, 2, 3],
    ]);
  const results = await exportCsv({ dir, venues: ["binance", "gateio"], limit: 1 });
  assert.deepEqual(results, [
    { venue: "binance", tickers: 0, funding: 0, candles: 1 },
    { venue: "gateio", tickers: 1, funding: 1, candles: 1 },
  ]);
  assert.equal((await lines("tickers")).length, 2);
  assert.equal((await lines("funding")).length, 2);
  assert.match((await lines("candles"))[1], /^binance,BTCUSDT,1h,2026-01-01T01:/);
});

test("a failed venue leaves three importable headers and zero row counts", async () => {
  nock("https://api.bybit.com")
    .get("/v5/market/tickers")
    .query(true)
    .reply(200, {
      retCode: 10001,
      result: { list: [{ symbol: "BTCUSDT", lastPrice: "123", fundingRate: "0" }] },
    })
    .get("/v5/market/kline")
    .query(true)
    .reply(200, { retCode: 0, result: { list: [] } });
  const results = await exportCsv({ dir, venues: ["bybit"], limit: 1 });
  assert.deepEqual(results, [{ venue: "bybit", tickers: 0, funding: 0, candles: 0 }]);
  for (const name of ["tickers", "funding", "candles"]) {
    const records = await lines(name);
    assert.equal(records.length, 1);
    assert.match(records[0], /^venue,symbol,/);
  }
});

test("Coinbase uses perpetual trades across pages and UTC hours when chart RPC is unavailable", async (t) => {
  const hour = 3600000;
  const now = start + hour + 60000;
  t.mock.method(Date, "now", () => now);
  const scope = mockCoinbaseTicker();
  let chartCalls = 0;
  scope
    .post("/api/v2", (b) => b.method === "public/get_tradingview_chart_data")
    .optionally()
    .reply(400, () => {
      chartCalls++;
      return { jsonrpc: "2.0", id: 2, error: { code: -32601, message: "Method not found" } };
    });
  const common = {
    instrument_name: "BTC_USDC-PERPETUAL",
    sorting: "asc",
    count: 1000,
    end_timestamp: now,
  };
  const page = (
    params: object,
    id: number,
    trades: ReturnType<typeof trade>[],
    has_more: boolean,
  ) => {
    scope
      .post("/api/v2", {
        jsonrpc: "2.0",
        id,
        method: "public/get_last_trades_by_instrument",
        params: { ...common, ...params },
      })
      .reply(200, { jsonrpc: "2.0", id, result: { has_more, trades } });
  };
  page(
    { start_timestamp: start },
    2,
    [trade(40, start, 97, 0.1), trade(41, start + hour - 1, 102, 0.2)],
    true,
  );
  page(
    { start_seq: 42 },
    3,
    [
      trade(42, start + hour - 1, 91, 0.3),
      trade(43, start + hour, 99, 1),
      trade(44, now, 103, 0.0001),
    ],
    false,
  );
  const results = await exportCsv({ dir, venues: ["coinbase"], limit: 2 });
  assert.deepEqual(results, [{ venue: "coinbase", tickers: 1, funding: 1, candles: 2 }]);
  assert.deepEqual((await lines("candles")).slice(1), [
    "coinbase,BTC_USDC-PERPETUAL,1h,2026-01-01T00:00:00.000Z,97,102,91,91,0.6",
    "coinbase,BTC_USDC-PERPETUAL,1h,2026-01-01T01:00:00.000Z,99,103,99,103,1.0001",
  ]);
  assert.equal(chartCalls, 0);
  scope.done();
});

for (const [failure, trades] of [
  ["a repeated sequence", [trade(1, start, 100, 1)]],
  ["an empty continuation page", []],
] as const) {
  test(`Coinbase discards partial candles on ${failure}`, async (t) => {
    t.mock.method(Date, "now", () => start + 23 * 3600000 + 1000);
    const page = { has_more: true, trades: [trade(1, start, 100, 1)] };
    const scope = mockCoinbaseTicker()
      .post(
        "/api/v2",
        (body) =>
          body.method === "public/get_last_trades_by_instrument" &&
          body.params.start_timestamp === start,
      )
      .reply(200, { jsonrpc: "2.0", id: 2, result: page })
      .post("/api/v2", (body) => body.params.start_seq === 2)
      .reply(200, { jsonrpc: "2.0", id: 3, result: { has_more: false, trades } });
    const results = await exportCsv({ dir, venues: ["coinbase"], limit: 100 });
    assert.deepEqual(results, [{ venue: "coinbase", tickers: 1, funding: 1, candles: 0 }]);
    scope.done();
  });
}

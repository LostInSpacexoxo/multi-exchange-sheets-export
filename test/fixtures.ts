import nock from "nock";

export const start = Date.UTC(2026, 0, 1);
const bars = [[start, "90", "110", "80", "100", "3", "300"]];
const rate = "-0.0001";

export function mockGate() {
  nock("https://api.gateio.ws/api/v4/futures/usdt")
    .get("/tickers")
    .query({ contract: "BTC_USDT" })
    .reply(200, [{ contract: "BTC_USDT", last: "100", funding_rate: rate }])
    .get("/candlesticks")
    .query({ contract: "BTC_USDT", interval: "1h", limit: "1" })
    .reply(200, [{ t: start / 1000, o: "90", h: "110", l: "80", c: "100", v: 3 }]);
}

export function mockCoinbaseTicker() {
  const coinbase = nock("https://drb.coinbase.com");
  coinbase
    .post(
      "/api/v2",
      (body) =>
        body.method === "public/ticker" && body.params.instrument_name === "BTC_USDC-PERPETUAL",
    )
    .reply(200, { jsonrpc: "2.0", id: 1, result: { last_price: 100, current_funding: -0.0001 } });
  return coinbase;
}

export function trade(trade_seq: number, timestamp: number, price: number, amount: number) {
  return { instrument_name: "BTC_USDC-PERPETUAL", trade_seq, timestamp, price, amount };
}

export function mockAll() {
  mockGate();
  nock("https://api-futures.kucoin.com")
    .get("/api/v1/contracts/XBTUSDTM")
    .reply(200, {
      code: "200000",
      data: { symbol: "XBTUSDTM", lastTradePrice: 100, fundingFeeRate: -0.0001 },
    })
    .get("/api/v1/kline/query")
    .query({ symbol: "XBTUSDTM", granularity: "60", from: /^\d{13}$/, to: /^\d{13}$/ })
    .reply(200, { code: "200000", data: [bars[0].map(Number)] });
  mockCoinbaseTicker()
    .post(
      "/api/v2",
      (body) =>
        body.method === "public/get_last_trades_by_instrument" &&
        body.params.instrument_name === "BTC_USDC-PERPETUAL",
    )
    .reply(200, (_uri, body) => {
      const { id, params } = body as { id: number; params: { start_timestamp: number } };
      const time = params.start_timestamp;
      return {
        jsonrpc: "2.0",
        id,
        result: {
          has_more: false,
          trades: [
            trade(1, time, 90, 1),
            trade(2, time, 110, 0.5),
            trade(3, time, 80, 0.5),
            trade(4, time, 100, 1),
          ],
        },
      };
    });
  const hyper = nock("https://api.hyperliquid.xyz");
  const meta = {
    universe: [
      { name: "ETH", szDecimals: 4 },
      { name: "BTC", szDecimals: 5 },
    ],
  };
  hyper
    .post("/info", { type: "metaAndAssetCtxs" })
    .reply(200, [meta, [{}, { markPx: "100", funding: rate }]]);
  hyper.post("/info", { type: "allPerpMetas" }).reply(200, [meta]);
  hyper.post("/info", { type: "spotMeta" }).reply(200, { universe: [], tokens: [] });
  hyper.post("/info", { type: "perpDexs" }).reply(200, [null]);
  hyper
    .post(
      "/info",
      (body) =>
        body.type === "candleSnapshot" && body.req.coin === "BTC" && body.req.interval === "1h",
    )
    .reply(200, [{ t: start, o: "90", h: "110", l: "80", c: "100", v: "3" }]);
  nock("https://futures.kraken.com")
    .get("/derivatives/api/v3/tickers")
    .reply(200, {
      result: "success",
      tickers: [{ symbol: "PF_XBTUSD", last: 100, fundingRate: -0.0001 }],
    })
    .get("/api/charts/v1/trade/PF_XBTUSD/1h")
    .query({ count: "1" })
    .reply(200, {
      candles: [{ time: start, open: "90", high: "110", low: "80", close: "100", volume: 3 }],
    });
  nock("https://api.hbdm.com")
    .get("/linear-swap-ex/market/detail/merged")
    .query({ contract_code: "BTC-USDT" })
    .reply(200, { status: "ok", tick: { close: 100 } })
    .get("/linear-swap-api/v1/swap_funding_rate")
    .query({ contract_code: "BTC-USDT" })
    .reply(200, { status: "ok", data: { funding_rate: rate } })
    .get("/linear-swap-ex/market/history/kline")
    .query({ contract_code: "BTC-USDT", period: "60min", size: "1" })
    .reply(200, {
      status: "ok",
      data: [{ id: start / 1000, open: 90, high: 110, low: 80, close: 100, vol: 3 }],
    });
  nock("https://fapi.binance.com")
    .get("/fapi/v2/ticker/price")
    .query({ symbol: "BTCUSDT" })
    .reply(200, { price: "100" })
    .get("/fapi/v1/premiumIndex")
    .query({ symbol: "BTCUSDT" })
    .reply(200, { lastFundingRate: rate })
    .get("/fapi/v1/klines")
    .query({ symbol: "BTCUSDT", interval: "1h", limit: "1" })
    .reply(200, bars);
  nock("https://api.bybit.com")
    .get("/v5/market/tickers")
    .query({ category: "linear", symbol: "BTCUSDT" })
    .reply(200, {
      retCode: 0,
      result: { list: [{ symbol: "BTCUSDT", lastPrice: "100", fundingRate: rate }] },
    })
    .get("/v5/market/kline")
    .query({ category: "linear", symbol: "BTCUSDT", interval: "60", limit: "1" })
    .reply(200, { retCode: 0, result: { list: bars } });
  nock("https://www.okx.com")
    .get("/api/v5/market/ticker")
    .query({ instId: "BTC-USDT-SWAP" })
    .reply(200, { code: "0", msg: "", data: [{ last: "100" }] })
    .get("/api/v5/public/funding-rate")
    .query({ instId: "BTC-USDT-SWAP" })
    .reply(200, { code: "0", msg: "", data: [{ fundingRate: rate }] })
    .get("/api/v5/market/candles")
    .query({ instId: "BTC-USDT-SWAP", bar: "1H", limit: /^[12]$/ })
    .reply(200, { code: "0", msg: "", data: bars });
  nock("https://api.bitget.com")
    .get("/api/v2/mix/market/ticker")
    .query({ symbol: "BTCUSDT", productType: "USDT-FUTURES" })
    .reply(200, { code: "00000", data: [{ symbol: "BTCUSDT", lastPr: "100", fundingRate: rate }] })
    .get("/api/v2/mix/market/candles")
    .query({ symbol: "BTCUSDT", productType: "USDT-FUTURES", granularity: "1H", limit: "1" })
    .reply(200, { code: "00000", data: bars });
}

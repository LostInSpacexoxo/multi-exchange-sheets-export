import { FuturesClient as Htx } from "@siebly/htx-api";
import { RestClient as Hyperliquid } from "@siebly/hyperliquid-api";
import { DerivativesClient as Kraken } from "@siebly/kraken-api";
import { USDMClient as Binance } from "binance";
import { RestClientV2 as Bitget } from "bitget-api";
import { RestClientV5 as Bybit } from "bybit-api";
import { CBAdvancedTradeGlobalClient as Coinbase } from "coinbase-api";
import { RestClient as Gate } from "gateio-api";
import { FuturesClient as Kucoin } from "kucoin-api";
import { RestClient as Okx } from "okx-api";

const network = { timeout: 15000 };
type Value = string | number | undefined | null;
type Bar = [timeMs: Value, open: Value, high: Value, low: Value, close: Value, volume: Value];

interface Market {
  symbol: string;
  priceType?: "mark";
  fundingUnit?: "absolute";
  ticker: Promise<Value>;
  funding: Promise<Value>;
  candles: Promise<Bar[]>;
}

function bar([t, o, h, l, c, v]: readonly Value[]): Bar {
  return [t, o, h, l, c, v];
}

interface Window {
  limit: number;
  from: number;
  to: number;
}

const readers = {
  gateio({ limit }): Market {
    const client = new Gate({}, network);
    const params = { settle: "usdt", contract: "BTC_USDT" } as const;
    const ticker = client
      .getFuturesTickers(params)
      .then((rows) => rows.find((r) => r.contract === params.contract));
    return {
      symbol: params.contract,
      ticker: ticker.then((t) => t?.last),
      funding: ticker.then((t) => t?.funding_rate),
      candles: client
        .getFuturesCandles({ ...params, interval: "1h", limit })
        .then((rows) => rows.map(({ t, o, h, l, c, v }) => [t * 1000, o, h, l, c, v])),
    };
  },
  kucoin({ from, to }): Market {
    const client = new Kucoin({}, network);
    const symbol = "XBTUSDTM";
    const contract = client.getSymbol({ symbol }).then((r) => r.data);
    return {
      symbol,
      ticker: contract.then((t) => t.lastTradePrice),
      funding: contract.then((t) => t.fundingFeeRate),
      candles: client.getKlines({ symbol, granularity: 60, from, to }).then((r) => r.data.map(bar)),
    };
  },
  coinbase({ from, to }): Market {
    const client = new Coinbase({}, network);
    const instrument_name = "BTC_USDC-PERPETUAL";
    const ticker = client.getTicker({ instrument_name });
    return {
      symbol: instrument_name,
      ticker: ticker.then((t) => t.last_price),
      funding: ticker.then((t) => t.current_funding),
      candles: client
        .getTradingviewChartData({
          instrument_name,
          resolution: "60",
          start_timestamp: from,
          end_timestamp: to,
        })
        .then((r) =>
          (r.ticks ?? []).map((t, i) => [
            t,
            r.open?.[i],
            r.high?.[i],
            r.low?.[i],
            r.close?.[i],
            r.volume?.[i],
          ]),
        ),
    };
  },
  hyperliquid({ from, to }): Market {
    const client = new Hyperliquid({}, network);
    const coin = "BTC";
    const ticker = client
      .getPerpAssetContexts()
      .then(
        ([meta, contexts]) => contexts[meta.universe.findIndex((asset) => asset.name === coin)],
      );
    return {
      symbol: coin,
      priceType: "mark",
      ticker: ticker.then((t) => t.markPx),
      funding: ticker.then((t) => t.funding),
      candles: client
        .getCandles({ coin, interval: "1h", startTime: from, endTime: to })
        .then((rows) => rows.map(({ t, o, h, l, c, v }) => [t, o, h, l, c, v])),
    };
  },
  kraken({ limit }): Market {
    const client = new Kraken({}, network);
    const symbol = "PF_XBTUSD";
    const ticker = client
      .getTickers()
      .then((r) => r.tickers.find((t) => t.symbol.toUpperCase() === symbol));
    return {
      symbol,
      fundingUnit: "absolute",
      ticker: ticker.then((t) => t?.last),
      funding: ticker.then((t) => t?.fundingRate),
      candles: client
        .getCandles({ symbol, tickType: "trade", resolution: "1h", count: limit })
        .then((r) => r.candles.map((b) => [b.time, b.open, b.high, b.low, b.close, b.volume])),
    };
  },
  htx({ limit }): Market {
    const client = new Htx({}, network);
    const contract_code = "BTC-USDT";
    return {
      symbol: contract_code,
      ticker: client.getLinearSwapTicker({ contract_code }).then((r) => r.tick.close),
      funding: client.getLinearSwapFundingRate({ contract_code }).then((r) => r.data.funding_rate),
      candles: client
        .getLinearSwapKlines({ contract_code, period: "60min", size: limit })
        .then((r) => r.data.map((b) => [b.id * 1000, b.open, b.high, b.low, b.close, b.vol])),
    };
  },
  binance({ limit }): Market {
    const client = new Binance({}, network);
    const symbol = "BTCUSDT";
    return {
      symbol,
      ticker: client.getSymbolPriceTickerV2({ symbol }).then((t) => t.price),
      funding: client.getMarkPrice({ symbol }).then((t) => t.lastFundingRate),
      candles: client.getKlines({ symbol, interval: "1h", limit }).then((rows) => rows.map(bar)),
    };
  },
  bybit({ limit }): Market {
    const client = new Bybit({ throwExceptions: true }, network);
    const params = { category: "linear", symbol: "BTCUSDT" } as const;
    const ticker = client
      .getTickers(params)
      .then((r) => r.result.list.find((t) => t.symbol === params.symbol));
    return {
      symbol: params.symbol,
      ticker: ticker.then((t) => t?.lastPrice),
      funding: ticker.then((t) => t?.fundingRate),
      candles: client
        .getKline({ ...params, interval: "60", limit })
        .then((r) => r.result.list.map(bar)),
    };
  },
  okx({ limit }): Market {
    const client = new Okx({}, network);
    const instId = "BTC-USDT-SWAP";
    return {
      symbol: instId,
      ticker: client.getTicker({ instId }).then((rows) => rows[0].last),
      funding: client.getFundingRate({ instId }).then((rows) => rows[0].fundingRate),
      candles: client
        .getCandles({ instId, bar: "1H", limit: String(limit) })
        .then((rows) => rows.map(bar)),
    };
  },
  bitget({ limit }): Market {
    const client = new Bitget({}, network);
    const params = { productType: "USDT-FUTURES", symbol: "BTCUSDT" } as const;
    const ticker = client
      .getFuturesTicker(params)
      .then((r) => r.data.find((t) => t.symbol === params.symbol));
    return {
      symbol: params.symbol,
      ticker: ticker.then((t) => t?.lastPr),
      funding: ticker.then((t) => t?.fundingRate),
      candles: client
        .getFuturesCandles({ ...params, granularity: "1H", limit: String(limit) })
        .then((r) => r.data.map(bar)),
    };
  },
} satisfies Record<string, (window: Window) => Market>;

export type Venue = keyof typeof readers;
export const venues = Object.keys(readers) as Venue[];

export function readMarket(venue: Venue, limit: number, to: number): Market {
  return readers[venue]({ limit, from: to - limit * 3600000, to });
}

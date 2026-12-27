import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { type Cell, csv, decimal } from "./csv.js";
import { readMarket, type Venue } from "./venues.js";

const headers = {
  tickers: ["venue", "symbol", "requested_at_utc", "price_type", "price"],
  funding: ["venue", "symbol", "requested_at_utc", "unit", "rate"],
  candles: [
    "venue",
    "symbol",
    "interval",
    "open_time_utc",
    "open",
    "high",
    "low",
    "close",
    "volume_native",
  ],
};
const datasets = Object.keys(headers) as (keyof typeof headers)[];
interface Options {
  venues: Venue[];
  limit: number;
  dir: string;
}

// Never echo SDK errors or response bodies into the CSV or console.
async function rows(request: Promise<Cell[][]>): Promise<Cell[][]> {
  return request.catch(() => []);
}

async function collect(venue: Venue, limit: number, now: number) {
  const market = readMarket(venue, limit, now);
  const key = [venue, market.symbol];
  const requested = new Date(now).toISOString();
  const [tickers, funding, candles] = await Promise.all([
    rows(
      market.ticker.then((price) => [
        [...key, requested, market.priceType ?? "last", decimal(price)],
      ]),
    ),
    rows(
      market.funding.then((rate) => [
        [...key, requested, market.fundingUnit ?? "fraction", decimal(rate)],
      ]),
    ),
    rows(
      market.candles.then((bars) =>
        bars
          .sort(([a], [b]) => Number(a) - Number(b))
          .slice(-limit)
          .map(([time, ...values]) => {
            const ms = Number(time);
            if (!Number.isSafeInteger(ms) || ms < 1e12) throw new Error("Invalid candle time");
            return [...key, "1h", new Date(ms).toISOString(), ...values.map(decimal)];
          }),
      ),
    ),
  ]);
  return { venue, tickers, funding, candles };
}

export async function exportCsv({ venues, limit, dir }: Options) {
  await mkdir(dir, { recursive: true });
  const now = Date.now();
  const results = await Promise.all(venues.map((venue) => collect(venue, limit, now)));
  for (const dataset of datasets) {
    const data = results.flatMap((result) => result[dataset]);
    await writeFile(join(dir, `${dataset}.csv`), csv([headers[dataset], ...data]), "utf8");
  }
  return results.map(({ venue, tickers, funding, candles }) => ({
    venue,
    tickers: tickers.length,
    funding: funding.length,
    candles: candles.length,
  }));
}

export function report(results: Awaited<ReturnType<typeof exportCsv>>): boolean {
  let complete = true;
  for (const { venue, tickers, funding, candles } of results) {
    const status = tickers && funding && candles ? "PASS" : "FAIL";
    console.log(`${status} ${venue} tickers=${tickers} funding=${funding} candles=${candles}`);
    if (status === "FAIL") complete = false;
  }
  return complete;
}

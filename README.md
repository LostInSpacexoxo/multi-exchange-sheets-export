# multi-exchange-sheets-export

Export BTC perpetual tickers, funding rates and hourly candles from ten venues
to three CSV files for Google Sheets. Version 0.1.0 uses public data only.
It requires no API keys and has no trading commands or telemetry.

## Install and run

Use Node.js 22.18 or newer and npm. From the project root, install the locked
dependencies and build the CLI.

```sh
npm ci --ignore-scripts
npm run build
node dist/cli.js --help
```

The following commands read public exchange APIs. The first exports all ten
venues. The second selects two venues and writes to a separate directory.

```sh
node dist/cli.js --out exports
node dist/cli.js --venues gateio,kraken --limit 6 --out exports/pair
```

To install the command from a locally built release archive, run these commands
from the project root.

```sh
npm pack
npm install --global --ignore-scripts ./multi-exchange-sheets-export-0.1.0.tgz
multi-exchange-sheets-export --venues binance,bybit,okx --limit 12 --out exports/three
```

- `--venues` accepts comma-separated IDs from the table below. The default is
  all ten. Repeated IDs are read once, in first occurrence order.
- `--limit` sets the maximum number of hourly candles per venue, from 1 to 100.
  The default is 24. The newest candle may still be forming.
- `--out` defaults to `exports`. Each run **replaces** the three files there,
  even on partial failure. Choose a new directory to keep an earlier snapshot.

Each status line reports row counts. A zero means the corresponding dataset
was unavailable, empty or invalid. Successful datasets still appear in the
files. The exit code is 0 for success, 1 for an incomplete export or write
error, and 2 for invalid options. Use `--venues` to retry failed venues in a
separate directory.

## Import into Google Sheets

In Google Sheets, choose **File → Import → Upload** for each CSV. Select
**Insert new sheet(s)** and **Comma** as the separator. Disable automatic
conversion if you want to keep exact decimal strings and ISO timestamps.

| File | How to read the columns |
| --- | --- |
| `tickers.csv` | `price_type` is the last trade price except on Hyperliquid, where it is the mark price. |
| `funding.csv` | `rate` is the venue's reported snapshot. A `fraction` of 0.0001 equals 0.01%. Kraken's `absolute` funding value uses a different unit. Funding periods vary. |
| `candles.csv` | One row per hour, oldest first within each venue. `volume_native` preserves venue units, which can include contract counts. |

All files are UTF-8 with a header and CRLF line endings. `requested_at_utc` is
the export start time. `open_time_utc` is the start of the candle. Text that
could start a spreadsheet formula receives a leading apostrophe. Numeric
fields accept finite decimals, including negative funding rates.

## Live export output

The following keyless run on 2026-12-27 wrote 10 ticker rows, 10 funding
rows and 30 hourly candles to `exports/live`.

```sh
RUN_LIVE_TESTS=1 npm run test:live
```

```text
PASS gateio tickers=1 funding=1 candles=3
PASS kucoin tickers=1 funding=1 candles=3
PASS coinbase tickers=1 funding=1 candles=3
PASS hyperliquid tickers=1 funding=1 candles=3
PASS kraken tickers=1 funding=1 candles=3
PASS htx tickers=1 funding=1 candles=3
PASS binance tickers=1 funding=1 candles=3
PASS bybit tickers=1 funding=1 candles=3
PASS okx tickers=1 funding=1 candles=3
PASS bitget tickers=1 funding=1 candles=3
```

These are the Coinbase rows from the same run, in ticker, funding and candle order.

```csv
venue,symbol,requested_at_utc,price_type,price
coinbase,BTC_USDC-PERPETUAL,2026-12-27T11:46:08.853Z,last,49840.6
```

```csv
venue,symbol,requested_at_utc,unit,rate
coinbase,BTC_USDC-PERPETUAL,2026-12-27T11:46:08.853Z,fraction,0.0000364
```

```csv
venue,symbol,interval,open_time_utc,open,high,low,close,volume_native
coinbase,BTC_USDC-PERPETUAL,1h,2026-12-27T09:00:00.000Z,49737.4,49906,49636.8,49641.5,1648.0652
coinbase,BTC_USDC-PERPETUAL,1h,2026-12-27T10:00:00.000Z,49654,49844.3,49542.3,49761.1,1296.4781
coinbase,BTC_USDC-PERPETUAL,1h,2026-12-27T11:00:00.000Z,49761.1,49893.9,49700,49840.6,894.2337
```

### How Coinbase candles are calculated

The public chart request returned JSON-RPC error `-32601` (method not found).
The CLI uses `coinbase-api`'s `CBAdvancedTradeGlobalClient.getLastTradesByInstrument`
to read public trades for the same perpetual as the ticker and funding rate.
It follows trade sequence numbers across pages, groups trades by UTC hour
and sums their BTC amounts for volume. Missing pages or sequence gaps cause
the candle export for Coinbase to fail while preserving the other datasets.

Public trades covered about 24 hours during verification. Coinbase exports
up to the current hour and 23 previous hours, even with a larger `--limit`.
Busy periods require more requests. Use a smaller limit for a faster export.

## Reproduce an offline export

After building, run the following command to exercise the SDKs with synthetic
market values. The test fixtures block unmatched requests.

```sh
node --import tsx --import ./test/offline.ts dist/cli.js --limit 1 --out .scratch/sample
```

## SDKs and markets

This CLI uses the Siebly SDKs because their typed clients make venue-specific
parameters and response fields easy to work with. The clients handle request
formatting, including Coinbase JSON-RPC, and handle signing for authenticated
methods. These exports use only public methods. SDK broker and referral
defaults are unchanged.

| Venue ID | Perpetual symbol | npm | Source |
| --- | --- | --- | --- |
| gateio | BTC_USDT | [gateio-api](https://www.npmjs.com/package/gateio-api) | [GitHub](https://github.com/sieblyio/gateio-api) |
| kucoin | XBTUSDTM | [kucoin-api](https://www.npmjs.com/package/kucoin-api) | [GitHub](https://github.com/sieblyio/kucoin-api) |
| coinbase | BTC_USDC-PERPETUAL | [coinbase-api](https://www.npmjs.com/package/coinbase-api) | [GitHub](https://github.com/sieblyio/coinbase-api) |
| hyperliquid | BTC | [@siebly/hyperliquid-api](https://www.npmjs.com/package/@siebly/hyperliquid-api) | [GitHub](https://github.com/sieblyio/hyperliquid-api) |
| kraken | PF_XBTUSD | [@siebly/kraken-api](https://www.npmjs.com/package/@siebly/kraken-api) | [GitHub](https://github.com/sieblyio/kraken-api) |
| htx | BTC-USDT | [@siebly/htx-api](https://www.npmjs.com/package/@siebly/htx-api) | [GitHub](https://github.com/sieblyio/htx-api) |
| binance | BTCUSDT | [binance](https://www.npmjs.com/package/binance) | [GitHub](https://github.com/sieblyio/binance) |
| bybit | BTCUSDT | [bybit-api](https://www.npmjs.com/package/bybit-api) | [GitHub](https://github.com/sieblyio/bybit-api) |
| okx | BTC-USDT-SWAP | [okx-api](https://www.npmjs.com/package/okx-api) | [GitHub](https://github.com/sieblyio/okx-api) |
| bitget | BTCUSDT | [bitget-api](https://www.npmjs.com/package/bitget-api) | [GitHub](https://github.com/sieblyio/bitget-api) |

## Checks

```sh
npm run typecheck
npm run lint
npm run build
npm test
npm run verify:package
```

The offline tests intercept SDK requests with Nock. Package verification
requires `tar` and npm registry access. It checks the archive contents for
unexpected files, common secrets and private paths, then installs the archive
in a fresh directory and runs an offline export with the installed command.

`npm run test:live` skips by default. To explicitly read public production
endpoints for all ten venues, run the following command. It writes the three
files to `exports/live`, requests up to three candles per venue and prints
PASS or FAIL for each venue. Network restrictions and venue availability
can affect the results.

```sh
RUN_LIVE_TESTS=1 npm run test:live
```

## License

[MIT](LICENSE)

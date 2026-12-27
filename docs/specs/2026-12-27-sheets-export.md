# Public market data CSV export v0.1.0

## Goal

Export keyless tickers, funding rates and hourly candles for Google Sheets from
Gate.io, KuCoin, Coinbase, Hyperliquid, Kraken, HTX, Binance, Bybit, OKX and Bitget.

## Decisions

- Use the ten typed Siebly REST clients directly from a TypeScript Node CLI.
  Keep SDK defaults for broker and referral settings. Include no trading or credential paths.
- Start with BTC perpetual markets. Identify the actual venue instrument in each row.
  Use separate UTF-8 CSV files for each data type with stable headers, UTC times,
  explicit units and spreadsheet formula protection. Preserve numeric precision.
- Make failures visible and keep successful rows. Use a nonzero exit code for incomplete exports.
- Running the CLI requests public data. The live test requires explicit opt-in
  with `RUN_LIVE_TESTS=1`. Offline tests intercept each SDK's requests.

## Acceptance criteria

- The CLI exports all three datasets by default and supports venue selection,
  an output directory and a limit of 1–100 hourly candles per venue (default 24).
- An unavailable response cannot invalidate another venue's data. Headers remain
  consistent even for empty results. Venue text is safe to import as CSV.
- Publishable MIT package includes compiled CLI, usage, output examples and SDK links.

## Test plan

Exercise all SDKs with intercepted public responses offline, including partial
failure, malformed data, escaping and formula protection. Run typecheck, lint,
build and tests. Pack, scan and install in isolation and exercise the binary.
Provide a gated live suite that exports and verifies all three datasets and reports
each venue's status.

## Coinbase public candle correction

The public chart request returned HTTP 400 with JSON-RPC code `-32601`.
Build hourly OHLCV for the same `BTC_USDC-PERPETUAL` instrument from
`CBAdvancedTradeGlobalClient.getLastTradesByInstrument`. Request ascending pages
by sequence to retain trades sharing a millisecond. Use UTC hour boundaries and
sum trade amounts. The public history observed during verification covers about
24 hours, so request at most the current hour and 23 previous hours. Do not
substitute spot prices, invent empty bars or publish an incomplete page sequence.

Verify pagination, hour boundaries, volume, the unavailable chart method and
partial failure with intercepted SDK responses. Run the offline checks and
package verification, then verify all ten venues with the authorized keyless
live test. Record the observed output in the README.

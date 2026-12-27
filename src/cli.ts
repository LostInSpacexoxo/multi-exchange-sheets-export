#!/usr/bin/env node
import { parseArgs } from "node:util";
import { exportCsv, report } from "./export.js";
import { type Venue, venues } from "./venues.js";

const help = `Usage: multi-exchange-sheets-export [options]

Export public BTC perpetual data to tickers.csv, funding.csv and candles.csv.
Existing files are replaced, including on partial failure.

  --venues LIST   Comma-separated venues (default all)
                  ${venues.join(",")}
  --limit N       Latest hourly candles per venue, 1 to 100 (default 24)
  --out DIR       Output directory (default exports)
  -h, --help      Show this help
  -v, --version   Show the version`;

function options() {
  const { values } = parseArgs({
    options: {
      venues: { type: "string", default: venues.join(",") },
      limit: { type: "string", default: "24" },
      out: { type: "string", default: "exports" },
      help: { type: "boolean", short: "h" },
      version: { type: "boolean", short: "v" },
    },
  });
  if (values.help) return help;
  if (values.version) return "0.1.0";
  const names = [...new Set(values.venues.split(",").map((s) => s.trim()))];
  const known = (name: string): name is Venue => venues.some((v) => v === name);
  if (!names.every(known) || !/^(?:[1-9]\d?|100)$/.test(values.limit) || !values.out.trim()) {
    throw new Error("Invalid arguments");
  }
  return { venues: names, limit: Number(values.limit), dir: values.out };
}

async function main() {
  let args: ReturnType<typeof options>;
  try {
    args = options();
  } catch {
    console.error("Invalid arguments. See --help for valid venues, limits and options.");
    return 2;
  }
  if (typeof args === "string") {
    console.log(args);
    return 0;
  }
  try {
    const results = await exportCsv(args);
    return report(results) ? 0 : 1;
  } catch {
    console.error("Export failed. Check the output directory and write permissions.");
    return 1;
  }
}
process.exitCode = await main();

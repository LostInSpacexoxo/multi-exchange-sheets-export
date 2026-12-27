import { exportCsv, report } from "../src/export.js";
import { venues } from "../src/venues.js";

if (process.env.RUN_LIVE_TESTS !== "1") {
  console.log("SKIP public exchange reads require RUN_LIVE_TESTS=1");
} else {
  const results = await exportCsv({ venues, dir: "exports/live", limit: 3 });
  process.exitCode = report(results) ? 0 : 1;
}

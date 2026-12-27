import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { test } from "node:test";

function run(...args: string[]) {
  return spawnSync(
    process.execPath,
    ["--import", "tsx", "--import", "./test/offline.ts", "src/cli.ts", ...args],
    { encoding: "utf8" },
  );
}

test("CLI selects venues in order, reports missing rows and exits nonzero", async (t) => {
  await mkdir(".scratch", { recursive: true });
  const dir = await mkdtemp(".scratch/cli-");
  t.after(() => rm(dir, { recursive: true, force: true }));
  // Gate's fixture accepts one candle only, so this request fails locally.
  const result = run("--out", dir, "--venues", "gateio,okx", "--limit", "2");
  assert.equal(result.status, 1);
  assert.match(
    result.stdout,
    /FAIL gateio tickers=1 funding=1 candles=0\nPASS okx tickers=1 funding=1 candles=1/,
  );
  const csv = await readFile(`${dir}/candles.csv`, "utf8");
  assert.match(csv, /okx,BTC-USDT-SWAP/);
  assert.doesNotMatch(csv, /gateio/);
});

test("CLI rejects unknown names, invalid limits and unknown flags", () => {
  for (const args of [
    ["--venues", "invalid"],
    ["--limit", "0"],
    ["--limit", "1.5"],
    ["--unknown"],
  ]) {
    const result = run(...args);
    assert.equal(result.status, 2);
    assert.match(result.stderr, /--help/);
  }
});

test("live suite skips by default", () => {
  const result = spawnSync(process.execPath, ["--import", "tsx", "test/live.ts"], {
    encoding: "utf8",
    env: { ...process.env, RUN_LIVE_TESTS: "" },
  });
  assert.equal(result.status, 0);
  assert.match(result.stdout, /^SKIP/);
});

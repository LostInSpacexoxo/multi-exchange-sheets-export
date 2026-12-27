import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";

const name = "multi-exchange-sheets-export";
const files = [
  "LICENSE",
  "README.md",
  "package.json",
  "dist/cli.js",
  "dist/csv.js",
  "dist/export.js",
  "dist/venues.js",
];
const forbidden = [
  /(?:^|[^\w])\/(?:home|workspace|Users|root|tmp|private\/var)\//im,
  /[A-Z]:[\\/](?:Users|Documents and Settings)[\\/]/i,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /\b(?:gh[pousr]_|github_pat_|npm_|sk-(?:proj-)?)[\w-]{20,}/,
  /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/,
  /(?:api[_-]?(?:key|secret)|password|passphrase|access[_-]?token|_authToken|secret)["']?\s*[:=]\s*["']?[^\s"']{6,}/i,
  /https?:\/\/[^\s/]+:[^\s/]+@/,
];

await mkdir(".scratch", { recursive: true });
const dir = await mkdtemp(resolve(".scratch/package-"));
try {
  const [pack] = JSON.parse(
    execFileSync("npm", ["pack", "--ignore-scripts", "--json", "--pack-destination", dir], {
      encoding: "utf8",
    }),
  );
  const archive = join(dir, pack.filename);
  assert.deepEqual(pack.files.map((f) => f.path).sort(), files.sort(), "Unexpected package files");
  for (const file of files) {
    const content = execFileSync("tar", ["-xOzf", archive, `package/${file}`], {
      encoding: "utf8",
    });
    if (forbidden.some((pattern) => pattern.test(content)) || content.includes(process.cwd())) {
      throw new Error(`Potential secret or private path in ${file}`);
    }
    if (file === "package.json") {
      const pkg = JSON.parse(content);
      assert.equal(pkg.name, name);
      assert.equal(pkg.version, "0.1.0");
      for (const hook of ["preinstall", "install", "postinstall"]) assert.ok(!pkg.scripts[hook]);
    }
  }
  console.log(`PASS archive scan (${files.length} files)`);
  await writeFile(join(dir, "package.json"), JSON.stringify({ private: true }));
  const options = { cwd: dir, encoding: "utf8", env: { ...process.env, TMPDIR: dir } };
  execFileSync(
    "npm",
    ["install", "--omit=dev", "--ignore-scripts", "--no-audit", "--no-fund", archive],
    options,
  );
  execFileSync("npm", ["ls", "--omit=dev", "--all"], options);
  const bin = join(dir, "node_modules", ".bin", name);
  assert.equal(execFileSync(bin, ["--version"], options).trim(), pack.version);
  assert.match(execFileSync(bin, ["--help"], options), /tickers\.csv/);
  const output = execFileSync(
    process.execPath,
    [
      "--import",
      import.meta.resolve("tsx"),
      "--import",
      resolve("test/offline.ts"),
      bin,
      "--limit",
      "1",
    ],
    options,
  );
  assert.equal(output.match(/^PASS /gm)?.length, 10);
  for (const file of ["tickers.csv", "funding.csv", "candles.csv"]) {
    const data = await readFile(join(dir, "exports", file), "utf8");
    assert.equal(data.trimEnd().split("\r\n").length, 11);
  }
  console.log("PASS isolated install, dependency tree and offline CLI export");
} finally {
  await rm(dir, { recursive: true, force: true });
}

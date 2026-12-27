import assert from "node:assert/strict";
import { test } from "node:test";
import { csv, decimal } from "../src/csv.js";

test("CSV preserves UTF-8, quotes, delimiters and embedded line breaks", () => {
  assert.equal(
    csv([
      ["venue", "text"],
      ["€", 'a,"b"\r\nc'],
    ]),
    'venue,text\r\n€,"a,""b""\r\nc"\r\n',
  );
});

test("formula-like text is neutralized even after whitespace and invisible characters", () => {
  for (const prefix of ["=", "+", "-", "@", " \t=", "\uFEFF@", "\u200b+", "\r-"]) {
    const input = `${prefix}SUM(A1)`;
    assert.equal(csv([[input]]), prefix.includes("\r") ? `"'${input}"\r\n` : `'${input}\r\n`);
  }
});

test("only finite decimals may enter numeric columns and precision is retained", () => {
  assert.equal(
    csv([[decimal("-0.000000000123456789"), decimal(-2e-8), decimal(0)]]),
    "-0.000000000123456789,-2e-8,0\r\n",
  );
  for (const value of ["", null, undefined, "1+2", "-1+2", "=1", "1e999", NaN, true, [1]]) {
    assert.throws(() => decimal(value));
  }
});

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";

function run(...args) {
  return spawnSync(
    process.execPath,
    ["--import", "./test/cli-fixture.mjs", "dist/cli.js", ...args],
    { encoding: "utf8" },
  );
}

test("table shows common UTC close and flags", () => {
  const output = run("--venues", "coinbase,binance");
  assert.equal(output.status, 0, output.stderr);
  assert.match(output.stdout, /2026-01-10T12:00:00.000Z/);
  assert.match(output.stdout, /coinbase\s+50000/);
  assert.match(output.stdout, /binance\s+50001.*oversold/);
});

test("JSON remains parseable on partial failure and returns nonzero", () => {
  const output = run("--json", "--venues", "coinbase,kraken");
  assert.equal(output.status, 1);
  const { readings, errors } = JSON.parse(output.stdout);
  assert.equal(readings[0].venue, "coinbase");
  assert.equal(errors[0].venue, "kraken");
});

test("invalid venues fail with usage", () => {
  const output = run("--venues", "missing");
  assert.equal(output.status, 2);
  assert.match(output.stderr, /Choose venues/);
});

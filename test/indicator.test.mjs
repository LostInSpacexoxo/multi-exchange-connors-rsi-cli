import assert from "node:assert/strict";
import test from "node:test";
import { connorsRsi, signalFor } from "../dist/indicator.js";

test("Wilder smoothing, signed reversals and strict rank against the previous 100 returns", () => {
  // Streaks after the flat seed are 1, 2, -1, -2, 1. Both 100 -> 101 returns tie.
  const result = connorsRsi([...Array(97).fill(100), 101, 103, 102, 100, 101]);
  assert.ok(Math.abs(result.closeRsi - (100 * 145) / 289) < 1e-10);
  assert.ok(Math.abs(result.streakRsi - (100 * 51) / 71) < 1e-10);
  assert.equal(result.percentRank, 98);
  assert.equal(result.value, (result.closeRsi + result.streakRsi + 98) / 3);
  assert.equal(result.signal, null);
});

test("unchanged closes reset the streak and flat RSI is neutral", () => {
  const flat = Array(102).fill(20);
  assert.deepEqual(connorsRsi(flat), {
    closeRsi: 50,
    streakRsi: 50,
    percentRank: 0,
    value: 100 / 3,
    signal: null,
  });
  assert.equal(connorsRsi([...flat, 21, 22, 22]).streakRsi, (100 * 3) / 11);
});

test("only the last 100 earlier returns count and thresholds are exclusive", () => {
  const rising = Array.from({ length: 101 }, (_, i) => 100 + i);
  assert.equal(connorsRsi([1, ...rising, 300]).value, 100);
  assert.equal(connorsRsi([...rising, 300]).signal, "overbought");
  assert.equal(connorsRsi([...rising.reverse(), 10]).signal, "oversold");
  for (const boundary of [10, 90]) assert.equal(signalFor(boundary), null);
  assert.equal(signalFor(90.001), "overbought");
  assert.equal(signalFor(9.999), "oversold");
});

test("reject too little data and invalid prices", () => {
  assert.throws(() => connorsRsi(Array(101).fill(10)), /102/);
  for (const bad of [0, -1, Number.NaN, Infinity]) {
    assert.throws(() => connorsRsi([...Array(102).fill(10), bad]), /positive/);
  }
});

test("the first period uses arithmetic means before smoothing", () => {
  const reading = connorsRsi([10, 11, 9, ...Array(99).fill(12)]);
  assert.ok(Math.abs(reading.closeRsi - 400 / 6) < 1e-10);
  assert.ok(Math.abs(reading.streakRsi - 500 / 11) < 1e-10);
});

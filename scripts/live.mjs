import { MIN_CLOSES, scan, venues } from "../dist/index.js";

if (process.env.RUN_LIVE_TESTS !== "1") {
  console.log("SKIP live public reads (set RUN_LIVE_TESTS=1 to enable)");
} else {
  const result = await scan();
  for (const venue of venues) {
    const row = result.readings.find((r) => r.venue === venue);
    const error = result.errors.find((e) => e.venue === venue);
    const valid =
      row &&
      row.bars >= MIN_CLOSES &&
      row.close > 0 &&
      [row.closeRsi, row.streakRsi, row.percentRank, row.value].every((v) => v >= 0 && v <= 100);
    if (!valid || !result.closeTime || result.closeTime > Date.now()) {
      console.log(`FAIL ${venue} ${error?.message ?? "Invalid closed candle or indicator"}`);
      process.exitCode = 1;
    } else {
      console.log(
        `PASS ${venue} ${new Date(result.closeTime).toISOString()} CRSI ${row.value.toFixed(2)}`,
      );
    }
  }
}

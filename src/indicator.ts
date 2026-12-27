const LOOKBACK = 100;
export const MIN_CLOSES = LOOKBACK + 2;

export function signalFor(value: number) {
  if (value > 90) return "overbought";
  if (value < 10) return "oversold";
  return null;
}

function rsi(values: readonly number[], period: number): number {
  let gain = 0;
  let loss = 0;
  for (let i = 1; i < values.length; i++) {
    const change = values[i] - values[i - 1];
    // Seed with the arithmetic means, then use Wilder's smoothing.
    if (i <= period) {
      gain += Math.max(change, 0) / period;
      loss += Math.max(-change, 0) / period;
    } else {
      gain = (gain * (period - 1) + Math.max(change, 0)) / period;
      loss = (loss * (period - 1) + Math.max(-change, 0)) / period;
    }
  }
  return gain + loss === 0 ? 50 : (100 * gain) / (gain + loss);
}

/** Compute the final reading from consecutive closes in chronological order. */
export function connorsRsi(closes: readonly number[]) {
  if (closes.length < MIN_CLOSES) throw new RangeError(`Need at least ${MIN_CLOSES} closes`);
  if (closes.some((price) => !Number.isFinite(price) || price <= 0)) {
    throw new RangeError("Closes must be finite and positive");
  }

  const streaks = [0];
  for (let i = 1; i < closes.length; i++) {
    const direction = Math.sign(closes[i] - closes[i - 1]);
    const prior = streaks[i - 1];
    streaks.push(Math.sign(prior) === direction ? prior + direction : direction);
  }

  const oneBarReturn = (i: number) => closes[i] / closes[i - 1] - 1;
  const last = closes.length - 1;
  const current = oneBarReturn(last);
  let below = 0;
  for (let i = last - LOOKBACK; i < last; i++) {
    if (oneBarReturn(i) < current) below++;
  }
  const percentRank = (100 * below) / LOOKBACK;
  const closeRsi = rsi(closes, 3);
  const streakRsi = rsi(streaks, 2);
  const value = (closeRsi + streakRsi + percentRank) / 3;
  return { closeRsi, streakRsi, percentRank, value, signal: signalFor(value) };
}

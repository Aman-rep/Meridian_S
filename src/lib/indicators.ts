import { Candle, IndicatorSeries, SupportResistance } from './types';

/** Simple Moving Average over non-null values. */
export function computeSMA(values: (number | null)[], period: number): (number | null)[] {
  const n = values.length;
  const out: (number | null)[] = new Array(n).fill(null);
  if (period <= 0 || n === 0) return out;

  for (let i = period - 1; i < n; i++) {
    let sum = 0;
    let valid = true;
    for (let j = i - period + 1; j <= i; j++) {
      const v = values[j];
      if (v === null || !Number.isFinite(v)) {
        valid = false;
        break;
      }
      sum += v;
    }
    if (valid) {
      out[i] = sum / period;
    }
  }
  return out;
}

/** Exponential Moving Average seeded with the SMA of the first `period` valid entries. */
export function computeEMA(values: (number | null)[], period: number): (number | null)[] {
  const n = values.length;
  const out: (number | null)[] = new Array(n).fill(null);
  if (period <= 0 || n < period) return out;

  const k = 2 / (period + 1);
  let seedSum = 0;
  let validCount = 0;
  let startIdx = -1;

  for (let i = 0; i < n; i++) {
    const v = values[i];
    if (v === null || !Number.isFinite(v)) {
      seedSum = 0;
      validCount = 0;
      continue;
    }
    seedSum += v;
    validCount++;
    if (validCount === period) {
      startIdx = i;
      break;
    }
  }

  if (startIdx === -1) return out;

  let prev = seedSum / period;
  out[startIdx] = prev;

  for (let i = startIdx + 1; i < n; i++) {
    const v = values[i];
    if (v === null || !Number.isFinite(v)) {
      out[i] = prev;
      continue;
    }
    prev = v * k + prev * (1 - k);
    out[i] = prev;
  }

  return out;
}

/** Wilder's Relative Strength Index (default period 14). */
export function computeRSI(closes: number[], period = 14): (number | null)[] {
  const n = closes.length;
  const out: (number | null)[] = new Array(n).fill(null);
  if (period <= 0 || n <= period) return out;

  let gainSum = 0;
  let lossSum = 0;
  for (let i = 1; i <= period; i++) {
    const diff = closes[i] - closes[i - 1];
    if (diff >= 0) gainSum += diff;
    else lossSum += Math.abs(diff);
  }

  let avgGain = gainSum / period;
  let avgLoss = lossSum / period;

  if (avgLoss === 0) {
    out[period] = avgGain === 0 ? 50 : 100;
  } else {
    const rs = avgGain / avgLoss;
    out[period] = 100 - 100 / (1 + rs);
  }

  for (let i = period + 1; i < n; i++) {
    const diff = closes[i] - closes[i - 1];
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? Math.abs(diff) : 0;

    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;

    if (avgLoss === 0) {
      out[i] = avgGain === 0 ? 50 : 100;
    } else {
      const rs = avgGain / avgLoss;
      out[i] = 100 - 100 / (1 + rs);
    }
  }

  return out;
}

/** MACD (default 12, 26, 9). */
export function computeMACD(
  closes: number[],
  fastPeriod = 12,
  slowPeriod = 26,
  signalPeriod = 9,
): {
  line: (number | null)[];
  signal: (number | null)[];
  histogram: (number | null)[];
} {
  const n = closes.length;
  const fastEma = computeEMA(closes, fastPeriod);
  const slowEma = computeEMA(closes, slowPeriod);

  const line: (number | null)[] = new Array(n).fill(null);
  for (let i = 0; i < n; i++) {
    if (fastEma[i] !== null && slowEma[i] !== null) {
      line[i] = (fastEma[i] as number) - (slowEma[i] as number);
    }
  }

  const signal = computeEMA(line, signalPeriod);
  const histogram: (number | null)[] = new Array(n).fill(null);
  for (let i = 0; i < n; i++) {
    if (line[i] !== null && signal[i] !== null) {
      histogram[i] = (line[i] as number) - (signal[i] as number);
    }
  }

  return { line, signal, histogram };
}

/** Bollinger Bands (default 20, 2 standard deviations). */
export function computeBollingerBands(
  closes: number[],
  period = 20,
  multiplier = 2,
): {
  upper: (number | null)[];
  middle: (number | null)[];
  lower: (number | null)[];
  percentB: (number | null)[];
} {
  const n = closes.length;
  const middle = computeSMA(closes, period);
  const upper: (number | null)[] = new Array(n).fill(null);
  const lower: (number | null)[] = new Array(n).fill(null);
  const percentB: (number | null)[] = new Array(n).fill(null);

  for (let i = period - 1; i < n; i++) {
    const mid = middle[i];
    if (mid === null) continue;

    let varianceSum = 0;
    for (let j = i - period + 1; j <= i; j++) {
      const diff = closes[j] - mid;
      varianceSum += diff * diff;
    }
    const stdDev = Math.sqrt(varianceSum / period);
    const up = mid + multiplier * stdDev;
    const lo = mid - multiplier * stdDev;

    upper[i] = up;
    lower[i] = lo;

    const width = up - lo;
    percentB[i] = width > 0 ? (closes[i] - lo) / width : 0.5;
  }

  return { upper, middle, lower, percentB };
}

/** Wilder's Average True Range (default period 14). */
export function computeATR(candles: Candle[], period = 14): (number | null)[] {
  const n = candles.length;
  const out: (number | null)[] = new Array(n).fill(null);
  if (period <= 0 || n <= period) return out;

  const tr: number[] = new Array(n).fill(0);
  tr[0] = candles[0].high - candles[0].low;
  for (let i = 1; i < n; i++) {
    const high = candles[i].high;
    const low = candles[i].low;
    const prevClose = candles[i - 1].close;
    tr[i] = Math.max(high - low, Math.abs(high - prevClose), Math.abs(low - prevClose));
  }

  let sum = 0;
  for (let i = 1; i <= period; i++) {
    sum += tr[i];
  }
  let atr = sum / period;
  out[period] = atr;

  for (let i = period + 1; i < n; i++) {
    atr = (atr * (period - 1) + tr[i]) / period;
    out[i] = atr;
  }

  return out;
}

/** Compute the full suite of indicator series for a candle array. */
export function computeAllIndicators(candles: Candle[]): IndicatorSeries {
  const closes = candles.map((c) => c.close);
  const volumes = candles.map((c) => c.volume);

  const macd = computeMACD(closes, 12, 26, 9);
  const bb = computeBollingerBands(closes, 20, 2);

  return {
    ema9: computeEMA(closes, 9),
    ema21: computeEMA(closes, 21),
    ema50: computeEMA(closes, 50),
    ema200: computeEMA(closes, 200),
    rsi14: computeRSI(closes, 14),
    macdLine: macd.line,
    macdSignal: macd.signal,
    macdHistogram: macd.histogram,
    bbUpper: bb.upper,
    bbMiddle: bb.middle,
    bbLower: bb.lower,
    bbPercentB: bb.percentB,
    atr14: computeATR(candles, 14),
    volumeSma20: computeSMA(volumes, 20),
  };
}

/** Cluster pivot swing highs and lows into clean support/resistance zones strictly using data up to `endIndex`. */
export function detectSupportResistance(
  candles: Candle[],
  endIndex: number,
  lookback = 90,
  pivotWindow = 3,
): SupportResistance {
  const safeEnd = Math.min(endIndex, candles.length - 1);
  if (safeEnd < pivotWindow * 2 + 2) {
    return {
      nearestSupport: null,
      nearestResistance: null,
      supportLevels: [],
      resistanceLevels: [],
    };
  }

  const start = Math.max(0, safeEnd - lookback);
  const price = candles[safeEnd].close;
  const rawSupports: number[] = [];
  const rawResistances: number[] = [];

  for (let i = start + pivotWindow; i <= safeEnd - pivotWindow; i++) {
    const low = candles[i].low;
    const high = candles[i].high;
    let isPivotLow = true;
    let isPivotHigh = true;

    for (let j = i - pivotWindow; j <= i + pivotWindow; j++) {
      if (j === i) continue;
      if (candles[j].low <= low) isPivotLow = false;
      if (candles[j].high >= high) isPivotHigh = false;
    }

    if (isPivotLow && low < price) rawSupports.push(low);
    if (isPivotHigh && high > price) rawResistances.push(high);
  }

  // Fallback to recent rolling range extremes if no strict interior pivots exist
  if (rawSupports.length === 0) {
    let minLow = Infinity;
    for (let i = start; i <= safeEnd; i++) {
      if (candles[i].low < minLow) minLow = candles[i].low;
    }
    if (Number.isFinite(minLow) && minLow < price) rawSupports.push(minLow);
  }
  if (rawResistances.length === 0) {
    let maxHigh = -Infinity;
    for (let i = start; i <= safeEnd; i++) {
      if (candles[i].high > maxHigh) maxHigh = candles[i].high;
    }
    if (Number.isFinite(maxHigh) && maxHigh > price) rawResistances.push(maxHigh);
  }

  const cluster = (levels: number[], descending: boolean): number[] => {
    if (levels.length === 0) return [];
    const sorted = [...levels].sort((a, b) => (descending ? b - a : a - b));
    const merged: number[] = [];
    const tol = 0.008; // 0.8% clustering tolerance

    for (const lvl of sorted) {
      const existingIdx = merged.findIndex((m) => Math.abs(m - lvl) / Math.max(m, 1e-9) < tol);
      if (existingIdx === -1) {
        merged.push(lvl);
      } else {
        merged[existingIdx] = (merged[existingIdx] + lvl) / 2;
      }
    }
    return merged.slice(0, 3);
  };

  const supportLevels = cluster(rawSupports, true);
  const resistanceLevels = cluster(rawResistances, false);

  return {
    nearestSupport: supportLevels[0] ?? null,
    nearestResistance: resistanceLevels[0] ?? null,
    supportLevels,
    resistanceLevels,
  };
}

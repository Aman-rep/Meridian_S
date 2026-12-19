import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeATR,
  computeBollingerBands,
  computeEMA,
  computeMACD,
  computeRSI,
  computeSMA,
  detectSupportResistance,
} from './indicators';
import { Candle } from './types';

function makeCandles(closes: number[], spread = 1): Candle[] {
  return closes.map((close, idx) => ({
    time: 1_700_000_000_000 + idx * 3_600_000,
    open: idx === 0 ? close : closes[idx - 1],
    high: close + spread,
    low: Math.max(0.01, close - spread),
    close,
    volume: 1000 + idx * 25,
  }));
}

test('computeSMA returns exact arithmetic means and nulls during warm-up', () => {
  const sma = computeSMA([10, 20, 30, 40, 50], 3);
  assert.deepEqual(sma, [null, null, 20, 30, 40]);
});

test('computeEMA seeds from SMA and reacts to trend direction', () => {
  const ema = computeEMA([10, 10, 10, 20, 20], 3);
  assert.equal(ema[0], null);
  assert.equal(ema[1], null);
  assert.equal(ema[2], 10);
  assert.equal(ema[3], 15); // k=0.5 => 20*0.5 + 10*0.5
  assert.equal(ema[4], 17.5);
});

test('computeRSI yields 100 on strict uptrend, 0 on strict downtrend, 50 on flat prices', () => {
  const up = Array.from({ length: 30 }, (_, i) => 100 + i * 2);
  const down = Array.from({ length: 30 }, (_, i) => 200 - i * 2);
  const flat = Array.from({ length: 30 }, () => 100);

  const rsiUp = computeRSI(up, 14);
  const rsiDown = computeRSI(down, 14);
  const rsiFlat = computeRSI(flat, 14);

  assert.equal(rsiUp[rsiUp.length - 1], 100);
  assert.equal(rsiDown[rsiDown.length - 1], 0);
  assert.equal(rsiFlat[rsiFlat.length - 1], 50);
});

test('computeMACD returns positive line/histogram in accelerating uptrend', () => {
  const closes = Array.from({ length: 60 }, (_, i) => 100 + i * 1.2 + i * i * 0.04);
  const macd = computeMACD(closes);
  const last = closes.length - 1;

  assert.ok(macd.line[last] !== null && (macd.line[last] as number) > 0);
  assert.ok(macd.signal[last] !== null && (macd.signal[last] as number) > 0);
  assert.ok(macd.histogram[last] !== null && (macd.histogram[last] as number) > 0);
});

test('computeBollingerBands obeys ordering lower <= middle <= upper and %B = 0.5 on flat series', () => {
  const flat = Array.from({ length: 30 }, () => 50);
  const bbFlat = computeBollingerBands(flat, 20, 2);
  assert.equal(bbFlat.middle[29], 50);
  assert.equal(bbFlat.upper[29], 50);
  assert.equal(bbFlat.lower[29], 50);
  assert.equal(bbFlat.percentB[29], 0.5);

  const wave = Array.from({ length: 40 }, (_, i) => 100 + Math.sin(i * 0.5) * 10);
  const bb = computeBollingerBands(wave, 20, 2);
  assert.ok((bb.lower[39] as number) < (bb.middle[39] as number));
  assert.ok((bb.middle[39] as number) < (bb.upper[39] as number));
});

test('computeATR accurately reflects candle volatility', () => {
  const calm = makeCandles(Array.from({ length: 30 }, () => 100), 0.5);
  const wild = makeCandles(Array.from({ length: 30 }, () => 100), 5);
  const atrCalm = computeATR(calm, 14)[29] as number;
  const atrWild = computeATR(wild, 14)[29] as number;

  assert.ok(Math.abs(atrCalm - 1) < 0.01);
  assert.ok(Math.abs(atrWild - 10) < 0.01);
  assert.ok(atrWild > atrCalm * 9);
});

test('detectSupportResistance places support below price and resistance above price', () => {
  const closes = Array.from({ length: 80 }, (_, i) => 100 + Math.sin(i * 0.35) * 12);
  const candles = makeCandles(closes, 1.5);
  const levels = detectSupportResistance(candles, candles.length - 1);
  const price = candles[candles.length - 1].close;

  if (levels.nearestSupport !== null) {
    assert.ok(levels.nearestSupport < price);
  }
  if (levels.nearestResistance !== null) {
    assert.ok(levels.nearestResistance > price);
  }
});

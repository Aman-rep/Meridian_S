import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeMarket,
  buildTradePlan,
  calculatePositionSize,
  optimizeBestSLTP,
  runBacktest,
} from './signals';
import { computeAllIndicators } from './indicators';
import { Candle } from './types';

function makeTrendCandles(
  length: number,
  start: number,
  step: number,
  noiseAmp = 0.4,
): Candle[] {
  const out: Candle[] = [];
  let prev = start;
  for (let i = 0; i < length; i++) {
    const wave = Math.sin(i * 0.65) * noiseAmp;
    const close = Math.max(1, start + i * step + wave);
    const high = Math.max(prev, close) + Math.abs(step) * 0.8 + 0.5;
    const low = Math.max(0.5, Math.min(prev, close) - Math.abs(step) * 0.8 - 0.5);
    out.push({
      time: 1_700_000_000_000 + i * 3_600_000,
      open: prev,
      high,
      low,
      close,
      volume: 1000 + (i % 5 === 0 ? 700 : 100),
    });
    prev = close;
  }
  return out;
}

test('analyzeMarket identifies LONG setup on healthy bullish trend with valid SL/TP geometry', () => {
  // Moderate steady uptrend keeps RSI constructive (not extremely overbought) while EMAs & MACD stay bullish
  const candles = makeTrendCandles(120, 100, 0.25, 1.8);
  const analysis = analyzeMarket(candles, 'trend');

  assert.equal(analysis.action, 'LONG');
  assert.ok(analysis.score > 20, `expected positive score, got ${analysis.score}`);
  assert.ok(analysis.tradePlan !== null);
  const tp = analysis.tradePlan!;
  assert.ok(tp.stopLoss < tp.entryPrice);
  assert.ok(tp.entryPrice < tp.tp1);
  assert.ok(tp.tp1 < tp.tp2);
  assert.ok(tp.tp2 < tp.tp3);
  assert.equal(analysis.factors.length, 6);
});

test('analyzeMarket identifies SHORT setup on sustained bearish downtrend with valid SL/TP geometry', () => {
  const candles = makeTrendCandles(120, 200, -0.32, 1.8);
  const analysis = analyzeMarket(candles, 'trend');

  assert.equal(analysis.action, 'SHORT');
  assert.ok(analysis.score < -20, `expected negative score, got ${analysis.score}`);
  assert.ok(analysis.tradePlan !== null);
  const tp = analysis.tradePlan!;
  assert.ok(tp.stopLoss > tp.entryPrice);
  assert.ok(tp.entryPrice > tp.tp1);
  assert.ok(tp.tp1 > tp.tp2);
  assert.ok(tp.tp2 > tp.tp3);
});

test('analyzeMarket returns NEUTRAL on flat sideways chop', () => {
  const candles = Array.from({ length: 100 }, (_, i) => {
    const close = 100 + (i % 2 === 0 ? 0.05 : -0.05);
    return {
      time: 1_700_000_000_000 + i * 3_600_000,
      open: 100,
      high: 100.3,
      low: 99.7,
      close,
      volume: 1000,
    };
  });
  const analysis = analyzeMarket(candles, 'balanced');
  assert.equal(analysis.action, 'NEUTRAL');
  assert.ok(Math.abs(analysis.score) < 22);
});

test('buildTradePlan respects ATR risk envelope for both LONG and SHORT', () => {
  const longPlan = buildTradePlan('LONG', 100, 2, {
    nearestSupport: 96,
    nearestResistance: 108,
    supportLevels: [96],
    resistanceLevels: [108],
  });
  assert.ok(longPlan !== null);
  assert.ok(longPlan!.stopLoss < 96);
  assert.ok(longPlan!.tp1 > 100);

  const shortPlan = buildTradePlan('SHORT', 100, 2, {
    nearestSupport: 92,
    nearestResistance: 104,
    supportLevels: [92],
    resistanceLevels: [104],
  });
  assert.ok(shortPlan !== null);
  assert.ok(shortPlan!.stopLoss > 104);
  assert.ok(shortPlan!.tp1 < 100);
});

test('calculatePositionSize computes exact risk units, leverage, and target profits', () => {
  const res = calculatePositionSize({
    accountSize: 10000,
    riskPercent: 1,
    entryPrice: 100,
    stopLoss: 95,
    tp1: 107.5,
    tp2: 112.5,
    action: 'LONG',
  });
  assert.equal(res.valid, true);
  assert.equal(res.riskAmount, 100);
  assert.equal(res.perUnitRisk, 5);
  assert.equal(res.units, 20);
  assert.equal(res.positionValue, 2000);
  assert.equal(res.leverageRequired, 0.2);
  assert.equal(res.profitAtTp1, 150);
  assert.equal(res.profitAtTp2, 250);
});

test('runBacktest produces deterministic equity curve, trades, and bounded drawdown', () => {
  // Alternating bull and bear wave to produce multiple signals
  const candles: Candle[] = [];
  let prev = 100;
  for (let i = 0; i < 200; i++) {
    const close = 100 + Math.sin(i * 0.14) * 20 + i * 0.08;
    candles.push({
      time: 1_700_000_000_000 + i * 3_600_000,
      open: prev,
      high: Math.max(prev, close) + 1.2,
      low: Math.min(prev, close) - 1.2,
      close,
      volume: 1200 + (i % 7) * 150,
    });
    prev = close;
  }

  const result = runBacktest(candles, {
    preset: 'balanced',
    initialCapital: 10000,
    riskPercent: 1.5,
    entryThreshold: 22,
    stopAtrMultiplier: 1.5,
    targetRMultiple: 2.0,
    feeBps: 5,
  });

  assert.ok(result.totalTrades > 0, 'expected at least one trade on cyclical wave');
  assert.equal(result.winCount + result.lossCount, result.totalTrades);
  assert.ok(result.maxDrawdownPct >= 0 && result.maxDrawdownPct <= 100);
  assert.ok(result.equityCurve.length > 0);
  assert.ok(Number.isFinite(result.finalEquity));
});

test('optimizeBestSLTP finds valid optimal SL/TP brackets with bounded win rate and ranked candidates', () => {
  const candles: Candle[] = [];
  let prev = 100;
  for (let i = 0; i < 240; i++) {
    const close = 100 + Math.sin(i * 0.16) * 18 + i * 0.05;
    candles.push({
      time: 1_700_000_000_000 + i * 3_600_000,
      open: prev,
      high: Math.max(prev, close) + 1.1,
      low: Math.min(prev, close) - 1.1,
      close,
      volume: 1300 + (i % 6) * 200,
    });
    prev = close;
  }

  const series = computeAllIndicators(candles);
  const lastPrice = candles[candles.length - 1].close;
  const lastAtr = series.atr14[candles.length - 1];

  const longOpt = optimizeBestSLTP(candles, series, 'balanced', 'LONG', lastPrice, lastAtr);
  assert.ok(longOpt !== null, 'expected optimal SL/TP recommendation for cyclical series');
  assert.equal(longOpt!.projectedAction, 'LONG');
  assert.ok(longOpt!.stopLoss < lastPrice);
  assert.ok(longOpt!.takeProfit > lastPrice);
  assert.ok(longOpt!.targetRMultiple >= 1.0);
  assert.equal(longOpt!.wins + longOpt!.losses, longOpt!.totalTrades);
  assert.ok(longOpt!.winRatePct >= 0 && longOpt!.winRatePct <= 100);
  assert.ok(longOpt!.topCandidates.length >= 1 && longOpt!.topCandidates.length <= 3);
  assert.equal(longOpt!.evaluatedCombos, 36);

  const shortOpt = optimizeBestSLTP(candles, series, 'balanced', 'SHORT', lastPrice, lastAtr);
  assert.ok(shortOpt !== null);
  assert.equal(shortOpt!.projectedAction, 'SHORT');
  assert.ok(shortOpt!.stopLoss > lastPrice);
  assert.ok(shortOpt!.takeProfit < lastPrice);
});

test('optimizeBestSLTP returns null when candle history is too short', () => {
  const candles = makeTrendCandles(30, 100, 0.2);
  const series = computeAllIndicators(candles);
  const opt = optimizeBestSLTP(candles, series, 'balanced', 'LONG', candles[29].close, series.atr14[29]);
  assert.equal(opt, null);
});

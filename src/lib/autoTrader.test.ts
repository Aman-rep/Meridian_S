import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_AUTO_TRADER_CONFIG,
  computeNearZeroLotSize,
  evaluateAutoTradeCandidate,
  symbolMatchesPosition,
  validateAutoTraderConfig,
} from './autoTrader';
import type { MarketAnalysis } from './types';

function makeMockAnalysis(overrides: Partial<MarketAnalysis> = {}): MarketAnalysis {
  return {
    preset: 'balanced',
    action: 'LONG',
    tier: 'Moderate Long',
    score: 52,
    confidence: 52,
    bullishCount: 4,
    bearishCount: 0,
    neutralCount: 2,
    factors: [],
    tradePlan: {
      action: 'LONG',
      entryPrice: 50000,
      entryLow: 49900,
      entryHigh: 50100,
      stopLoss: 49000,
      stopDistance: 1000,
      stopPercent: 2,
      tp1: 51500,
      tp2: 52500,
      tp3: 53500,
      riskRewardTp1: 1.5,
      riskRewardTp2: 2.5,
      riskRewardTp3: 3.5,
      invalidationRule: 'Test',
    },
    optimalSlTp: {
      sampleBasis: 'LONG',
      projectedAction: 'LONG',
      stopAtrMultiplier: 1.5,
      targetRMultiple: 2,
      totalTrades: 20,
      wins: 13,
      losses: 7,
      winRatePct: 65,
      expectancyR: 0.95,
      profitFactor: 2.2,
      stopLoss: 49200,
      stopDistance: 800,
      stopPercent: 1.6,
      takeProfit: 51600,
      takeProfitPercent: 3.2,
      evaluatedCombos: 36,
      topCandidates: [],
    },
    levels: { nearestSupport: 49000, nearestResistance: 52000, supportLevels: [], resistanceLevels: [] },
    latestIndicators: {
      ema9: null, ema21: null, ema50: null, ema200: null, rsi14: null,
      macdLine: null, macdSignal: null, macdHistogram: null,
      bbUpper: null, bbMiddle: null, bbLower: null, bbPercentB: null,
      atr14: 500, atrPercent: 1, volumeRatio: 1.1,
    },
    summary: 'Mock',
    markers: [],
    series: {
      ema9: [], ema21: [], ema50: [], ema200: [], rsi14: [],
      macdLine: [], macdSignal: [], macdHistogram: [],
      bbUpper: [], bbMiddle: [], bbLower: [], bbPercentB: [],
      atr14: [], volumeSma20: [],
    },
    ...overrides,
  };
}

test('validateAutoTraderConfig clamps risk (0.01%–2.00%) and requires confirmation to arm', () => {
  const blocked = validateAutoTraderConfig({ enabled: true, riskPercent: 0.05 });
  assert.equal(blocked.ok, false);

  const offensive = validateAutoTraderConfig({
    enabled: true,
    confirmed: true,
    riskPercent: 1.0,
    maxDailyLossPercent: 3.0,
    maxLots: 0.5,
  });
  assert.equal(offensive.ok, true);
  assert.equal(offensive.config?.riskPercent, 1.0);
  assert.equal(offensive.config?.maxDailyLossPercent, 3.0);
  assert.equal(offensive.config?.maxLots, 0.5);

  const armed = validateAutoTraderConfig({
    enabled: true,
    confirmed: true,
    riskPercent: 10, // should clamp strictly to 2.00%
    maxLots: 50, // should clamp strictly to 1.00
    minScore: 10, // clamps to 25
  });
  assert.equal(armed.ok, true);
  assert.equal(armed.config?.enabled, true);
  assert.equal(armed.config?.riskPercent, 2);
  assert.equal(armed.config?.maxLots, 1);
  assert.equal(armed.config?.minScore, 25);

  const lowRisk = validateAutoTraderConfig({
    enabled: false,
    riskPercent: 0.0001, // clamps to 0.01%
  });
  assert.equal(lowRisk.ok, true);
  assert.equal(lowRisk.config?.riskPercent, 0.01);
});

test('computeNearZeroLotSize supports near-zero and offensive risk and respects micro-lot floor & maxLots', () => {
  const btcSizing = computeNearZeroLotSize({
    equity: 10000,
    riskPercent: 0.05, // $5 risk
    entryPrice: 50000,
    stopLoss: 49500, // $500 stop
    maxLots: 0.05,
    exnessSymbol: 'BTCUSD',
  });
  assert.equal(btcSizing.volume, 0.01);
  assert.equal(btcSizing.riskDollars, 5);
  assert.equal(btcSizing.estimatedRiskPct, 0.05);

  const offensiveBtc = computeNearZeroLotSize({
    equity: 10000,
    riskPercent: 1.0, // $100 risk
    entryPrice: 50000,
    stopLoss: 49500, // $500 stop -> 0.20 lots
    maxLots: 0.5,
    exnessSymbol: 'BTCUSD',
  });
  assert.equal(offensiveBtc.volume, 0.2);
  assert.equal(offensiveBtc.riskDollars, 100);
  assert.equal(offensiveBtc.estimatedRiskPct, 1);

  const fxSizing = computeNearZeroLotSize({
    equity: 100000,
    riskPercent: 0.05, // $50 risk
    entryPrice: 1.1,
    stopLoss: 1.095, // 50 pips = $500 per 1.0 lot
    maxLots: 0.05,
    exnessSymbol: 'EURUSD',
  });
  assert.equal(fxSizing.volume, 0.05); // capped at maxLots
});

test('symbolMatchesPosition handles Exness m/c suffixes accurately', () => {
  assert.equal(symbolMatchesPosition('BTC-USD', 'BTCUSDm'), true);
  assert.equal(symbolMatchesPosition('GC=F', 'XAUUSDm'), true);
  assert.equal(symbolMatchesPosition('EURUSD=X', 'EURUSDc'), true);
  assert.equal(symbolMatchesPosition('BTC-USD', 'ETHUSDm'), false);
});

test('evaluateAutoTradeCandidate enforces score threshold, duplicates, cooldown, and optimal SL/TP', () => {
  const config = { ...DEFAULT_AUTO_TRADER_CONFIG, enabled: true, riskPercent: 0.05 };
  const analysis = makeMockAnalysis();

  const ready = evaluateAutoTradeCandidate({
    symbol: 'BTC-USD',
    analysis,
    equity: 10000,
    positions: [],
    config,
    lastOrderAtMs: null,
    nowMs: 1_000_000,
  });
  assert.equal(ready.execute, true);
  if (ready.execute) {
    assert.equal(ready.side, 'BUY');
    assert.equal(ready.stopLoss, 49200); // picked optimal SL
    assert.equal(ready.takeProfit, 51600); // picked optimal TP
    assert.equal(ready.volume, 0.01);
  }

  const dup = evaluateAutoTradeCandidate({
    symbol: 'BTC-USD',
    analysis,
    equity: 10000,
    positions: [
      {
        id: '1', symbol: 'BTCUSDm', type: 'BUY', volume: 0.01,
        openPrice: 50000, currentPrice: 50100, stopLoss: 49000, takeProfit: 52000, profit: 1, openTime: '',
      },
    ],
    config,
    lastOrderAtMs: null,
    nowMs: 1_000_000,
  });
  assert.equal(dup.execute, false);

  const cooldown = evaluateAutoTradeCandidate({
    symbol: 'BTC-USD',
    analysis,
    equity: 10000,
    positions: [],
    config,
    lastOrderAtMs: 950_000,
    nowMs: 1_000_000,
  });
  assert.equal(cooldown.execute, false);
});

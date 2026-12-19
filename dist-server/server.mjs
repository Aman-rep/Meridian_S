// server.ts
import express from "express";
import path from "path";
import { fileURLToPath } from "url";
import dotenv from "dotenv";

// src/lib/markets.ts
var WATCHLIST = [
  {
    symbol: "BTC-USD",
    displaySymbol: "BTC/USD",
    name: "Bitcoin",
    assetClass: "Crypto",
    providerKind: "crypto",
    binanceSymbol: "BTCUSDT",
    coinbaseProduct: "BTC-USD",
    krakenPair: "XBTUSD",
    quoteCurrency: "USD",
    decimals: 2
  },
  {
    symbol: "ETH-USD",
    displaySymbol: "ETH/USD",
    name: "Ethereum",
    assetClass: "Crypto",
    providerKind: "crypto",
    binanceSymbol: "ETHUSDT",
    coinbaseProduct: "ETH-USD",
    krakenPair: "ETHUSD",
    quoteCurrency: "USD",
    decimals: 2
  },
  {
    symbol: "SOL-USD",
    displaySymbol: "SOL/USD",
    name: "Solana",
    assetClass: "Crypto",
    providerKind: "crypto",
    binanceSymbol: "SOLUSDT",
    coinbaseProduct: "SOL-USD",
    krakenPair: "SOLUSD",
    quoteCurrency: "USD",
    decimals: 2
  },
  {
    symbol: "XRP-USD",
    displaySymbol: "XRP/USD",
    name: "XRP",
    assetClass: "Crypto",
    providerKind: "crypto",
    binanceSymbol: "XRPUSDT",
    coinbaseProduct: "XRP-USD",
    krakenPair: "XRPUSD",
    quoteCurrency: "USD",
    decimals: 4
  },
  {
    symbol: "LINK-USD",
    displaySymbol: "LINK/USD",
    name: "Chainlink",
    assetClass: "Crypto",
    providerKind: "crypto",
    binanceSymbol: "LINKUSDT",
    coinbaseProduct: "LINK-USD",
    krakenPair: "LINKUSD",
    quoteCurrency: "USD",
    decimals: 3
  },
  {
    symbol: "AVAX-USD",
    displaySymbol: "AVAX/USD",
    name: "Avalanche",
    assetClass: "Crypto",
    providerKind: "crypto",
    binanceSymbol: "AVAXUSDT",
    coinbaseProduct: "AVAX-USD",
    krakenPair: "AVAXUSD",
    quoteCurrency: "USD",
    decimals: 2
  },
  {
    symbol: "NVDA",
    displaySymbol: "NVDA",
    name: "NVIDIA Corp.",
    assetClass: "Equities",
    providerKind: "yahoo",
    yahooSymbol: "NVDA",
    quoteCurrency: "USD",
    decimals: 2
  },
  {
    symbol: "AAPL",
    displaySymbol: "AAPL",
    name: "Apple Inc.",
    assetClass: "Equities",
    providerKind: "yahoo",
    yahooSymbol: "AAPL",
    quoteCurrency: "USD",
    decimals: 2
  },
  {
    symbol: "MSFT",
    displaySymbol: "MSFT",
    name: "Microsoft Corp.",
    assetClass: "Equities",
    providerKind: "yahoo",
    yahooSymbol: "MSFT",
    quoteCurrency: "USD",
    decimals: 2
  },
  {
    symbol: "TSLA",
    displaySymbol: "TSLA",
    name: "Tesla Inc.",
    assetClass: "Equities",
    providerKind: "yahoo",
    yahooSymbol: "TSLA",
    quoteCurrency: "USD",
    decimals: 2
  },
  {
    symbol: "AMD",
    displaySymbol: "AMD",
    name: "Advanced Micro Devices",
    assetClass: "Equities",
    providerKind: "yahoo",
    yahooSymbol: "AMD",
    quoteCurrency: "USD",
    decimals: 2
  },
  {
    symbol: "SPY",
    displaySymbol: "SPY",
    name: "SPDR S&P 500 ETF",
    assetClass: "ETFs & Macro",
    providerKind: "yahoo",
    yahooSymbol: "SPY",
    quoteCurrency: "USD",
    decimals: 2
  },
  {
    symbol: "QQQ",
    displaySymbol: "QQQ",
    name: "Invesco QQQ Trust",
    assetClass: "ETFs & Macro",
    providerKind: "yahoo",
    yahooSymbol: "QQQ",
    quoteCurrency: "USD",
    decimals: 2
  },
  {
    symbol: "GC=F",
    displaySymbol: "GOLD",
    name: "Gold Futures",
    assetClass: "ETFs & Macro",
    providerKind: "yahoo",
    yahooSymbol: "GC=F",
    quoteCurrency: "USD",
    decimals: 2
  },
  {
    symbol: "EURUSD=X",
    displaySymbol: "EUR/USD",
    name: "Euro / US Dollar",
    assetClass: "ETFs & Macro",
    providerKind: "yahoo",
    yahooSymbol: "EURUSD=X",
    quoteCurrency: "USD",
    decimals: 4
  }
];
var WATCHLIST_BY_SYMBOL = new Map(
  WATCHLIST.map((item) => [item.symbol.toUpperCase(), item])
);
var SAFE_TICKER_PATTERN = /^[A-Z0-9][A-Z0-9.\-=^]{0,14}$/;
function isValidSymbol(raw) {
  const normalized = raw.trim().toUpperCase();
  return SAFE_TICKER_PATTERN.test(normalized);
}
function resolveInstrument(rawSymbol) {
  const normalized = rawSymbol.trim().toUpperCase();
  if (!isValidSymbol(normalized)) return null;
  const known = WATCHLIST_BY_SYMBOL.get(normalized);
  if (known) return known;
  if (/^[A-Z0-9]{2,8}-USD$/.test(normalized)) {
    const base = normalized.replace("-USD", "");
    return {
      symbol: normalized,
      displaySymbol: `${base}/USD`,
      name: `${base} Spot`,
      assetClass: "Crypto",
      providerKind: "crypto",
      binanceSymbol: `${base}USDT`,
      coinbaseProduct: normalized,
      quoteCurrency: "USD",
      decimals: 4
    };
  }
  const isFx = normalized.endsWith("=X");
  return {
    symbol: normalized,
    displaySymbol: normalized.replace("=X", "").replace("=F", ""),
    name: normalized,
    assetClass: isFx || normalized.endsWith("=F") ? "ETFs & Macro" : "Equities",
    providerKind: "yahoo",
    yahooSymbol: normalized,
    quoteCurrency: "USD",
    decimals: isFx ? 4 : 2
  };
}

// src/lib/indicators.ts
function computeSMA(values, period) {
  const n = values.length;
  const out = new Array(n).fill(null);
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
function computeEMA(values, period) {
  const n = values.length;
  const out = new Array(n).fill(null);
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
function computeRSI(closes, period = 14) {
  const n = closes.length;
  const out = new Array(n).fill(null);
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
function computeMACD(closes, fastPeriod = 12, slowPeriod = 26, signalPeriod = 9) {
  const n = closes.length;
  const fastEma = computeEMA(closes, fastPeriod);
  const slowEma = computeEMA(closes, slowPeriod);
  const line = new Array(n).fill(null);
  for (let i = 0; i < n; i++) {
    if (fastEma[i] !== null && slowEma[i] !== null) {
      line[i] = fastEma[i] - slowEma[i];
    }
  }
  const signal = computeEMA(line, signalPeriod);
  const histogram = new Array(n).fill(null);
  for (let i = 0; i < n; i++) {
    if (line[i] !== null && signal[i] !== null) {
      histogram[i] = line[i] - signal[i];
    }
  }
  return { line, signal, histogram };
}
function computeBollingerBands(closes, period = 20, multiplier = 2) {
  const n = closes.length;
  const middle = computeSMA(closes, period);
  const upper = new Array(n).fill(null);
  const lower = new Array(n).fill(null);
  const percentB = new Array(n).fill(null);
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
function computeATR(candles, period = 14) {
  const n = candles.length;
  const out = new Array(n).fill(null);
  if (period <= 0 || n <= period) return out;
  const tr = new Array(n).fill(0);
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
function computeAllIndicators(candles) {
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
    volumeSma20: computeSMA(volumes, 20)
  };
}
function detectSupportResistance(candles, endIndex, lookback = 90, pivotWindow = 3) {
  const safeEnd = Math.min(endIndex, candles.length - 1);
  if (safeEnd < pivotWindow * 2 + 2) {
    return {
      nearestSupport: null,
      nearestResistance: null,
      supportLevels: [],
      resistanceLevels: []
    };
  }
  const start = Math.max(0, safeEnd - lookback);
  const price = candles[safeEnd].close;
  const rawSupports = [];
  const rawResistances = [];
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
  const cluster = (levels, descending) => {
    if (levels.length === 0) return [];
    const sorted = [...levels].sort((a, b) => descending ? b - a : a - b);
    const merged = [];
    const tol = 8e-3;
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
    resistanceLevels
  };
}

// src/lib/signals.ts
function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}
var STRATEGY_PRESETS = {
  balanced: {
    label: "Balanced",
    description: "Combines trend direction, momentum oscillators, volatility bands, volume, and key price structure.",
    weights: {
      trend: 0.28,
      momentum: 0.18,
      macd: 0.2,
      volatility: 0.12,
      volume: 0.1,
      structure: 0.12
    },
    entryThreshold: 22,
    strongThreshold: 50,
    stopAtrMultiplier: 1.5
  },
  trend: {
    label: "Trend Following",
    description: "Prioritizes EMA stack alignment and MACD impulse to ride established directional breakouts.",
    weights: {
      trend: 0.38,
      momentum: 0.12,
      macd: 0.26,
      volatility: 0.06,
      volume: 0.1,
      structure: 0.08
    },
    entryThreshold: 24,
    strongThreshold: 52,
    stopAtrMultiplier: 1.8
  },
  mean_reversion: {
    label: "Mean Reversion",
    description: "Targets stretched RSI and Bollinger Band extremes reverting toward the mean near pivot levels.",
    weights: {
      trend: 0.1,
      momentum: 0.3,
      macd: 0.12,
      volatility: 0.26,
      volume: 0.06,
      structure: 0.16
    },
    entryThreshold: 20,
    strongThreshold: 46,
    stopAtrMultiplier: 1.35
  }
};
function classifyScore(score, preset) {
  if (score >= preset.strongThreshold) {
    return { action: "LONG", tier: "Strong Long" };
  }
  if (score >= preset.entryThreshold) {
    return { action: "LONG", tier: "Moderate Long" };
  }
  if (score <= -preset.strongThreshold) {
    return { action: "SHORT", tier: "Strong Short" };
  }
  if (score <= -preset.entryThreshold) {
    return { action: "SHORT", tier: "Moderate Short" };
  }
  return { action: "NEUTRAL", tier: "Neutral" };
}
function factorBias(score) {
  if (score >= 15) return "LONG";
  if (score <= -15) return "SHORT";
  return "NEUTRAL";
}
function evaluateBar(candles, series, idx, presetKey = "balanced") {
  const cfg = STRATEGY_PRESETS[presetKey];
  const bar = candles[idx];
  const price = bar.close;
  const ema9 = series.ema9[idx];
  const ema21 = series.ema21[idx];
  const ema50 = series.ema50[idx];
  const ema200 = series.ema200[idx];
  const prevEma21 = idx > 0 ? series.ema21[idx - 1] : null;
  const rsi = series.rsi14[idx];
  const prevRsi = idx > 0 ? series.rsi14[idx - 1] : null;
  const macdLine = series.macdLine[idx];
  const macdSignal = series.macdSignal[idx];
  const macdHist = series.macdHistogram[idx];
  const prevMacdHist = idx > 0 ? series.macdHistogram[idx - 1] : null;
  const bbPctB = series.bbPercentB[idx];
  const atr = series.atr14[idx];
  const volSma = series.volumeSma20[idx];
  const isMeanRev = presetKey === "mean_reversion";
  let trendScore = 0;
  const trendParts = [];
  const normScale = atr && atr > 0 ? atr / price * 100 : 0.8;
  const unitSpread = Math.max(normScale * 0.55, 0.2);
  if (ema9 !== null && ema21 !== null) {
    const spreadPct = (ema9 - ema21) / price * 100;
    trendScore += clamp(spreadPct / unitSpread * 28, -35, 35);
    trendParts.push(
      Math.abs(spreadPct) < 0.08 ? "EMA9 \u2248 EMA21" : ema9 > ema21 ? "EMA9 > EMA21" : "EMA9 < EMA21"
    );
  }
  if (ema21 !== null && ema50 !== null) {
    const spreadPct = (ema21 - ema50) / price * 100;
    trendScore += clamp(spreadPct / (unitSpread * 1.4) * 34, -40, 40);
    trendParts.push(
      Math.abs(spreadPct) < 0.1 ? "EMA21 \u2248 EMA50" : ema21 > ema50 ? "EMA21 > EMA50" : "EMA21 < EMA50"
    );
  }
  if (ema200 !== null) {
    const dist200Pct = (price - ema200) / ema200 * 100;
    trendScore += clamp(dist200Pct / (unitSpread * 3) * 22, -25, 25);
    trendParts.push(price >= ema200 ? "Above EMA200" : "Below EMA200");
  } else if (ema50 !== null) {
    const dist50Pct = (price - ema50) / ema50 * 100;
    trendScore += clamp(dist50Pct / (unitSpread * 2) * 18, -20, 20);
    trendParts.push(price >= ema50 ? "Above EMA50" : "Below EMA50");
  }
  if (ema21 !== null && prevEma21 !== null) {
    const slopePct = (ema21 - prevEma21) / price * 100;
    trendScore += clamp(slopePct / (unitSpread * 0.25) * 8, -8, 8);
  }
  trendScore = clamp(Math.round(trendScore), -100, 100);
  const trendExplanation = trendScore >= 25 ? "Moving averages are stacked bullishly with upward directional slope." : trendScore <= -25 ? "Moving averages are stacked bearishly with downward directional pressure." : "Moving averages are converging or mixed, signaling a transitional range.";
  let momentumScore = 0;
  let momentumExplanation = "Insufficient bars to compute RSI 14.";
  if (rsi !== null) {
    const rsiSlope = prevRsi !== null ? rsi - prevRsi : 0;
    if (isMeanRev) {
      if (rsi <= 30) {
        momentumScore = clamp(75 + (30 - rsi) * 1.5, 65, 100);
        momentumExplanation = "Deeply oversold RSI favors a snap-back long entry.";
      } else if (rsi >= 70) {
        momentumScore = clamp(-75 - (rsi - 70) * 1.5, -100, -65);
        momentumExplanation = "Overbought RSI favors mean-reversion short positioning.";
      } else {
        momentumScore = (50 - rsi) / 20 * 45 + (rsiSlope > 0 ? 8 : -8);
        momentumExplanation = rsi < 45 ? "RSI leans toward the lower range, offering modest rebound potential." : rsi > 55 ? "RSI leans toward the upper range, risking pullback exhaustion." : "RSI sits near equilibrium (50) with no extreme stretch.";
      }
    } else {
      if (rsi <= 28) {
        momentumScore = 65 + clamp((28 - rsi) * 2, 0, 25);
        momentumExplanation = "Oversold RSI (<28) indicates stretched selling and bounce risk.";
      } else if (rsi < 40) {
        momentumScore = rsiSlope > 2 ? 32 : -22;
        momentumExplanation = rsiSlope > 2 ? "RSI is turning up out of weak territory, hinting at early accumulation." : "Weak RSI (<40) reflects sustained bearish momentum.";
      } else if (rsi >= 40 && rsi < 50) {
        momentumScore = rsiSlope > 0 ? 10 : -28;
        momentumExplanation = "RSI is slightly below neutral 50; sellers hold mild control.";
      } else if (rsi >= 50 && rsi <= 66) {
        momentumScore = 38 + (rsi - 50) * 1.2 + (rsiSlope > 0 ? 12 : -6);
        momentumExplanation = "Constructive bullish RSI zone (50\u201366) supports trend continuation.";
      } else if (rsi > 66 && rsi < 74) {
        momentumScore = rsiSlope >= 0 ? 25 : -18;
        momentumExplanation = "Elevated RSI signals strong trend with approaching exhaustion.";
      } else {
        momentumScore = -60 - clamp((rsi - 74) * 2, 0, 30);
        momentumExplanation = "Overbought RSI (>74) flags high pullback probability for longs.";
      }
    }
    momentumScore = clamp(Math.round(momentumScore), -100, 100);
  }
  let macdScore = 0;
  let macdExplanation = "Insufficient bars to compute MACD (12, 26, 9).";
  if (macdLine !== null && macdSignal !== null && macdHist !== null) {
    const scale = atr && atr > 0 ? atr : price * 0.015;
    const normalizedHist = clamp(macdHist / scale * 160, -70, 70);
    const prevNorm = prevMacdHist !== null ? clamp(prevMacdHist / scale * 160, -70, 70) : normalizedHist;
    const accelerating = normalizedHist - prevNorm;
    macdScore = normalizedHist + clamp(accelerating * 1.2, -30, 30);
    if (prevMacdHist !== null && prevMacdHist <= 0 && macdHist > 0) {
      macdScore = Math.max(macdScore, 65);
      macdExplanation = "Fresh bullish MACD signal-line crossover triggered.";
    } else if (prevMacdHist !== null && prevMacdHist >= 0 && macdHist < 0) {
      macdScore = Math.min(macdScore, -65);
      macdExplanation = "Fresh bearish MACD signal-line crossover triggered.";
    } else if (macdHist > 0 && accelerating > 0) {
      macdExplanation = "Positive MACD histogram is expanding, confirming upside impulse.";
    } else if (macdHist > 0 && accelerating <= 0) {
      macdExplanation = "MACD remains positive, though histogram momentum is fading.";
    } else if (macdHist < 0 && accelerating < 0) {
      macdExplanation = "Negative MACD histogram is deepening, confirming downside pressure.";
    } else {
      macdExplanation = "MACD remains negative, though bearish momentum is easing.";
    }
    macdScore = clamp(Math.round(macdScore), -100, 100);
  }
  let volBandScore = 0;
  let volBandExplanation = "Insufficient bars to compute Bollinger Bands (20, 2).";
  if (bbPctB !== null) {
    if (isMeanRev) {
      volBandScore = clamp((0.5 - bbPctB) * 150, -100, 100);
      volBandExplanation = bbPctB <= 0.1 ? "Price is pressing the lower Bollinger Band, favoring a reversion long." : bbPctB >= 0.9 ? "Price is extended above the upper Bollinger Band, favoring a pullback short." : "Price sits inside the middle of the Bollinger envelope.";
    } else {
      if (bbPctB < 0.12) {
        volBandScore = 55;
        volBandExplanation = "Price is near the lower Bollinger Band (statistical discount).";
      } else if (bbPctB > 0.92) {
        volBandScore = -45;
        volBandExplanation = "Price is stretched near the upper Bollinger Band (extended).";
      } else if (bbPctB >= 0.45 && bbPctB <= 0.78) {
        volBandScore = 24;
        volBandExplanation = "Price holds the constructive upper-half of the Bollinger channel.";
      } else if (bbPctB >= 0.22 && bbPctB < 0.45) {
        volBandScore = -22;
        volBandExplanation = "Price tracks below the 20-period mean within the lower channel.";
      } else {
        volBandScore = 0;
        volBandExplanation = "Price sits near the 20-period Bollinger midline.";
      }
    }
    volBandScore = clamp(Math.round(volBandScore), -100, 100);
  }
  let volumeScore = 0;
  let volumeRatio = null;
  let volumeExplanation = "Volume data is flat or unavailable for this instrument.";
  if (volSma !== null && volSma > 0 && bar.volume > 0) {
    volumeRatio = bar.volume / volSma;
    const prevClose = idx > 0 ? candles[idx - 1].close : bar.open;
    const dir = bar.close >= prevClose ? 1 : -1;
    const candleBody = Math.abs(bar.close - bar.open);
    const candleRange = Math.max(bar.high - bar.low, 1e-9);
    const conviction = clamp(candleBody / candleRange, 0.25, 1);
    if (volumeRatio >= 1.5) {
      volumeScore = dir * Math.round(clamp(55 + (volumeRatio - 1.5) * 20, 55, 95) * conviction);
      volumeExplanation = dir > 0 ? `Elevated volume (${volumeRatio.toFixed(2)}x avg) confirms buying participation.` : `Elevated volume (${volumeRatio.toFixed(2)}x avg) confirms selling distribution.`;
    } else if (volumeRatio >= 1.05) {
      volumeScore = dir * Math.round(35 * conviction);
      volumeExplanation = `Above-average volume (${volumeRatio.toFixed(2)}x avg) supports the latest bar direction.`;
    } else if (volumeRatio >= 0.7) {
      volumeScore = dir * 10;
      volumeExplanation = `Average volume (${volumeRatio.toFixed(2)}x avg) shows balanced participation.`;
    } else {
      volumeScore = 0;
      volumeExplanation = `Light volume (${volumeRatio.toFixed(2)}x avg) warrants caution on breakouts.`;
    }
  }
  const levels = detectSupportResistance(candles, idx);
  let structureScore = 0;
  let structureReading = "Mid-range";
  let structureExplanation = "Price is rotating between established pivot levels.";
  if (levels.nearestSupport !== null && levels.nearestResistance !== null) {
    const distSupPct = (price - levels.nearestSupport) / price * 100;
    const distResPct = (levels.nearestResistance - price) / price * 100;
    const range = levels.nearestResistance - levels.nearestSupport;
    if (range > 0) {
      const posInRange = clamp((price - levels.nearestSupport) / range, 0, 1);
      structureReading = `${Math.round(posInRange * 100)}% of range`;
      if (posInRange <= 0.25) {
        structureScore = 70;
        structureExplanation = `Trading near support (${distSupPct.toFixed(2)}% above pivot low) favors long risk-reward.`;
      } else if (posInRange >= 0.75) {
        structureScore = -70;
        structureExplanation = `Trading near resistance (${distResPct.toFixed(2)}% below pivot high) favors short risk-reward.`;
      } else if (posInRange < 0.45) {
        structureScore = 25;
        structureExplanation = "Closer to swing support than resistance, offering constructive asymmetry.";
      } else if (posInRange > 0.55) {
        structureScore = -25;
        structureExplanation = "Closer to swing resistance than support, capping immediate upside.";
      }
    }
  } else if (levels.nearestSupport !== null) {
    const distSupPct = (price - levels.nearestSupport) / price * 100;
    structureReading = `+${distSupPct.toFixed(1)}% vs sup`;
    structureScore = distSupPct < 3 ? 50 : 20;
    structureExplanation = "Testing above nearest swing support with open overhead structure.";
  } else if (levels.nearestResistance !== null) {
    const distResPct = (levels.nearestResistance - price) / price * 100;
    structureReading = `-${distResPct.toFixed(1)}% vs res`;
    structureScore = distResPct < 3 ? -50 : -20;
    structureExplanation = "Trading beneath overhead pivot resistance with limited downside buffer.";
  }
  const factors = [
    {
      id: "trend",
      name: "Trend Alignment",
      weight: cfg.weights.trend,
      score: trendScore,
      contribution: Number((trendScore * cfg.weights.trend).toFixed(1)),
      bias: factorBias(trendScore),
      reading: trendParts.length > 0 ? trendParts.slice(0, 2).join(" \xB7 ") : "Warming up",
      explanation: trendExplanation
    },
    {
      id: "momentum",
      name: "RSI Momentum (14)",
      weight: cfg.weights.momentum,
      score: momentumScore,
      contribution: Number((momentumScore * cfg.weights.momentum).toFixed(1)),
      bias: factorBias(momentumScore),
      reading: rsi !== null ? `RSI ${rsi.toFixed(1)}` : "\u2014",
      explanation: momentumExplanation
    },
    {
      id: "macd",
      name: "MACD Impulse (12/26/9)",
      weight: cfg.weights.macd,
      score: macdScore,
      contribution: Number((macdScore * cfg.weights.macd).toFixed(1)),
      bias: factorBias(macdScore),
      reading: macdHist !== null ? `Hist ${macdHist >= 0 ? "+" : ""}${macdHist.toPrecision(3)}` : "\u2014",
      explanation: macdExplanation
    },
    {
      id: "volatility",
      name: "Bollinger Position",
      weight: cfg.weights.volatility,
      score: volBandScore,
      contribution: Number((volBandScore * cfg.weights.volatility).toFixed(1)),
      bias: factorBias(volBandScore),
      reading: bbPctB !== null ? `%B ${(bbPctB * 100).toFixed(0)}%` : "\u2014",
      explanation: volBandExplanation
    },
    {
      id: "volume",
      name: "Volume Confirmation",
      weight: cfg.weights.volume,
      score: volumeScore,
      contribution: Number((volumeScore * cfg.weights.volume).toFixed(1)),
      bias: factorBias(volumeScore),
      reading: volumeRatio !== null ? `${volumeRatio.toFixed(2)}x avg` : "N/A",
      explanation: volumeExplanation
    },
    {
      id: "structure",
      name: "Pivot Structure",
      weight: cfg.weights.structure,
      score: structureScore,
      contribution: Number((structureScore * cfg.weights.structure).toFixed(1)),
      bias: factorBias(structureScore),
      reading: structureReading,
      explanation: structureExplanation
    }
  ];
  const activeFactors = volumeRatio === null ? factors.filter((f) => f.id !== "volume") : factors;
  const activeWeightSum = activeFactors.reduce((acc, f) => acc + f.weight, 0) || 1;
  const rawComposite = factors.reduce((acc, f) => acc + f.score * (f.id === "volume" && volumeRatio === null ? 0 : f.weight), 0) / activeWeightSum;
  const score = clamp(Math.round(rawComposite), -100, 100);
  const { action, tier } = classifyScore(score, cfg);
  const bullishCount = factors.filter((f) => f.bias === "LONG").length;
  const bearishCount = factors.filter((f) => f.bias === "SHORT").length;
  const neutralCount = factors.length - bullishCount - bearishCount;
  const directionAgreement = action === "LONG" ? bullishCount / factors.length : action === "SHORT" ? bearishCount / factors.length : 0.2;
  const confidence = clamp(Math.round(Math.abs(score) * 0.72 + directionAgreement * 28), 0, 100);
  return {
    score,
    confidence,
    action,
    tier,
    factors,
    levels,
    bullishCount,
    bearishCount,
    neutralCount
  };
}
function buildTradePlan(action, entryPrice, atr, levels, stopAtrMultiplier = 1.5) {
  if (!Number.isFinite(entryPrice) || entryPrice <= 0) return null;
  const safeAtr = atr && atr > 0 ? atr : entryPrice * 0.018;
  const bandHalf = safeAtr * 0.22;
  if (action === "NEUTRAL") {
    const stopDistance2 = safeAtr * stopAtrMultiplier;
    return {
      action: "NEUTRAL",
      entryPrice,
      entryLow: entryPrice - bandHalf,
      entryHigh: entryPrice + bandHalf,
      stopLoss: levels.nearestSupport ?? entryPrice - stopDistance2,
      stopDistance: stopDistance2,
      stopPercent: stopDistance2 / entryPrice * 100,
      tp1: levels.nearestResistance ?? entryPrice + stopDistance2 * 1.5,
      tp2: entryPrice + stopDistance2 * 2.5,
      tp3: entryPrice + stopDistance2 * 3.5,
      riskRewardTp1: 1.5,
      riskRewardTp2: 2.5,
      riskRewardTp3: 3.5,
      invalidationRule: "No active directional edge. Wait for a confirmed break above nearest resistance (Long) or below nearest support (Short) with volume expansion."
    };
  }
  if (action === "LONG") {
    let stopLoss2 = entryPrice - safeAtr * stopAtrMultiplier;
    if (levels.nearestSupport !== null && levels.nearestSupport < entryPrice) {
      const candidate = levels.nearestSupport - safeAtr * 0.25;
      const candidateDist = entryPrice - candidate;
      if (candidateDist >= safeAtr * 0.9 && candidateDist <= safeAtr * 2.6) {
        stopLoss2 = candidate;
      }
    }
    const stopDistance2 = Math.max(entryPrice - stopLoss2, safeAtr * 0.5);
    stopLoss2 = Math.max(entryPrice - stopDistance2, entryPrice * 0.01);
    const tp12 = entryPrice + stopDistance2 * 1.5;
    const tp22 = entryPrice + stopDistance2 * 2.5;
    const tp32 = entryPrice + stopDistance2 * 3.5;
    return {
      action: "LONG",
      entryPrice,
      entryLow: Math.max(entryPrice - bandHalf, stopLoss2 + stopDistance2 * 0.25),
      entryHigh: entryPrice + bandHalf * 0.85,
      stopLoss: stopLoss2,
      stopDistance: stopDistance2,
      stopPercent: stopDistance2 / entryPrice * 100,
      tp1: tp12,
      tp2: tp22,
      tp3: tp32,
      riskRewardTp1: 1.5,
      riskRewardTp2: 2.5,
      riskRewardTp3: 3.5,
      invalidationRule: `Close below stop-loss invalidates the long thesis and triggers risk exit (${(stopDistance2 / entryPrice * 100).toFixed(2)}% downside risk).`
    };
  }
  let stopLoss = entryPrice + safeAtr * stopAtrMultiplier;
  if (levels.nearestResistance !== null && levels.nearestResistance > entryPrice) {
    const candidate = levels.nearestResistance + safeAtr * 0.25;
    const candidateDist = candidate - entryPrice;
    if (candidateDist >= safeAtr * 0.9 && candidateDist <= safeAtr * 2.6) {
      stopLoss = candidate;
    }
  }
  const stopDistance = Math.max(stopLoss - entryPrice, safeAtr * 0.5);
  stopLoss = entryPrice + stopDistance;
  const tp1 = Math.max(entryPrice - stopDistance * 1.5, entryPrice * 0.01);
  const tp2 = Math.max(entryPrice - stopDistance * 2.5, entryPrice * 0.01);
  const tp3 = Math.max(entryPrice - stopDistance * 3.5, entryPrice * 0.01);
  return {
    action: "SHORT",
    entryPrice,
    entryLow: entryPrice - bandHalf * 0.85,
    entryHigh: Math.min(entryPrice + bandHalf, stopLoss - stopDistance * 0.25),
    stopLoss,
    stopDistance,
    stopPercent: stopDistance / entryPrice * 100,
    tp1,
    tp2,
    tp3,
    riskRewardTp1: Number(((entryPrice - tp1) / stopDistance).toFixed(2)),
    riskRewardTp2: Number(((entryPrice - tp2) / stopDistance).toFixed(2)),
    riskRewardTp3: Number(((entryPrice - tp3) / stopDistance).toFixed(2)),
    invalidationRule: `Close above stop-loss invalidates the short thesis and triggers risk exit (${(stopDistance / entryPrice * 100).toFixed(2)}% upside risk).`
  };
}
function buildHistoricalMarkers(candles, series, presetKey = "balanced") {
  const markers = [];
  const startIdx = Math.min(35, Math.max(0, candles.length - 1));
  let lastAction = "NEUTRAL";
  let lastMarkerIdx = -100;
  const minCooldown = 6;
  for (let i = startIdx; i < candles.length; i++) {
    const evalBar = evaluateBar(candles, series, i, presetKey);
    if (evalBar.action === "NEUTRAL") {
      lastAction = "NEUTRAL";
      continue;
    }
    const isFlip = evalBar.action !== lastAction;
    if (isFlip && i - lastMarkerIdx >= minCooldown) {
      markers.push({
        index: i,
        time: candles[i].time,
        price: evalBar.action === "LONG" ? candles[i].low : candles[i].high,
        action: evalBar.action,
        score: evalBar.score,
        tier: evalBar.tier
      });
      lastAction = evalBar.action;
      lastMarkerIdx = i;
    }
  }
  return markers;
}
var SL_ATR_GRID = [1, 1.25, 1.5, 2, 2.5, 3];
var TP_RR_GRID = [1, 1.25, 1.5, 2, 2.5, 3];
function optimizeBestSLTP(candles, series, presetKey, targetAction, latestPrice, latestAtr) {
  if (candles.length < 60 || !Number.isFinite(latestPrice) || latestPrice <= 0) {
    return null;
  }
  const startIdx = Math.min(35, Math.max(0, candles.length - 1));
  const actions = new Array(candles.length).fill("NEUTRAL");
  for (let i = startIdx; i < candles.length - 1; i++) {
    actions[i] = evaluateBar(candles, series, i, presetKey).action;
  }
  const simulateSideFilter = (sideFilter) => {
    const candidates = [];
    for (const slMult of SL_ATR_GRID) {
      for (const rr of TP_RR_GRID) {
        let wins = 0;
        let losses = 0;
        let sumR = 0;
        let grossWinR = 0;
        let grossLossR = 0;
        let i = startIdx;
        while (i < candles.length - 2) {
          const sig = actions[i];
          if (sig === "NEUTRAL" || sideFilter !== "COMBINED" && sig !== sideFilter) {
            i++;
            continue;
          }
          const entryPrice = candles[i].close;
          const atr = series.atr14[i] ?? entryPrice * 0.018;
          const stopDist = Math.max(atr * slMult, entryPrice * 4e-3);
          const stopLoss2 = sig === "LONG" ? Math.max(entryPrice - stopDist, entryPrice * 0.01) : entryPrice + stopDist;
          const takeProfit2 = sig === "LONG" ? entryPrice + stopDist * rr : Math.max(entryPrice - stopDist * rr, entryPrice * 0.01);
          const maxExitIdx = Math.min(candles.length - 1, i + 72);
          let resolved = false;
          let outcomeR = 0;
          let exitIdx = maxExitIdx;
          for (let j = i + 1; j <= maxExitIdx; j++) {
            const bar = candles[j];
            if (sig === "LONG") {
              if (bar.low <= stopLoss2) {
                outcomeR = -1;
                exitIdx = j;
                resolved = true;
                break;
              }
              if (bar.high >= takeProfit2) {
                outcomeR = rr;
                exitIdx = j;
                resolved = true;
                break;
              }
            } else {
              if (bar.high >= stopLoss2) {
                outcomeR = -1;
                exitIdx = j;
                resolved = true;
                break;
              }
              if (bar.low <= takeProfit2) {
                outcomeR = rr;
                exitIdx = j;
                resolved = true;
                break;
              }
            }
          }
          if (resolved) {
            if (outcomeR > 0) {
              wins++;
              grossWinR += outcomeR;
            } else {
              losses++;
              grossLossR += Math.abs(outcomeR);
            }
            sumR += outcomeR;
          } else if (maxExitIdx - i >= 12) {
            const sign = sig === "LONG" ? 1 : -1;
            const mtmR = (candles[maxExitIdx].close - entryPrice) * sign / stopDist;
            if (mtmR > 0) {
              wins++;
              grossWinR += mtmR;
            } else {
              losses++;
              grossLossR += Math.abs(mtmR);
            }
            sumR += mtmR;
          }
          i = exitIdx + 1;
        }
        const totalTrades = wins + losses;
        if (totalTrades >= 3) {
          candidates.push({
            stopAtrMultiplier: slMult,
            targetRMultiple: rr,
            totalTrades,
            wins,
            losses,
            winRatePct: wins / totalTrades * 100,
            expectancyR: sumR / totalTrades,
            profitFactor: grossLossR > 0 ? grossWinR / grossLossR : grossWinR > 0 ? null : 0
          });
        }
      }
    }
    candidates.sort((a, b) => {
      const aPos = a.expectancyR > 0 ? 1 : 0;
      const bPos = b.expectancyR > 0 ? 1 : 0;
      if (aPos !== bPos) return bPos - aPos;
      if (Math.abs(b.winRatePct - a.winRatePct) > 0.01) return b.winRatePct - a.winRatePct;
      if (Math.abs(b.expectancyR - a.expectancyR) > 0.01) return b.expectancyR - a.expectancyR;
      return a.stopAtrMultiplier - b.stopAtrMultiplier;
    });
    return candidates;
  };
  let sampleBasis = "COMBINED";
  let ranked = [];
  if (targetAction === "LONG" || targetAction === "SHORT") {
    const sideCandidates = simulateSideFilter(targetAction);
    const hasEnoughSideSamples = sideCandidates.some((c) => c.totalTrades >= 4);
    if (hasEnoughSideSamples) {
      sampleBasis = targetAction;
      ranked = sideCandidates.filter((c) => c.totalTrades >= 4);
    }
  }
  if (ranked.length === 0) {
    sampleBasis = "COMBINED";
    ranked = simulateSideFilter("COMBINED");
  }
  if (ranked.length === 0) return null;
  const best = ranked[0];
  const projectedAction = targetAction === "SHORT" ? "SHORT" : "LONG";
  const safeAtr = latestAtr && latestAtr > 0 ? latestAtr : latestPrice * 0.018;
  const stopDistance = Math.max(safeAtr * best.stopAtrMultiplier, latestPrice * 4e-3);
  const stopLoss = projectedAction === "LONG" ? Math.max(latestPrice - stopDistance, latestPrice * 0.01) : latestPrice + stopDistance;
  const takeProfit = projectedAction === "LONG" ? latestPrice + stopDistance * best.targetRMultiple : Math.max(latestPrice - stopDistance * best.targetRMultiple, latestPrice * 0.01);
  return {
    sampleBasis,
    projectedAction,
    stopAtrMultiplier: best.stopAtrMultiplier,
    targetRMultiple: best.targetRMultiple,
    totalTrades: best.totalTrades,
    wins: best.wins,
    losses: best.losses,
    winRatePct: best.winRatePct,
    expectancyR: best.expectancyR,
    profitFactor: best.profitFactor,
    stopLoss,
    stopDistance,
    stopPercent: stopDistance / latestPrice * 100,
    takeProfit,
    takeProfitPercent: Math.abs(takeProfit - latestPrice) / latestPrice * 100,
    evaluatedCombos: SL_ATR_GRID.length * TP_RR_GRID.length,
    topCandidates: ranked.slice(0, 3)
  };
}
function analyzeMarket(candles, presetKey = "balanced") {
  if (candles.length === 0) {
    throw new Error("Cannot analyze an empty candle series.");
  }
  const series = computeAllIndicators(candles);
  const lastIdx = candles.length - 1;
  const latest = evaluateBar(candles, series, lastIdx, presetKey);
  const latestPrice = candles[lastIdx].close;
  const latestAtr = series.atr14[lastIdx];
  const cfg = STRATEGY_PRESETS[presetKey];
  const tradePlan = buildTradePlan(
    latest.action,
    latestPrice,
    latestAtr,
    latest.levels,
    cfg.stopAtrMultiplier
  );
  const optimalSlTp = optimizeBestSLTP(
    candles,
    series,
    presetKey,
    latest.action,
    latestPrice,
    latestAtr
  );
  const volSma = series.volumeSma20[lastIdx];
  const volRatio = volSma && volSma > 0 && candles[lastIdx].volume > 0 ? candles[lastIdx].volume / volSma : null;
  const markers = buildHistoricalMarkers(candles, series, presetKey);
  let summary;
  if (latest.action === "LONG") {
    summary = `${latest.tier} confluence (${latest.score > 0 ? "+" : ""}${latest.score}/100): ${latest.bullishCount} of ${latest.factors.length} indicators align bullishly. Look to enter long near the highlighted zone with volatility-adjusted stop protection below support.`;
  } else if (latest.action === "SHORT") {
    summary = `${latest.tier} confluence (${latest.score}/100): ${latest.bearishCount} of ${latest.factors.length} indicators align bearishly. Look to enter short near the highlighted zone with volatility-adjusted stop protection above resistance.`;
  } else {
    summary = `Mixed confluence (${latest.score > 0 ? "+" : ""}${latest.score}/100): ${latest.bullishCount} bullish, ${latest.bearishCount} bearish, ${latest.neutralCount} neutral signals. Stand aside until momentum and trend re-align.`;
  }
  return {
    preset: presetKey,
    action: latest.action,
    tier: latest.tier,
    score: latest.score,
    confidence: latest.confidence,
    bullishCount: latest.bullishCount,
    bearishCount: latest.bearishCount,
    neutralCount: latest.neutralCount,
    factors: latest.factors,
    tradePlan,
    optimalSlTp,
    levels: latest.levels,
    latestIndicators: {
      ema9: series.ema9[lastIdx],
      ema21: series.ema21[lastIdx],
      ema50: series.ema50[lastIdx],
      ema200: series.ema200[lastIdx],
      rsi14: series.rsi14[lastIdx],
      macdLine: series.macdLine[lastIdx],
      macdSignal: series.macdSignal[lastIdx],
      macdHistogram: series.macdHistogram[lastIdx],
      bbUpper: series.bbUpper[lastIdx],
      bbMiddle: series.bbMiddle[lastIdx],
      bbLower: series.bbLower[lastIdx],
      bbPercentB: series.bbPercentB[lastIdx],
      atr14: latestAtr,
      atrPercent: latestAtr && latestPrice > 0 ? latestAtr / latestPrice * 100 : null,
      volumeRatio: volRatio
    },
    summary,
    markers,
    series
  };
}

// server/marketData.ts
var VALID_TIMEFRAMES = /* @__PURE__ */ new Set(["15m", "1h", "4h", "1d", "1w"]);
var VALID_PRESETS = /* @__PURE__ */ new Set(["balanced", "trend", "mean_reversion"]);
var CACHE_TTL_OHLCV_MS = 4e3;
var CACHE_TTL_SCANNER_MS = 12e3;
var CACHE_TTL_QUOTE_MS = 2e3;
var FETCH_TIMEOUT_MS = 8e3;
var ohlcvCache = /* @__PURE__ */ new Map();
var quoteCache = /* @__PURE__ */ new Map();
var scannerCache = /* @__PURE__ */ new Map();
function parseTimeframe(raw) {
  const s = typeof raw === "string" ? raw.trim().toLowerCase() : "1h";
  if (VALID_TIMEFRAMES.has(s)) return s;
  return "1h";
}
function parsePreset(raw) {
  const s = typeof raw === "string" ? raw.trim().toLowerCase() : "balanced";
  if (VALID_PRESETS.has(s)) return s;
  return "balanced";
}
function aggregateCandles(candles, groupSize) {
  if (groupSize <= 1 || candles.length === 0) return candles;
  const out = [];
  for (let i = 0; i < candles.length; i += groupSize) {
    const chunk = candles.slice(i, i + groupSize);
    if (chunk.length === 0) continue;
    let high = -Infinity;
    let low = Infinity;
    let volume = 0;
    for (const c of chunk) {
      if (c.high > high) high = c.high;
      if (c.low < low) low = c.low;
      volume += c.volume;
    }
    out.push({
      time: chunk[0].time,
      open: chunk[0].open,
      high,
      low,
      close: chunk[chunk.length - 1].close,
      volume
    });
  }
  return out;
}
function sanitizeCandles(raw) {
  const sorted = raw.filter(
    (c) => Number.isFinite(c.time) && Number.isFinite(c.open) && Number.isFinite(c.high) && Number.isFinite(c.low) && Number.isFinite(c.close) && c.close > 0 && c.high >= c.low
  ).sort((a, b) => a.time - b.time);
  const deduped = [];
  for (const c of sorted) {
    if (deduped.length > 0 && deduped[deduped.length - 1].time === c.time) {
      deduped[deduped.length - 1] = c;
    } else {
      deduped.push(c);
    }
  }
  return deduped;
}
async function fetchBinanceKlines(symbol, timeframe) {
  if (!/^[A-Z0-9]{4,16}$/.test(symbol)) {
    throw new Error("Invalid Binance symbol token");
  }
  const intervalMap = {
    "15m": "15m",
    "1h": "1h",
    "4h": "4h",
    "1d": "1d",
    "1w": "1w"
  };
  const limit = timeframe === "1w" ? 220 : 280;
  const url = `https://data-api.binance.vision/api/v3/klines?symbol=${encodeURIComponent(
    symbol
  )}&interval=${encodeURIComponent(intervalMap[timeframe])}&limit=${limit}`;
  const res = await fetch(url, {
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    headers: { Accept: "application/json" }
  });
  if (!res.ok) {
    throw new Error(`Binance returned HTTP ${res.status}`);
  }
  const rows = await res.json();
  if (!Array.isArray(rows) || rows.length < 30) {
    throw new Error("Binance returned insufficient candle rows");
  }
  const parsed = [];
  for (const row of rows) {
    if (!Array.isArray(row) || row.length < 6) continue;
    parsed.push({
      time: Number(row[0]),
      open: Number(row[1]),
      high: Number(row[2]),
      low: Number(row[3]),
      close: Number(row[4]),
      volume: Number(row[5])
    });
  }
  return sanitizeCandles(parsed);
}
async function fetchCoinbaseCandles(product, timeframe) {
  if (!/^[A-Z0-9]{2,8}-[A-Z0-9]{3,5}$/.test(product)) {
    throw new Error("Invalid Coinbase product token");
  }
  const granularityMap = {
    "15m": { gran: 900, aggregate: 1 },
    "1h": { gran: 3600, aggregate: 1 },
    "4h": { gran: 3600, aggregate: 4 },
    "1d": { gran: 86400, aggregate: 1 },
    "1w": { gran: 86400, aggregate: 7 }
  };
  const cfg = granularityMap[timeframe];
  const url = `https://api.exchange.coinbase.com/products/${encodeURIComponent(
    product
  )}/candles?granularity=${cfg.gran}`;
  const res = await fetch(url, {
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    headers: {
      Accept: "application/json",
      "User-Agent": "MeridianSignal/1.0"
    }
  });
  if (!res.ok) {
    throw new Error(`Coinbase returned HTTP ${res.status}`);
  }
  const rows = await res.json();
  if (!Array.isArray(rows) || rows.length < 30) {
    throw new Error("Coinbase returned insufficient candle rows");
  }
  const parsed = [];
  for (const row of rows) {
    if (!Array.isArray(row) || row.length < 6) continue;
    parsed.push({
      time: Number(row[0]) * 1e3,
      low: Number(row[1]),
      high: Number(row[2]),
      open: Number(row[3]),
      close: Number(row[4]),
      volume: Number(row[5])
    });
  }
  const clean = sanitizeCandles(parsed);
  const aggregated = cfg.aggregate > 1 ? aggregateCandles(clean, cfg.aggregate) : clean;
  return aggregated;
}
async function fetchCoinbaseTicker(product) {
  const url = `https://api.exchange.coinbase.com/products/${encodeURIComponent(product)}/ticker`;
  const res = await fetch(url, {
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    headers: { Accept: "application/json", "User-Agent": "MeridianSignal/1.0" }
  });
  if (!res.ok) throw new Error(`Coinbase ticker HTTP ${res.status}`);
  const data = await res.json();
  const price = Number(data.price);
  if (!Number.isFinite(price) || price <= 0) throw new Error("Invalid Coinbase ticker price");
  const vol = data.volume ? Number(data.volume) : null;
  const parsedTime = data.time ? Date.parse(data.time) : Date.now();
  return {
    price,
    timeMs: Number.isFinite(parsedTime) ? parsedTime : Date.now(),
    volume24h: vol !== null && Number.isFinite(vol) ? vol : null
  };
}
async function fetchBinance24hTicker(symbol) {
  const url = `https://data-api.binance.vision/api/v3/ticker/24hr?symbol=${encodeURIComponent(symbol)}`;
  const res = await fetch(url, {
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    headers: { Accept: "application/json" }
  });
  if (!res.ok) throw new Error(`Binance ticker HTTP ${res.status}`);
  const data = await res.json();
  const price = Number(data.lastPrice);
  if (!Number.isFinite(price) || price <= 0) throw new Error("Invalid Binance ticker price");
  const vol = data.volume ? Number(data.volume) : null;
  return {
    price,
    timeMs: typeof data.closeTime === "number" ? data.closeTime : Date.now(),
    volume24h: vol !== null && Number.isFinite(vol) ? vol : null
  };
}
function applyLiveTickToCandles(candles, price) {
  if (candles.length === 0 || !Number.isFinite(price) || price <= 0) return candles;
  const out = [...candles];
  const last = { ...out[out.length - 1] };
  last.close = price;
  if (price > last.high) last.high = price;
  if (price < last.low) last.low = price;
  out[out.length - 1] = last;
  return out;
}
async function fetchKrakenCandles(pair, timeframe) {
  if (!/^[A-Z0-9]{5,12}$/.test(pair)) {
    throw new Error("Invalid Kraken pair token");
  }
  const intervalMap = {
    "15m": 15,
    "1h": 60,
    "4h": 240,
    "1d": 1440,
    "1w": 10080
  };
  const url = `https://api.kraken.com/0/public/OHLC?pair=${encodeURIComponent(pair)}&interval=${intervalMap[timeframe]}`;
  const res = await fetch(url, {
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    headers: { Accept: "application/json" }
  });
  if (!res.ok) {
    throw new Error(`Kraken returned HTTP ${res.status}`);
  }
  const payload = await res.json();
  if (payload.error && payload.error.length > 0) {
    throw new Error(payload.error.join("; "));
  }
  const result = payload.result;
  if (!result) throw new Error("Kraken returned empty payload");
  const key = Object.keys(result).find((k) => k !== "last");
  if (!key || !Array.isArray(result[key])) {
    throw new Error("Kraken pair data missing");
  }
  const rows = result[key];
  const parsed = [];
  for (const row of rows) {
    if (!Array.isArray(row) || row.length < 7) continue;
    parsed.push({
      time: Number(row[0]) * 1e3,
      open: Number(row[1]),
      high: Number(row[2]),
      low: Number(row[3]),
      close: Number(row[4]),
      volume: Number(row[6])
    });
  }
  return sanitizeCandles(parsed).slice(-280);
}
async function fetchYahooCandles(symbol, timeframe) {
  if (!/^[A-Z0-9.\-=^]{1,15}$/.test(symbol)) {
    throw new Error("Invalid Yahoo symbol token");
  }
  const configMap = {
    "15m": { interval: "15m", range: "1mo", aggregate: 1 },
    "1h": { interval: "1h", range: "3mo", aggregate: 1 },
    "4h": { interval: "1h", range: "6mo", aggregate: 4 },
    "1d": { interval: "1d", range: "2y", aggregate: 1 },
    "1w": { interval: "1wk", range: "5y", aggregate: 1 }
  };
  const cfg = configMap[timeframe];
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
    symbol
  )}?interval=${encodeURIComponent(cfg.interval)}&range=${encodeURIComponent(cfg.range)}&includePrePost=false`;
  const res = await fetch(url, {
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    headers: {
      Accept: "application/json",
      "User-Agent": "Mozilla/5.0 (compatible; MeridianSignal/1.0)"
    }
  });
  if (!res.ok) {
    throw new Error(`Yahoo Finance returned HTTP ${res.status}`);
  }
  const payload = await res.json();
  if (payload.chart?.error) {
    throw new Error(payload.chart.error.description ?? "Yahoo Finance error");
  }
  const result = payload.chart?.result?.[0];
  const timestamps = result?.timestamp;
  const quote = result?.indicators?.quote?.[0];
  const meta = result?.meta;
  if (!timestamps || !quote || !quote.close || timestamps.length < 20) {
    throw new Error(`No sufficient market history returned for ${symbol}`);
  }
  const parsed = [];
  for (let i = 0; i < timestamps.length; i++) {
    const o = quote.open?.[i];
    const h = quote.high?.[i];
    const l = quote.low?.[i];
    const c = quote.close?.[i];
    const v = quote.volume?.[i];
    if (typeof o !== "number" || typeof h !== "number" || typeof l !== "number" || typeof c !== "number" || c <= 0) {
      continue;
    }
    parsed.push({
      time: timestamps[i] * 1e3,
      open: o,
      high: h,
      low: l,
      close: c,
      volume: typeof v === "number" && Number.isFinite(v) ? v : 0
    });
  }
  const clean = sanitizeCandles(parsed);
  if (clean.length < 20) {
    throw new Error(`Insufficient valid candles for ${symbol}`);
  }
  const aggregated = (cfg.aggregate > 1 ? aggregateCandles(clean, cfg.aggregate) : clean).slice(-280);
  const synced = typeof meta?.regularMarketPrice === "number" && meta.regularMarketPrice > 0 ? applyLiveTickToCandles(aggregated, meta.regularMarketPrice) : aggregated;
  const lastTradeTimeMs = typeof meta?.regularMarketTime === "number" ? meta.regularMarketTime * 1e3 : synced[synced.length - 1].time;
  const volume24h = typeof meta?.regularMarketVolume === "number" && Number.isFinite(meta.regularMarketVolume) ? meta.regularMarketVolume : null;
  return { candles: synced, lastTradeTimeMs, volume24h };
}
function getAlpacaCredentials() {
  const key = process.env.ALPACA_API_KEY?.trim();
  const secret = process.env.ALPACA_API_SECRET?.trim();
  if (!key || !secret) return null;
  const rawFeed = process.env.ALPACA_DATA_FEED?.trim().toLowerCase();
  const feed = rawFeed === "sip" ? "sip" : "iex";
  return { key, secret, feed };
}
function getPolygonKey() {
  const key = process.env.POLYGON_API_KEY?.trim();
  return key || null;
}
function getProviderStatus() {
  const alpaca = getAlpacaCredentials();
  const hasPolygon = Boolean(getPolygonKey());
  const isSip = alpaca?.feed === "sip";
  return {
    activeEquitiesPrimary: isSip ? "alpaca" : hasPolygon ? "polygon" : "yahoo",
    activeCryptoPrimary: "coinbase",
    alpacaFeed: alpaca?.feed ?? "iex",
    providers: [
      {
        id: "coinbase",
        name: "Coinbase Exchange",
        tier: "Keyless Public Feed",
        assetCoverage: "Crypto Spot (True USD)",
        requiresKey: false,
        configured: true,
        note: "Primary crypto feed with true USD spot ticker, 350 candles, and real 24h exchange volume."
      },
      {
        id: "binance",
        name: "Binance Market Data",
        tier: "Keyless Public Feed",
        assetCoverage: "Crypto Spot",
        requiresKey: false,
        configured: true,
        note: "High-liquidity real-time crypto failover with 24h ticker sync."
      },
      {
        id: "kraken",
        name: "Kraken Public Feed",
        tier: "Keyless Public Feed",
        assetCoverage: "Crypto Spot",
        requiresKey: false,
        configured: true,
        note: "Secondary crypto failover."
      },
      {
        id: "yahoo",
        name: "Yahoo Finance",
        tier: "Keyless Public Feed",
        assetCoverage: "Equities, ETFs, Futures & FX",
        requiresKey: false,
        configured: true,
        note: "Primary consolidated-price feed for equities, ETFs, gold, and FX when paid SIP is not enabled."
      },
      {
        id: "alpaca",
        name: "Alpaca Markets",
        tier: "Dedicated API",
        assetCoverage: "US Equities, ETFs & Crypto",
        requiresKey: true,
        configured: Boolean(alpaca),
        note: alpaca ? isSip ? "Active (SIP full consolidated feed). Primary for US equities & ETFs." : "Configured on free IEX feed (~2% US volume). Used as failover so consolidated prices stay primary." : "Optional: set ALPACA_API_KEY & ALPACA_API_SECRET (with ALPACA_DATA_FEED=sip for full consolidated volume)."
      },
      {
        id: "polygon",
        name: "Massive (Polygon.io)",
        tier: "Dedicated API",
        assetCoverage: "US Equities, ETFs & FX",
        requiresKey: true,
        configured: hasPolygon,
        note: hasPolygon ? "Active via api.massive.com (falls back to Yahoo Finance automatically on plan-limited symbols)." : "Optional: set POLYGON_API_KEY in server secrets."
      }
    ]
  };
}
function getAlpacaTimeframeConfig(timeframe) {
  switch (timeframe) {
    case "15m":
      return { tf: "15Min", lookbackDays: 14 };
    case "1h":
      return { tf: "1Hour", lookbackDays: 45 };
    case "4h":
      return { tf: "4Hour", lookbackDays: 140 };
    case "1d":
      return { tf: "1Day", lookbackDays: 420 };
    case "1w":
      return { tf: "1Week", lookbackDays: 1800 };
  }
}
async function fetchAlpacaStockBars(symbol, timeframe, creds) {
  if (!/^[A-Z0-9.\-]{1,10}$/.test(symbol)) {
    throw new Error("Invalid Alpaca equity symbol");
  }
  const { tf, lookbackDays } = getAlpacaTimeframeConfig(timeframe);
  const startIso = new Date(Date.now() - lookbackDays * 864e5).toISOString();
  const url = `https://data.alpaca.markets/v2/stocks/${encodeURIComponent(
    symbol
  )}/bars?timeframe=${encodeURIComponent(tf)}&start=${encodeURIComponent(
    startIso
  )}&limit=280&adjustment=split&feed=${encodeURIComponent(creds.feed)}&sort=desc`;
  const res = await fetch(url, {
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    headers: {
      Accept: "application/json",
      "APCA-API-KEY-ID": creds.key,
      "APCA-API-SECRET-KEY": creds.secret
    }
  });
  if (!res.ok) {
    throw new Error(`Alpaca stocks returned HTTP ${res.status}`);
  }
  const payload = await res.json();
  if (!Array.isArray(payload.bars) || payload.bars.length < 20) {
    throw new Error("Alpaca stocks returned insufficient bars");
  }
  const parsed = payload.bars.map((b) => ({
    time: Date.parse(b.t),
    open: Number(b.o),
    high: Number(b.h),
    low: Number(b.l),
    close: Number(b.c),
    volume: Number(b.v)
  }));
  return sanitizeCandles(parsed).slice(-280);
}
async function fetchAlpacaCryptoBars(coinbasePair, timeframe, creds) {
  if (!/^[A-Z0-9]{2,8}-USD$/.test(coinbasePair)) {
    throw new Error("Invalid Alpaca crypto pair");
  }
  const slashPair = coinbasePair.replace("-", "/");
  const { tf, lookbackDays } = getAlpacaTimeframeConfig(timeframe);
  const startIso = new Date(Date.now() - lookbackDays * 864e5).toISOString();
  const url = `https://data.alpaca.markets/v1beta3/crypto/us/bars?symbols=${encodeURIComponent(
    slashPair
  )}&timeframe=${encodeURIComponent(tf)}&start=${encodeURIComponent(startIso)}&limit=280&sort=desc`;
  const res = await fetch(url, {
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    headers: {
      Accept: "application/json",
      "APCA-API-KEY-ID": creds.key,
      "APCA-API-SECRET-KEY": creds.secret
    }
  });
  if (!res.ok) {
    throw new Error(`Alpaca crypto returned HTTP ${res.status}`);
  }
  const payload = await res.json();
  const rows = payload.bars?.[slashPair];
  if (!Array.isArray(rows) || rows.length < 20) {
    throw new Error("Alpaca crypto returned insufficient bars");
  }
  const parsed = rows.map((b) => ({
    time: Date.parse(b.t),
    open: Number(b.o),
    high: Number(b.h),
    low: Number(b.l),
    close: Number(b.c),
    volume: Number(b.v)
  }));
  return sanitizeCandles(parsed).slice(-280);
}
async function fetchPolygonBars(instrument, timeframe, apiKey) {
  if (instrument.symbol.endsWith("=F")) {
    throw new Error("Futures symbol skipped for Massive/Polygon feed");
  }
  let ticker = instrument.yahooSymbol ?? instrument.symbol;
  if (ticker.endsWith("=X")) {
    const cleanFx = ticker.replace("=X", "");
    ticker = `C:${cleanFx}`;
  } else if (instrument.providerKind === "crypto") {
    ticker = `X:${instrument.symbol.replace("-", "")}`;
  }
  if (!/^[A-Z0-9:.\-]{1,18}$/.test(ticker)) {
    throw new Error("Invalid Massive/Polygon ticker token");
  }
  const tfMap = {
    "15m": { mult: 15, span: "minute", days: 14 },
    "1h": { mult: 1, span: "hour", days: 45 },
    "4h": { mult: 4, span: "hour", days: 140 },
    "1d": { mult: 1, span: "day", days: 420 },
    "1w": { mult: 1, span: "week", days: 1800 }
  };
  const cfg = tfMap[timeframe];
  const toDate = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
  const fromDate = new Date(Date.now() - cfg.days * 864e5).toISOString().slice(0, 10);
  const hosts = ["api.massive.com", "api.polygon.io"];
  let lastErr = null;
  for (const host of hosts) {
    try {
      const url = `https://${host}/v2/aggs/ticker/${encodeURIComponent(ticker)}/range/${cfg.mult}/${cfg.span}/${fromDate}/${toDate}?adjusted=true&sort=desc&limit=280`;
      const res = await fetch(url, {
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        headers: {
          Accept: "application/json",
          Authorization: `Bearer ${apiKey}`
        }
      });
      if (!res.ok) {
        throw new Error(`${host} returned HTTP ${res.status}`);
      }
      const payload = await res.json();
      if (!Array.isArray(payload.results) || payload.results.length < 20) {
        throw new Error(`${host} returned insufficient bars`);
      }
      const parsed = payload.results.map((r) => ({
        time: Number(r.t),
        open: Number(r.o),
        high: Number(r.h),
        low: Number(r.l),
        close: Number(r.c),
        volume: typeof r.v === "number" && Number.isFinite(r.v) ? r.v : 0
      }));
      return sanitizeCandles(parsed).slice(-280);
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr ?? new Error("Massive/Polygon request failed");
}
async function fetchCandlesWithFailover(instrument, timeframe, bypassCache = false) {
  const cacheKey = `${instrument.symbol}:${timeframe}`;
  const now = Date.now();
  if (!bypassCache) {
    const hit = ohlcvCache.get(cacheKey);
    if (hit && hit.expiresAt > now) {
      return hit.data;
    }
  }
  const errors = [];
  const alpaca = getAlpacaCredentials();
  const polygonKey = getPolygonKey();
  const cacheAndReturn = (data) => {
    ohlcvCache.set(cacheKey, { expiresAt: now + CACHE_TTL_OHLCV_MS, data });
    return data;
  };
  if (instrument.providerKind === "crypto") {
    if (instrument.coinbaseProduct) {
      try {
        const [candles, ticker] = await Promise.all([
          fetchCoinbaseCandles(instrument.coinbaseProduct, timeframe),
          fetchCoinbaseTicker(instrument.coinbaseProduct).catch(() => null)
        ]);
        const synced = ticker ? applyLiveTickToCandles(candles, ticker.price) : candles;
        return cacheAndReturn({
          candles: synced,
          source: "coinbase",
          lastTradeTimeMs: ticker?.timeMs ?? Date.now(),
          volume24h: ticker?.volume24h ?? null
        });
      } catch (err) {
        errors.push(`coinbase: ${err.message}`);
      }
    }
    if (instrument.binanceSymbol) {
      try {
        const [candles, ticker] = await Promise.all([
          fetchBinanceKlines(instrument.binanceSymbol, timeframe),
          fetchBinance24hTicker(instrument.binanceSymbol).catch(() => null)
        ]);
        const synced = ticker ? applyLiveTickToCandles(candles, ticker.price) : candles;
        return cacheAndReturn({
          candles: synced,
          source: "binance",
          lastTradeTimeMs: ticker?.timeMs ?? Date.now(),
          volume24h: ticker?.volume24h ?? null
        });
      } catch (err) {
        errors.push(`binance: ${err.message}`);
      }
    }
    if (instrument.krakenPair) {
      try {
        const candles = await fetchKrakenCandles(instrument.krakenPair, timeframe);
        return cacheAndReturn({
          candles,
          source: "kraken",
          lastTradeTimeMs: candles[candles.length - 1].time,
          volume24h: null
        });
      } catch (err) {
        errors.push(`kraken: ${err.message}`);
      }
    }
    if (alpaca && instrument.coinbaseProduct) {
      try {
        const candles = await fetchAlpacaCryptoBars(instrument.coinbaseProduct, timeframe, alpaca);
        return cacheAndReturn({
          candles,
          source: "alpaca",
          lastTradeTimeMs: candles[candles.length - 1].time,
          volume24h: null
        });
      } catch (err) {
        errors.push(`alpaca: ${err.message}`);
      }
    }
    try {
      const y = await fetchYahooCandles(instrument.symbol, timeframe);
      return cacheAndReturn({
        candles: y.candles,
        source: "yahoo",
        lastTradeTimeMs: y.lastTradeTimeMs,
        volume24h: y.volume24h
      });
    } catch (err) {
      errors.push(`yahoo: ${err.message}`);
    }
  } else {
    const isFxOrFuture = instrument.symbol.endsWith("=X") || instrument.symbol.endsWith("=F");
    if (alpaca && alpaca.feed === "sip" && !isFxOrFuture) {
      try {
        const candles = await fetchAlpacaStockBars(
          instrument.yahooSymbol ?? instrument.symbol,
          timeframe,
          alpaca
        );
        return cacheAndReturn({
          candles,
          source: "alpaca",
          lastTradeTimeMs: candles[candles.length - 1].time,
          volume24h: null
        });
      } catch (err) {
        errors.push(`alpaca-sip: ${err.message}`);
      }
    }
    if (polygonKey && !instrument.symbol.endsWith("=F")) {
      try {
        const candles = await fetchPolygonBars(instrument, timeframe, polygonKey);
        return cacheAndReturn({
          candles,
          source: "polygon",
          lastTradeTimeMs: candles[candles.length - 1].time,
          volume24h: null
        });
      } catch (err) {
        errors.push(`polygon: ${err.message}`);
      }
    }
    const yahooSym = instrument.yahooSymbol ?? instrument.symbol;
    try {
      const y = await fetchYahooCandles(yahooSym, timeframe);
      return cacheAndReturn({
        candles: y.candles,
        source: "yahoo",
        lastTradeTimeMs: y.lastTradeTimeMs,
        volume24h: y.volume24h
      });
    } catch (err) {
      errors.push(`yahoo: ${err.message}`);
    }
    if (alpaca && !isFxOrFuture) {
      try {
        const candles = await fetchAlpacaStockBars(
          instrument.yahooSymbol ?? instrument.symbol,
          timeframe,
          alpaca
        );
        return cacheAndReturn({
          candles,
          source: "alpaca",
          lastTradeTimeMs: candles[candles.length - 1].time,
          volume24h: null
        });
      } catch (err) {
        errors.push(`alpaca-iex: ${err.message}`);
      }
    }
  }
  throw new Error(
    `Unable to retrieve live market data for ${instrument.displaySymbol}. (${errors.join(" | ")})`
  );
}
function resolveMarketState(instrument, lastTradeTimeMs) {
  if (instrument.providerKind === "crypto") return "LIVE";
  const ageMs = Date.now() - lastTradeTimeMs;
  return ageMs > 90 * 6e4 ? "CLOSED" : "LIVE";
}
function computeRolling24hStats(candles, timeframe) {
  const latest = candles[candles.length - 1];
  const barsPerDay = {
    "15m": 96,
    "1h": 24,
    "4h": 6,
    "1d": 1,
    "1w": 1
  };
  const lookback = barsPerDay[timeframe];
  const refIdx = Math.max(0, candles.length - 1 - lookback);
  const previousClose = candles[refIdx].close;
  const change = latest.close - previousClose;
  const changePercent = previousClose > 0 ? change / previousClose * 100 : 0;
  let high24h = -Infinity;
  let low24h = Infinity;
  for (let i = refIdx; i < candles.length; i++) {
    if (candles[i].high > high24h) high24h = candles[i].high;
    if (candles[i].low < low24h) low24h = candles[i].low;
  }
  return {
    price: latest.close,
    previousClose,
    change,
    changePercent,
    high24h: Number.isFinite(high24h) ? high24h : latest.high,
    low24h: Number.isFinite(low24h) ? low24h : latest.low,
    volumeLatest: latest.volume
  };
}
async function getMarketData(rawSymbol, timeframe, preset, bypassCache = false) {
  const instrument = resolveInstrument(rawSymbol);
  if (!instrument) {
    throw new Error("Invalid ticker symbol. Use letters, numbers, hyphens, dots, or = (e.g. BTC-USD, NVDA, EURUSD=X).");
  }
  const { candles, source, lastTradeTimeMs, volume24h } = await fetchCandlesWithFailover(
    instrument,
    timeframe,
    bypassCache
  );
  const stats = computeRolling24hStats(candles, timeframe);
  const analysis = analyzeMarket(candles, preset);
  return {
    instrument,
    timeframe,
    source,
    fetchedAt: (/* @__PURE__ */ new Date()).toISOString(),
    lastTradeTime: new Date(lastTradeTimeMs).toISOString(),
    marketState: resolveMarketState(instrument, lastTradeTimeMs),
    candles,
    ...stats,
    volume24h,
    analysis
  };
}
async function getLiveQuote(rawSymbol) {
  const instrument = resolveInstrument(rawSymbol);
  if (!instrument) {
    throw new Error("Invalid ticker symbol.");
  }
  const cacheKey = instrument.symbol;
  const now = Date.now();
  const hit = quoteCache.get(cacheKey);
  if (hit && hit.expiresAt > now) {
    return hit.data;
  }
  if (instrument.providerKind === "crypto") {
    if (instrument.coinbaseProduct) {
      try {
        const t = await fetchCoinbaseTicker(instrument.coinbaseProduct);
        const quote2 = {
          symbol: instrument.symbol,
          source: "coinbase",
          price: t.price,
          lastTradeTime: new Date(t.timeMs).toISOString(),
          marketState: "LIVE",
          volume24h: t.volume24h
        };
        quoteCache.set(cacheKey, { expiresAt: now + CACHE_TTL_QUOTE_MS, data: quote2 });
        return quote2;
      } catch {
      }
    }
    if (instrument.binanceSymbol) {
      try {
        const t = await fetchBinance24hTicker(instrument.binanceSymbol);
        const quote2 = {
          symbol: instrument.symbol,
          source: "binance",
          price: t.price,
          lastTradeTime: new Date(t.timeMs).toISOString(),
          marketState: "LIVE",
          volume24h: t.volume24h
        };
        quoteCache.set(cacheKey, { expiresAt: now + CACHE_TTL_QUOTE_MS, data: quote2 });
        return quote2;
      } catch {
      }
    }
  }
  const y = await fetchYahooCandles(instrument.yahooSymbol ?? instrument.symbol, "1h");
  const price = y.candles[y.candles.length - 1].close;
  const quote = {
    symbol: instrument.symbol,
    source: "yahoo",
    price,
    lastTradeTime: new Date(y.lastTradeTimeMs).toISOString(),
    marketState: resolveMarketState(instrument, y.lastTradeTimeMs),
    volume24h: y.volume24h
  };
  quoteCache.set(cacheKey, { expiresAt: now + CACHE_TTL_QUOTE_MS, data: quote });
  return quote;
}
async function getScannerData(timeframe, preset, bypassCache = false) {
  const cacheKey = `${timeframe}:${preset}`;
  const now = Date.now();
  if (!bypassCache) {
    const hit = scannerCache.get(cacheKey);
    if (hit && hit.expiresAt > now) {
      return hit.data;
    }
  }
  const results = await Promise.allSettled(
    WATCHLIST.map(async (instrument) => {
      const { candles, source } = await fetchCandlesWithFailover(instrument, timeframe, bypassCache);
      const stats = computeRolling24hStats(candles, timeframe);
      const analysis = analyzeMarket(candles, preset);
      const { ema21, ema50 } = analysis.latestIndicators;
      let trendLabel = "Range";
      if (ema21 !== null && ema50 !== null) {
        const diffPct = (ema21 - ema50) / ema50 * 100;
        if (diffPct > 0.25) trendLabel = "Uptrend";
        else if (diffPct < -0.25) trendLabel = "Downtrend";
      }
      const row = {
        instrument,
        timeframe,
        source,
        price: stats.price,
        changePercent: stats.changePercent,
        action: analysis.action,
        tier: analysis.tier,
        score: analysis.score,
        confidence: analysis.confidence,
        rsi14: analysis.latestIndicators.rsi14,
        macdHistogram: analysis.latestIndicators.macdHistogram,
        volumeRatio: analysis.latestIndicators.volumeRatio,
        atrPercent: analysis.latestIndicators.atrPercent,
        entryPrice: analysis.tradePlan?.entryPrice ?? null,
        stopLoss: analysis.tradePlan?.stopLoss ?? null,
        tp1: analysis.tradePlan?.tp1 ?? null,
        tp2: analysis.tradePlan?.tp2 ?? null,
        riskRewardTp2: analysis.tradePlan?.riskRewardTp2 ?? null,
        trendLabel
      };
      return row;
    })
  );
  const rows = [];
  const failedSymbols = [];
  results.forEach((res, idx) => {
    if (res.status === "fulfilled") {
      rows.push(res.value);
    } else {
      failedSymbols.push(WATCHLIST[idx].displaySymbol);
    }
  });
  rows.sort((a, b) => Math.abs(b.score) - Math.abs(a.score));
  const rsiValues = rows.map((r) => r.rsi14).filter((v) => v !== null && Number.isFinite(v));
  const avgRsi = rsiValues.length > 0 ? rsiValues.reduce((a, b) => a + b, 0) / rsiValues.length : null;
  const response = {
    timeframe,
    fetchedAt: (/* @__PURE__ */ new Date()).toISOString(),
    rows,
    failedSymbols,
    breadth: {
      total: rows.length,
      longCount: rows.filter((r) => r.action === "LONG").length,
      shortCount: rows.filter((r) => r.action === "SHORT").length,
      neutralCount: rows.filter((r) => r.action === "NEUTRAL").length,
      avgRsi
    }
  };
  if (rows.length > 0) {
    scannerCache.set(cacheKey, { expiresAt: now + CACHE_TTL_SCANNER_MS, data: response });
  }
  return response;
}

// src/lib/catalysts.ts
var BULLISH_PHRASES = [
  ["all-time high", 45],
  ["record high", 42],
  ["rate cut", 40],
  ["cuts rates", 40],
  ["etf approval", 48],
  ["approved etf", 48],
  ["etf inflows", 38],
  ["beats expectations", 42],
  ["beat estimates", 42],
  ["raises guidance", 40],
  ["short squeeze", 32],
  ["strong demand", 28],
  ["bullish", 26],
  ["upgrade", 28],
  ["upgraded", 28],
  ["breakout", 26],
  ["rally", 26],
  ["rallies", 26],
  ["surge", 30],
  ["surges", 30],
  ["soars", 30],
  ["jumps", 22],
  ["gains", 18],
  ["rebound", 22],
  ["recovery", 22],
  ["adoption", 24],
  ["partnership", 20],
  ["buyback", 24],
  ["accumulate", 22],
  ["accumulation", 22],
  ["cooling inflation", 34],
  ["inflation cools", 34],
  ["dovish", 30]
];
var BEARISH_PHRASES = [
  ["raises rates", -42],
  ["rate hike", -42],
  ["hikes rates", -42],
  ["interest rate hike", -44],
  ["etf outflows", -38],
  ["misses expectations", -42],
  ["missed estimates", -42],
  ["cuts guidance", -40],
  ["lowers guidance", -40],
  ["bankruptcy", -55],
  ["insolvent", -55],
  ["hack", -45],
  ["hacked", -45],
  ["exploit", -40],
  ["lawsuit", -35],
  ["sued", -34],
  ["sec charges", -44],
  ["investigation", -30],
  ["probe", -28],
  ["tariff", -30],
  ["tariffs", -30],
  ["sanctions", -28],
  ["recession", -38],
  ["inflation persists", -34],
  ["hot inflation", -36],
  ["hawkish", -32],
  ["downgrade", -30],
  ["downgraded", -30],
  ["sell-off", -32],
  ["selloff", -32],
  ["liquidation", -34],
  ["liquidations", -34],
  ["plunge", -34],
  ["plunges", -34],
  ["tumbles", -28],
  ["slips", -20],
  ["drops", -22],
  ["falls", -20],
  ["crash", -44],
  ["bearish", -28],
  ["risk-off", -26],
  ["war", -35],
  ["conflict", -24],
  ["outflows", -24],
  ["warning", -22],
  ["layoffs", -22],
  ["ban", -34],
  ["banned", -34]
];
var HIGH_IMPACT_TERMS = [
  "federal reserve",
  "fed ",
  "fomc",
  "cpi",
  "inflation",
  "interest rate",
  "rate hike",
  "rate cut",
  "raises rates",
  "earnings",
  "guidance",
  "sec ",
  "etf",
  "tariff",
  "recession",
  "bankruptcy",
  "hack",
  "war",
  "sanctions",
  "payrolls",
  "jobs report",
  "gdp"
];
var MEDIUM_IMPACT_TERMS = [
  "upgrade",
  "downgrade",
  "analyst",
  "target",
  "treasury",
  "yield",
  "dollar",
  "oil",
  "opec",
  "rally",
  "sell-off",
  "liquidation",
  "outflows",
  "inflows",
  "whale",
  "lawsuit",
  "probe"
];
var NEGATION_TOKENS = ["not ", "no ", "fails to ", "failed to ", "without ", "unlikely to "];
function hasPrecedingNegation(haystack, matchIndex) {
  const windowStart = Math.max(0, matchIndex - 18);
  const prefix = haystack.slice(windowStart, matchIndex);
  return NEGATION_TOKENS.some((tok) => prefix.includes(tok));
}
function classifyCategory(lower) {
  if (lower.includes("fed") || lower.includes("fomc") || lower.includes("cpi") || lower.includes("inflation") || lower.includes("interest rate") || lower.includes("treasury") || lower.includes("yield") || lower.includes("jobs report") || lower.includes("gdp") || lower.includes("payroll")) {
    return "Macro & Fed";
  }
  if (lower.includes("earnings") || lower.includes("revenue") || lower.includes("guidance") || lower.includes("quarter") || lower.includes("q1") || lower.includes("q2") || lower.includes("q3") || lower.includes("q4") || lower.includes("eps")) {
    return "Earnings";
  }
  if (lower.includes("sec") || lower.includes("lawsuit") || lower.includes("regulation") || lower.includes("regulatory") || lower.includes("bill") || lower.includes("ban") || lower.includes("court") || lower.includes("congress")) {
    return "Regulation";
  }
  if (lower.includes("tariff") || lower.includes("war") || lower.includes("sanction") || lower.includes("geopolit") || lower.includes("election") || lower.includes("opec") || lower.includes("china") || lower.includes("iran")) {
    return "Geopolitics";
  }
  if (lower.includes("bitcoin") || lower.includes("ethereum") || lower.includes("crypto") || lower.includes("blockchain") || lower.includes("defi") || lower.includes("solana") || lower.includes("xrp") || lower.includes("stablecoin") || lower.includes("halving")) {
    return "Crypto";
  }
  return "Market Flow";
}
function analyzeHeadlineSentiment(title) {
  const lower = ` ${title.toLowerCase()} `;
  let total = 0;
  for (const [phrase, weight] of BULLISH_PHRASES) {
    const idx = lower.indexOf(phrase);
    if (idx !== -1) {
      total += hasPrecedingNegation(lower, idx) ? -weight * 0.65 : weight;
    }
  }
  for (const [phrase, weight] of BEARISH_PHRASES) {
    const idx = lower.indexOf(phrase);
    if (idx !== -1) {
      total += hasPrecedingNegation(lower, idx) ? -weight * 0.55 : weight;
    }
  }
  const score = Math.max(-100, Math.min(100, Math.round(total)));
  const sentiment = score >= 16 ? "BULLISH" : score <= -16 ? "BEARISH" : "NEUTRAL";
  let impact = "LOW";
  if (HIGH_IMPACT_TERMS.some((term) => lower.includes(term)) || Math.abs(score) >= 42) {
    impact = "HIGH";
  } else if (MEDIUM_IMPACT_TERMS.some((term) => lower.includes(term)) || Math.abs(score) >= 22) {
    impact = "MEDIUM";
  }
  return {
    sentiment,
    score,
    impact,
    category: classifyCategory(lower)
  };
}
function decodeHtmlEntities(raw) {
  return raw.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&apos;/g, "'").replace(/&#x27;/gi, "'").replace(/&#x2019;/gi, "\u2019").replace(/&#x2018;/gi, "\u2018").replace(/&#x2014;/gi, "\u2014").replace(/&#(\d+);/g, (_, num) => {
    const code = Number(num);
    return Number.isFinite(code) && code > 0 && code < 1114112 ? String.fromCodePoint(code) : "";
  }).trim();
}
function stripPublisherSuffix(title, publisher) {
  if (!publisher) return title.trim();
  const suffix = ` - ${publisher}`;
  if (title.endsWith(suffix)) {
    return title.slice(0, -suffix.length).trim();
  }
  return title.trim();
}
function sanitizeExternalUrl(raw) {
  const trimmed = raw.trim();
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
  } catch {
  }
  return "";
}
function computeMacroRegime(drivers, fearGreed) {
  let score = 0;
  let weightSum = 0;
  for (const d of drivers) {
    if (d.signal === "TAILWIND") {
      score += 30;
    } else if (d.signal === "HEADWIND") {
      score -= 30;
    }
    weightSum += 30;
  }
  if (fearGreed) {
    score += (fearGreed.value - 50) / 50 * 35;
    weightSum += 35;
  }
  const normalized = weightSum > 0 ? Math.max(-100, Math.min(100, Math.round(score / weightSum * 100))) : 0;
  if (normalized >= 22) {
    return {
      regime: "Risk-On",
      score: normalized,
      summary: "Cross-asset conditions favor risk appetite (contained volatility, softer yields, or easing dollar pressure)."
    };
  }
  if (normalized <= -22) {
    return {
      regime: "Risk-Off",
      score: normalized,
      summary: "Macro headwinds are elevated (higher yields, firmer dollar, oil pressure, or fearful sentiment). Size positions defensively."
    };
  }
  return {
    regime: "Mixed",
    score: normalized,
    summary: "Macro drivers are sending offsetting signals; rely more heavily on price structure and stop discipline."
  };
}

// server/catalysts.ts
var CATALYSTS_CACHE_TTL_MS = 9e4;
var FETCH_TIMEOUT_MS2 = 7e3;
var catalystsCache = /* @__PURE__ */ new Map();
function getAlpacaCreds() {
  const key = process.env.ALPACA_API_KEY?.trim();
  const secret = process.env.ALPACA_API_SECRET?.trim();
  if (!key || !secret) return null;
  return { key, secret };
}
function buildGoogleNewsQuery(instrument) {
  if (instrument.providerKind === "crypto") {
    const base = instrument.symbol.split("-")[0];
    return `${instrument.name} ${base} crypto price when:7d`;
  }
  if (instrument.symbol === "GC=F") {
    return "gold price XAU Federal Reserve when:7d";
  }
  if (instrument.symbol === "EURUSD=X") {
    return "EUR USD euro dollar forex ECB Fed when:7d";
  }
  return `${instrument.symbol} ${instrument.name.replace(/Corp\.|Inc\.|ETF|SPDR|Invesco/gi, "").trim()} stock when:7d`;
}
function parseGoogleNewsRss(xml, scope, limit) {
  const matches = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)];
  const items = [];
  for (const m of matches) {
    const block = m[1];
    const rawTitle = block.match(/<title>([\s\S]*?)<\/title>/)?.[1] ?? "";
    const rawLink = block.match(/<link>([\s\S]*?)<\/link>/)?.[1] ?? "";
    const rawPubDate = block.match(/<pubDate>([\s\S]*?)<\/pubDate>/)?.[1] ?? "";
    const rawSource = block.match(/<source[^>]*>([\s\S]*?)<\/source>/)?.[1] ?? "";
    const publisher = decodeHtmlEntities(rawSource) || "Market News";
    const title = stripPublisherSuffix(decodeHtmlEntities(rawTitle), publisher);
    const url = sanitizeExternalUrl(decodeHtmlEntities(rawLink));
    if (!title || !url) continue;
    const parsedDate = Date.parse(decodeHtmlEntities(rawPubDate));
    const publishedAt = Number.isFinite(parsedDate) ? new Date(parsedDate).toISOString() : (/* @__PURE__ */ new Date()).toISOString();
    const analysis = analyzeHeadlineSentiment(title);
    items.push({
      id: `gn-${scope}-${items.length}-${Buffer.from(title.slice(0, 24)).toString("base64url")}`,
      title,
      url,
      publisher,
      publishedAt,
      scope,
      sourceFeed: "google-news",
      sentiment: analysis.sentiment,
      sentimentScore: analysis.score,
      impact: analysis.impact,
      category: analysis.category
    });
    if (items.length >= limit) break;
  }
  return items;
}
async function fetchGoogleNews(query, scope, limit) {
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(
    query
  )}&hl=en-US&gl=US&ceid=US:en`;
  const res = await fetch(url, {
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS2),
    headers: {
      Accept: "application/rss+xml, application/xml, text/xml",
      "User-Agent": "MeridianSignal/1.0"
    }
  });
  if (!res.ok) {
    throw new Error(`Google News RSS HTTP ${res.status}`);
  }
  const xml = await res.text();
  return parseGoogleNewsRss(xml, scope, limit);
}
async function fetchAlpacaNews(instrument, limit) {
  const creds = getAlpacaCreds();
  if (!creds) return [];
  if (instrument.symbol.endsWith("=F") || instrument.symbol.endsWith("=X")) return [];
  const alpacaSymbol = instrument.providerKind === "crypto" ? instrument.symbol.replace("-", "") : instrument.symbol;
  if (!/^[A-Z0-9.\-]{1,12}$/.test(alpacaSymbol)) return [];
  const url = `https://data.alpaca.markets/v1beta1/news?symbols=${encodeURIComponent(
    alpacaSymbol
  )}&limit=${limit}&sort=desc`;
  const res = await fetch(url, {
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS2),
    headers: {
      Accept: "application/json",
      "APCA-API-KEY-ID": creds.key,
      "APCA-API-SECRET-KEY": creds.secret
    }
  });
  if (!res.ok) {
    throw new Error(`Alpaca news HTTP ${res.status}`);
  }
  const payload = await res.json();
  if (!Array.isArray(payload.news)) return [];
  const items = [];
  for (const row of payload.news) {
    const title = row.headline ? decodeHtmlEntities(row.headline) : "";
    const urlStr = row.url ? sanitizeExternalUrl(row.url) : "";
    if (!title || !urlStr) continue;
    const publishedAt = row.created_at && Number.isFinite(Date.parse(row.created_at)) ? new Date(Date.parse(row.created_at)).toISOString() : (/* @__PURE__ */ new Date()).toISOString();
    const analysis = analyzeHeadlineSentiment(title);
    items.push({
      id: `alp-${String(row.id ?? items.length)}`,
      title,
      url: urlStr,
      publisher: row.source?.trim() || "Alpaca News",
      publishedAt,
      scope: "ASSET",
      sourceFeed: "alpaca",
      sentiment: analysis.sentiment,
      sentimentScore: analysis.score,
      impact: analysis.impact,
      category: analysis.category
    });
  }
  return items;
}
function dedupeAndSortNews(items, limit) {
  const seen = /* @__PURE__ */ new Set();
  const out = [];
  const sorted = [...items].sort(
    (a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt)
  );
  for (const item of sorted) {
    const key = item.title.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 56);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(item);
    if (out.length >= limit) break;
  }
  return out;
}
async function fetchYahooMacroQuote(symbol) {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
    symbol
  )}?range=5d&interval=1d`;
  const res = await fetch(url, {
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS2),
    headers: { Accept: "application/json", "User-Agent": "Mozilla/5.0" }
  });
  if (!res.ok) return null;
  const data = await res.json();
  const meta = data.chart?.result?.[0]?.meta;
  const price = meta?.regularMarketPrice;
  const prevClose = meta?.chartPreviousClose ?? meta?.previousClose;
  if (typeof price !== "number" || !Number.isFinite(price) || typeof prevClose !== "number" || !Number.isFinite(prevClose) || prevClose <= 0) {
    return null;
  }
  return { price, prevClose };
}
async function fetchMacroDrivers() {
  const specs = [
    { id: "vix", symbol: "^VIX", name: "VIX Volatility", unit: "" },
    { id: "dxy", symbol: "DX-Y.NYB", name: "US Dollar Index", unit: "" },
    { id: "tnx", symbol: "^TNX", name: "US 10Y Yield", unit: "%" },
    { id: "oil", symbol: "CL=F", name: "WTI Crude Oil", unit: "$" }
  ];
  const results = await Promise.allSettled(
    specs.map(async (spec) => {
      const q = await fetchYahooMacroQuote(spec.symbol);
      if (!q) return null;
      const change = q.price - q.prevClose;
      const changePercent = change / q.prevClose * 100;
      let signal = "NEUTRAL";
      let impactNote = "Neutral cross-asset influence.";
      if (spec.id === "vix") {
        if (q.price >= 22 || changePercent >= 8) {
          signal = "HEADWIND";
          impactNote = "Rising volatility signals hedging demand and risk-off stress.";
        } else if (q.price <= 17 && changePercent <= -5) {
          signal = "TAILWIND";
          impactNote = "Calm volatility supports trend continuation across equities and crypto.";
        } else {
          impactNote = "Implied volatility sits in a normal trading range.";
        }
      } else if (spec.id === "dxy") {
        if (changePercent >= 0.4 || q.price >= 106) {
          signal = "HEADWIND";
          impactNote = "Stronger USD typically pressures crypto, gold, EUR/USD, and multinationals.";
        } else if (changePercent <= -0.4) {
          signal = "TAILWIND";
          impactNote = "Softer USD eases global liquidity conditions for risk assets and gold.";
        } else {
          impactNote = "Dollar is steady; limited currency drag on global assets.";
        }
      } else if (spec.id === "tnx") {
        if (q.price >= 4.5 || changePercent >= 1.5) {
          signal = "HEADWIND";
          impactNote = "Elevated yields weigh on growth stocks, tech valuations, and crypto.";
        } else if (changePercent <= -1.5) {
          signal = "TAILWIND";
          impactNote = "Easing Treasury yields provide valuation relief for risk assets.";
        } else {
          impactNote = "Rates remain stable relative to recent sessions.";
        }
      } else if (spec.id === "oil") {
        if (changePercent >= 3) {
          signal = "HEADWIND";
          impactNote = "Sharply higher crude adds inflation pressure and rate-hike risk.";
        } else if (changePercent <= -3) {
          signal = "TAILWIND";
          impactNote = "Lower crude helps ease headline inflation expectations.";
        } else {
          impactNote = "Energy prices are contained with modest inflation spillover.";
        }
      }
      const driver = {
        id: spec.id,
        symbol: spec.symbol,
        name: spec.name,
        value: q.price,
        change,
        changePercent,
        unit: spec.unit,
        signal,
        impactNote
      };
      return driver;
    })
  );
  return results.map((r) => r.status === "fulfilled" ? r.value : null).filter((d) => d !== null);
}
async function fetchFearGreed() {
  const res = await fetch("https://api.alternative.me/fng/?limit=1", {
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS2),
    headers: { Accept: "application/json" }
  });
  if (!res.ok) return null;
  const payload = await res.json();
  const entry = payload.data?.[0];
  if (!entry) return null;
  const value = Number(entry.value);
  if (!Number.isFinite(value)) return null;
  const ts = Number(entry.timestamp);
  return {
    value,
    classification: entry.value_classification || "Neutral",
    updatedAt: Number.isFinite(ts) && ts > 0 ? new Date(ts * 1e3).toISOString() : (/* @__PURE__ */ new Date()).toISOString()
  };
}
async function getMarketCatalysts(rawSymbol, bypassCache = false) {
  const instrument = resolveInstrument(rawSymbol);
  if (!instrument) {
    throw new Error("Invalid ticker symbol.");
  }
  const cacheKey = instrument.symbol;
  const now = Date.now();
  if (!bypassCache) {
    const hit = catalystsCache.get(cacheKey);
    if (hit && hit.expiresAt > now) {
      return hit.data;
    }
  }
  const [alpacaRes, googleAssetRes, googleMacroRes, driversRes, fgRes] = await Promise.allSettled([
    fetchAlpacaNews(instrument, 8),
    fetchGoogleNews(buildGoogleNewsQuery(instrument), "ASSET", 10),
    fetchGoogleNews(
      "Federal Reserve OR inflation OR CPI OR interest rates OR tariffs OR Treasury yields when:7d",
      "MACRO",
      8
    ),
    fetchMacroDrivers(),
    fetchFearGreed()
  ]);
  const combinedAssetRaw = [
    ...alpacaRes.status === "fulfilled" ? alpacaRes.value : [],
    ...googleAssetRes.status === "fulfilled" ? googleAssetRes.value : []
  ];
  const assetNews = dedupeAndSortNews(combinedAssetRaw, 10);
  const macroNews = dedupeAndSortNews(
    googleMacroRes.status === "fulfilled" ? googleMacroRes.value : [],
    8
  );
  const macroDrivers = driversRes.status === "fulfilled" ? driversRes.value : [];
  const fearGreed = fgRes.status === "fulfilled" ? fgRes.value : null;
  const allScored = [...assetNews, ...macroNews];
  const bullishCount = allScored.filter((n) => n.sentiment === "BULLISH").length;
  const bearishCount = allScored.filter((n) => n.sentiment === "BEARISH").length;
  const neutralCount = allScored.filter((n) => n.sentiment === "NEUTRAL").length;
  const highImpactCount = allScored.filter((n) => n.impact === "HIGH").length;
  let weightedSum = 0;
  let weightTotal = 0;
  for (const item of assetNews) {
    const w = item.impact === "HIGH" ? 2 : item.impact === "MEDIUM" ? 1.5 : 1;
    weightedSum += item.sentimentScore * w * 1.4;
    weightTotal += w * 1.4;
  }
  for (const item of macroNews) {
    const w = item.impact === "HIGH" ? 1.5 : 1;
    weightedSum += item.sentimentScore * w;
    weightTotal += w;
  }
  const newsSentimentScore = weightTotal > 0 ? Math.max(-100, Math.min(100, Math.round(weightedSum / weightTotal))) : 0;
  const newsSentimentLabel = newsSentimentScore >= 12 ? "BULLISH" : newsSentimentScore <= -12 ? "BEARISH" : "NEUTRAL";
  const macro = computeMacroRegime(macroDrivers, fearGreed);
  const response = {
    symbol: instrument.symbol,
    displaySymbol: instrument.displaySymbol,
    fetchedAt: (/* @__PURE__ */ new Date()).toISOString(),
    newsSentimentScore,
    newsSentimentLabel,
    bullishCount,
    bearishCount,
    neutralCount,
    highImpactCount,
    macroRegime: macro.regime,
    macroScore: macro.score,
    macroSummary: macro.summary,
    fearGreed,
    macroDrivers,
    assetNews,
    macroNews
  };
  catalystsCache.set(cacheKey, { expiresAt: now + CATALYSTS_CACHE_TTL_MS, data: response });
  return response;
}

// server/broker.ts
import crypto from "crypto";

// src/lib/broker.ts
var ALLOWED_METAAPI_REGIONS = /* @__PURE__ */ new Set([
  "new-york",
  "london",
  "singapore",
  "vint-hill",
  "new-york-b",
  "london-b",
  "singapore-b",
  "vint-hill-b"
]);
var EXNESS_SYMBOL_MAP = {
  "BTC-USD": "BTCUSD",
  "ETH-USD": "ETHUSD",
  "SOL-USD": "SOLUSD",
  "XRP-USD": "XRPUSD",
  "LINK-USD": "LINKUSD",
  "AVAX-USD": "AVAXUSD",
  "ADA-USD": "ADAUSD",
  "DOGE-USD": "DOGEUSD",
  "BNB-USD": "BNBUSD",
  "EURUSD=X": "EURUSD",
  "GBPUSD=X": "GBPUSD",
  "USDJPY=X": "USDJPY",
  "AUDUSD=X": "AUDUSD",
  "USDCAD=X": "USDCAD",
  "USDCHF=X": "USDCHF",
  "GC=F": "XAUUSD",
  "GOLD": "XAUUSD",
  "SI=F": "XAGUSD",
  "CL=F": "USOIL",
  "SPY": "US500",
  "QQQ": "USTEC"
};
var VALID_SYMBOL_REGEX = /^[A-Z0-9._-]{3,16}$/;
var VALID_ACCOUNT_ID_REGEX = /^[a-fA-F0-9-]{8,64}$/;
function mapToExnessSymbol(rawSymbol) {
  const cleaned = rawSymbol.trim().toUpperCase();
  if (!cleaned) return "";
  if (EXNESS_SYMBOL_MAP[cleaned]) {
    return EXNESS_SYMBOL_MAP[cleaned];
  }
  const stripped = cleaned.replace(/=X$/, "").replace(/=F$/, "").replace(/[^A-Z0-9._-]/g, "");
  if (/^[A-Z0-9]+-[A-Z0-9]+$/.test(stripped)) {
    return stripped.replace("-", "");
  }
  return stripped;
}
function isValidBrokerSymbol(symbol) {
  return VALID_SYMBOL_REGEX.test(symbol.trim().toUpperCase());
}
function isValidMetaApiAccountId(accountId) {
  return VALID_ACCOUNT_ID_REGEX.test(accountId.trim());
}
function isAllowedMetaApiRegion(region) {
  return ALLOWED_METAAPI_REGIONS.has(region.trim().toLowerCase());
}
function maskAccountId(accountId) {
  const trimmed = (accountId ?? "").trim();
  if (!trimmed) return null;
  if (trimmed.length <= 8) {
    return `${trimmed.slice(0, 2)}\u2022\u2022\u2022\u2022`;
  }
  return `${trimmed.slice(0, 4)}\u2026${trimmed.slice(-4)}`;
}
function validateOrderRequest(input) {
  if (!input || typeof input !== "object") {
    return { ok: false, error: "Order payload must be a JSON object." };
  }
  const raw = input;
  if (raw.confirmed !== true) {
    return { ok: false, error: "Explicit order confirmation is required before placing a trade." };
  }
  const rawSide = typeof raw.side === "string" ? raw.side.trim().toUpperCase() : "";
  if (rawSide !== "BUY" && rawSide !== "SELL") {
    return { ok: false, error: "Order side must be BUY or SELL." };
  }
  const rawSymbol = typeof raw.symbol === "string" ? raw.symbol.trim().toUpperCase() : "";
  if (!isValidBrokerSymbol(rawSymbol)) {
    return { ok: false, error: "Invalid broker symbol format." };
  }
  const volume = Number(raw.volume);
  if (!Number.isFinite(volume) || volume < 0.01 || volume > 50) {
    return { ok: false, error: "Lot size must be between 0.01 and 50.00." };
  }
  const roundedVolume = Math.round(volume * 100) / 100;
  let stopLoss = null;
  if (raw.stopLoss !== void 0 && raw.stopLoss !== null && raw.stopLoss !== "") {
    const parsed = Number(raw.stopLoss);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      return { ok: false, error: "Stop Loss must be a positive number." };
    }
    stopLoss = parsed;
  }
  let takeProfit = null;
  if (raw.takeProfit !== void 0 && raw.takeProfit !== null && raw.takeProfit !== "") {
    const parsed = Number(raw.takeProfit);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      return { ok: false, error: "Take Profit must be a positive number." };
    }
    takeProfit = parsed;
  }
  if (stopLoss !== null && takeProfit !== null) {
    if (rawSide === "BUY" && stopLoss >= takeProfit) {
      return { ok: false, error: "For a BUY order, Stop Loss must be below Take Profit." };
    }
    if (rawSide === "SELL" && stopLoss <= takeProfit) {
      return { ok: false, error: "For a SELL order, Stop Loss must be above Take Profit." };
    }
  }
  return {
    ok: true,
    normalized: {
      symbol: rawSymbol,
      side: rawSide,
      volume: roundedVolume,
      stopLoss,
      takeProfit,
      confirmed: true
    }
  };
}
function clampLotSize(value) {
  if (!Number.isFinite(value) || value < 0.01) return 0.01;
  if (value > 50) return 50;
  return Math.round(value * 100) / 100;
}
function finiteOr(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}
function nullableFinite(value) {
  if (value === void 0 || value === null || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}
function safeText(value, fallback, maxLen = 80) {
  if (typeof value !== "string") return fallback;
  const trimmed = value.replace(/[\u0000-\u001F\u007F]/g, "").trim();
  return trimmed ? trimmed.slice(0, maxLen) : fallback;
}
function validateBridgeSyncPayload(input, nowIso) {
  if (!input || typeof input !== "object") {
    return { ok: false, error: "Sync payload must be a JSON object." };
  }
  const raw = input;
  const accRaw = raw.account && typeof raw.account === "object" ? raw.account : null;
  if (!accRaw) {
    return { ok: false, error: "Missing account object in sync payload." };
  }
  const balance = Number(accRaw.balance);
  const equity = Number(accRaw.equity);
  if (!Number.isFinite(balance) || !Number.isFinite(equity)) {
    return { ok: false, error: "Account balance and equity must be finite numbers." };
  }
  const positions = [];
  if (Array.isArray(raw.positions)) {
    for (const item of raw.positions.slice(0, 100)) {
      if (!item || typeof item !== "object") continue;
      const p = item;
      const id = safeText(String(p.id ?? ""), "", 40);
      const symbol = safeText(p.symbol, "", 24).toUpperCase();
      if (!id || !symbol) continue;
      const rawType = typeof p.type === "string" ? p.type.toUpperCase() : "";
      const type = rawType.includes("SELL") ? "SELL" : "BUY";
      const openTime = safeText(p.openTime, nowIso, 40);
      positions.push({
        id,
        symbol,
        type,
        volume: Math.max(0, finiteOr(p.volume, 0)),
        openPrice: Math.max(0, finiteOr(p.openPrice, 0)),
        currentPrice: Math.max(0, finiteOr(p.currentPrice, 0)),
        stopLoss: nullableFinite(p.stopLoss),
        takeProfit: nullableFinite(p.takeProfit),
        profit: finiteOr(p.profit, 0),
        openTime
      });
    }
  }
  return {
    ok: true,
    data: {
      account: {
        login: nullableFinite(accRaw.login),
        name: safeText(accRaw.name, "Exness MT5 Account", 80),
        server: safeText(accRaw.server, "Exness-MT5", 64),
        platform: safeText(accRaw.platform, "MT5", 16).toUpperCase(),
        currency: safeText(accRaw.currency, "USD", 12).toUpperCase(),
        balance,
        equity,
        margin: Math.max(0, finiteOr(accRaw.margin, 0)),
        freeMargin: finiteOr(accRaw.freeMargin, equity),
        marginLevel: nullableFinite(accRaw.marginLevel),
        leverage: nullableFinite(accRaw.leverage),
        tradeAllowed: Boolean(accRaw.tradeAllowed ?? true)
      },
      positions
    }
  };
}
function validateBridgeAckPayload(input) {
  if (!input || typeof input !== "object") {
    return { ok: false, error: "Ack payload must be a JSON object." };
  }
  const raw = input;
  const orderId = safeText(raw.orderId, "", 64);
  if (!orderId) {
    return { ok: false, error: "Missing orderId." };
  }
  return {
    ok: true,
    data: {
      orderId,
      ok: Boolean(raw.ok),
      ticket: raw.ticket !== void 0 && raw.ticket !== null ? safeText(String(raw.ticket), "", 32) || null : null,
      retcode: nullableFinite(raw.retcode),
      message: safeText(raw.message, Boolean(raw.ok) ? "Order executed." : "Order rejected.", 200)
    }
  };
}

// server/broker.ts
var MT5_BRIDGE_LABEL = "Exness MT5 (Free EA Bridge)";
var METAAPI_LABEL = "Exness (MT5 via MetaApi)";
var PROVISIONING_BASE = "https://mt-provisioning-api-v1.agiliumtrade.ai";
var FETCH_TIMEOUT_MS3 = 1e4;
var HEARTBEAT_TTL_MS = 45e3;
var ORDER_EXPIRY_MS = 6e4;
var ORDER_WAIT_MS = 6e3;
var bridgeState = {
  account: null,
  positions: [],
  lastHeartbeatAt: null,
  orders: []
};
var cachedRegion = null;
function readBridgeSecret() {
  return (process.env.MT5_BRIDGE_SECRET ?? "").trim();
}
function readMetaApiConfig() {
  return {
    token: (process.env.METAAPI_TOKEN ?? "").trim(),
    accountId: (process.env.METAAPI_ACCOUNT_ID ?? "").trim(),
    regionOverride: (process.env.METAAPI_REGION ?? "").trim().toLowerCase()
  };
}
function verifyBridgeSecret(provided) {
  const expected = readBridgeSecret();
  if (!expected) {
    return { configured: false, valid: false };
  }
  const candidate = (provided ?? "").trim();
  if (!candidate) {
    return { configured: true, valid: false };
  }
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(candidate, "utf8");
  if (a.length !== b.length) {
    return { configured: true, valid: false };
  }
  return { configured: true, valid: crypto.timingSafeEqual(a, b) };
}
function pruneOrders(now) {
  for (const order of bridgeState.orders) {
    if ((order.status === "QUEUED" || order.status === "SENT") && now - order.createdAt > ORDER_EXPIRY_MS) {
      order.status = "EXPIRED";
      order.stringCode = "EXPIRED";
      order.message = "Order expired before your Exness MT5 terminal acknowledged it.";
      order.resolvedAt = now;
    }
  }
  if (bridgeState.orders.length > 25) {
    bridgeState.orders = bridgeState.orders.slice(-25);
  }
}
function toOrderResult(order) {
  return {
    ok: order.status === "EXECUTED" || order.status === "QUEUED" || order.status === "SENT",
    orderId: order.id,
    stringCode: order.stringCode,
    message: order.message,
    symbol: order.symbol,
    side: order.side,
    volume: order.volume,
    status: order.status,
    ticket: order.ticket,
    createdAt: order.createdAtIso
  };
}
function getBridgeOrderStatus(orderId) {
  pruneOrders(Date.now());
  const found = bridgeState.orders.find((o) => o.id === orderId);
  return found ? toOrderResult(found) : null;
}
function handleBridgeSync(rawBody) {
  const now = Date.now();
  const nowIso = new Date(now).toISOString();
  pruneOrders(now);
  const parsed = validateBridgeSyncPayload(rawBody, nowIso);
  if (!parsed.ok) {
    return { status: 400, body: { ok: false, error: parsed.error } };
  }
  bridgeState.account = parsed.data.account;
  bridgeState.positions = parsed.data.positions;
  bridgeState.lastHeartbeatAt = now;
  const ordersToSend = bridgeState.orders.filter((o) => o.status === "QUEUED").map((o) => {
    o.status = "SENT";
    o.sentAt = now;
    o.stringCode = "SENT_TO_MT5";
    o.message = "Sent to your Exness MT5 terminal \u2014 awaiting confirmation\u2026";
    return {
      id: o.id,
      symbol: o.symbol,
      side: o.side,
      volume: o.volume,
      stopLoss: o.stopLoss,
      takeProfit: o.takeProfit
    };
  });
  return {
    status: 200,
    body: {
      ok: true,
      serverTime: nowIso,
      orders: ordersToSend
    }
  };
}
function handleBridgeAck(rawBody) {
  const now = Date.now();
  pruneOrders(now);
  const parsed = validateBridgeAckPayload(rawBody);
  if (!parsed.ok) {
    return { status: 400, body: { ok: false, error: parsed.error } };
  }
  const target = bridgeState.orders.find((o) => o.id === parsed.data.orderId);
  if (!target) {
    return { status: 404, body: { ok: false, error: "Order ID not found." } };
  }
  target.status = parsed.data.ok ? "EXECUTED" : "REJECTED";
  target.ticket = parsed.data.ticket;
  target.stringCode = parsed.data.retcode !== null ? `RETCODE_${parsed.data.retcode}` : parsed.data.ok ? "EXECUTED" : "REJECTED";
  target.message = parsed.data.message;
  target.resolvedAt = now;
  return { status: 200, body: { ok: true } };
}
function getBridgeStatusSnapshot() {
  const now = Date.now();
  const fetchedAt = new Date(now).toISOString();
  pruneOrders(now);
  const lastHb = bridgeState.lastHeartbeatAt;
  const isFresh = lastHb !== null && now - lastHb <= HEARTBEAT_TTL_MS;
  const maskedLogin = bridgeState.account?.login !== null && bridgeState.account?.login !== void 0 ? maskAccountId(String(bridgeState.account.login)) : null;
  const recentOrders = [...bridgeState.orders].slice(-5).reverse().map(toOrderResult);
  const pendingOrdersCount = bridgeState.orders.filter(
    (o) => o.status === "QUEUED" || o.status === "SENT"
  ).length;
  if (isFresh && bridgeState.account) {
    return {
      configured: true,
      connected: true,
      mode: "mt5-bridge",
      broker: MT5_BRIDGE_LABEL,
      region: "Direct MT5",
      accountIdMasked: maskedLogin,
      state: "CONNECTED",
      fetchedAt,
      lastHeartbeatAt: new Date(lastHb).toISOString(),
      pendingOrdersCount,
      account: bridgeState.account,
      positions: bridgeState.positions,
      recentOrders
    };
  }
  if (lastHb !== null) {
    return {
      configured: true,
      connected: false,
      mode: "mt5-bridge",
      broker: MT5_BRIDGE_LABEL,
      region: "Direct MT5",
      accountIdMasked: maskedLogin,
      state: "DISCONNECTED",
      fetchedAt,
      lastHeartbeatAt: new Date(lastHb).toISOString(),
      pendingOrdersCount,
      account: bridgeState.account,
      positions: bridgeState.positions,
      recentOrders,
      error: "Your MT5 terminal stopped syncing (>45s ago). Keep Exness MT5 open with MeridianBridge attached and Algo Trading on."
    };
  }
  return {
    configured: true,
    connected: false,
    mode: "mt5-bridge",
    broker: MT5_BRIDGE_LABEL,
    region: "Direct MT5",
    accountIdMasked: null,
    state: "WAITING_EA",
    fetchedAt,
    lastHeartbeatAt: null,
    pendingOrdersCount: 0,
    account: null,
    positions: [],
    recentOrders: [],
    error: "Bridge secret is set! Now attach MeridianBridge.mq5 to any chart in your Exness MT5 desktop app to start live syncing."
  };
}
function sanitizeUpstreamMessage(status, fallback) {
  if (status === 401 || status === 403) {
    return "MetaApi authentication failed. Verify METAAPI_TOKEN in Settings \u2192 Secrets.";
  }
  if (status === 404) {
    return "MetaApi account not found. Verify METAAPI_ACCOUNT_ID and METAAPI_REGION.";
  }
  if (status === 429) {
    return "MetaApi rate limit reached. Wait a moment and try again.";
  }
  return fallback;
}
async function resolveAccountRegion(token, accountId, regionOverride) {
  if (regionOverride) {
    if (!isAllowedMetaApiRegion(regionOverride)) {
      throw new Error(
        "METAAPI_REGION must be a valid MetaApi region (e.g. new-york, london, singapore, vint-hill)."
      );
    }
    return { region: regionOverride };
  }
  if (cachedRegion && cachedRegion.accountId === accountId && Date.now() < cachedRegion.expiresAt) {
    return { region: cachedRegion.region };
  }
  const url = `${PROVISIONING_BASE}/users/current/accounts/${encodeURIComponent(accountId)}`;
  const res = await fetch(url, {
    method: "GET",
    headers: {
      Accept: "application/json",
      "auth-token": token
    },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS3)
  });
  if (!res.ok) {
    throw new Error(
      sanitizeUpstreamMessage(
        res.status,
        `Could not resolve MetaApi region (HTTP ${res.status}).`
      )
    );
  }
  const data = await res.json();
  const region = typeof data.region === "string" ? data.region.trim().toLowerCase() : "";
  if (!isAllowedMetaApiRegion(region)) {
    throw new Error(
      "MetaApi returned an unsupported region. Set METAAPI_REGION explicitly in Settings \u2192 Secrets."
    );
  }
  cachedRegion = {
    accountId,
    region,
    expiresAt: Date.now() + 10 * 6e4
  };
  const connectionStatus = typeof data.connectionStatus === "string" ? data.connectionStatus : void 0;
  return { region, connectionStatus };
}
function buildClientBase(region) {
  if (!isAllowedMetaApiRegion(region)) {
    throw new Error("Invalid MetaApi region.");
  }
  return `https://mt-client-api-v1.${region}.agiliumtrade.ai`;
}
function parseFinite(value, fallback = 0) {
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
}
function parseNullableFinite(value) {
  if (value === void 0 || value === null || value === "") return null;
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
}
async function getExnessStatus() {
  const fetchedAt = (/* @__PURE__ */ new Date()).toISOString();
  if (readBridgeSecret()) {
    return getBridgeStatusSnapshot();
  }
  const { token, accountId, regionOverride } = readMetaApiConfig();
  if (!token || !accountId) {
    return {
      configured: false,
      connected: false,
      mode: "none",
      broker: MT5_BRIDGE_LABEL,
      region: null,
      accountIdMasked: null,
      state: "UNCONFIGURED",
      fetchedAt,
      account: null,
      positions: []
    };
  }
  if (!isValidMetaApiAccountId(accountId)) {
    return {
      configured: true,
      connected: false,
      mode: "metaapi",
      broker: METAAPI_LABEL,
      region: null,
      accountIdMasked: maskAccountId(accountId),
      state: "ERROR",
      fetchedAt,
      account: null,
      positions: [],
      error: "METAAPI_ACCOUNT_ID format is invalid. Copy the UUID shown inside MetaApi."
    };
  }
  try {
    const { region } = await resolveAccountRegion(token, accountId, regionOverride);
    const clientBase = buildClientBase(region);
    const encodedId = encodeURIComponent(accountId);
    const headers = {
      Accept: "application/json",
      "auth-token": token
    };
    const [infoRes, posRes] = await Promise.all([
      fetch(`${clientBase}/users/current/accounts/${encodedId}/account-information`, {
        method: "GET",
        headers,
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS3)
      }),
      fetch(`${clientBase}/users/current/accounts/${encodedId}/positions`, {
        method: "GET",
        headers,
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS3)
      })
    ]);
    if (!infoRes.ok) {
      return {
        configured: true,
        connected: false,
        mode: "metaapi",
        broker: METAAPI_LABEL,
        region,
        accountIdMasked: maskAccountId(accountId),
        state: "DISCONNECTED",
        fetchedAt,
        account: null,
        positions: [],
        error: sanitizeUpstreamMessage(
          infoRes.status,
          `Exness MT5 account is not reachable yet (HTTP ${infoRes.status}).`
        )
      };
    }
    const rawInfo = await infoRes.json();
    const account = {
      login: parseNullableFinite(rawInfo.login),
      name: typeof rawInfo.name === "string" ? rawInfo.name : "Exness MT5 Account",
      server: typeof rawInfo.server === "string" ? rawInfo.server : "Exness-MT5",
      platform: typeof rawInfo.platform === "string" ? rawInfo.platform.toUpperCase() : "MT5",
      currency: typeof rawInfo.currency === "string" ? rawInfo.currency : "USD",
      balance: parseFinite(rawInfo.balance, 0),
      equity: parseFinite(rawInfo.equity, 0),
      margin: parseFinite(rawInfo.margin, 0),
      freeMargin: parseFinite(rawInfo.freeMargin, 0),
      marginLevel: parseNullableFinite(rawInfo.marginLevel),
      leverage: parseNullableFinite(rawInfo.leverage),
      tradeAllowed: Boolean(rawInfo.tradeAllowed ?? true)
    };
    let positions = [];
    if (posRes.ok) {
      const rawPositions = await posRes.json();
      if (Array.isArray(rawPositions)) {
        positions = rawPositions.slice(0, 50).map((item) => {
          if (!item || typeof item !== "object") return null;
          const p = item;
          const rawType = typeof p.type === "string" ? p.type.toUpperCase() : "";
          const type = rawType.includes("SELL") ? "SELL" : "BUY";
          return {
            id: String(p.id ?? ""),
            symbol: typeof p.symbol === "string" ? p.symbol : "",
            type,
            volume: parseFinite(p.volume, 0),
            openPrice: parseFinite(p.openPrice, 0),
            currentPrice: parseFinite(p.currentPrice, 0),
            stopLoss: parseNullableFinite(p.stopLoss),
            takeProfit: parseNullableFinite(p.takeProfit),
            profit: parseFinite(p.profit, 0),
            openTime: typeof p.time === "string" ? p.time : fetchedAt
          };
        }).filter((p) => p !== null && Boolean(p.id));
      }
    }
    return {
      configured: true,
      connected: true,
      mode: "metaapi",
      broker: METAAPI_LABEL,
      region,
      accountIdMasked: maskAccountId(accountId),
      state: "CONNECTED",
      fetchedAt,
      account,
      positions
    };
  } catch (err) {
    return {
      configured: true,
      connected: false,
      mode: "metaapi",
      broker: METAAPI_LABEL,
      region: regionOverride && isAllowedMetaApiRegion(regionOverride) ? regionOverride : null,
      accountIdMasked: maskAccountId(accountId),
      state: "ERROR",
      fetchedAt,
      account: null,
      positions: [],
      error: err instanceof Error ? err.message : "Unable to reach MetaApi Cloud."
    };
  }
}
async function waitForBridgeOrderAck(orderId, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const order = bridgeState.orders.find((o) => o.id === orderId);
    if (!order) return null;
    if (order.status === "EXECUTED" || order.status === "REJECTED" || order.status === "EXPIRED") {
      return order;
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  return bridgeState.orders.find((o) => o.id === orderId) ?? null;
}
async function placeExnessOrder(rawBody) {
  const validation = validateOrderRequest(rawBody);
  if (!validation.ok || !validation.normalized) {
    return {
      status: 400,
      result: {
        ok: false,
        orderId: null,
        stringCode: "VALIDATION_ERROR",
        message: validation.error || "Invalid order parameters."
      }
    };
  }
  const order = validation.normalized;
  if (readBridgeSecret()) {
    const now = Date.now();
    const isFresh = bridgeState.lastHeartbeatAt !== null && now - bridgeState.lastHeartbeatAt <= HEARTBEAT_TTL_MS;
    if (!isFresh) {
      return {
        status: 503,
        result: {
          ok: false,
          orderId: null,
          stringCode: "BRIDGE_OFFLINE",
          message: "Your Exness MT5 terminal is not currently connected. Open MT5 with MeridianBridge attached and wait for it to show Connected."
        }
      };
    }
    const queued = {
      id: `mt5_${crypto.randomBytes(6).toString("hex")}`,
      symbol: order.symbol,
      side: order.side,
      volume: order.volume,
      stopLoss: order.stopLoss ?? null,
      takeProfit: order.takeProfit ?? null,
      status: "QUEUED",
      ticket: null,
      stringCode: "QUEUED_FOR_MT5",
      message: "Queued for your Exness MT5 terminal (executes on next ~3s sync)\u2026",
      createdAt: now,
      createdAtIso: new Date(now).toISOString(),
      sentAt: null,
      resolvedAt: null
    };
    bridgeState.orders.push(queued);
    pruneOrders(now);
    const settled = await waitForBridgeOrderAck(queued.id, ORDER_WAIT_MS);
    const finalOrder = settled ?? queued;
    if (finalOrder.status === "REJECTED" || finalOrder.status === "EXPIRED") {
      return { status: 422, result: toOrderResult(finalOrder) };
    }
    if (finalOrder.status === "EXECUTED") {
      return { status: 200, result: toOrderResult(finalOrder) };
    }
    return { status: 202, result: toOrderResult(finalOrder) };
  }
  const { token, accountId, regionOverride } = readMetaApiConfig();
  if (!token || !accountId) {
    return {
      status: 503,
      result: {
        ok: false,
        orderId: null,
        stringCode: "UNCONFIGURED",
        message: "Exness MT5 bridge is not set up yet. Add MT5_BRIDGE_SECRET in Settings \u2192 Secrets and attach MeridianBridge.mq5 inside Exness MT5."
      }
    };
  }
  if (!isValidMetaApiAccountId(accountId)) {
    return {
      status: 400,
      result: {
        ok: false,
        orderId: null,
        stringCode: "INVALID_ACCOUNT_ID",
        message: "METAAPI_ACCOUNT_ID format is invalid."
      }
    };
  }
  try {
    const { region } = await resolveAccountRegion(token, accountId, regionOverride);
    const clientBase = buildClientBase(region);
    const payload = {
      actionType: order.side === "BUY" ? "ORDER_TYPE_BUY" : "ORDER_TYPE_SELL",
      symbol: order.symbol,
      volume: order.volume
    };
    if (order.stopLoss !== null && order.stopLoss !== void 0) {
      payload.stopLoss = order.stopLoss;
    }
    if (order.takeProfit !== null && order.takeProfit !== void 0) {
      payload.takeProfit = order.takeProfit;
    }
    const res = await fetch(
      `${clientBase}/users/current/accounts/${encodeURIComponent(accountId)}/trade`,
      {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          "auth-token": token
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(15e3)
      }
    );
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const upstreamMsg = typeof data.message === "string" && data.message.length < 200 ? data.message : sanitizeUpstreamMessage(res.status, `Broker rejected order (HTTP ${res.status}).`);
      return {
        status: 502,
        result: {
          ok: false,
          orderId: null,
          stringCode: typeof data.stringCode === "string" ? data.stringCode : null,
          message: upstreamMsg,
          symbol: order.symbol,
          side: order.side,
          volume: order.volume
        }
      };
    }
    const stringCode = typeof data.stringCode === "string" ? data.stringCode : null;
    const numericCode = parseNullableFinite(data.numericCode);
    const orderId = data.orderId !== void 0 && data.orderId !== null ? String(data.orderId) : null;
    const executed = numericCode === 10009 || stringCode === "TRADE_RETCODE_DONE" || stringCode === "TRADE_RETCODE_PLACED";
    return {
      status: executed ? 200 : 422,
      result: {
        ok: executed,
        orderId,
        stringCode,
        status: executed ? "EXECUTED" : "REJECTED",
        ticket: orderId,
        message: typeof data.message === "string" && data.message.trim() ? data.message : executed ? `Order executed on Exness (${order.side} ${order.volume} ${order.symbol}).` : `Order returned status ${stringCode ?? "UNKNOWN"}.`,
        symbol: order.symbol,
        side: order.side,
        volume: order.volume
      }
    };
  } catch (err) {
    return {
      status: 502,
      result: {
        ok: false,
        orderId: null,
        stringCode: "NETWORK_ERROR",
        message: err instanceof Error ? err.message : "Unable to send order to MetaApi Cloud.",
        symbol: order.symbol,
        side: order.side,
        volume: order.volume
      }
    };
  }
}

// src/lib/mt5EaTemplate.ts
var MERIDIAN_BRIDGE_MQ5 = `//+------------------------------------------------------------------+
//|                                               MeridianBridge.mq5 |
//|                     Free Exness MT5 Bridge for Meridian Signal   |
//|                 Uses native HTTPS WebRequest (no DLLs required)  |
//+------------------------------------------------------------------+
#property copyright "Meridian Signal"
#property version   "1.00"
#property description "Syncs live Exness MT5 account & positions to Meridian Signal and executes confirmed orders."

#include <Trade\\Trade.mqh>

input string InpServerUrl       = "https://YOUR-MERIDIAN-URL";  // Meridian Signal URL (no trailing slash)
input string InpBridgeSecret    = "";                           // Must match MT5_BRIDGE_SECRET in Settings -> Secrets
input string InpSymbolSuffix    = "";                           // Optional Exness suffix (e.g. "m" for Standard/Demo)
input int    InpSyncIntervalSec = 3;                            // Sync interval in seconds (min 2)
input ulong  InpMagicNumber     = 20261219;                     // Magic number for bridge orders
input int    InpSlippagePoints  = 30;                           // Max deviation in points

CTrade g_trade;
string g_baseUrl = "";

//+------------------------------------------------------------------+
//| Escape a string safely for JSON output                           |
//+------------------------------------------------------------------+
string EscapeJson(const string value)
{
   string out = value;
   StringReplace(out, "\\\\", "\\\\\\\\");
   StringReplace(out, "\\"", "\\\\\\"");
   StringReplace(out, "\\r", " ");
   StringReplace(out, "\\n", " ");
   StringReplace(out, "\\t", " ");
   return out;
}

//+------------------------------------------------------------------+
//| Format MQL5 datetime as ISO-8601 UTC string                      |
//+------------------------------------------------------------------+
string FormatIsoUtc(const datetime dt)
{
   string s = TimeToString(dt, TIME_DATE | TIME_SECONDS);
   StringReplace(s, ".", "-");
   StringReplace(s, " ", "T");
   return s + "Z";
}

//+------------------------------------------------------------------+
//| Extract a JSON string value by key from a flat JSON object       |
//+------------------------------------------------------------------+
string JsonGetString(const string json, const string key, const string fallback = "")
{
   string needle = "\\"" + key + "\\"";
   int k = StringFind(json, needle);
   if(k < 0) return fallback;
   int colon = StringFind(json, ":", k + StringLen(needle));
   if(colon < 0) return fallback;
   int i = colon + 1;
   int len = StringLen(json);
   while(i < len && (StringGetCharacter(json, i) == ' ' || StringGetCharacter(json, i) == '\\t' || StringGetCharacter(json, i) == '\\r' || StringGetCharacter(json, i) == '\\n'))
      i++;
   if(i >= len || StringGetCharacter(json, i) != '"') return fallback;
   i++;
   string out = "";
   while(i < len)
   {
      ushort ch = StringGetCharacter(json, i);
      if(ch == '\\\\' && i + 1 < len)
      {
         out += ShortToString(StringGetCharacter(json, i + 1));
         i += 2;
         continue;
      }
      if(ch == '"') break;
      out += ShortToString(ch);
      i++;
   }
   return out;
}

//+------------------------------------------------------------------+
//| Extract a JSON numeric value by key from a flat JSON object      |
//+------------------------------------------------------------------+
double JsonGetDouble(const string json, const string key, const double fallback = 0.0)
{
   string needle = "\\"" + key + "\\"";
   int k = StringFind(json, needle);
   if(k < 0) return fallback;
   int colon = StringFind(json, ":", k + StringLen(needle));
   if(colon < 0) return fallback;
   int i = colon + 1;
   int len = StringLen(json);
   while(i < len && (StringGetCharacter(json, i) == ' ' || StringGetCharacter(json, i) == '\\t' || StringGetCharacter(json, i) == '\\r' || StringGetCharacter(json, i) == '\\n'))
      i++;
   if(i >= len) return fallback;
   if(StringSubstr(json, i, 4) == "null") return fallback;
   int start = i;
   while(i < len)
   {
      ushort ch = StringGetCharacter(json, i);
      if((ch >= '0' && ch <= '9') || ch == '.' || ch == '-' || ch == '+' || ch == 'e' || ch == 'E')
         i++;
      else
         break;
   }
   if(i == start) return fallback;
   return StringToDouble(StringSubstr(json, start, i - start));
}

//+------------------------------------------------------------------+
//| Resolve Exness MT5 symbol name (handles optional "m" / "c" etc.) |
//+------------------------------------------------------------------+
string ResolveSymbol(const string requested)
{
   if(SymbolSelect(requested, true))
      return requested;
   if(InpSymbolSuffix != "" && SymbolSelect(requested + InpSymbolSuffix, true))
      return requested + InpSymbolSuffix;
   if(SymbolSelect(requested + "m", true))
      return requested + "m";
   if(SymbolSelect(requested + "c", true))
      return requested + "c";
   return "";
}

//+------------------------------------------------------------------+
//| Select compatible filling mode for the resolved symbol           |
//+------------------------------------------------------------------+
void ApplyFillingMode(const string symbol)
{
   long mode = SymbolInfoInteger(symbol, SYMBOL_FILLING_MODE);
   if((mode & SYMBOL_FILLING_FOK) == SYMBOL_FILLING_FOK)
      g_trade.SetTypeFilling(ORDER_FILLING_FOK);
   else if((mode & SYMBOL_FILLING_IOC) == SYMBOL_FILLING_IOC)
      g_trade.SetTypeFilling(ORDER_FILLING_IOC);
   else
      g_trade.SetTypeFilling(ORDER_FILLING_RETURN);
}

//+------------------------------------------------------------------+
//| Normalize volume to broker step & min/max constraints            |
//+------------------------------------------------------------------+
double NormalizeLot(const string symbol, const double requested)
{
   double minVol  = SymbolInfoDouble(symbol, SYMBOL_VOLUME_MIN);
   double maxVol  = SymbolInfoDouble(symbol, SYMBOL_VOLUME_MAX);
   double stepVol = SymbolInfoDouble(symbol, SYMBOL_VOLUME_STEP);
   if(stepVol <= 0.0) stepVol = 0.01;
   double v = MathFloor((requested + 1e-9) / stepVol) * stepVol;
   if(v < minVol) v = minVol;
   if(v > maxVol) v = maxVol;
   int digits = 2;
   if(stepVol >= 1.0) digits = 0;
   else if(stepVol >= 0.1) digits = 1;
   else if(stepVol < 0.01) digits = 3;
   return NormalizeDouble(v, digits);
}

//+------------------------------------------------------------------+
//| Perform HTTPS JSON POST request to Meridian Signal               |
//+------------------------------------------------------------------+
int PostJson(const string path, const string body, string &response)
{
   char postData[];
   char resultData[];
   string resultHeaders = "";
   int copied = StringToCharArray(body, postData, 0, WHOLE_ARRAY, CP_UTF8);
   if(copied > 1)
      ArrayResize(postData, copied - 1);

   string headers = "Content-Type: application/json\\r\\nX-Bridge-Secret: " + InpBridgeSecret + "\\r\\n";
   string url = g_baseUrl + path;

   ResetLastError();
   int status = WebRequest("POST", url, headers, 5000, postData, resultData, resultHeaders);
   if(status == -1)
   {
      int err = GetLastError();
      if(err == 4014)
         Print("[MeridianBridge] Add this URL to MT5 Tools -> Options -> Expert Advisors -> Allow WebRequest: ", g_baseUrl);
      else
         Print("[MeridianBridge] WebRequest failed (error ", err, ") for ", url);
      return -1;
   }
   response = CharArrayToString(resultData, 0, WHOLE_ARRAY, CP_UTF8);
   return status;
}

//+------------------------------------------------------------------+
//| Send order execution acknowledgement back to Meridian Signal     |
//+------------------------------------------------------------------+
void SendAck(const string orderId, const bool ok, const ulong ticket, const uint retcode, const string message)
{
   string payload = "{"
      + "\\"orderId\\":\\"" + EscapeJson(orderId) + "\\","
      + "\\"ok\\":" + (ok ? "true" : "false") + ","
      + "\\"ticket\\":\\"" + (ticket > 0 ? IntegerToString((long)ticket) : "") + "\\","
      + "\\"retcode\\":" + IntegerToString((long)retcode) + ","
      + "\\"message\\":\\"" + EscapeJson(message) + "\\""
      + "}";
   string resp = "";
   PostJson("/api/broker/mt5/ack", payload, resp);
}

//+------------------------------------------------------------------+
//| Execute a single queued order object from the server response    |
//+------------------------------------------------------------------+
void ExecuteOrderObject(const string obj)
{
   string orderId = JsonGetString(obj, "id");
   string reqSym  = JsonGetString(obj, "symbol");
   string side    = JsonGetString(obj, "side");
   double reqVol  = JsonGetDouble(obj, "volume", 0.01);
   double reqSl   = JsonGetDouble(obj, "stopLoss", 0.0);
   double reqTp   = JsonGetDouble(obj, "takeProfit", 0.0);

   if(orderId == "" || reqSym == "" || (side != "BUY" && side != "SELL"))
   {
      if(orderId != "") SendAck(orderId, false, 0, 0, "Invalid order parameters received from server.");
      return;
   }

   string symbol = ResolveSymbol(reqSym);
   if(symbol == "")
   {
      SendAck(orderId, false, 0, 10014, "Symbol not found in Exness MT5 Market Watch: " + reqSym + " (check InpSymbolSuffix, e.g. m).");
      return;
   }

   if(!TerminalInfoInteger(TERMINAL_TRADE_ALLOWED) || !AccountInfoInteger(ACCOUNT_TRADE_EXPERT))
   {
      SendAck(orderId, false, 0, 10027, "Enable Algo Trading in MT5 toolbar and EA Common tab.");
      return;
   }

   ApplyFillingMode(symbol);
   int digits = (int)SymbolInfoInteger(symbol, SYMBOL_DIGITS);
   double volume = NormalizeLot(symbol, reqVol);
   double sl = reqSl > 0.0 ? NormalizeDouble(reqSl, digits) : 0.0;
   double tp = reqTp > 0.0 ? NormalizeDouble(reqTp, digits) : 0.0;

   bool sent = false;
   if(side == "BUY")
      sent = g_trade.Buy(volume, symbol, 0.0, sl, tp, "Meridian Signal");
   else
      sent = g_trade.Sell(volume, symbol, 0.0, sl, tp, "Meridian Signal");

   uint retcode = g_trade.ResultRetcode();
   ulong ticket = g_trade.ResultOrder();
   bool ok = sent && (retcode == TRADE_RETCODE_DONE || retcode == TRADE_RETCODE_PLACED);
   string msg = ok
      ? ("Executed " + side + " " + DoubleToString(volume, 2) + " " + symbol)
      : ("MT5 rejected (" + IntegerToString((long)retcode) + "): " + g_trade.ResultRetcodeDescription());

   Print("[MeridianBridge] ", msg);
   SendAck(orderId, ok, ticket, retcode, msg);
}

//+------------------------------------------------------------------+
//| Parse and process all objects inside the "orders":[...] array    |
//+------------------------------------------------------------------+
void ProcessOrdersFromResponse(const string response)
{
   int keyPos = StringFind(response, "\\"orders\\"");
   if(keyPos < 0) return;
   int arrStart = StringFind(response, "[", keyPos);
   if(arrStart < 0) return;
   int arrEnd = StringFind(response, "]", arrStart);
   if(arrEnd < 0 || arrEnd <= arrStart + 1) return;

   int cursor = arrStart + 1;
   while(cursor < arrEnd)
   {
      int objStart = StringFind(response, "{", cursor);
      if(objStart < 0 || objStart >= arrEnd) break;
      int objEnd = StringFind(response, "}", objStart);
      if(objEnd < 0 || objEnd > arrEnd) break;
      string obj = StringSubstr(response, objStart, objEnd - objStart + 1);
      ExecuteOrderObject(obj);
      cursor = objEnd + 1;
   }
}

//+------------------------------------------------------------------+
//| Build and post account + positions snapshot                      |
//+------------------------------------------------------------------+
void SyncOnce()
{
   long login       = AccountInfoInteger(ACCOUNT_LOGIN);
   long leverage    = AccountInfoInteger(ACCOUNT_LEVERAGE);
   bool tradeOk     = TerminalInfoInteger(TERMINAL_TRADE_ALLOWED) &&
                      AccountInfoInteger(ACCOUNT_TRADE_ALLOWED) &&
                      AccountInfoInteger(ACCOUNT_TRADE_EXPERT);
   string name      = AccountInfoString(ACCOUNT_NAME);
   string server    = AccountInfoString(ACCOUNT_SERVER);
   string currency  = AccountInfoString(ACCOUNT_CURRENCY);
   double balance   = AccountInfoDouble(ACCOUNT_BALANCE);
   double equity    = AccountInfoDouble(ACCOUNT_EQUITY);
   double margin    = AccountInfoDouble(ACCOUNT_MARGIN);
   double freeMarg  = AccountInfoDouble(ACCOUNT_MARGIN_FREE);
   double margLvl   = AccountInfoDouble(ACCOUNT_MARGIN_LEVEL);

   string posJson = "[";
   int total = PositionsTotal();
   bool first = true;
   for(int i = 0; i < total; i++)
   {
      ulong ticket = PositionGetTicket(i);
      if(ticket == 0) continue;
      if(!first) posJson += ",";
      first = false;

      string sym    = PositionGetString(POSITION_SYMBOL);
      long ptype    = PositionGetInteger(POSITION_TYPE);
      double vol    = PositionGetDouble(POSITION_VOLUME);
      double openP  = PositionGetDouble(POSITION_PRICE_OPEN);
      double currP  = PositionGetDouble(POSITION_PRICE_CURRENT);
      double sl     = PositionGetDouble(POSITION_SL);
      double tp     = PositionGetDouble(POSITION_TP);
      double profit = PositionGetDouble(POSITION_PROFIT);
      datetime ot   = (datetime)PositionGetInteger(POSITION_TIME);

      posJson += "{"
         + "\\"id\\":\\"" + IntegerToString((long)ticket) + "\\","
         + "\\"symbol\\":\\"" + EscapeJson(sym) + "\\","
         + "\\"type\\":\\"" + (ptype == POSITION_TYPE_SELL ? "SELL" : "BUY") + "\\","
         + "\\"volume\\":" + DoubleToString(vol, 2) + ","
         + "\\"openPrice\\":" + DoubleToString(openP, 5) + ","
         + "\\"currentPrice\\":" + DoubleToString(currP, 5) + ","
         + "\\"stopLoss\\":" + (sl > 0.0 ? DoubleToString(sl, 5) : "null") + ","
         + "\\"takeProfit\\":" + (tp > 0.0 ? DoubleToString(tp, 5) : "null") + ","
         + "\\"profit\\":" + DoubleToString(profit, 2) + ","
         + "\\"openTime\\":\\"" + FormatIsoUtc(ot) + "\\""
         + "}";
   }
   posJson += "]";

   string body = "{"
      + "\\"account\\":{"
      + "\\"login\\":" + IntegerToString(login) + ","
      + "\\"name\\":\\"" + EscapeJson(name) + "\\","
      + "\\"server\\":\\"" + EscapeJson(server) + "\\","
      + "\\"platform\\":\\"MT5\\","
      + "\\"currency\\":\\"" + EscapeJson(currency) + "\\","
      + "\\"balance\\":" + DoubleToString(balance, 2) + ","
      + "\\"equity\\":" + DoubleToString(equity, 2) + ","
      + "\\"margin\\":" + DoubleToString(margin, 2) + ","
      + "\\"freeMargin\\":" + DoubleToString(freeMarg, 2) + ","
      + "\\"marginLevel\\":" + (margLvl > 0.0 ? DoubleToString(margLvl, 2) : "null") + ","
      + "\\"leverage\\":" + IntegerToString(leverage) + ","
      + "\\"tradeAllowed\\":" + (tradeOk ? "true" : "false")
      + "},"
      + "\\"positions\\":" + posJson
      + "}";

   string response = "";
   int status = PostJson("/api/broker/mt5/sync", body, response);
   if(status == 200)
   {
      Comment("MeridianBridge: Connected to " + g_baseUrl);
      ProcessOrdersFromResponse(response);
   }
   else if(status == 401 || status == 403)
   {
      Comment("MeridianBridge: Invalid InpBridgeSecret (check MT5_BRIDGE_SECRET)");
      Print("[MeridianBridge] Auth rejected (HTTP ", status, "). Verify InpBridgeSecret matches MT5_BRIDGE_SECRET.");
   }
   else if(status > 0)
   {
      Comment("MeridianBridge: HTTP " + IntegerToString(status));
   }
}

//+------------------------------------------------------------------+
//| Expert initialization                                            |
//+------------------------------------------------------------------+
int OnInit()
{
   g_baseUrl = InpServerUrl;
   StringTrimLeft(g_baseUrl);
   StringTrimRight(g_baseUrl);
   while(StringLen(g_baseUrl) > 0 && StringSubstr(g_baseUrl, StringLen(g_baseUrl) - 1, 1) == "/")
      g_baseUrl = StringSubstr(g_baseUrl, 0, StringLen(g_baseUrl) - 1);

   if(StringFind(g_baseUrl, "https://") != 0 && StringFind(g_baseUrl, "http://") != 0)
   {
      Print("[MeridianBridge] ERROR: Set InpServerUrl to your Meridian Signal URL (starting with https://).");
      return(INIT_PARAMETERS_INCORRECT);
   }
   if(StringLen(InpBridgeSecret) < 8)
   {
      Print("[MeridianBridge] ERROR: Set InpBridgeSecret to match MT5_BRIDGE_SECRET in Meridian Signal Secrets.");
      return(INIT_PARAMETERS_INCORRECT);
   }

   g_trade.SetExpertMagicNumber(InpMagicNumber);
   g_trade.SetDeviationInPoints(InpSlippagePoints);

   int interval = MathMax(2, InpSyncIntervalSec);
   EventSetTimer(interval);
   Print("[MeridianBridge] Initialized. Syncing every ", interval, "s to ", g_baseUrl);
   SyncOnce();
   return(INIT_SUCCEEDED);
}

//+------------------------------------------------------------------+
//| Expert deinitialization                                          |
//+------------------------------------------------------------------+
void OnDeinit(const int reason)
{
   EventKillTimer();
   Comment("");
}

//+------------------------------------------------------------------+
//| Timer event                                                      |
//+------------------------------------------------------------------+
void OnTimer()
{
   SyncOnce();
}
//+------------------------------------------------------------------+
`;

// server/autoTrader.ts
import crypto2 from "crypto";

// src/lib/autoTrader.ts
var AUTO_TRADER_TIMEFRAMES = ["15m", "1h", "4h", "1d"];
var AUTO_TRADER_PRESETS = ["balanced", "trend", "mean_reversion"];
var DEFAULT_AUTO_TRADER_SYMBOLS = ["BTC-USD", "ETH-USD", "GC=F", "EURUSD=X"];
var DEFAULT_AUTO_TRADER_CONFIG = {
  enabled: false,
  symbols: [...DEFAULT_AUTO_TRADER_SYMBOLS],
  timeframe: "1h",
  preset: "balanced",
  useOptimalSlTp: true,
  minScore: 35,
  riskPercent: 0.05,
  // 0.05% near-zero account risk per trade
  maxLots: 0.05,
  maxOpenPositions: 2,
  maxDailyLossPercent: 0.5,
  cooldownMinutes: 30
};
function clampNumber(value, min, max, fallback, decimals = 2) {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  const clamped = Math.max(min, Math.min(max, num));
  const factor = Math.pow(10, decimals);
  return Math.round(clamped * factor) / factor;
}
function validateAutoTraderConfig(input, current = DEFAULT_AUTO_TRADER_CONFIG) {
  if (!input || typeof input !== "object") {
    return { ok: false, error: "Auto-Trader payload must be a JSON object." };
  }
  const raw = input;
  const enabled = typeof raw.enabled === "boolean" ? raw.enabled : current.enabled;
  if (enabled && !current.enabled && raw.confirmed !== true) {
    return {
      ok: false,
      error: "Explicit confirmation is required before arming automated trading."
    };
  }
  let symbols = current.symbols;
  if (Array.isArray(raw.symbols)) {
    const cleaned = Array.from(
      new Set(
        raw.symbols.filter((s) => typeof s === "string").map((s) => s.trim().toUpperCase()).filter((s) => isValidBrokerSymbol(s) || /^[A-Z0-9.=_-]{2,16}$/.test(s))
      )
    ).slice(0, 8);
    if (cleaned.length === 0) {
      return { ok: false, error: "Select at least one market symbol for Auto-Trader." };
    }
    symbols = cleaned;
  }
  const timeframe = typeof raw.timeframe === "string" && AUTO_TRADER_TIMEFRAMES.includes(raw.timeframe) ? raw.timeframe : current.timeframe;
  const preset = typeof raw.preset === "string" && AUTO_TRADER_PRESETS.includes(raw.preset) ? raw.preset : current.preset;
  const useOptimalSlTp = typeof raw.useOptimalSlTp === "boolean" ? raw.useOptimalSlTp : current.useOptimalSlTp;
  const riskPercent = clampNumber(raw.riskPercent, 0.01, 0.5, current.riskPercent, 2);
  const maxLots = clampNumber(raw.maxLots, 0.01, 1, current.maxLots, 2);
  const minScore = Math.round(clampNumber(raw.minScore, 25, 80, current.minScore, 0));
  const maxOpenPositions = Math.round(
    clampNumber(raw.maxOpenPositions, 1, 5, current.maxOpenPositions, 0)
  );
  const maxDailyLossPercent = clampNumber(
    raw.maxDailyLossPercent,
    0.1,
    2,
    current.maxDailyLossPercent,
    2
  );
  const cooldownMinutes = Math.round(
    clampNumber(raw.cooldownMinutes, 5, 240, current.cooldownMinutes, 0)
  );
  return {
    ok: true,
    config: {
      enabled,
      symbols,
      timeframe,
      preset,
      useOptimalSlTp,
      minScore,
      riskPercent,
      maxLots,
      maxOpenPositions,
      maxDailyLossPercent,
      cooldownMinutes
    }
  };
}
function estimateContractUnitsPerLot(exnessSymbol, price) {
  const sym = exnessSymbol.trim().toUpperCase();
  if (sym.startsWith("XAU")) return 100;
  if (sym.startsWith("XAG")) return 5e3;
  if (sym.startsWith("USOIL")) return 1e3;
  if (sym.endsWith("JPY") && sym.length <= 7 && price > 10) {
    return 1e5 / price;
  }
  if (/^(EUR|GBP|AUD|NZD|USD|CHF|CAD){2}/.test(sym) && sym.length <= 7) {
    return 1e5;
  }
  return 1;
}
function computeNearZeroLotSize(params) {
  const safeEquity = Math.max(0, params.equity);
  const safeRiskPct = clampNumber(params.riskPercent, 0.01, 0.5, 0.05, 2);
  const safeMaxLots = clampNumber(params.maxLots, 0.01, 1, 0.05, 2);
  const riskDollars = safeEquity * (safeRiskPct / 100);
  const stopDistance = Math.abs(params.entryPrice - params.stopLoss);
  if (safeEquity <= 0 || stopDistance <= 0 || riskDollars <= 0) {
    return {
      volume: 0.01,
      riskDollars: 0,
      estimatedStopRiskDollars: 0,
      estimatedRiskPct: 0
    };
  }
  const unitsPerLot = estimateContractUnitsPerLot(params.exnessSymbol, params.entryPrice);
  const lossPerLot = stopDistance * unitsPerLot;
  const rawLots = lossPerLot > 0 ? riskDollars / lossPerLot : 0.01;
  const floored = Math.floor(rawLots * 100) / 100;
  const volume = Math.min(safeMaxLots, clampLotSize(floored));
  const estimatedStopRiskDollars = volume * lossPerLot;
  const estimatedRiskPct = safeEquity > 0 ? estimatedStopRiskDollars / safeEquity * 100 : 0;
  return {
    volume,
    riskDollars: Math.round(riskDollars * 100) / 100,
    estimatedStopRiskDollars: Math.round(estimatedStopRiskDollars * 100) / 100,
    estimatedRiskPct: Math.round(estimatedRiskPct * 1e3) / 1e3
  };
}
function symbolMatchesPosition(appSymbol, brokerPositionSymbol) {
  const mapped = mapToExnessSymbol(appSymbol).toUpperCase();
  const pos = brokerPositionSymbol.trim().toUpperCase();
  if (!mapped || !pos) return false;
  if (pos === mapped) return true;
  return pos === `${mapped}M` || pos === `${mapped}C` || pos.startsWith(`${mapped}.`);
}
function evaluateAutoTradeCandidate(params) {
  const { symbol, analysis, equity, positions, config, lastOrderAtMs, nowMs } = params;
  const exnessSymbol = mapToExnessSymbol(symbol);
  if (analysis.action === "NEUTRAL") {
    return {
      execute: false,
      exnessSymbol,
      score: analysis.score,
      reason: `Neutral signal (${analysis.score}) \u2014 waiting for directional setup.`
    };
  }
  if (Math.abs(analysis.score) < config.minScore) {
    return {
      execute: false,
      exnessSymbol,
      score: analysis.score,
      reason: `Score ${analysis.score > 0 ? "+" : ""}${analysis.score} below min threshold \xB1${config.minScore}.`
    };
  }
  if (positions.length >= config.maxOpenPositions) {
    return {
      execute: false,
      exnessSymbol,
      score: analysis.score,
      reason: `Max open positions cap reached (${positions.length}/${config.maxOpenPositions}).`
    };
  }
  if (positions.some((p) => symbolMatchesPosition(symbol, p.symbol))) {
    return {
      execute: false,
      exnessSymbol,
      score: analysis.score,
      reason: `Position already open for ${exnessSymbol}.`
    };
  }
  if (lastOrderAtMs !== null && nowMs - lastOrderAtMs < config.cooldownMinutes * 6e4) {
    const minsLeft = Math.ceil((config.cooldownMinutes * 6e4 - (nowMs - lastOrderAtMs)) / 6e4);
    return {
      execute: false,
      exnessSymbol,
      score: analysis.score,
      reason: `Cooldown active (${minsLeft}m remaining).`
    };
  }
  const plan = analysis.tradePlan;
  if (!plan || plan.action === "NEUTRAL") {
    return {
      execute: false,
      exnessSymbol,
      score: analysis.score,
      reason: "No active trade plan levels available."
    };
  }
  const useOpt = config.useOptimalSlTp && analysis.optimalSlTp && analysis.optimalSlTp.projectedAction === analysis.action;
  const entryPrice = plan.entryPrice;
  const stopLoss = useOpt && analysis.optimalSlTp ? analysis.optimalSlTp.stopLoss : plan.stopLoss;
  const takeProfit = useOpt && analysis.optimalSlTp ? analysis.optimalSlTp.takeProfit : plan.tp2;
  const side = analysis.action === "LONG" ? "BUY" : "SELL";
  if (side === "BUY" && !(stopLoss < entryPrice && entryPrice < takeProfit)) {
    return {
      execute: false,
      exnessSymbol,
      score: analysis.score,
      reason: "Invalid LONG SL/TP price geometry."
    };
  }
  if (side === "SELL" && !(takeProfit < entryPrice && entryPrice < stopLoss)) {
    return {
      execute: false,
      exnessSymbol,
      score: analysis.score,
      reason: "Invalid SHORT SL/TP price geometry."
    };
  }
  const sizing = computeNearZeroLotSize({
    equity,
    riskPercent: config.riskPercent,
    entryPrice,
    stopLoss,
    maxLots: config.maxLots,
    exnessSymbol
  });
  return {
    execute: true,
    side,
    exnessSymbol,
    volume: sizing.volume,
    entryPrice,
    stopLoss,
    takeProfit,
    score: analysis.score,
    riskDollars: sizing.estimatedStopRiskDollars,
    estimatedRiskPct: sizing.estimatedRiskPct,
    reason: `${analysis.action} (${analysis.score > 0 ? "+" : ""}${analysis.score}) \xB7 ${useOpt ? "Best Win-Rate" : "Standard"} SL/TP \xB7 ~${sizing.estimatedRiskPct.toFixed(2)}% equity risk`
  };
}

// server/autoTrader.ts
var SCAN_INTERVAL_MS = 3e4;
var MAX_LOGS = 25;
function getUtcDayKey(nowMs) {
  return new Date(nowMs).toISOString().slice(0, 10);
}
var runtime = {
  config: { ...DEFAULT_AUTO_TRADER_CONFIG },
  pausedByDailyLoss: false,
  waitingForBroker: false,
  lastScanAt: null,
  nextScanAt: null,
  dayKey: getUtcDayKey(Date.now()),
  startingDayEquity: null,
  lastKnownEquity: null,
  tradesToday: 0,
  lastOrderAtBySymbol: /* @__PURE__ */ new Map(),
  logs: [],
  timer: null,
  scanning: false
};
function pushLog(entry, nowMs) {
  const full = {
    id: `at_${crypto2.randomBytes(4).toString("hex")}`,
    time: new Date(nowMs).toISOString(),
    ...entry
  };
  runtime.logs.unshift(full);
  if (runtime.logs.length > MAX_LOGS) {
    runtime.logs.length = MAX_LOGS;
  }
}
function refreshDayCounters(nowMs, currentEquity) {
  const today = getUtcDayKey(nowMs);
  if (runtime.dayKey !== today) {
    runtime.dayKey = today;
    runtime.startingDayEquity = currentEquity;
    runtime.tradesToday = 0;
    runtime.pausedByDailyLoss = false;
  } else if (runtime.startingDayEquity === null && currentEquity !== null) {
    runtime.startingDayEquity = currentEquity;
  }
  if (currentEquity !== null) {
    runtime.lastKnownEquity = currentEquity;
  }
}
function computeDailyDrawdownPct() {
  if (runtime.startingDayEquity === null || runtime.lastKnownEquity === null || runtime.startingDayEquity <= 0) {
    return 0;
  }
  const dd = (runtime.startingDayEquity - runtime.lastKnownEquity) / runtime.startingDayEquity * 100;
  return Math.max(0, Math.round(dd * 1e3) / 1e3);
}
function stopLoop() {
  if (runtime.timer) {
    clearInterval(runtime.timer);
    runtime.timer = null;
  }
  runtime.nextScanAt = null;
}
function startLoop() {
  stopLoop();
  runtime.nextScanAt = Date.now() + SCAN_INTERVAL_MS;
  runtime.timer = setInterval(() => {
    void runAutoTraderCycle(false);
  }, SCAN_INTERVAL_MS);
}
async function runAutoTraderCycle(manualTrigger = false) {
  if (runtime.scanning) {
    return getAutoTraderStatus();
  }
  if (!runtime.config.enabled && !manualTrigger) {
    return getAutoTraderStatus();
  }
  runtime.scanning = true;
  const nowMs = Date.now();
  runtime.lastScanAt = nowMs;
  try {
    const broker = await getExnessStatus();
    if (!broker.connected || !broker.account) {
      runtime.waitingForBroker = true;
      if (manualTrigger || runtime.logs[0]?.reason !== "Waiting for Exness MT5 bridge connection.") {
        pushLog(
          {
            symbol: "BROKER",
            exnessSymbol: "MT5",
            action: "SKIP",
            score: 0,
            volume: null,
            entryPrice: null,
            stopLoss: null,
            takeProfit: null,
            reason: "Waiting for Exness MT5 bridge connection."
          },
          nowMs
        );
      }
      return getAutoTraderStatus();
    }
    runtime.waitingForBroker = false;
    refreshDayCounters(nowMs, broker.account.equity);
    const dailyDdPct = computeDailyDrawdownPct();
    if (dailyDdPct >= runtime.config.maxDailyLossPercent) {
      runtime.pausedByDailyLoss = true;
      runtime.config.enabled = false;
      stopLoop();
      pushLog(
        {
          symbol: "ACCOUNT",
          exnessSymbol: "MT5",
          action: "HALTED",
          score: 0,
          volume: null,
          entryPrice: null,
          stopLoss: null,
          takeProfit: null,
          reason: `Daily loss limit hit (${dailyDdPct.toFixed(2)}% >= ${runtime.config.maxDailyLossPercent.toFixed(2)}%). Auto-Trader paused.`
        },
        nowMs
      );
      return getAutoTraderStatus();
    }
    if (!broker.account.tradeAllowed) {
      pushLog(
        {
          symbol: "BROKER",
          exnessSymbol: "MT5",
          action: "SKIP",
          score: 0,
          volume: null,
          entryPrice: null,
          stopLoss: null,
          takeProfit: null,
          reason: "Algo Trading is turned off inside your Exness MT5 terminal."
        },
        nowMs
      );
      return getAutoTraderStatus();
    }
    const workingPositions = [...broker.positions];
    for (const symbol of runtime.config.symbols) {
      try {
        const market = await getMarketData(
          symbol,
          runtime.config.timeframe,
          runtime.config.preset,
          false
        );
        const lastOrderAtMs = runtime.lastOrderAtBySymbol.get(symbol) ?? null;
        const evalResult = evaluateAutoTradeCandidate({
          symbol,
          analysis: market.analysis,
          equity: broker.account.equity,
          positions: workingPositions,
          config: runtime.config,
          lastOrderAtMs,
          nowMs
        });
        if (!evalResult.execute) {
          if (manualTrigger) {
            pushLog(
              {
                symbol,
                exnessSymbol: evalResult.exnessSymbol,
                action: "SKIP",
                score: evalResult.score,
                volume: null,
                entryPrice: market.price,
                stopLoss: null,
                takeProfit: null,
                reason: evalResult.reason
              },
              nowMs
            );
          }
          continue;
        }
        if (!runtime.config.enabled) {
          pushLog(
            {
              symbol,
              exnessSymbol: evalResult.exnessSymbol,
              action: "SKIP",
              score: evalResult.score,
              volume: evalResult.volume,
              entryPrice: evalResult.entryPrice,
              stopLoss: evalResult.stopLoss,
              takeProfit: evalResult.takeProfit,
              reason: `Ready (${evalResult.side} ${evalResult.volume} lots) \u2014 arm Auto-Trader to execute.`
            },
            nowMs
          );
          continue;
        }
        const { result } = await placeExnessOrder({
          symbol: evalResult.exnessSymbol,
          side: evalResult.side,
          volume: evalResult.volume,
          stopLoss: evalResult.stopLoss,
          takeProfit: evalResult.takeProfit,
          confirmed: true
        });
        if (result.ok) {
          runtime.lastOrderAtBySymbol.set(symbol, nowMs);
          runtime.tradesToday += 1;
          workingPositions.push({
            id: result.orderId || `pending_${symbol}`,
            symbol: evalResult.exnessSymbol,
            type: evalResult.side,
            volume: evalResult.volume,
            openPrice: evalResult.entryPrice,
            currentPrice: evalResult.entryPrice,
            stopLoss: evalResult.stopLoss,
            takeProfit: evalResult.takeProfit,
            profit: 0,
            openTime: new Date(nowMs).toISOString()
          });
        }
        pushLog(
          {
            symbol,
            exnessSymbol: evalResult.exnessSymbol,
            action: evalResult.side === "BUY" ? "LONG" : "SHORT",
            score: evalResult.score,
            volume: evalResult.volume,
            entryPrice: evalResult.entryPrice,
            stopLoss: evalResult.stopLoss,
            takeProfit: evalResult.takeProfit,
            reason: result.ok ? evalResult.reason : result.message,
            orderId: result.orderId,
            orderStatus: result.status ?? (result.ok ? "SENT" : "REJECTED")
          },
          nowMs
        );
      } catch (err) {
        pushLog(
          {
            symbol,
            exnessSymbol: mapToExnessSymbol(symbol),
            action: "SKIP",
            score: 0,
            volume: null,
            entryPrice: null,
            stopLoss: null,
            takeProfit: null,
            reason: err instanceof Error ? err.message : "Market fetch failed."
          },
          nowMs
        );
      }
    }
  } finally {
    runtime.scanning = false;
    if (runtime.config.enabled) {
      runtime.nextScanAt = Date.now() + SCAN_INTERVAL_MS;
    }
  }
  return getAutoTraderStatus();
}
function getAutoTraderStatus() {
  const state = runtime.pausedByDailyLoss ? "PAUSED_DAILY_LOSS" : !runtime.config.enabled ? "OFF" : runtime.waitingForBroker ? "WAITING_BROKER" : "SCANNING";
  return {
    config: { ...runtime.config, symbols: [...runtime.config.symbols] },
    state,
    lastScanAt: runtime.lastScanAt ? new Date(runtime.lastScanAt).toISOString() : null,
    nextScanAt: runtime.nextScanAt ? new Date(runtime.nextScanAt).toISOString() : null,
    startingDayEquity: runtime.startingDayEquity,
    dailyDrawdownPct: computeDailyDrawdownPct(),
    tradesToday: runtime.tradesToday,
    logs: [...runtime.logs]
  };
}
async function updateAutoTraderConfig(rawBody) {
  const parsed = validateAutoTraderConfig(rawBody, runtime.config);
  if (!parsed.ok || !parsed.config) {
    return {
      status: 400,
      data: { ok: false, error: parsed.error || "Invalid Auto-Trader configuration." }
    };
  }
  const wasEnabled = runtime.config.enabled;
  runtime.config = parsed.config;
  if (runtime.config.enabled) {
    runtime.pausedByDailyLoss = false;
    startLoop();
    if (!wasEnabled) {
      pushLog(
        {
          symbol: "SYSTEM",
          exnessSymbol: "MT5",
          action: "SKIP",
          score: 0,
          volume: null,
          entryPrice: null,
          stopLoss: null,
          takeProfit: null,
          reason: `Auto-Trader armed (${runtime.config.riskPercent.toFixed(2)}% risk/trade, max ${runtime.config.maxLots} lots).`
        },
        Date.now()
      );
    }
    const status = await runAutoTraderCycle(true);
    return { status: 200, data: status };
  }
  stopLoop();
  if (wasEnabled) {
    pushLog(
      {
        symbol: "SYSTEM",
        exnessSymbol: "MT5",
        action: "SKIP",
        score: 0,
        volume: null,
        entryPrice: null,
        stopLoss: null,
        takeProfit: null,
        reason: "Auto-Trader stopped by user."
      },
      Date.now()
    );
  }
  return { status: 200, data: getAutoTraderStatus() };
}

// server.ts
dotenv.config();
var __filename = fileURLToPath(import.meta.url);
var __dirname = path.dirname(__filename);
var PORT = Number(process.env.PORT) || 3e3;
var isProduction = process.env.NODE_ENV === "production";
async function startServer() {
  const app = express();
  app.disable("x-powered-by");
  app.use(express.json({ limit: "16kb" }));
  app.get("/api/health", (_req, res) => {
    res.json({ ok: true });
  });
  app.get("/api/market/providers", (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.json(getProviderStatus());
  });
  app.get("/api/market/quote", async (req, res) => {
    try {
      const symbol = typeof req.query.symbol === "string" ? req.query.symbol : "BTC-USD";
      const quote = await getLiveQuote(symbol);
      res.setHeader("Cache-Control", "no-store");
      res.json(quote);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to fetch live quote.";
      const status = message.toLowerCase().includes("invalid ticker") ? 400 : 502;
      res.status(status).json({ error: message });
    }
  });
  app.get("/api/market/ohlcv", async (req, res) => {
    try {
      const symbol = typeof req.query.symbol === "string" ? req.query.symbol : "BTC-USD";
      const timeframe = parseTimeframe(req.query.timeframe);
      const preset = parsePreset(req.query.preset);
      const refresh = req.query.refresh === "1";
      const data = await getMarketData(symbol, timeframe, preset, refresh);
      res.setHeader("Cache-Control", "no-store");
      res.json(data);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to fetch market data.";
      const status = message.toLowerCase().includes("invalid ticker") ? 400 : 502;
      res.status(status).json({ error: message });
    }
  });
  app.get("/api/market/scanner", async (req, res) => {
    try {
      const timeframe = parseTimeframe(req.query.timeframe);
      const preset = parsePreset(req.query.preset);
      const refresh = req.query.refresh === "1";
      const data = await getScannerData(timeframe, preset, refresh);
      res.setHeader("Cache-Control", "no-store");
      res.json(data);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to scan markets.";
      res.status(502).json({ error: message });
    }
  });
  app.get("/api/market/catalysts", async (req, res) => {
    try {
      const symbol = typeof req.query.symbol === "string" ? req.query.symbol : "BTC-USD";
      const refresh = req.query.refresh === "1";
      const data = await getMarketCatalysts(symbol, refresh);
      res.setHeader("Cache-Control", "no-store");
      res.json(data);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to fetch market catalysts.";
      const status = message.toLowerCase().includes("invalid ticker") ? 400 : 502;
      res.status(status).json({ error: message });
    }
  });
  app.get("/api/broker/exness/status", async (_req, res) => {
    try {
      const status = await getExnessStatus();
      res.setHeader("Cache-Control", "no-store");
      res.json(status);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to read Exness broker status.";
      res.status(502).json({ error: message });
    }
  });
  const verifySameOrigin = (req, res) => {
    const origin = req.headers.origin;
    if (typeof origin !== "string" || !origin.trim()) return true;
    const forwardedHost = typeof req.headers["x-forwarded-host"] === "string" ? req.headers["x-forwarded-host"].split(",")[0].trim() : "";
    const host = forwardedHost || (typeof req.headers.host === "string" ? req.headers.host : "");
    try {
      const originHost = new URL(origin).host;
      if (host && originHost !== host) {
        res.status(403).json({
          ok: false,
          orderId: null,
          stringCode: "ORIGIN_MISMATCH",
          message: "Cross-origin requests are not permitted."
        });
        return false;
      }
      return true;
    } catch {
      res.status(403).json({
        ok: false,
        orderId: null,
        stringCode: "INVALID_ORIGIN",
        message: "Invalid request origin."
      });
      return false;
    }
  };
  app.post("/api/broker/exness/order", async (req, res) => {
    if (!verifySameOrigin(req, res)) return;
    const { status, result } = await placeExnessOrder(req.body);
    res.setHeader("Cache-Control", "no-store");
    res.status(status).json(result);
  });
  app.get("/api/broker/exness/autotrader", (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.json(getAutoTraderStatus());
  });
  app.post("/api/broker/exness/autotrader", async (req, res) => {
    if (!verifySameOrigin(req, res)) return;
    const { status, data } = await updateAutoTraderConfig(req.body);
    res.setHeader("Cache-Control", "no-store");
    res.status(status).json(data);
  });
  app.post("/api/broker/exness/autotrader/scan", async (req, res) => {
    if (!verifySameOrigin(req, res)) return;
    const data = await runAutoTraderCycle(true);
    res.setHeader("Cache-Control", "no-store");
    res.json(data);
  });
  app.get("/api/broker/exness/order/:id", (req, res) => {
    const order = getBridgeOrderStatus(req.params.id);
    res.setHeader("Cache-Control", "no-store");
    if (!order) {
      res.status(404).json({ ok: false, error: "Order not found." });
      return;
    }
    res.json(order);
  });
  app.get("/api/broker/mt5/ea", (_req, res) => {
    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    res.setHeader("Content-Disposition", 'attachment; filename="MeridianBridge.mq5"');
    res.setHeader("Cache-Control", "no-store");
    res.send(MERIDIAN_BRIDGE_MQ5);
  });
  const extractBridgeSecret = (req) => {
    const header = req.headers["x-bridge-secret"];
    if (typeof header === "string" && header.trim()) return header.trim();
    const auth = req.headers.authorization;
    if (typeof auth === "string" && auth.toLowerCase().startsWith("bearer ")) {
      return auth.slice(7).trim();
    }
    return void 0;
  };
  app.post("/api/broker/mt5/sync", (req, res) => {
    const auth = verifyBridgeSecret(extractBridgeSecret(req));
    res.setHeader("Cache-Control", "no-store");
    if (!auth.configured) {
      res.status(503).json({
        ok: false,
        error: "MT5_BRIDGE_SECRET is not configured yet in Settings \u2192 Secrets."
      });
      return;
    }
    if (!auth.valid) {
      res.status(401).json({ ok: false, error: "Invalid bridge secret." });
      return;
    }
    const { status, body } = handleBridgeSync(req.body);
    res.status(status).json(body);
  });
  app.post("/api/broker/mt5/ack", (req, res) => {
    const auth = verifyBridgeSecret(extractBridgeSecret(req));
    res.setHeader("Cache-Control", "no-store");
    if (!auth.configured) {
      res.status(503).json({
        ok: false,
        error: "MT5_BRIDGE_SECRET is not configured yet in Settings \u2192 Secrets."
      });
      return;
    }
    if (!auth.valid) {
      res.status(401).json({ ok: false, error: "Invalid bridge secret." });
      return;
    }
    const { status, body } = handleBridgeAck(req.body);
    res.status(status).json(body);
  });
  if (!isProduction) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, "../dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Meridian Signal listening on http://localhost:${PORT}`);
  });
}
startServer().catch((err) => {
  console.error("Fatal server startup error:", err);
  process.exit(1);
});

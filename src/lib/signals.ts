import { computeAllIndicators, detectSupportResistance } from './indicators';
import {
  BacktestParams,
  BacktestResult,
  BacktestTrade,
  Candle,
  ConvictionTier,
  EquityPoint,
  HistoricalMarker,
  IndicatorSeries,
  MarketAnalysis,
  OptimalSlTpCandidate,
  OptimalSlTpRecommendation,
  PositionSizeInput,
  PositionSizeResult,
  SignalAction,
  SignalFactor,
  StrategyPreset,
  SupportResistance,
  TradePlan,
} from './types';

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export interface PresetConfig {
  label: string;
  description: string;
  weights: {
    trend: number;
    momentum: number;
    macd: number;
    volatility: number;
    volume: number;
    structure: number;
  };
  entryThreshold: number;
  strongThreshold: number;
  stopAtrMultiplier: number;
}

export const STRATEGY_PRESETS: Record<StrategyPreset, PresetConfig> = {
  balanced: {
    label: 'Balanced',
    description: 'Combines trend direction, momentum oscillators, volatility bands, volume, and key price structure.',
    weights: {
      trend: 0.28,
      momentum: 0.18,
      macd: 0.20,
      volatility: 0.12,
      volume: 0.10,
      structure: 0.12,
    },
    entryThreshold: 22,
    strongThreshold: 50,
    stopAtrMultiplier: 1.5,
  },
  trend: {
    label: 'Trend Following',
    description: 'Prioritizes EMA stack alignment and MACD impulse to ride established directional breakouts.',
    weights: {
      trend: 0.38,
      momentum: 0.12,
      macd: 0.26,
      volatility: 0.06,
      volume: 0.10,
      structure: 0.08,
    },
    entryThreshold: 24,
    strongThreshold: 52,
    stopAtrMultiplier: 1.8,
  },
  mean_reversion: {
    label: 'Mean Reversion',
    description: 'Targets stretched RSI and Bollinger Band extremes reverting toward the mean near pivot levels.',
    weights: {
      trend: 0.10,
      momentum: 0.30,
      macd: 0.12,
      volatility: 0.26,
      volume: 0.06,
      structure: 0.16,
    },
    entryThreshold: 20,
    strongThreshold: 46,
    stopAtrMultiplier: 1.35,
  },
};

function classifyScore(score: number, preset: PresetConfig): {
  action: SignalAction;
  tier: ConvictionTier;
} {
  if (score >= preset.strongThreshold) {
    return { action: 'LONG', tier: 'Strong Long' };
  }
  if (score >= preset.entryThreshold) {
    return { action: 'LONG', tier: 'Moderate Long' };
  }
  if (score <= -preset.strongThreshold) {
    return { action: 'SHORT', tier: 'Strong Short' };
  }
  if (score <= -preset.entryThreshold) {
    return { action: 'SHORT', tier: 'Moderate Short' };
  }
  return { action: 'NEUTRAL', tier: 'Neutral' };
}

function factorBias(score: number): SignalAction {
  if (score >= 15) return 'LONG';
  if (score <= -15) return 'SHORT';
  return 'NEUTRAL';
}

interface BarEvaluation {
  score: number;
  confidence: number;
  action: SignalAction;
  tier: ConvictionTier;
  factors: SignalFactor[];
  levels: SupportResistance;
  bullishCount: number;
  bearishCount: number;
  neutralCount: number;
}

/**
 * Evaluate all 6 technical factors strictly using information available at or before bar `idx`.
 * Zero lookahead bias.
 */
export function evaluateBar(
  candles: Candle[],
  series: IndicatorSeries,
  idx: number,
  presetKey: StrategyPreset = 'balanced',
): BarEvaluation {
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

  const isMeanRev = presetKey === 'mean_reversion';

  // 1. Trend Alignment (EMA stack & slope) — smooth through zero so tiny flat chop stays neutral
  let trendScore = 0;
  const trendParts: string[] = [];
  const normScale = atr && atr > 0 ? (atr / price) * 100 : 0.8;
  const unitSpread = Math.max(normScale * 0.55, 0.2);

  if (ema9 !== null && ema21 !== null) {
    const spreadPct = ((ema9 - ema21) / price) * 100;
    trendScore += clamp((spreadPct / unitSpread) * 28, -35, 35);
    trendParts.push(
      Math.abs(spreadPct) < 0.08
        ? 'EMA9 ≈ EMA21'
        : ema9 > ema21
          ? 'EMA9 > EMA21'
          : 'EMA9 < EMA21',
    );
  }
  if (ema21 !== null && ema50 !== null) {
    const spreadPct = ((ema21 - ema50) / price) * 100;
    trendScore += clamp((spreadPct / (unitSpread * 1.4)) * 34, -40, 40);
    trendParts.push(
      Math.abs(spreadPct) < 0.1
        ? 'EMA21 ≈ EMA50'
        : ema21 > ema50
          ? 'EMA21 > EMA50'
          : 'EMA21 < EMA50',
    );
  }
  if (ema200 !== null) {
    const dist200Pct = ((price - ema200) / ema200) * 100;
    trendScore += clamp((dist200Pct / (unitSpread * 3.0)) * 22, -25, 25);
    trendParts.push(price >= ema200 ? 'Above EMA200' : 'Below EMA200');
  } else if (ema50 !== null) {
    const dist50Pct = ((price - ema50) / ema50) * 100;
    trendScore += clamp((dist50Pct / (unitSpread * 2.0)) * 18, -20, 20);
    trendParts.push(price >= ema50 ? 'Above EMA50' : 'Below EMA50');
  }
  if (ema21 !== null && prevEma21 !== null) {
    const slopePct = ((ema21 - prevEma21) / price) * 100;
    trendScore += clamp((slopePct / (unitSpread * 0.25)) * 8, -8, 8);
  }
  trendScore = clamp(Math.round(trendScore), -100, 100);

  const trendExplanation =
    trendScore >= 25
      ? 'Moving averages are stacked bullishly with upward directional slope.'
      : trendScore <= -25
        ? 'Moving averages are stacked bearishly with downward directional pressure.'
        : 'Moving averages are converging or mixed, signaling a transitional range.';

  // 2. Momentum (RSI 14)
  let momentumScore = 0;
  let momentumExplanation = 'Insufficient bars to compute RSI 14.';
  if (rsi !== null) {
    const rsiSlope = prevRsi !== null ? rsi - prevRsi : 0;
    if (isMeanRev) {
      if (rsi <= 30) {
        momentumScore = clamp(75 + (30 - rsi) * 1.5, 65, 100);
        momentumExplanation = 'Deeply oversold RSI favors a snap-back long entry.';
      } else if (rsi >= 70) {
        momentumScore = clamp(-75 - (rsi - 70) * 1.5, -100, -65);
        momentumExplanation = 'Overbought RSI favors mean-reversion short positioning.';
      } else {
        momentumScore = ((50 - rsi) / 20) * 45 + (rsiSlope > 0 ? 8 : -8);
        momentumExplanation =
          rsi < 45
            ? 'RSI leans toward the lower range, offering modest rebound potential.'
            : rsi > 55
              ? 'RSI leans toward the upper range, risking pullback exhaustion.'
              : 'RSI sits near equilibrium (50) with no extreme stretch.';
      }
    } else {
      if (rsi <= 28) {
        momentumScore = 65 + clamp((28 - rsi) * 2, 0, 25);
        momentumExplanation = 'Oversold RSI (<28) indicates stretched selling and bounce risk.';
      } else if (rsi < 40) {
        momentumScore = rsiSlope > 2 ? 32 : -22;
        momentumExplanation =
          rsiSlope > 2
            ? 'RSI is turning up out of weak territory, hinting at early accumulation.'
            : 'Weak RSI (<40) reflects sustained bearish momentum.';
      } else if (rsi >= 40 && rsi < 50) {
        momentumScore = rsiSlope > 0 ? 10 : -28;
        momentumExplanation = 'RSI is slightly below neutral 50; sellers hold mild control.';
      } else if (rsi >= 50 && rsi <= 66) {
        momentumScore = 38 + (rsi - 50) * 1.2 + (rsiSlope > 0 ? 12 : -6);
        momentumExplanation = 'Constructive bullish RSI zone (50–66) supports trend continuation.';
      } else if (rsi > 66 && rsi < 74) {
        momentumScore = rsiSlope >= 0 ? 25 : -18;
        momentumExplanation = 'Elevated RSI signals strong trend with approaching exhaustion.';
      } else {
        momentumScore = -60 - clamp((rsi - 74) * 2, 0, 30);
        momentumExplanation = 'Overbought RSI (>74) flags high pullback probability for longs.';
      }
    }
    momentumScore = clamp(Math.round(momentumScore), -100, 100);
  }

  // 3. MACD Crossover & Histogram Acceleration
  let macdScore = 0;
  let macdExplanation = 'Insufficient bars to compute MACD (12, 26, 9).';
  if (macdLine !== null && macdSignal !== null && macdHist !== null) {
    const scale = atr && atr > 0 ? atr : price * 0.015;
    const normalizedHist = clamp((macdHist / scale) * 160, -70, 70);
    const prevNorm = prevMacdHist !== null ? clamp((prevMacdHist / scale) * 160, -70, 70) : normalizedHist;
    const accelerating = normalizedHist - prevNorm;

    macdScore = normalizedHist + clamp(accelerating * 1.2, -30, 30);
    if (prevMacdHist !== null && prevMacdHist <= 0 && macdHist > 0) {
      macdScore = Math.max(macdScore, 65);
      macdExplanation = 'Fresh bullish MACD signal-line crossover triggered.';
    } else if (prevMacdHist !== null && prevMacdHist >= 0 && macdHist < 0) {
      macdScore = Math.min(macdScore, -65);
      macdExplanation = 'Fresh bearish MACD signal-line crossover triggered.';
    } else if (macdHist > 0 && accelerating > 0) {
      macdExplanation = 'Positive MACD histogram is expanding, confirming upside impulse.';
    } else if (macdHist > 0 && accelerating <= 0) {
      macdExplanation = 'MACD remains positive, though histogram momentum is fading.';
    } else if (macdHist < 0 && accelerating < 0) {
      macdExplanation = 'Negative MACD histogram is deepening, confirming downside pressure.';
    } else {
      macdExplanation = 'MACD remains negative, though bearish momentum is easing.';
    }
    macdScore = clamp(Math.round(macdScore), -100, 100);
  }

  // 4. Volatility Band Position (Bollinger %B)
  let volBandScore = 0;
  let volBandExplanation = 'Insufficient bars to compute Bollinger Bands (20, 2).';
  if (bbPctB !== null) {
    if (isMeanRev) {
      volBandScore = clamp((0.5 - bbPctB) * 150, -100, 100);
      volBandExplanation =
        bbPctB <= 0.1
          ? 'Price is pressing the lower Bollinger Band, favoring a reversion long.'
          : bbPctB >= 0.9
            ? 'Price is extended above the upper Bollinger Band, favoring a pullback short.'
            : 'Price sits inside the middle of the Bollinger envelope.';
    } else {
      if (bbPctB < 0.12) {
        volBandScore = 55;
        volBandExplanation = 'Price is near the lower Bollinger Band (statistical discount).';
      } else if (bbPctB > 0.92) {
        volBandScore = -45;
        volBandExplanation = 'Price is stretched near the upper Bollinger Band (extended).';
      } else if (bbPctB >= 0.45 && bbPctB <= 0.78) {
        volBandScore = 24;
        volBandExplanation = 'Price holds the constructive upper-half of the Bollinger channel.';
      } else if (bbPctB >= 0.22 && bbPctB < 0.45) {
        volBandScore = -22;
        volBandExplanation = 'Price tracks below the 20-period mean within the lower channel.';
      } else {
        volBandScore = 0;
        volBandExplanation = 'Price sits near the 20-period Bollinger midline.';
      }
    }
    volBandScore = clamp(Math.round(volBandScore), -100, 100);
  }

  // 5. Volume Confirmation (signed in direction of current candle move & short-term impulse)
  let volumeScore = 0;
  let volumeRatio: number | null = null;
  let volumeExplanation = 'Volume data is flat or unavailable for this instrument.';
  if (volSma !== null && volSma > 0 && bar.volume > 0) {
    volumeRatio = bar.volume / volSma;
    const prevClose = idx > 0 ? candles[idx - 1].close : bar.open;
    const dir = bar.close >= prevClose ? 1 : -1;
    const candleBody = Math.abs(bar.close - bar.open);
    const candleRange = Math.max(bar.high - bar.low, 1e-9);
    const conviction = clamp(candleBody / candleRange, 0.25, 1);

    if (volumeRatio >= 1.5) {
      volumeScore = dir * Math.round(clamp(55 + (volumeRatio - 1.5) * 20, 55, 95) * conviction);
      volumeExplanation =
        dir > 0
          ? `Elevated volume (${volumeRatio.toFixed(2)}x avg) confirms buying participation.`
          : `Elevated volume (${volumeRatio.toFixed(2)}x avg) confirms selling distribution.`;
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

  // 6. Structure (Support & Resistance Proximity)
  const levels = detectSupportResistance(candles, idx);
  let structureScore = 0;
  let structureReading = 'Mid-range';
  let structureExplanation = 'Price is rotating between established pivot levels.';

  if (levels.nearestSupport !== null && levels.nearestResistance !== null) {
    const distSupPct = ((price - levels.nearestSupport) / price) * 100;
    const distResPct = ((levels.nearestResistance - price) / price) * 100;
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
        structureExplanation = 'Closer to swing support than resistance, offering constructive asymmetry.';
      } else if (posInRange > 0.55) {
        structureScore = -25;
        structureExplanation = 'Closer to swing resistance than support, capping immediate upside.';
      }
    }
  } else if (levels.nearestSupport !== null) {
    const distSupPct = ((price - levels.nearestSupport) / price) * 100;
    structureReading = `+${distSupPct.toFixed(1)}% vs sup`;
    structureScore = distSupPct < 3 ? 50 : 20;
    structureExplanation = 'Testing above nearest swing support with open overhead structure.';
  } else if (levels.nearestResistance !== null) {
    const distResPct = ((levels.nearestResistance - price) / price) * 100;
    structureReading = `-${distResPct.toFixed(1)}% vs res`;
    structureScore = distResPct < 3 ? -50 : -20;
    structureExplanation = 'Trading beneath overhead pivot resistance with limited downside buffer.';
  }

  const factors: SignalFactor[] = [
    {
      id: 'trend',
      name: 'Trend Alignment',
      weight: cfg.weights.trend,
      score: trendScore,
      contribution: Number((trendScore * cfg.weights.trend).toFixed(1)),
      bias: factorBias(trendScore),
      reading: trendParts.length > 0 ? trendParts.slice(0, 2).join(' · ') : 'Warming up',
      explanation: trendExplanation,
    },
    {
      id: 'momentum',
      name: 'RSI Momentum (14)',
      weight: cfg.weights.momentum,
      score: momentumScore,
      contribution: Number((momentumScore * cfg.weights.momentum).toFixed(1)),
      bias: factorBias(momentumScore),
      reading: rsi !== null ? `RSI ${rsi.toFixed(1)}` : '—',
      explanation: momentumExplanation,
    },
    {
      id: 'macd',
      name: 'MACD Impulse (12/26/9)',
      weight: cfg.weights.macd,
      score: macdScore,
      contribution: Number((macdScore * cfg.weights.macd).toFixed(1)),
      bias: factorBias(macdScore),
      reading:
        macdHist !== null
          ? `Hist ${macdHist >= 0 ? '+' : ''}${macdHist.toPrecision(3)}`
          : '—',
      explanation: macdExplanation,
    },
    {
      id: 'volatility',
      name: 'Bollinger Position',
      weight: cfg.weights.volatility,
      score: volBandScore,
      contribution: Number((volBandScore * cfg.weights.volatility).toFixed(1)),
      bias: factorBias(volBandScore),
      reading: bbPctB !== null ? `%B ${(bbPctB * 100).toFixed(0)}%` : '—',
      explanation: volBandExplanation,
    },
    {
      id: 'volume',
      name: 'Volume Confirmation',
      weight: cfg.weights.volume,
      score: volumeScore,
      contribution: Number((volumeScore * cfg.weights.volume).toFixed(1)),
      bias: factorBias(volumeScore),
      reading: volumeRatio !== null ? `${volumeRatio.toFixed(2)}x avg` : 'N/A',
      explanation: volumeExplanation,
    },
    {
      id: 'structure',
      name: 'Pivot Structure',
      weight: cfg.weights.structure,
      score: structureScore,
      contribution: Number((structureScore * cfg.weights.structure).toFixed(1)),
      bias: factorBias(structureScore),
      reading: structureReading,
      explanation: structureExplanation,
    },
  ];

  // If volume is completely unavailable (e.g. certain FX pairs), re-normalize remaining weights so total stays 100%.
  const activeFactors =
    volumeRatio === null ? factors.filter((f) => f.id !== 'volume') : factors;
  const activeWeightSum = activeFactors.reduce((acc, f) => acc + f.weight, 0) || 1;
  const rawComposite =
    factors.reduce((acc, f) => acc + f.score * (f.id === 'volume' && volumeRatio === null ? 0 : f.weight), 0) /
    activeWeightSum;

  const score = clamp(Math.round(rawComposite), -100, 100);
  const { action, tier } = classifyScore(score, cfg);

  const bullishCount = factors.filter((f) => f.bias === 'LONG').length;
  const bearishCount = factors.filter((f) => f.bias === 'SHORT').length;
  const neutralCount = factors.length - bullishCount - bearishCount;

  const directionAgreement =
    action === 'LONG'
      ? bullishCount / factors.length
      : action === 'SHORT'
        ? bearishCount / factors.length
        : 0.2;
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
    neutralCount,
  };
}

/** Build deterministic Entry Zone, Stop-Loss, and Take-Profit levels using ATR volatility and pivot structure. */
export function buildTradePlan(
  action: SignalAction,
  entryPrice: number,
  atr: number | null,
  levels: SupportResistance,
  stopAtrMultiplier = 1.5,
): TradePlan | null {
  if (!Number.isFinite(entryPrice) || entryPrice <= 0) return null;

  const safeAtr = atr && atr > 0 ? atr : entryPrice * 0.018;
  const bandHalf = safeAtr * 0.22;

  if (action === 'NEUTRAL') {
    // Provide reference breakout levels so the trader knows what would invalidate neutrality
    const stopDistance = safeAtr * stopAtrMultiplier;
    return {
      action: 'NEUTRAL',
      entryPrice,
      entryLow: entryPrice - bandHalf,
      entryHigh: entryPrice + bandHalf,
      stopLoss: levels.nearestSupport ?? entryPrice - stopDistance,
      stopDistance,
      stopPercent: (stopDistance / entryPrice) * 100,
      tp1: levels.nearestResistance ?? entryPrice + stopDistance * 1.5,
      tp2: entryPrice + stopDistance * 2.5,
      tp3: entryPrice + stopDistance * 3.5,
      riskRewardTp1: 1.5,
      riskRewardTp2: 2.5,
      riskRewardTp3: 3.5,
      invalidationRule:
        'No active directional edge. Wait for a confirmed break above nearest resistance (Long) or below nearest support (Short) with volume expansion.',
    };
  }

  if (action === 'LONG') {
    let stopLoss = entryPrice - safeAtr * stopAtrMultiplier;
    // Anchor SL slightly below nearest support if it sits within a sensible risk envelope
    if (levels.nearestSupport !== null && levels.nearestSupport < entryPrice) {
      const candidate = levels.nearestSupport - safeAtr * 0.25;
      const candidateDist = entryPrice - candidate;
      if (candidateDist >= safeAtr * 0.9 && candidateDist <= safeAtr * 2.6) {
        stopLoss = candidate;
      }
    }
    const stopDistance = Math.max(entryPrice - stopLoss, safeAtr * 0.5);
    stopLoss = Math.max(entryPrice - stopDistance, entryPrice * 0.01);

    const tp1 = entryPrice + stopDistance * 1.5;
    const tp2 = entryPrice + stopDistance * 2.5;
    const tp3 = entryPrice + stopDistance * 3.5;

    return {
      action: 'LONG',
      entryPrice,
      entryLow: Math.max(entryPrice - bandHalf, stopLoss + stopDistance * 0.25),
      entryHigh: entryPrice + bandHalf * 0.85,
      stopLoss,
      stopDistance,
      stopPercent: (stopDistance / entryPrice) * 100,
      tp1,
      tp2,
      tp3,
      riskRewardTp1: 1.5,
      riskRewardTp2: 2.5,
      riskRewardTp3: 3.5,
      invalidationRule: `Close below stop-loss invalidates the long thesis and triggers risk exit (${((stopDistance / entryPrice) * 100).toFixed(2)}% downside risk).`,
    };
  }

  // SHORT setup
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
    action: 'SHORT',
    entryPrice,
    entryLow: entryPrice - bandHalf * 0.85,
    entryHigh: Math.min(entryPrice + bandHalf, stopLoss - stopDistance * 0.25),
    stopLoss,
    stopDistance,
    stopPercent: (stopDistance / entryPrice) * 100,
    tp1,
    tp2,
    tp3,
    riskRewardTp1: Number(((entryPrice - tp1) / stopDistance).toFixed(2)),
    riskRewardTp2: Number(((entryPrice - tp2) / stopDistance).toFixed(2)),
    riskRewardTp3: Number(((entryPrice - tp3) / stopDistance).toFixed(2)),
    invalidationRule: `Close above stop-loss invalidates the short thesis and triggers risk exit (${((stopDistance / entryPrice) * 100).toFixed(2)}% upside risk).`,
  };
}

/** Generate clean, non-spammy historical entry markers whenever a signal flips or re-confirms after a cooldown. */
export function buildHistoricalMarkers(
  candles: Candle[],
  series: IndicatorSeries,
  presetKey: StrategyPreset = 'balanced',
): HistoricalMarker[] {
  const markers: HistoricalMarker[] = [];
  const startIdx = Math.min(35, Math.max(0, candles.length - 1));
  let lastAction: SignalAction = 'NEUTRAL';
  let lastMarkerIdx = -100;
  const minCooldown = 6;

  for (let i = startIdx; i < candles.length; i++) {
    const evalBar = evaluateBar(candles, series, i, presetKey);
    if (evalBar.action === 'NEUTRAL') {
      lastAction = 'NEUTRAL';
      continue;
    }

    const isFlip = evalBar.action !== lastAction;
    if (isFlip && i - lastMarkerIdx >= minCooldown) {
      markers.push({
        index: i,
        time: candles[i].time,
        price: evalBar.action === 'LONG' ? candles[i].low : candles[i].high,
        action: evalBar.action,
        score: evalBar.score,
        tier: evalBar.tier,
      });
      lastAction = evalBar.action;
      lastMarkerIdx = i;
    }
  }

  return markers;
}

const SL_ATR_GRID = [1.0, 1.25, 1.5, 2.0, 2.5, 3.0] as const;
const TP_RR_GRID = [1.0, 1.25, 1.5, 2.0, 2.5, 3.0] as const;

/**
 * Zero-lookahead grid optimizer that evaluates historical ATR Stop-Loss and R-multiple Take-Profit
 * brackets on the loaded series and returns the combination with the best historical success rate
 * (preferring positive expectancy among combos >= 1:1 risk-reward).
 */
export function optimizeBestSLTP(
  candles: Candle[],
  series: IndicatorSeries,
  presetKey: StrategyPreset,
  targetAction: SignalAction,
  latestPrice: number,
  latestAtr: number | null,
): OptimalSlTpRecommendation | null {
  if (candles.length < 60 || !Number.isFinite(latestPrice) || latestPrice <= 0) {
    return null;
  }

  const startIdx = Math.min(35, Math.max(0, candles.length - 1));
  // Precompute bar signal actions strictly from information at or before bar i (zero lookahead)
  const actions: SignalAction[] = new Array(candles.length).fill('NEUTRAL');
  for (let i = startIdx; i < candles.length - 1; i++) {
    actions[i] = evaluateBar(candles, series, i, presetKey).action;
  }

  const simulateSideFilter = (sideFilter: 'LONG' | 'SHORT' | 'COMBINED'): OptimalSlTpCandidate[] => {
    const candidates: OptimalSlTpCandidate[] = [];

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
          if (sig === 'NEUTRAL' || (sideFilter !== 'COMBINED' && sig !== sideFilter)) {
            i++;
            continue;
          }

          const entryPrice = candles[i].close;
          const atr = series.atr14[i] ?? entryPrice * 0.018;
          const stopDist = Math.max(atr * slMult, entryPrice * 0.004);
          const stopLoss =
            sig === 'LONG' ? Math.max(entryPrice - stopDist, entryPrice * 0.01) : entryPrice + stopDist;
          const takeProfit =
            sig === 'LONG'
              ? entryPrice + stopDist * rr
              : Math.max(entryPrice - stopDist * rr, entryPrice * 0.01);

          // Walk forward strictly on subsequent candles until SL or TP resolves (max 72 bars)
          const maxExitIdx = Math.min(candles.length - 1, i + 72);
          let resolved = false;
          let outcomeR = 0;
          let exitIdx = maxExitIdx;

          for (let j = i + 1; j <= maxExitIdx; j++) {
            const bar = candles[j];
            if (sig === 'LONG') {
              // Conservative same-bar rule: assume stop hits first if both touched on same candle
              if (bar.low <= stopLoss) {
                outcomeR = -1;
                exitIdx = j;
                resolved = true;
                break;
              }
              if (bar.high >= takeProfit) {
                outcomeR = rr;
                exitIdx = j;
                resolved = true;
                break;
              }
            } else {
              if (bar.high >= stopLoss) {
                outcomeR = -1;
                exitIdx = j;
                resolved = true;
                break;
              }
              if (bar.low <= takeProfit) {
                outcomeR = rr;
                exitIdx = j;
                resolved = true;
                break;
              }
            }
          }

          // Only include resolved exits or sufficiently aged open trades to avoid distorting win rate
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
            const sign = sig === 'LONG' ? 1 : -1;
            const mtmR = ((candles[maxExitIdx].close - entryPrice) * sign) / stopDist;
            if (mtmR > 0) {
              wins++;
              grossWinR += mtmR;
            } else {
              losses++;
              grossLossR += Math.abs(mtmR);
            }
            sumR += mtmR;
          }

          // Non-overlapping entry rule: wait until trade exits before taking the next signal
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
            winRatePct: (wins / totalTrades) * 100,
            expectancyR: sumR / totalTrades,
            profitFactor: grossLossR > 0 ? grossWinR / grossLossR : grossWinR > 0 ? null : 0,
          });
        }
      }
    }

    // Rank: prefer positive expectancy first, then highest win rate %, then expectancy R, then tighter SL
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

  let sampleBasis: 'LONG' | 'SHORT' | 'COMBINED' = 'COMBINED';
  let ranked: OptimalSlTpCandidate[] = [];

  if (targetAction === 'LONG' || targetAction === 'SHORT') {
    const sideCandidates = simulateSideFilter(targetAction);
    const hasEnoughSideSamples = sideCandidates.some((c) => c.totalTrades >= 4);
    if (hasEnoughSideSamples) {
      sampleBasis = targetAction;
      ranked = sideCandidates.filter((c) => c.totalTrades >= 4);
    }
  }

  if (ranked.length === 0) {
    sampleBasis = 'COMBINED';
    ranked = simulateSideFilter('COMBINED');
  }

  if (ranked.length === 0) return null;

  const best = ranked[0];
  const projectedAction: 'LONG' | 'SHORT' = targetAction === 'SHORT' ? 'SHORT' : 'LONG';
  const safeAtr = latestAtr && latestAtr > 0 ? latestAtr : latestPrice * 0.018;
  const stopDistance = Math.max(safeAtr * best.stopAtrMultiplier, latestPrice * 0.004);

  const stopLoss =
    projectedAction === 'LONG'
      ? Math.max(latestPrice - stopDistance, latestPrice * 0.01)
      : latestPrice + stopDistance;
  const takeProfit =
    projectedAction === 'LONG'
      ? latestPrice + stopDistance * best.targetRMultiple
      : Math.max(latestPrice - stopDistance * best.targetRMultiple, latestPrice * 0.01);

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
    stopPercent: (stopDistance / latestPrice) * 100,
    takeProfit,
    takeProfitPercent: (Math.abs(takeProfit - latestPrice) / latestPrice) * 100,
    evaluatedCombos: SL_ATR_GRID.length * TP_RR_GRID.length,
    topCandidates: ranked.slice(0, 3),
  };
}

/** Primary entry point: analyze a full OHLCV series into an actionable Long/Short plan and indicator stack. */
export function analyzeMarket(
  candles: Candle[],
  presetKey: StrategyPreset = 'balanced',
): MarketAnalysis {
  if (candles.length === 0) {
    throw new Error('Cannot analyze an empty candle series.');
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
    cfg.stopAtrMultiplier,
  );

  const optimalSlTp = optimizeBestSLTP(
    candles,
    series,
    presetKey,
    latest.action,
    latestPrice,
    latestAtr,
  );

  const volSma = series.volumeSma20[lastIdx];
  const volRatio = volSma && volSma > 0 && candles[lastIdx].volume > 0 ? candles[lastIdx].volume / volSma : null;

  const markers = buildHistoricalMarkers(candles, series, presetKey);

  let summary: string;
  if (latest.action === 'LONG') {
    summary = `${latest.tier} confluence (${latest.score > 0 ? '+' : ''}${latest.score}/100): ${latest.bullishCount} of ${latest.factors.length} indicators align bullishly. Look to enter long near the highlighted zone with volatility-adjusted stop protection below support.`;
  } else if (latest.action === 'SHORT') {
    summary = `${latest.tier} confluence (${latest.score}/100): ${latest.bearishCount} of ${latest.factors.length} indicators align bearishly. Look to enter short near the highlighted zone with volatility-adjusted stop protection above resistance.`;
  } else {
    summary = `Mixed confluence (${latest.score > 0 ? '+' : ''}${latest.score}/100): ${latest.bullishCount} bullish, ${latest.bearishCount} bearish, ${latest.neutralCount} neutral signals. Stand aside until momentum and trend re-align.`;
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
      atrPercent: latestAtr && latestPrice > 0 ? (latestAtr / latestPrice) * 100 : null,
      volumeRatio: volRatio,
    },
    summary,
    markers,
    series,
  };
}

/** Deterministic position-sizing math based on maximum dollar risk per trade. */
export function calculatePositionSize(input: PositionSizeInput): PositionSizeResult {
  const { accountSize, riskPercent, entryPrice, stopLoss, tp1, tp2, action } = input;
  if (
    !Number.isFinite(accountSize) ||
    accountSize <= 0 ||
    !Number.isFinite(riskPercent) ||
    riskPercent <= 0 ||
    !Number.isFinite(entryPrice) ||
    entryPrice <= 0 ||
    !Number.isFinite(stopLoss) ||
    stopLoss <= 0
  ) {
    return {
      valid: false,
      riskAmount: 0,
      perUnitRisk: 0,
      units: 0,
      positionValue: 0,
      leverageRequired: 0,
      profitAtTp1: 0,
      profitAtTp2: 0,
    };
  }

  const perUnitRisk = Math.abs(entryPrice - stopLoss);
  if (perUnitRisk <= 0) {
    return {
      valid: false,
      riskAmount: 0,
      perUnitRisk: 0,
      units: 0,
      positionValue: 0,
      leverageRequired: 0,
      profitAtTp1: 0,
      profitAtTp2: 0,
    };
  }

  const riskAmount = accountSize * (riskPercent / 100);
  const units = riskAmount / perUnitRisk;
  const positionValue = units * entryPrice;
  const leverageRequired = positionValue / accountSize;

  const sign = action === 'SHORT' ? -1 : 1;
  const profitAtTp1 = Math.max(0, (tp1 - entryPrice) * sign * units);
  const profitAtTp2 = Math.max(0, (tp2 - entryPrice) * sign * units);

  return {
    valid: true,
    riskAmount,
    perUnitRisk,
    units,
    positionValue,
    leverageRequired,
    profitAtTp1,
    profitAtTp2,
  };
}

/**
 * Zero-lookahead historical backtest simulator.
 * Enters on bar close when confluence crosses threshold, exits on subsequent bar high/low SL/TP hit,
 * opposing signal flip, or end of sample.
 */
export function runBacktest(
  candles: Candle[],
  params: BacktestParams,
  precomputedSeries?: IndicatorSeries,
): BacktestResult {
  const series = precomputedSeries ?? computeAllIndicators(candles);
  const startIdx = Math.min(35, Math.max(0, candles.length - 1));
  const feeRate = Math.max(0, params.feeBps) / 10000;

  let equity = params.initialCapital;
  let peakEquity = equity;
  let maxDrawdownPct = 0;

  const buyHoldStartPrice = candles[startIdx]?.close || candles[0]?.close || 1;
  const trades: BacktestTrade[] = [];
  const equityCurve: EquityPoint[] = [];

  interface OpenPos {
    side: 'LONG' | 'SHORT';
    entryIndex: number;
    entryTime: number;
    entryPrice: number;
    stopLoss: number;
    takeProfit: number;
    stopDistance: number;
    units: number;
    entryFee: number;
  }

  let open: OpenPos | null = null;
  let nextTradeId = 1;

  const closePosition = (
    exitIndex: number,
    exitPrice: number,
    reason: BacktestTrade['exitReason'],
  ) => {
    if (!open) return;
    const sign = open.side === 'LONG' ? 1 : -1;
    const grossPnl = (exitPrice - open.entryPrice) * sign * open.units;
    const exitFee = exitPrice * open.units * feeRate;
    const totalFees = open.entryFee + exitFee;
    const netPnl = grossPnl - totalFees;

    const equityBefore = equity;
    equity += netPnl;
    if (equity < 0) equity = 0;

    const rMultiple = open.stopDistance > 0 ? ((exitPrice - open.entryPrice) * sign) / open.stopDistance : 0;

    trades.push({
      id: nextTradeId++,
      side: open.side,
      entryIndex: open.entryIndex,
      exitIndex,
      entryTime: open.entryTime,
      exitTime: candles[exitIndex].time,
      entryPrice: open.entryPrice,
      exitPrice,
      stopLoss: open.stopLoss,
      takeProfit: open.takeProfit,
      units: open.units,
      exitReason: reason,
      grossPnl,
      fees: totalFees,
      netPnl,
      returnPct: equityBefore > 0 ? (netPnl / equityBefore) * 100 : 0,
      rMultiple,
    });

    open = null;
  };

  for (let i = startIdx; i < candles.length; i++) {
    const bar = candles[i];

    // 1. Check SL / TP hit on currently open position using current bar range
    if (open) {
      if (open.side === 'LONG') {
        const hitStop = bar.low <= open.stopLoss;
        const hitTarget = bar.high >= open.takeProfit;
        // Conservative ordering: assume stop hits first if both occur within the same candle
        if (hitStop) {
          closePosition(i, open.stopLoss, 'Stop Loss');
        } else if (hitTarget) {
          closePosition(i, open.takeProfit, 'Target Hit');
        }
      } else {
        const hitStop = bar.high >= open.stopLoss;
        const hitTarget = bar.low <= open.takeProfit;
        if (hitStop) {
          closePosition(i, open.stopLoss, 'Stop Loss');
        } else if (hitTarget) {
          closePosition(i, open.takeProfit, 'Target Hit');
        }
      }
    }

    // 2. Evaluate signal at bar close (zero lookahead)
    const evalBar = evaluateBar(candles, series, i, params.preset);
    const sigSide: SignalAction =
      evalBar.score >= params.entryThreshold
        ? 'LONG'
        : evalBar.score <= -params.entryThreshold
          ? 'SHORT'
          : 'NEUTRAL';

    // Close on opposing flip
    if (open && sigSide !== 'NEUTRAL' && sigSide !== open.side) {
      closePosition(i, bar.close, 'Signal Flip');
    }

    // Enter new trade if flat and signal triggers (skip final bar to avoid instant zero-duration trade)
    if (!open && sigSide !== 'NEUTRAL' && i < candles.length - 1 && equity > 0) {
      const atr: number = series.atr14[i] ?? bar.close * 0.018;
      const stopDistance: number = Math.max(atr * params.stopAtrMultiplier, bar.close * 0.004);
      const stopLoss: number =
        sigSide === 'LONG'
          ? Math.max(bar.close - stopDistance, bar.close * 0.01)
          : bar.close + stopDistance;
      const takeProfit: number =
        sigSide === 'LONG'
          ? bar.close + stopDistance * params.targetRMultiple
          : Math.max(bar.close - stopDistance * params.targetRMultiple, bar.close * 0.01);

      const riskDollars = equity * (params.riskPercent / 100);
      const rawUnits = riskDollars / stopDistance;
      // Cap notional at 3x equity to prevent runaway leverage in ultra-low volatility windows
      const maxUnits = (equity * 3) / bar.close;
      const units = Math.min(rawUnits, maxUnits);
      if (units > 0) {
        const entryFee = bar.close * units * feeRate;
        open = {
          side: sigSide,
          entryIndex: i,
          entryTime: bar.time,
          entryPrice: bar.close,
          stopLoss,
          takeProfit,
          stopDistance,
          units,
          entryFee,
        };
      }
    }

    // 3. Mark-to-market equity curve
    let markEquity = equity;
    if (open) {
      const sign = open.side === 'LONG' ? 1 : -1;
      markEquity += (bar.close - open.entryPrice) * sign * open.units - open.entryFee;
    }
    if (markEquity > peakEquity) peakEquity = markEquity;
    const dd = peakEquity > 0 ? ((peakEquity - markEquity) / peakEquity) * 100 : 0;
    if (dd > maxDrawdownPct) maxDrawdownPct = dd;

    const buyHoldEquity = params.initialCapital * (bar.close / buyHoldStartPrice);
    equityCurve.push({
      time: bar.time,
      equity: Math.max(0, markEquity),
      buyHoldEquity,
    });
  }

  // Close any open trade at the end of sample for clean realized accounting
  if (open && candles.length > 0) {
    closePosition(candles.length - 1, candles[candles.length - 1].close, 'End of Sample');
    if (equityCurve.length > 0) {
      equityCurve[equityCurve.length - 1].equity = equity;
    }
  }

  const wins = trades.filter((t) => t.netPnl > 0);
  const losses = trades.filter((t) => t.netPnl <= 0);
  const grossWins = wins.reduce((sum, t) => sum + t.netPnl, 0);
  const grossLosses = Math.abs(losses.reduce((sum, t) => sum + t.netPnl, 0));

  const longList = trades.filter((t) => t.side === 'LONG');
  const shortList = trades.filter((t) => t.side === 'SHORT');

  const buyHoldFinal = equityCurve.length > 0 ? equityCurve[equityCurve.length - 1].buyHoldEquity : params.initialCapital;
  const avgBarsHeld =
    trades.length > 0
      ? trades.reduce((sum, t) => sum + Math.max(1, t.exitIndex - t.entryIndex), 0) / trades.length
      : 0;
  const avgRMultiple =
    trades.length > 0 ? trades.reduce((sum, t) => sum + t.rMultiple, 0) / trades.length : 0;

  return {
    params,
    trades,
    equityCurve,
    initialCapital: params.initialCapital,
    finalEquity: equity,
    netReturnPct: params.initialCapital > 0 ? ((equity - params.initialCapital) / params.initialCapital) * 100 : 0,
    buyHoldReturnPct:
      params.initialCapital > 0 ? ((buyHoldFinal - params.initialCapital) / params.initialCapital) * 100 : 0,
    totalTrades: trades.length,
    winCount: wins.length,
    lossCount: losses.length,
    winRatePct: trades.length > 0 ? (wins.length / trades.length) * 100 : 0,
    profitFactor: grossLosses > 0 ? grossWins / grossLosses : grossWins > 0 ? null : 0,
    maxDrawdownPct,
    avgRMultiple,
    longTrades: longList.length,
    longWinRatePct:
      longList.length > 0 ? (longList.filter((t) => t.netPnl > 0).length / longList.length) * 100 : 0,
    shortTrades: shortList.length,
    shortWinRatePct:
      shortList.length > 0 ? (shortList.filter((t) => t.netPnl > 0).length / shortList.length) * 100 : 0,
    avgBarsHeld,
  };
}

import { clampLotSize, isValidBrokerSymbol, mapToExnessSymbol } from './broker';
import type {
  AutoTraderConfig,
  BrokerPosition,
  MarketAnalysis,
  StrategyPreset,
  Timeframe,
} from './types';

export const AUTO_TRADER_TIMEFRAMES: Timeframe[] = ['15m', '1h', '4h', '1d'];
export const AUTO_TRADER_PRESETS: StrategyPreset[] = ['balanced', 'trend', 'mean_reversion'];

export const DEFAULT_AUTO_TRADER_SYMBOLS = ['BTC-USD', 'ETH-USD', 'GC=F', 'EURUSD=X'];

export const DEFAULT_AUTO_TRADER_CONFIG: AutoTraderConfig = {
  enabled: false,
  symbols: [...DEFAULT_AUTO_TRADER_SYMBOLS],
  timeframe: '1h',
  preset: 'balanced',
  useOptimalSlTp: true,
  minScore: 35,
  riskPercent: 0.05, // 0.05% near-zero account risk per trade
  maxLots: 0.05,
  maxOpenPositions: 2,
  maxDailyLossPercent: 0.5,
  cooldownMinutes: 30,
};

function clampNumber(value: unknown, min: number, max: number, fallback: number, decimals = 2): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  const clamped = Math.max(min, Math.min(max, num));
  const factor = Math.pow(10, decimals);
  return Math.round(clamped * factor) / factor;
}

export interface AutoTraderConfigValidation {
  ok: boolean;
  error?: string;
  config?: AutoTraderConfig;
}

/**
 * Validates and clamps Auto-Trader settings across near-zero (0.01%–0.15%) and offensive (up to 2.00%) tiers.
 */
export function validateAutoTraderConfig(
  input: unknown,
  current: AutoTraderConfig = DEFAULT_AUTO_TRADER_CONFIG,
): AutoTraderConfigValidation {
  if (!input || typeof input !== 'object') {
    return { ok: false, error: 'Auto-Trader payload must be a JSON object.' };
  }

  const raw = input as Record<string, unknown>;
  const enabled = typeof raw.enabled === 'boolean' ? raw.enabled : current.enabled;

  if (enabled && !current.enabled && raw.confirmed !== true) {
    return {
      ok: false,
      error: 'Explicit confirmation is required before arming automated trading.',
    };
  }

  let symbols = current.symbols;
  if (Array.isArray(raw.symbols)) {
    const cleaned = Array.from(
      new Set(
        raw.symbols
          .filter((s): s is string => typeof s === 'string')
          .map((s) => s.trim().toUpperCase())
          .filter((s) => isValidBrokerSymbol(s) || /^[A-Z0-9.=_-]{2,16}$/.test(s)),
      ),
    ).slice(0, 8);
    if (cleaned.length === 0) {
      return { ok: false, error: 'Select at least one market symbol for Auto-Trader.' };
    }
    symbols = cleaned;
  }

  const timeframe =
    typeof raw.timeframe === 'string' && AUTO_TRADER_TIMEFRAMES.includes(raw.timeframe as Timeframe)
      ? (raw.timeframe as Timeframe)
      : current.timeframe;

  const preset =
    typeof raw.preset === 'string' && AUTO_TRADER_PRESETS.includes(raw.preset as StrategyPreset)
      ? (raw.preset as StrategyPreset)
      : current.preset;

  const useOptimalSlTp =
    typeof raw.useOptimalSlTp === 'boolean' ? raw.useOptimalSlTp : current.useOptimalSlTp;

  const riskPercent = clampNumber(raw.riskPercent, 0.01, 2.0, current.riskPercent, 2);
  const maxLots = clampNumber(raw.maxLots, 0.01, 1.0, current.maxLots, 2);
  const minScore = Math.round(clampNumber(raw.minScore, 25, 80, current.minScore, 0));
  const maxOpenPositions = Math.round(
    clampNumber(raw.maxOpenPositions, 1, 5, current.maxOpenPositions, 0),
  );
  const maxDailyLossPercent = clampNumber(
    raw.maxDailyLossPercent,
    0.1,
    5.0,
    current.maxDailyLossPercent,
    2,
  );
  const cooldownMinutes = Math.round(
    clampNumber(raw.cooldownMinutes, 5, 240, current.cooldownMinutes, 0),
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
      cooldownMinutes,
    },
  };
}

/**
 * Approximate Exness contract size per 1.00 standard lot in USD quote terms.
 */
export function estimateContractUnitsPerLot(exnessSymbol: string, price: number): number {
  const sym = exnessSymbol.trim().toUpperCase();
  if (sym.startsWith('XAU')) return 100; // 100 troy oz per lot
  if (sym.startsWith('XAG')) return 5000; // 5,000 oz per lot
  if (sym.startsWith('USOIL')) return 1000; // 1,000 barrels per lot
  if (sym.endsWith('JPY') && sym.length <= 7 && price > 10) {
    return 100_000 / price; // Convert JPY PnL roughly to USD
  }
  if (/^(EUR|GBP|AUD|NZD|USD|CHF|CAD){2}/.test(sym) && sym.length <= 7) {
    return 100_000; // Standard FX lot
  }
  return 1; // Crypto CFDs, US stocks, and index CFDs
}

export interface NearZeroLotResult {
  volume: number;
  riskDollars: number;
  estimatedStopRiskDollars: number;
  estimatedRiskPct: number;
}

/**
 * Computes lot size for the configured risk tier (near-zero 0.01% up to offensive 2.00%),
 * clamped strictly between 0.01 micro-lots and maxLots.
 */
export function computeNearZeroLotSize(params: {
  equity: number;
  riskPercent: number;
  entryPrice: number;
  stopLoss: number;
  maxLots: number;
  exnessSymbol: string;
}): NearZeroLotResult {
  const safeEquity = Math.max(0, params.equity);
  const safeRiskPct = clampNumber(params.riskPercent, 0.01, 2.0, 0.05, 2);
  const safeMaxLots = clampNumber(params.maxLots, 0.01, 1.0, 0.05, 2);
  const riskDollars = safeEquity * (safeRiskPct / 100);
  const stopDistance = Math.abs(params.entryPrice - params.stopLoss);

  if (safeEquity <= 0 || stopDistance <= 0 || riskDollars <= 0) {
    return {
      volume: 0.01,
      riskDollars: 0,
      estimatedStopRiskDollars: 0,
      estimatedRiskPct: 0,
    };
  }

  const unitsPerLot = estimateContractUnitsPerLot(params.exnessSymbol, params.entryPrice);
  const lossPerLot = stopDistance * unitsPerLot;
  const rawLots = lossPerLot > 0 ? riskDollars / lossPerLot : 0.01;
  const floored = Math.floor(rawLots * 100) / 100;
  const volume = Math.min(safeMaxLots, clampLotSize(floored));
  const estimatedStopRiskDollars = volume * lossPerLot;
  const estimatedRiskPct = safeEquity > 0 ? (estimatedStopRiskDollars / safeEquity) * 100 : 0;

  return {
    volume,
    riskDollars: Math.round(riskDollars * 100) / 100,
    estimatedStopRiskDollars: Math.round(estimatedStopRiskDollars * 100) / 100,
    estimatedRiskPct: Math.round(estimatedRiskPct * 1000) / 1000,
  };
}

/**
 * Checks whether an open Exness MT5 symbol (e.g. BTCUSDm, XAUUSDc) matches an app ticker.
 */
export function symbolMatchesPosition(appSymbol: string, brokerPositionSymbol: string): boolean {
  const mapped = mapToExnessSymbol(appSymbol).toUpperCase();
  const pos = brokerPositionSymbol.trim().toUpperCase();
  if (!mapped || !pos) return false;
  if (pos === mapped) return true;
  // Handle standard Exness single-char suffixes (m, c) or dot suffixes (.m, .pro)
  return (
    pos === `${mapped}M` ||
    pos === `${mapped}C` ||
    pos.startsWith(`${mapped}.`)
  );
}

export type CandidateEvaluation =
  | {
      execute: true;
      side: 'BUY' | 'SELL';
      exnessSymbol: string;
      volume: number;
      entryPrice: number;
      stopLoss: number;
      takeProfit: number;
      score: number;
      riskDollars: number;
      estimatedRiskPct: number;
      reason: string;
    }
  | {
      execute: false;
      exnessSymbol: string;
      score: number;
      reason: string;
    };

export function evaluateAutoTradeCandidate(params: {
  symbol: string;
  analysis: MarketAnalysis;
  equity: number;
  positions: BrokerPosition[];
  config: AutoTraderConfig;
  lastOrderAtMs: number | null;
  nowMs: number;
}): CandidateEvaluation {
  const { symbol, analysis, equity, positions, config, lastOrderAtMs, nowMs } = params;
  const exnessSymbol = mapToExnessSymbol(symbol);

  if (analysis.action === 'NEUTRAL') {
    return {
      execute: false,
      exnessSymbol,
      score: analysis.score,
      reason: `Neutral signal (${analysis.score}) — waiting for directional setup.`,
    };
  }

  if (Math.abs(analysis.score) < config.minScore) {
    return {
      execute: false,
      exnessSymbol,
      score: analysis.score,
      reason: `Score ${analysis.score > 0 ? '+' : ''}${analysis.score} below min threshold ±${config.minScore}.`,
    };
  }

  if (positions.length >= config.maxOpenPositions) {
    return {
      execute: false,
      exnessSymbol,
      score: analysis.score,
      reason: `Max open positions cap reached (${positions.length}/${config.maxOpenPositions}).`,
    };
  }

  if (positions.some((p) => symbolMatchesPosition(symbol, p.symbol))) {
    return {
      execute: false,
      exnessSymbol,
      score: analysis.score,
      reason: `Position already open for ${exnessSymbol}.`,
    };
  }

  if (lastOrderAtMs !== null && nowMs - lastOrderAtMs < config.cooldownMinutes * 60_000) {
    const minsLeft = Math.ceil((config.cooldownMinutes * 60_000 - (nowMs - lastOrderAtMs)) / 60_000);
    return {
      execute: false,
      exnessSymbol,
      score: analysis.score,
      reason: `Cooldown active (${minsLeft}m remaining).`,
    };
  }

  const plan = analysis.tradePlan;
  if (!plan || plan.action === 'NEUTRAL') {
    return {
      execute: false,
      exnessSymbol,
      score: analysis.score,
      reason: 'No active trade plan levels available.',
    };
  }

  const useOpt =
    config.useOptimalSlTp &&
    analysis.optimalSlTp &&
    analysis.optimalSlTp.projectedAction === analysis.action;

  const entryPrice = plan.entryPrice;
  const stopLoss = useOpt && analysis.optimalSlTp ? analysis.optimalSlTp.stopLoss : plan.stopLoss;
  const takeProfit = useOpt && analysis.optimalSlTp ? analysis.optimalSlTp.takeProfit : plan.tp2;
  const side: 'BUY' | 'SELL' = analysis.action === 'LONG' ? 'BUY' : 'SELL';

  if (side === 'BUY' && !(stopLoss < entryPrice && entryPrice < takeProfit)) {
    return {
      execute: false,
      exnessSymbol,
      score: analysis.score,
      reason: 'Invalid LONG SL/TP price geometry.',
    };
  }
  if (side === 'SELL' && !(takeProfit < entryPrice && entryPrice < stopLoss)) {
    return {
      execute: false,
      exnessSymbol,
      score: analysis.score,
      reason: 'Invalid SHORT SL/TP price geometry.',
    };
  }

  const sizing = computeNearZeroLotSize({
    equity,
    riskPercent: config.riskPercent,
    entryPrice,
    stopLoss,
    maxLots: config.maxLots,
    exnessSymbol,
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
    reason: `${analysis.action} (${analysis.score > 0 ? '+' : ''}${analysis.score}) · ${useOpt ? 'Best Win-Rate' : 'Standard'} SL/TP · ~${sizing.estimatedRiskPct.toFixed(2)}% equity risk`,
  };
}

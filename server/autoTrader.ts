import crypto from 'crypto';
import {
  DEFAULT_AUTO_TRADER_CONFIG,
  evaluateAutoTradeCandidate,
  validateAutoTraderConfig,
} from '../src/lib/autoTrader';
import { mapToExnessSymbol } from '../src/lib/broker';
import type {
  AutoTraderConfig,
  AutoTraderDecisionLog,
  AutoTraderStatusResponse,
  BrokerPosition,
} from '../src/lib/types';
import { getExnessStatus, placeExnessOrder } from './broker';
import { getMarketData } from './marketData';

const SCAN_INTERVAL_MS = 30_000;
const MAX_LOGS = 25;

interface AutoTraderRuntime {
  config: AutoTraderConfig;
  pausedByDailyLoss: boolean;
  waitingForBroker: boolean;
  lastScanAt: number | null;
  nextScanAt: number | null;
  dayKey: string;
  startingDayEquity: number | null;
  lastKnownEquity: number | null;
  tradesToday: number;
  lastOrderAtBySymbol: Map<string, number>;
  logs: AutoTraderDecisionLog[];
  timer: NodeJS.Timeout | null;
  scanning: boolean;
}

function getUtcDayKey(nowMs: number): string {
  return new Date(nowMs).toISOString().slice(0, 10);
}

const runtime: AutoTraderRuntime = {
  config: { ...DEFAULT_AUTO_TRADER_CONFIG },
  pausedByDailyLoss: false,
  waitingForBroker: false,
  lastScanAt: null,
  nextScanAt: null,
  dayKey: getUtcDayKey(Date.now()),
  startingDayEquity: null,
  lastKnownEquity: null,
  tradesToday: 0,
  lastOrderAtBySymbol: new Map(),
  logs: [],
  timer: null,
  scanning: false,
};

function pushLog(entry: Omit<AutoTraderDecisionLog, 'id' | 'time'>, nowMs: number): void {
  const full: AutoTraderDecisionLog = {
    id: `at_${crypto.randomBytes(4).toString('hex')}`,
    time: new Date(nowMs).toISOString(),
    ...entry,
  };
  runtime.logs.unshift(full);
  if (runtime.logs.length > MAX_LOGS) {
    runtime.logs.length = MAX_LOGS;
  }
}

function refreshDayCounters(nowMs: number, currentEquity: number | null): void {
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

function computeDailyDrawdownPct(): number {
  if (
    runtime.startingDayEquity === null ||
    runtime.lastKnownEquity === null ||
    runtime.startingDayEquity <= 0
  ) {
    return 0;
  }
  const dd = ((runtime.startingDayEquity - runtime.lastKnownEquity) / runtime.startingDayEquity) * 100;
  return Math.max(0, Math.round(dd * 1000) / 1000);
}

function stopLoop(): void {
  if (runtime.timer) {
    clearInterval(runtime.timer);
    runtime.timer = null;
  }
  runtime.nextScanAt = null;
}

function startLoop(): void {
  stopLoop();
  runtime.nextScanAt = Date.now() + SCAN_INTERVAL_MS;
  runtime.timer = setInterval(() => {
    void runAutoTraderCycle(false);
  }, SCAN_INTERVAL_MS);
}

export async function runAutoTraderCycle(manualTrigger = false): Promise<AutoTraderStatusResponse> {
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
      if (manualTrigger || runtime.logs[0]?.reason !== 'Waiting for Exness MT5 bridge connection.') {
        pushLog(
          {
            symbol: 'BROKER',
            exnessSymbol: 'MT5',
            action: 'SKIP',
            score: 0,
            volume: null,
            entryPrice: null,
            stopLoss: null,
            takeProfit: null,
            reason: 'Waiting for Exness MT5 bridge connection.',
          },
          nowMs,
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
          symbol: 'ACCOUNT',
          exnessSymbol: 'MT5',
          action: 'HALTED',
          score: 0,
          volume: null,
          entryPrice: null,
          stopLoss: null,
          takeProfit: null,
          reason: `Daily loss limit hit (${dailyDdPct.toFixed(2)}% >= ${runtime.config.maxDailyLossPercent.toFixed(2)}%). Auto-Trader paused.`,
        },
        nowMs,
      );
      return getAutoTraderStatus();
    }

    if (!broker.account.tradeAllowed) {
      pushLog(
        {
          symbol: 'BROKER',
          exnessSymbol: 'MT5',
          action: 'SKIP',
          score: 0,
          volume: null,
          entryPrice: null,
          stopLoss: null,
          takeProfit: null,
          reason: 'Algo Trading is turned off inside your Exness MT5 terminal.',
        },
        nowMs,
      );
      return getAutoTraderStatus();
    }

    // Track positions across symbols within this single scan pass
    const workingPositions: BrokerPosition[] = [...broker.positions];

    for (const symbol of runtime.config.symbols) {
      try {
        const market = await getMarketData(
          symbol,
          runtime.config.timeframe,
          runtime.config.preset,
          false,
        );

        const lastOrderAtMs = runtime.lastOrderAtBySymbol.get(symbol) ?? null;
        const evalResult = evaluateAutoTradeCandidate({
          symbol,
          analysis: market.analysis,
          equity: broker.account.equity,
          positions: workingPositions,
          config: runtime.config,
          lastOrderAtMs,
          nowMs,
        });

        if (!evalResult.execute) {
          if (manualTrigger) {
            pushLog(
              {
                symbol,
                exnessSymbol: evalResult.exnessSymbol,
                action: 'SKIP',
                score: evalResult.score,
                volume: null,
                entryPrice: market.price,
                stopLoss: null,
                takeProfit: null,
                reason: evalResult.reason,
              },
              nowMs,
            );
          }
          continue;
        }

        if (!runtime.config.enabled) {
          // On a manual scan while disarmed, report readiness without placing a real order
          pushLog(
            {
              symbol,
              exnessSymbol: evalResult.exnessSymbol,
              action: 'SKIP',
              score: evalResult.score,
              volume: evalResult.volume,
              entryPrice: evalResult.entryPrice,
              stopLoss: evalResult.stopLoss,
              takeProfit: evalResult.takeProfit,
              reason: `Ready (${evalResult.side} ${evalResult.volume} lots) — arm Auto-Trader to execute.`,
            },
            nowMs,
          );
          continue;
        }

        const { result } = await placeExnessOrder({
          symbol: evalResult.exnessSymbol,
          side: evalResult.side,
          volume: evalResult.volume,
          stopLoss: evalResult.stopLoss,
          takeProfit: evalResult.takeProfit,
          confirmed: true,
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
            openTime: new Date(nowMs).toISOString(),
          });
        }

        pushLog(
          {
            symbol,
            exnessSymbol: evalResult.exnessSymbol,
            action: evalResult.side === 'BUY' ? 'LONG' : 'SHORT',
            score: evalResult.score,
            volume: evalResult.volume,
            entryPrice: evalResult.entryPrice,
            stopLoss: evalResult.stopLoss,
            takeProfit: evalResult.takeProfit,
            reason: result.ok ? evalResult.reason : result.message,
            orderId: result.orderId,
            orderStatus: result.status ?? (result.ok ? 'SENT' : 'REJECTED'),
          },
          nowMs,
        );
      } catch (err) {
        pushLog(
          {
            symbol,
            exnessSymbol: mapToExnessSymbol(symbol),
            action: 'SKIP',
            score: 0,
            volume: null,
            entryPrice: null,
            stopLoss: null,
            takeProfit: null,
            reason: err instanceof Error ? err.message : 'Market fetch failed.',
          },
          nowMs,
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

export function getAutoTraderStatus(): AutoTraderStatusResponse {
  const state: AutoTraderStatusResponse['state'] = runtime.pausedByDailyLoss
    ? 'PAUSED_DAILY_LOSS'
    : !runtime.config.enabled
      ? 'OFF'
      : runtime.waitingForBroker
        ? 'WAITING_BROKER'
        : 'SCANNING';

  return {
    config: { ...runtime.config, symbols: [...runtime.config.symbols] },
    state,
    lastScanAt: runtime.lastScanAt ? new Date(runtime.lastScanAt).toISOString() : null,
    nextScanAt: runtime.nextScanAt ? new Date(runtime.nextScanAt).toISOString() : null,
    startingDayEquity: runtime.startingDayEquity,
    dailyDrawdownPct: computeDailyDrawdownPct(),
    tradesToday: runtime.tradesToday,
    logs: [...runtime.logs],
  };
}

export async function updateAutoTraderConfig(
  rawBody: unknown,
): Promise<{ status: number; data: AutoTraderStatusResponse | { ok: false; error: string } }> {
  const parsed = validateAutoTraderConfig(rawBody, runtime.config);
  if (!parsed.ok || !parsed.config) {
    return {
      status: 400,
      data: { ok: false, error: parsed.error || 'Invalid Auto-Trader configuration.' },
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
          symbol: 'SYSTEM',
          exnessSymbol: 'MT5',
          action: 'SKIP',
          score: 0,
          volume: null,
          entryPrice: null,
          stopLoss: null,
          takeProfit: null,
          reason: `Auto-Trader armed (${runtime.config.riskPercent.toFixed(2)}% risk/trade, max ${runtime.config.maxLots} lots).`,
        },
        Date.now(),
      );
    }
    const status = await runAutoTraderCycle(true);
    return { status: 200, data: status };
  }

  stopLoop();
  if (wasEnabled) {
    pushLog(
      {
        symbol: 'SYSTEM',
        exnessSymbol: 'MT5',
        action: 'SKIP',
        score: 0,
        volume: null,
        entryPrice: null,
        stopLoss: null,
        takeProfit: null,
        reason: 'Auto-Trader stopped by user.',
      },
      Date.now(),
    );
  }
  return { status: 200, data: getAutoTraderStatus() };
}

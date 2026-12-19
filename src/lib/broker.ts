import type { BrokerOrderRequest } from './types';

export const ALLOWED_METAAPI_REGIONS = new Set([
  'new-york',
  'london',
  'singapore',
  'vint-hill',
  'new-york-b',
  'london-b',
  'singapore-b',
  'vint-hill-b',
]);

const EXNESS_SYMBOL_MAP: Record<string, string> = {
  'BTC-USD': 'BTCUSD',
  'ETH-USD': 'ETHUSD',
  'SOL-USD': 'SOLUSD',
  'XRP-USD': 'XRPUSD',
  'LINK-USD': 'LINKUSD',
  'AVAX-USD': 'AVAXUSD',
  'ADA-USD': 'ADAUSD',
  'DOGE-USD': 'DOGEUSD',
  'BNB-USD': 'BNBUSD',
  'EURUSD=X': 'EURUSD',
  'GBPUSD=X': 'GBPUSD',
  'USDJPY=X': 'USDJPY',
  'AUDUSD=X': 'AUDUSD',
  'USDCAD=X': 'USDCAD',
  'USDCHF=X': 'USDCHF',
  'GC=F': 'XAUUSD',
  'GOLD': 'XAUUSD',
  'SI=F': 'XAGUSD',
  'CL=F': 'USOIL',
  'SPY': 'US500',
  'QQQ': 'USTEC',
};

const VALID_SYMBOL_REGEX = /^[A-Z0-9._-]{3,16}$/;
const VALID_ACCOUNT_ID_REGEX = /^[a-fA-F0-9-]{8,64}$/;

/**
 * Maps internal app ticker formats (e.g. BTC-USD, EURUSD=X, GC=F)
 * into common Exness MT5 symbol names (e.g. BTCUSD, EURUSD, XAUUSD).
 */
export function mapToExnessSymbol(rawSymbol: string): string {
  const cleaned = rawSymbol.trim().toUpperCase();
  if (!cleaned) return '';
  if (EXNESS_SYMBOL_MAP[cleaned]) {
    return EXNESS_SYMBOL_MAP[cleaned];
  }
  const stripped = cleaned
    .replace(/=X$/, '')
    .replace(/=F$/, '')
    .replace(/[^A-Z0-9._-]/g, '');
  if (/^[A-Z0-9]+-[A-Z0-9]+$/.test(stripped)) {
    return stripped.replace('-', '');
  }
  return stripped;
}

export function isValidBrokerSymbol(symbol: string): boolean {
  return VALID_SYMBOL_REGEX.test(symbol.trim().toUpperCase());
}

export function isValidMetaApiAccountId(accountId: string): boolean {
  return VALID_ACCOUNT_ID_REGEX.test(accountId.trim());
}

export function isAllowedMetaApiRegion(region: string): boolean {
  return ALLOWED_METAAPI_REGIONS.has(region.trim().toLowerCase());
}

export function maskAccountId(accountId: string | undefined | null): string | null {
  const trimmed = (accountId ?? '').trim();
  if (!trimmed) return null;
  if (trimmed.length <= 8) {
    return `${trimmed.slice(0, 2)}••••`;
  }
  return `${trimmed.slice(0, 4)}…${trimmed.slice(-4)}`;
}

export interface OrderValidationResult {
  ok: boolean;
  error?: string;
  normalized?: BrokerOrderRequest;
}

/**
 * Strictly validates an order placement request before forwarding it to MetaApi.
 */
export function validateOrderRequest(input: unknown): OrderValidationResult {
  if (!input || typeof input !== 'object') {
    return { ok: false, error: 'Order payload must be a JSON object.' };
  }

  const raw = input as Record<string, unknown>;

  if (raw.confirmed !== true) {
    return { ok: false, error: 'Explicit order confirmation is required before placing a trade.' };
  }

  const rawSide = typeof raw.side === 'string' ? raw.side.trim().toUpperCase() : '';
  if (rawSide !== 'BUY' && rawSide !== 'SELL') {
    return { ok: false, error: 'Order side must be BUY or SELL.' };
  }

  const rawSymbol = typeof raw.symbol === 'string' ? raw.symbol.trim().toUpperCase() : '';
  if (!isValidBrokerSymbol(rawSymbol)) {
    return { ok: false, error: 'Invalid broker symbol format.' };
  }

  const volume = Number(raw.volume);
  if (!Number.isFinite(volume) || volume < 0.01 || volume > 50) {
    return { ok: false, error: 'Lot size must be between 0.01 and 50.00.' };
  }
  const roundedVolume = Math.round(volume * 100) / 100;

  let stopLoss: number | null = null;
  if (raw.stopLoss !== undefined && raw.stopLoss !== null && raw.stopLoss !== '') {
    const parsed = Number(raw.stopLoss);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      return { ok: false, error: 'Stop Loss must be a positive number.' };
    }
    stopLoss = parsed;
  }

  let takeProfit: number | null = null;
  if (raw.takeProfit !== undefined && raw.takeProfit !== null && raw.takeProfit !== '') {
    const parsed = Number(raw.takeProfit);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      return { ok: false, error: 'Take Profit must be a positive number.' };
    }
    takeProfit = parsed;
  }

  if (stopLoss !== null && takeProfit !== null) {
    if (rawSide === 'BUY' && stopLoss >= takeProfit) {
      return { ok: false, error: 'For a BUY order, Stop Loss must be below Take Profit.' };
    }
    if (rawSide === 'SELL' && stopLoss <= takeProfit) {
      return { ok: false, error: 'For a SELL order, Stop Loss must be above Take Profit.' };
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
      confirmed: true,
    },
  };
}

/**
 * Estimates a safe rounded lot size suggestion from unit count or defaults to 0.01.
 */
export function clampLotSize(value: number): number {
  if (!Number.isFinite(value) || value < 0.01) return 0.01;
  if (value > 50) return 50;
  return Math.round(value * 100) / 100;
}

export interface NormalizedBridgeSync {
  account: {
    login: number | null;
    name: string;
    server: string;
    platform: string;
    currency: string;
    balance: number;
    equity: number;
    margin: number;
    freeMargin: number;
    marginLevel: number | null;
    leverage: number | null;
    tradeAllowed: boolean;
  };
  positions: {
    id: string;
    symbol: string;
    type: 'BUY' | 'SELL';
    volume: number;
    openPrice: number;
    currentPrice: number;
    stopLoss: number | null;
    takeProfit: number | null;
    profit: number;
    openTime: string;
  }[];
}

function finiteOr(value: unknown, fallback = 0): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function nullableFinite(value: unknown): number | null {
  if (value === undefined || value === null || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function safeText(value: unknown, fallback: string, maxLen = 80): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.replace(/[\u0000-\u001F\u007F]/g, '').trim();
  return trimmed ? trimmed.slice(0, maxLen) : fallback;
}

/**
 * Validates and normalizes account + position snapshots posted by MeridianBridge.mq5.
 */
export function validateBridgeSyncPayload(
  input: unknown,
  nowIso: string,
): { ok: true; data: NormalizedBridgeSync } | { ok: false; error: string } {
  if (!input || typeof input !== 'object') {
    return { ok: false, error: 'Sync payload must be a JSON object.' };
  }
  const raw = input as Record<string, unknown>;
  const accRaw = raw.account && typeof raw.account === 'object'
    ? (raw.account as Record<string, unknown>)
    : null;

  if (!accRaw) {
    return { ok: false, error: 'Missing account object in sync payload.' };
  }

  const balance = Number(accRaw.balance);
  const equity = Number(accRaw.equity);
  if (!Number.isFinite(balance) || !Number.isFinite(equity)) {
    return { ok: false, error: 'Account balance and equity must be finite numbers.' };
  }

  const positions: NormalizedBridgeSync['positions'] = [];
  if (Array.isArray(raw.positions)) {
    for (const item of raw.positions.slice(0, 100)) {
      if (!item || typeof item !== 'object') continue;
      const p = item as Record<string, unknown>;
      const id = safeText(String(p.id ?? ''), '', 40);
      const symbol = safeText(p.symbol, '', 24).toUpperCase();
      if (!id || !symbol) continue;
      const rawType = typeof p.type === 'string' ? p.type.toUpperCase() : '';
      const type: 'BUY' | 'SELL' = rawType.includes('SELL') ? 'SELL' : 'BUY';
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
        openTime,
      });
    }
  }

  return {
    ok: true,
    data: {
      account: {
        login: nullableFinite(accRaw.login),
        name: safeText(accRaw.name, 'Exness MT5 Account', 80),
        server: safeText(accRaw.server, 'Exness-MT5', 64),
        platform: safeText(accRaw.platform, 'MT5', 16).toUpperCase(),
        currency: safeText(accRaw.currency, 'USD', 12).toUpperCase(),
        balance,
        equity,
        margin: Math.max(0, finiteOr(accRaw.margin, 0)),
        freeMargin: finiteOr(accRaw.freeMargin, equity),
        marginLevel: nullableFinite(accRaw.marginLevel),
        leverage: nullableFinite(accRaw.leverage),
        tradeAllowed: Boolean(accRaw.tradeAllowed ?? true),
      },
      positions,
    },
  };
}

export interface NormalizedBridgeAck {
  orderId: string;
  ok: boolean;
  ticket: string | null;
  retcode: number | null;
  message: string;
}

export function validateBridgeAckPayload(
  input: unknown,
): { ok: true; data: NormalizedBridgeAck } | { ok: false; error: string } {
  if (!input || typeof input !== 'object') {
    return { ok: false, error: 'Ack payload must be a JSON object.' };
  }
  const raw = input as Record<string, unknown>;
  const orderId = safeText(raw.orderId, '', 64);
  if (!orderId) {
    return { ok: false, error: 'Missing orderId.' };
  }
  return {
    ok: true,
    data: {
      orderId,
      ok: Boolean(raw.ok),
      ticket: raw.ticket !== undefined && raw.ticket !== null ? safeText(String(raw.ticket), '', 32) || null : null,
      retcode: nullableFinite(raw.retcode),
      message: safeText(raw.message, Boolean(raw.ok) ? 'Order executed.' : 'Order rejected.', 200),
    },
  };
}


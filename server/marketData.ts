import { WATCHLIST, resolveInstrument } from '../src/lib/markets';
import { analyzeMarket } from '../src/lib/signals';
import {
  Candle,
  InstrumentMeta,
  LiveQuoteResponse,
  MarketDataResponse,
  ProviderStatusResponse,
  ScannerResponse,
  ScannerRow,
  StrategyPreset,
  Timeframe,
} from '../src/lib/types';

const VALID_TIMEFRAMES = new Set<Timeframe>(['15m', '1h', '4h', '1d', '1w']);
const VALID_PRESETS = new Set<StrategyPreset>(['balanced', 'trend', 'mean_reversion']);

const CACHE_TTL_OHLCV_MS = 4_000;
const CACHE_TTL_SCANNER_MS = 12_000;
const CACHE_TTL_QUOTE_MS = 2_000;
const FETCH_TIMEOUT_MS = 8_000;

interface CacheEntry<T> {
  expiresAt: number;
  data: T;
}

interface FeedResult {
  candles: Candle[];
  source: MarketDataResponse['source'];
  lastTradeTimeMs: number;
  volume24h: number | null;
}

const ohlcvCache = new Map<string, CacheEntry<FeedResult>>();
const quoteCache = new Map<string, CacheEntry<LiveQuoteResponse>>();
const scannerCache = new Map<string, CacheEntry<ScannerResponse>>();

export function parseTimeframe(raw: unknown): Timeframe {
  const s = typeof raw === 'string' ? raw.trim().toLowerCase() : '1h';
  if (VALID_TIMEFRAMES.has(s as Timeframe)) return s as Timeframe;
  return '1h';
}

export function parsePreset(raw: unknown): StrategyPreset {
  const s = typeof raw === 'string' ? raw.trim().toLowerCase() : 'balanced';
  if (VALID_PRESETS.has(s as StrategyPreset)) return s as StrategyPreset;
  return 'balanced';
}

function aggregateCandles(candles: Candle[], groupSize: number): Candle[] {
  if (groupSize <= 1 || candles.length === 0) return candles;
  const out: Candle[] = [];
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
      volume,
    });
  }
  return out;
}

function sanitizeCandles(raw: Candle[]): Candle[] {
  const sorted = raw
    .filter(
      (c) =>
        Number.isFinite(c.time) &&
        Number.isFinite(c.open) &&
        Number.isFinite(c.high) &&
        Number.isFinite(c.low) &&
        Number.isFinite(c.close) &&
        c.close > 0 &&
        c.high >= c.low,
    )
    .sort((a, b) => a.time - b.time);

  // Deduplicate identical timestamps keeping the last record
  const deduped: Candle[] = [];
  for (const c of sorted) {
    if (deduped.length > 0 && deduped[deduped.length - 1].time === c.time) {
      deduped[deduped.length - 1] = c;
    } else {
      deduped.push(c);
    }
  }
  return deduped;
}

async function fetchBinanceKlines(symbol: string, timeframe: Timeframe): Promise<Candle[]> {
  if (!/^[A-Z0-9]{4,16}$/.test(symbol)) {
    throw new Error('Invalid Binance symbol token');
  }
  const intervalMap: Record<Timeframe, string> = {
    '15m': '15m',
    '1h': '1h',
    '4h': '4h',
    '1d': '1d',
    '1w': '1w',
  };
  const limit = timeframe === '1w' ? 220 : 280;
  const url = `https://data-api.binance.vision/api/v3/klines?symbol=${encodeURIComponent(
    symbol,
  )}&interval=${encodeURIComponent(intervalMap[timeframe])}&limit=${limit}`;

  const res = await fetch(url, {
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) {
    throw new Error(`Binance returned HTTP ${res.status}`);
  }
  const rows = (await res.json()) as unknown;
  if (!Array.isArray(rows) || rows.length < 30) {
    throw new Error('Binance returned insufficient candle rows');
  }

  const parsed: Candle[] = [];
  for (const row of rows) {
    if (!Array.isArray(row) || row.length < 6) continue;
    parsed.push({
      time: Number(row[0]),
      open: Number(row[1]),
      high: Number(row[2]),
      low: Number(row[3]),
      close: Number(row[4]),
      volume: Number(row[5]),
    });
  }
  return sanitizeCandles(parsed);
}

async function fetchCoinbaseCandles(product: string, timeframe: Timeframe): Promise<Candle[]> {
  if (!/^[A-Z0-9]{2,8}-[A-Z0-9]{3,5}$/.test(product)) {
    throw new Error('Invalid Coinbase product token');
  }
  const granularityMap: Record<Timeframe, { gran: number; aggregate: number }> = {
    '15m': { gran: 900, aggregate: 1 },
    '1h': { gran: 3600, aggregate: 1 },
    '4h': { gran: 3600, aggregate: 4 },
    '1d': { gran: 86400, aggregate: 1 },
    '1w': { gran: 86400, aggregate: 7 },
  };
  const cfg = granularityMap[timeframe];
  const url = `https://api.exchange.coinbase.com/products/${encodeURIComponent(
    product,
  )}/candles?granularity=${cfg.gran}`;

  const res = await fetch(url, {
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    headers: {
      Accept: 'application/json',
      'User-Agent': 'MeridianSignal/1.0',
    },
  });
  if (!res.ok) {
    throw new Error(`Coinbase returned HTTP ${res.status}`);
  }
  const rows = (await res.json()) as unknown;
  if (!Array.isArray(rows) || rows.length < 30) {
    throw new Error('Coinbase returned insufficient candle rows');
  }

  // Coinbase format: [time_sec, low, high, open, close, volume]
  const parsed: Candle[] = [];
  for (const row of rows) {
    if (!Array.isArray(row) || row.length < 6) continue;
    parsed.push({
      time: Number(row[0]) * 1000,
      low: Number(row[1]),
      high: Number(row[2]),
      open: Number(row[3]),
      close: Number(row[4]),
      volume: Number(row[5]),
    });
  }
  const clean = sanitizeCandles(parsed);
  const aggregated = cfg.aggregate > 1 ? aggregateCandles(clean, cfg.aggregate) : clean;
  return aggregated;
}

async function fetchCoinbaseTicker(product: string): Promise<{
  price: number;
  timeMs: number;
  volume24h: number | null;
}> {
  const url = `https://api.exchange.coinbase.com/products/${encodeURIComponent(product)}/ticker`;
  const res = await fetch(url, {
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    headers: { Accept: 'application/json', 'User-Agent': 'MeridianSignal/1.0' },
  });
  if (!res.ok) throw new Error(`Coinbase ticker HTTP ${res.status}`);
  const data = (await res.json()) as { price?: string; volume?: string; time?: string };
  const price = Number(data.price);
  if (!Number.isFinite(price) || price <= 0) throw new Error('Invalid Coinbase ticker price');
  const vol = data.volume ? Number(data.volume) : null;
  const parsedTime = data.time ? Date.parse(data.time) : Date.now();
  return {
    price,
    timeMs: Number.isFinite(parsedTime) ? parsedTime : Date.now(),
    volume24h: vol !== null && Number.isFinite(vol) ? vol : null,
  };
}

async function fetchBinance24hTicker(symbol: string): Promise<{
  price: number;
  timeMs: number;
  volume24h: number | null;
}> {
  const url = `https://data-api.binance.vision/api/v3/ticker/24hr?symbol=${encodeURIComponent(symbol)}`;
  const res = await fetch(url, {
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) throw new Error(`Binance ticker HTTP ${res.status}`);
  const data = (await res.json()) as { lastPrice?: string; volume?: string; closeTime?: number };
  const price = Number(data.lastPrice);
  if (!Number.isFinite(price) || price <= 0) throw new Error('Invalid Binance ticker price');
  const vol = data.volume ? Number(data.volume) : null;
  return {
    price,
    timeMs: typeof data.closeTime === 'number' ? data.closeTime : Date.now(),
    volume24h: vol !== null && Number.isFinite(vol) ? vol : null,
  };
}

function applyLiveTickToCandles(candles: Candle[], price: number): Candle[] {
  if (candles.length === 0 || !Number.isFinite(price) || price <= 0) return candles;
  const out = [...candles];
  const last = { ...out[out.length - 1] };
  last.close = price;
  if (price > last.high) last.high = price;
  if (price < last.low) last.low = price;
  out[out.length - 1] = last;
  return out;
}

async function fetchKrakenCandles(pair: string, timeframe: Timeframe): Promise<Candle[]> {
  if (!/^[A-Z0-9]{5,12}$/.test(pair)) {
    throw new Error('Invalid Kraken pair token');
  }
  const intervalMap: Record<Timeframe, number> = {
    '15m': 15,
    '1h': 60,
    '4h': 240,
    '1d': 1440,
    '1w': 10080,
  };
  const url = `https://api.kraken.com/0/public/OHLC?pair=${encodeURIComponent(pair)}&interval=${intervalMap[timeframe]}`;

  const res = await fetch(url, {
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) {
    throw new Error(`Kraken returned HTTP ${res.status}`);
  }
  const payload = (await res.json()) as {
    error?: string[];
    result?: Record<string, unknown>;
  };
  if (payload.error && payload.error.length > 0) {
    throw new Error(payload.error.join('; '));
  }
  const result = payload.result;
  if (!result) throw new Error('Kraken returned empty payload');

  const key = Object.keys(result).find((k) => k !== 'last');
  if (!key || !Array.isArray(result[key])) {
    throw new Error('Kraken pair data missing');
  }
  const rows = result[key] as unknown[];
  const parsed: Candle[] = [];
  for (const row of rows) {
    if (!Array.isArray(row) || row.length < 7) continue;
    parsed.push({
      time: Number(row[0]) * 1000,
      open: Number(row[1]),
      high: Number(row[2]),
      low: Number(row[3]),
      close: Number(row[4]),
      volume: Number(row[6]),
    });
  }
  return sanitizeCandles(parsed).slice(-280);
}

async function fetchYahooCandles(symbol: string, timeframe: Timeframe): Promise<{
  candles: Candle[];
  lastTradeTimeMs: number;
  volume24h: number | null;
}> {
  if (!/^[A-Z0-9.\-=^]{1,15}$/.test(symbol)) {
    throw new Error('Invalid Yahoo symbol token');
  }

  const configMap: Record<Timeframe, { interval: string; range: string; aggregate: number }> = {
    '15m': { interval: '15m', range: '1mo', aggregate: 1 },
    '1h': { interval: '1h', range: '3mo', aggregate: 1 },
    '4h': { interval: '1h', range: '6mo', aggregate: 4 },
    '1d': { interval: '1d', range: '2y', aggregate: 1 },
    '1w': { interval: '1wk', range: '5y', aggregate: 1 },
  };
  const cfg = configMap[timeframe];

  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
    symbol,
  )}?interval=${encodeURIComponent(cfg.interval)}&range=${encodeURIComponent(cfg.range)}&includePrePost=false`;

  const res = await fetch(url, {
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    headers: {
      Accept: 'application/json',
      'User-Agent': 'Mozilla/5.0 (compatible; MeridianSignal/1.0)',
    },
  });
  if (!res.ok) {
    throw new Error(`Yahoo Finance returned HTTP ${res.status}`);
  }

  const payload = (await res.json()) as {
    chart?: {
      result?: Array<{
        meta?: {
          regularMarketPrice?: number;
          regularMarketTime?: number;
          regularMarketVolume?: number;
        };
        timestamp?: number[];
        indicators?: {
          quote?: Array<{
            open?: Array<number | null>;
            high?: Array<number | null>;
            low?: Array<number | null>;
            close?: Array<number | null>;
            volume?: Array<number | null>;
          }>;
        };
      }>;
      error?: { description?: string } | null;
    };
  };

  if (payload.chart?.error) {
    throw new Error(payload.chart.error.description ?? 'Yahoo Finance error');
  }

  const result = payload.chart?.result?.[0];
  const timestamps = result?.timestamp;
  const quote = result?.indicators?.quote?.[0];
  const meta = result?.meta;
  if (!timestamps || !quote || !quote.close || timestamps.length < 20) {
    throw new Error(`No sufficient market history returned for ${symbol}`);
  }

  const parsed: Candle[] = [];
  for (let i = 0; i < timestamps.length; i++) {
    const o = quote.open?.[i];
    const h = quote.high?.[i];
    const l = quote.low?.[i];
    const c = quote.close?.[i];
    const v = quote.volume?.[i];
    if (
      typeof o !== 'number' ||
      typeof h !== 'number' ||
      typeof l !== 'number' ||
      typeof c !== 'number' ||
      c <= 0
    ) {
      continue;
    }
    parsed.push({
      time: timestamps[i] * 1000,
      open: o,
      high: h,
      low: l,
      close: c,
      volume: typeof v === 'number' && Number.isFinite(v) ? v : 0,
    });
  }

  const clean = sanitizeCandles(parsed);
  if (clean.length < 20) {
    throw new Error(`Insufficient valid candles for ${symbol}`);
  }
  const aggregated = (cfg.aggregate > 1 ? aggregateCandles(clean, cfg.aggregate) : clean).slice(-280);
  const synced =
    typeof meta?.regularMarketPrice === 'number' && meta.regularMarketPrice > 0
      ? applyLiveTickToCandles(aggregated, meta.regularMarketPrice)
      : aggregated;
  const lastTradeTimeMs =
    typeof meta?.regularMarketTime === 'number'
      ? meta.regularMarketTime * 1000
      : synced[synced.length - 1].time;
  const volume24h =
    typeof meta?.regularMarketVolume === 'number' && Number.isFinite(meta.regularMarketVolume)
      ? meta.regularMarketVolume
      : null;

  return { candles: synced, lastTradeTimeMs, volume24h };
}

function getAlpacaCredentials(): { key: string; secret: string; feed: 'iex' | 'sip' } | null {
  const key = process.env.ALPACA_API_KEY?.trim();
  const secret = process.env.ALPACA_API_SECRET?.trim();
  if (!key || !secret) return null;
  const rawFeed = process.env.ALPACA_DATA_FEED?.trim().toLowerCase();
  const feed: 'iex' | 'sip' = rawFeed === 'sip' ? 'sip' : 'iex';
  return { key, secret, feed };
}

function getPolygonKey(): string | null {
  const key = process.env.POLYGON_API_KEY?.trim();
  return key || null;
}

export function getProviderStatus(): ProviderStatusResponse {
  const alpaca = getAlpacaCredentials();
  const hasPolygon = Boolean(getPolygonKey());
  const isSip = alpaca?.feed === 'sip';

  return {
    activeEquitiesPrimary: isSip ? 'alpaca' : hasPolygon ? 'polygon' : 'yahoo',
    activeCryptoPrimary: 'coinbase',
    alpacaFeed: alpaca?.feed ?? 'iex',
    providers: [
      {
        id: 'coinbase',
        name: 'Coinbase Exchange',
        tier: 'Keyless Public Feed',
        assetCoverage: 'Crypto Spot (True USD)',
        requiresKey: false,
        configured: true,
        note: 'Primary crypto feed with true USD spot ticker, 350 candles, and real 24h exchange volume.',
      },
      {
        id: 'binance',
        name: 'Binance Market Data',
        tier: 'Keyless Public Feed',
        assetCoverage: 'Crypto Spot',
        requiresKey: false,
        configured: true,
        note: 'High-liquidity real-time crypto failover with 24h ticker sync.',
      },
      {
        id: 'kraken',
        name: 'Kraken Public Feed',
        tier: 'Keyless Public Feed',
        assetCoverage: 'Crypto Spot',
        requiresKey: false,
        configured: true,
        note: 'Secondary crypto failover.',
      },
      {
        id: 'yahoo',
        name: 'Yahoo Finance',
        tier: 'Keyless Public Feed',
        assetCoverage: 'Equities, ETFs, Futures & FX',
        requiresKey: false,
        configured: true,
        note: 'Primary consolidated-price feed for equities, ETFs, gold, and FX when paid SIP is not enabled.',
      },
      {
        id: 'alpaca',
        name: 'Alpaca Markets',
        tier: 'Dedicated API',
        assetCoverage: 'US Equities, ETFs & Crypto',
        requiresKey: true,
        configured: Boolean(alpaca),
        note: alpaca
          ? isSip
            ? 'Active (SIP full consolidated feed). Primary for US equities & ETFs.'
            : 'Configured on free IEX feed (~2% US volume). Used as failover so consolidated prices stay primary.'
          : 'Optional: set ALPACA_API_KEY & ALPACA_API_SECRET (with ALPACA_DATA_FEED=sip for full consolidated volume).',
      },
      {
        id: 'polygon',
        name: 'Massive (Polygon.io)',
        tier: 'Dedicated API',
        assetCoverage: 'US Equities, ETFs & FX',
        requiresKey: true,
        configured: hasPolygon,
        note: hasPolygon
          ? 'Active via api.massive.com (falls back to Yahoo Finance automatically on plan-limited symbols).'
          : 'Optional: set POLYGON_API_KEY in server secrets.',
      },
    ],
  };
}

function getAlpacaTimeframeConfig(timeframe: Timeframe): { tf: string; lookbackDays: number } {
  switch (timeframe) {
    case '15m':
      return { tf: '15Min', lookbackDays: 14 };
    case '1h':
      return { tf: '1Hour', lookbackDays: 45 };
    case '4h':
      return { tf: '4Hour', lookbackDays: 140 };
    case '1d':
      return { tf: '1Day', lookbackDays: 420 };
    case '1w':
      return { tf: '1Week', lookbackDays: 1800 };
  }
}

async function fetchAlpacaStockBars(
  symbol: string,
  timeframe: Timeframe,
  creds: { key: string; secret: string; feed: 'iex' | 'sip' },
): Promise<Candle[]> {
  if (!/^[A-Z0-9.\-]{1,10}$/.test(symbol)) {
    throw new Error('Invalid Alpaca equity symbol');
  }
  const { tf, lookbackDays } = getAlpacaTimeframeConfig(timeframe);
  const startIso = new Date(Date.now() - lookbackDays * 86_400_000).toISOString();
  const url = `https://data.alpaca.markets/v2/stocks/${encodeURIComponent(
    symbol,
  )}/bars?timeframe=${encodeURIComponent(tf)}&start=${encodeURIComponent(
    startIso,
  )}&limit=280&adjustment=split&feed=${encodeURIComponent(creds.feed)}&sort=desc`;

  const res = await fetch(url, {
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    headers: {
      Accept: 'application/json',
      'APCA-API-KEY-ID': creds.key,
      'APCA-API-SECRET-KEY': creds.secret,
    },
  });
  if (!res.ok) {
    throw new Error(`Alpaca stocks returned HTTP ${res.status}`);
  }
  const payload = (await res.json()) as {
    bars?: Array<{ t: string; o: number; h: number; l: number; c: number; v: number }>;
  };
  if (!Array.isArray(payload.bars) || payload.bars.length < 20) {
    throw new Error('Alpaca stocks returned insufficient bars');
  }
  const parsed: Candle[] = payload.bars.map((b) => ({
    time: Date.parse(b.t),
    open: Number(b.o),
    high: Number(b.h),
    low: Number(b.l),
    close: Number(b.c),
    volume: Number(b.v),
  }));
  return sanitizeCandles(parsed).slice(-280);
}

async function fetchAlpacaCryptoBars(
  coinbasePair: string,
  timeframe: Timeframe,
  creds: { key: string; secret: string },
): Promise<Candle[]> {
  if (!/^[A-Z0-9]{2,8}-USD$/.test(coinbasePair)) {
    throw new Error('Invalid Alpaca crypto pair');
  }
  const slashPair = coinbasePair.replace('-', '/');
  const { tf, lookbackDays } = getAlpacaTimeframeConfig(timeframe);
  const startIso = new Date(Date.now() - lookbackDays * 86_400_000).toISOString();
  const url = `https://data.alpaca.markets/v1beta3/crypto/us/bars?symbols=${encodeURIComponent(
    slashPair,
  )}&timeframe=${encodeURIComponent(tf)}&start=${encodeURIComponent(startIso)}&limit=280&sort=desc`;

  const res = await fetch(url, {
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    headers: {
      Accept: 'application/json',
      'APCA-API-KEY-ID': creds.key,
      'APCA-API-SECRET-KEY': creds.secret,
    },
  });
  if (!res.ok) {
    throw new Error(`Alpaca crypto returned HTTP ${res.status}`);
  }
  const payload = (await res.json()) as {
    bars?: Record<string, Array<{ t: string; o: number; h: number; l: number; c: number; v: number }>>;
  };
  const rows = payload.bars?.[slashPair];
  if (!Array.isArray(rows) || rows.length < 20) {
    throw new Error('Alpaca crypto returned insufficient bars');
  }
  const parsed: Candle[] = rows.map((b) => ({
    time: Date.parse(b.t),
    open: Number(b.o),
    high: Number(b.h),
    low: Number(b.l),
    close: Number(b.c),
    volume: Number(b.v),
  }));
  return sanitizeCandles(parsed).slice(-280);
}

async function fetchPolygonBars(
  instrument: InstrumentMeta,
  timeframe: Timeframe,
  apiKey: string,
): Promise<Candle[]> {
  // Skip futures (=F) — Massive/Polygon standard starter plans focus on equities, ETFs, FX, and crypto
  if (instrument.symbol.endsWith('=F')) {
    throw new Error('Futures symbol skipped for Massive/Polygon feed');
  }

  let ticker = instrument.yahooSymbol ?? instrument.symbol;
  if (ticker.endsWith('=X')) {
    const cleanFx = ticker.replace('=X', '');
    ticker = `C:${cleanFx}`;
  } else if (instrument.providerKind === 'crypto') {
    ticker = `X:${instrument.symbol.replace('-', '')}`;
  }
  if (!/^[A-Z0-9:.\-]{1,18}$/.test(ticker)) {
    throw new Error('Invalid Massive/Polygon ticker token');
  }

  const tfMap: Record<Timeframe, { mult: number; span: string; days: number }> = {
    '15m': { mult: 15, span: 'minute', days: 14 },
    '1h': { mult: 1, span: 'hour', days: 45 },
    '4h': { mult: 4, span: 'hour', days: 140 },
    '1d': { mult: 1, span: 'day', days: 420 },
    '1w': { mult: 1, span: 'week', days: 1800 },
  };
  const cfg = tfMap[timeframe];
  const toDate = new Date().toISOString().slice(0, 10);
  const fromDate = new Date(Date.now() - cfg.days * 86_400_000).toISOString().slice(0, 10);

  const hosts = ['api.massive.com', 'api.polygon.io'] as const;
  let lastErr: Error | null = null;

  for (const host of hosts) {
    try {
      const url = `https://${host}/v2/aggs/ticker/${encodeURIComponent(ticker)}/range/${cfg.mult}/${cfg.span}/${fromDate}/${toDate}?adjusted=true&sort=desc&limit=280`;
      const res = await fetch(url, {
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
      });
      if (!res.ok) {
        throw new Error(`${host} returned HTTP ${res.status}`);
      }
      const payload = (await res.json()) as {
        results?: Array<{ t: number; o: number; h: number; l: number; c: number; v?: number }>;
      };
      if (!Array.isArray(payload.results) || payload.results.length < 20) {
        throw new Error(`${host} returned insufficient bars`);
      }
      const parsed: Candle[] = payload.results.map((r) => ({
        time: Number(r.t),
        open: Number(r.o),
        high: Number(r.h),
        low: Number(r.l),
        close: Number(r.c),
        volume: typeof r.v === 'number' && Number.isFinite(r.v) ? r.v : 0,
      }));
      return sanitizeCandles(parsed).slice(-280);
    } catch (err) {
      lastErr = err as Error;
    }
  }

  throw lastErr ?? new Error('Massive/Polygon request failed');
}

async function fetchCandlesWithFailover(
  instrument: InstrumentMeta,
  timeframe: Timeframe,
  bypassCache = false,
): Promise<FeedResult> {
  const cacheKey = `${instrument.symbol}:${timeframe}`;
  const now = Date.now();
  if (!bypassCache) {
    const hit = ohlcvCache.get(cacheKey);
    if (hit && hit.expiresAt > now) {
      return hit.data;
    }
  }

  const errors: string[] = [];
  const alpaca = getAlpacaCredentials();
  const polygonKey = getPolygonKey();

  const cacheAndReturn = (data: FeedResult): FeedResult => {
    ohlcvCache.set(cacheKey, { expiresAt: now + CACHE_TTL_OHLCV_MS, data });
    return data;
  };

  if (instrument.providerKind === 'crypto') {
    // 1. Coinbase Exchange: true USD spot, 350 full candles, real 24h volume & live /ticker
    if (instrument.coinbaseProduct) {
      try {
        const [candles, ticker] = await Promise.all([
          fetchCoinbaseCandles(instrument.coinbaseProduct, timeframe),
          fetchCoinbaseTicker(instrument.coinbaseProduct).catch(() => null),
        ]);
        const synced = ticker ? applyLiveTickToCandles(candles, ticker.price) : candles;
        return cacheAndReturn({
          candles: synced,
          source: 'coinbase',
          lastTradeTimeMs: ticker?.timeMs ?? Date.now(),
          volume24h: ticker?.volume24h ?? null,
        });
      } catch (err) {
        errors.push(`coinbase: ${(err as Error).message}`);
      }
    }

    // 2. Binance Market Data: massive global liquidity + live 24h ticker overlay
    if (instrument.binanceSymbol) {
      try {
        const [candles, ticker] = await Promise.all([
          fetchBinanceKlines(instrument.binanceSymbol, timeframe),
          fetchBinance24hTicker(instrument.binanceSymbol).catch(() => null),
        ]);
        const synced = ticker ? applyLiveTickToCandles(candles, ticker.price) : candles;
        return cacheAndReturn({
          candles: synced,
          source: 'binance',
          lastTradeTimeMs: ticker?.timeMs ?? Date.now(),
          volume24h: ticker?.volume24h ?? null,
        });
      } catch (err) {
        errors.push(`binance: ${(err as Error).message}`);
      }
    }

    // 3. Kraken Public Feed
    if (instrument.krakenPair) {
      try {
        const candles = await fetchKrakenCandles(instrument.krakenPair, timeframe);
        return cacheAndReturn({
          candles,
          source: 'kraken',
          lastTradeTimeMs: candles[candles.length - 1].time,
          volume24h: null,
        });
      } catch (err) {
        errors.push(`kraken: ${(err as Error).message}`);
      }
    }

    // 4. Alpaca Crypto fallback (small US order book — avoid as primary due to sparse volume)
    if (alpaca && instrument.coinbaseProduct) {
      try {
        const candles = await fetchAlpacaCryptoBars(instrument.coinbaseProduct, timeframe, alpaca);
        return cacheAndReturn({
          candles,
          source: 'alpaca',
          lastTradeTimeMs: candles[candles.length - 1].time,
          volume24h: null,
        });
      } catch (err) {
        errors.push(`alpaca: ${(err as Error).message}`);
      }
    }

    // 5. Yahoo Finance fallback
    try {
      const y = await fetchYahooCandles(instrument.symbol, timeframe);
      return cacheAndReturn({
        candles: y.candles,
        source: 'yahoo',
        lastTradeTimeMs: y.lastTradeTimeMs,
        volume24h: y.volume24h,
      });
    } catch (err) {
      errors.push(`yahoo: ${(err as Error).message}`);
    }
  } else {
    const isFxOrFuture = instrument.symbol.endsWith('=X') || instrument.symbol.endsWith('=F');

    // Tier 1a: Official Alpaca SIP feed (full consolidated US exchange volume)
    if (alpaca && alpaca.feed === 'sip' && !isFxOrFuture) {
      try {
        const candles = await fetchAlpacaStockBars(
          instrument.yahooSymbol ?? instrument.symbol,
          timeframe,
          alpaca,
        );
        return cacheAndReturn({
          candles,
          source: 'alpaca',
          lastTradeTimeMs: candles[candles.length - 1].time,
          volume24h: null,
        });
      } catch (err) {
        errors.push(`alpaca-sip: ${(err as Error).message}`);
      }
    }

    // Tier 1b: Official Massive (formerly Polygon.io) API when configured
    if (polygonKey && !instrument.symbol.endsWith('=F')) {
      try {
        const candles = await fetchPolygonBars(instrument, timeframe, polygonKey);
        return cacheAndReturn({
          candles,
          source: 'polygon',
          lastTradeTimeMs: candles[candles.length - 1].time,
          volume24h: null,
        });
      } catch (err) {
        errors.push(`polygon: ${(err as Error).message}`);
      }
    }

    // Tier 2: Yahoo Finance consolidated NBBO regularMarketPrice + exact regularMarketTime
    const yahooSym = instrument.yahooSymbol ?? instrument.symbol;
    try {
      const y = await fetchYahooCandles(yahooSym, timeframe);
      return cacheAndReturn({
        candles: y.candles,
        source: 'yahoo',
        lastTradeTimeMs: y.lastTradeTimeMs,
        volume24h: y.volume24h,
      });
    } catch (err) {
      errors.push(`yahoo: ${(err as Error).message}`);
    }

    // Tier 3: Alpaca free IEX fallback (only ~2% of US market volume, used if primary consolidated feed fails)
    if (alpaca && !isFxOrFuture) {
      try {
        const candles = await fetchAlpacaStockBars(
          instrument.yahooSymbol ?? instrument.symbol,
          timeframe,
          alpaca,
        );
        return cacheAndReturn({
          candles,
          source: 'alpaca',
          lastTradeTimeMs: candles[candles.length - 1].time,
          volume24h: null,
        });
      } catch (err) {
        errors.push(`alpaca-iex: ${(err as Error).message}`);
      }
    }
  }

  throw new Error(
    `Unable to retrieve live market data for ${instrument.displaySymbol}. (${errors.join(' | ')})`,
  );
}

function resolveMarketState(instrument: InstrumentMeta, lastTradeTimeMs: number): 'LIVE' | 'CLOSED' {
  if (instrument.providerKind === 'crypto') return 'LIVE';
  const ageMs = Date.now() - lastTradeTimeMs;
  // US Equities/ETFs/Futures/FX trade actively; if latest trade is > 90 minutes old (e.g. weekend/overnight), mark CLOSED
  return ageMs > 90 * 60_000 ? 'CLOSED' : 'LIVE';
}

function computeRolling24hStats(candles: Candle[], timeframe: Timeframe) {
  const latest = candles[candles.length - 1];
  const barsPerDay: Record<Timeframe, number> = {
    '15m': 96,
    '1h': 24,
    '4h': 6,
    '1d': 1,
    '1w': 1,
  };
  const lookback = barsPerDay[timeframe];
  const refIdx = Math.max(0, candles.length - 1 - lookback);
  const previousClose = candles[refIdx].close;
  const change = latest.close - previousClose;
  const changePercent = previousClose > 0 ? (change / previousClose) * 100 : 0;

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
    volumeLatest: latest.volume,
  };
}

export async function getMarketData(
  rawSymbol: string,
  timeframe: Timeframe,
  preset: StrategyPreset,
  bypassCache = false,
): Promise<MarketDataResponse> {
  const instrument = resolveInstrument(rawSymbol);
  if (!instrument) {
    throw new Error('Invalid ticker symbol. Use letters, numbers, hyphens, dots, or = (e.g. BTC-USD, NVDA, EURUSD=X).');
  }

  const { candles, source, lastTradeTimeMs, volume24h } = await fetchCandlesWithFailover(
    instrument,
    timeframe,
    bypassCache,
  );
  const stats = computeRolling24hStats(candles, timeframe);
  const analysis = analyzeMarket(candles, preset);

  return {
    instrument,
    timeframe,
    source,
    fetchedAt: new Date().toISOString(),
    lastTradeTime: new Date(lastTradeTimeMs).toISOString(),
    marketState: resolveMarketState(instrument, lastTradeTimeMs),
    candles,
    ...stats,
    volume24h,
    analysis,
  };
}

export async function getLiveQuote(rawSymbol: string): Promise<LiveQuoteResponse> {
  const instrument = resolveInstrument(rawSymbol);
  if (!instrument) {
    throw new Error('Invalid ticker symbol.');
  }
  const cacheKey = instrument.symbol;
  const now = Date.now();
  const hit = quoteCache.get(cacheKey);
  if (hit && hit.expiresAt > now) {
    return hit.data;
  }

  if (instrument.providerKind === 'crypto') {
    if (instrument.coinbaseProduct) {
      try {
        const t = await fetchCoinbaseTicker(instrument.coinbaseProduct);
        const quote: LiveQuoteResponse = {
          symbol: instrument.symbol,
          source: 'coinbase',
          price: t.price,
          lastTradeTime: new Date(t.timeMs).toISOString(),
          marketState: 'LIVE',
          volume24h: t.volume24h,
        };
        quoteCache.set(cacheKey, { expiresAt: now + CACHE_TTL_QUOTE_MS, data: quote });
        return quote;
      } catch {
        // Fall through to Binance
      }
    }
    if (instrument.binanceSymbol) {
      try {
        const t = await fetchBinance24hTicker(instrument.binanceSymbol);
        const quote: LiveQuoteResponse = {
          symbol: instrument.symbol,
          source: 'binance',
          price: t.price,
          lastTradeTime: new Date(t.timeMs).toISOString(),
          marketState: 'LIVE',
          volume24h: t.volume24h,
        };
        quoteCache.set(cacheKey, { expiresAt: now + CACHE_TTL_QUOTE_MS, data: quote });
        return quote;
      } catch {
        // Fall through
      }
    }
  }

  // Fallback for equities / ETFs / FX / futures: pull fresh Yahoo chart meta
  const y = await fetchYahooCandles(instrument.yahooSymbol ?? instrument.symbol, '1h');
  const price = y.candles[y.candles.length - 1].close;
  const quote: LiveQuoteResponse = {
    symbol: instrument.symbol,
    source: 'yahoo',
    price,
    lastTradeTime: new Date(y.lastTradeTimeMs).toISOString(),
    marketState: resolveMarketState(instrument, y.lastTradeTimeMs),
    volume24h: y.volume24h,
  };
  quoteCache.set(cacheKey, { expiresAt: now + CACHE_TTL_QUOTE_MS, data: quote });
  return quote;
}

export async function getScannerData(
  timeframe: Timeframe,
  preset: StrategyPreset,
  bypassCache = false,
): Promise<ScannerResponse> {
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

      let trendLabel: ScannerRow['trendLabel'] = 'Range';
      if (ema21 !== null && ema50 !== null) {
        const diffPct = ((ema21 - ema50) / ema50) * 100;
        if (diffPct > 0.25) trendLabel = 'Uptrend';
        else if (diffPct < -0.25) trendLabel = 'Downtrend';
      }

      const row: ScannerRow = {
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
        trendLabel,
      };
      return row;
    }),
  );

  const rows: ScannerRow[] = [];
  const failedSymbols: string[] = [];

  results.forEach((res, idx) => {
    if (res.status === 'fulfilled') {
      rows.push(res.value);
    } else {
      failedSymbols.push(WATCHLIST[idx].displaySymbol);
    }
  });

  // Sort strongest directional setups first by |score| descending
  rows.sort((a, b) => Math.abs(b.score) - Math.abs(a.score));

  const rsiValues = rows.map((r) => r.rsi14).filter((v): v is number => v !== null && Number.isFinite(v));
  const avgRsi = rsiValues.length > 0 ? rsiValues.reduce((a, b) => a + b, 0) / rsiValues.length : null;

  const response: ScannerResponse = {
    timeframe,
    fetchedAt: new Date().toISOString(),
    rows,
    failedSymbols,
    breadth: {
      total: rows.length,
      longCount: rows.filter((r) => r.action === 'LONG').length,
      shortCount: rows.filter((r) => r.action === 'SHORT').length,
      neutralCount: rows.filter((r) => r.action === 'NEUTRAL').length,
      avgRsi,
    },
  };

  if (rows.length > 0) {
    scannerCache.set(cacheKey, { expiresAt: now + CACHE_TTL_SCANNER_MS, data: response });
  }
  return response;
}

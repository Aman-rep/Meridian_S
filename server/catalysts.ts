import {
  analyzeHeadlineSentiment,
  computeMacroRegime,
  decodeHtmlEntities,
  sanitizeExternalUrl,
  stripPublisherSuffix,
} from '../src/lib/catalysts';
import { resolveInstrument } from '../src/lib/markets';
import {
  CatalystsResponse,
  FearGreedReading,
  InstrumentMeta,
  MacroDriver,
  NewsItem,
  NewsSentiment,
} from '../src/lib/types';

const CATALYSTS_CACHE_TTL_MS = 90_000;
const FETCH_TIMEOUT_MS = 7_000;

interface CacheEntry<T> {
  expiresAt: number;
  data: T;
}

const catalystsCache = new Map<string, CacheEntry<CatalystsResponse>>();

function getAlpacaCreds(): { key: string; secret: string } | null {
  const key = process.env.ALPACA_API_KEY?.trim();
  const secret = process.env.ALPACA_API_SECRET?.trim();
  if (!key || !secret) return null;
  return { key, secret };
}

function buildGoogleNewsQuery(instrument: InstrumentMeta): string {
  if (instrument.providerKind === 'crypto') {
    const base = instrument.symbol.split('-')[0];
    return `${instrument.name} ${base} crypto price when:7d`;
  }
  if (instrument.symbol === 'GC=F') {
    return 'gold price XAU Federal Reserve when:7d';
  }
  if (instrument.symbol === 'EURUSD=X') {
    return 'EUR USD euro dollar forex ECB Fed when:7d';
  }
  return `${instrument.symbol} ${instrument.name.replace(/Corp\.|Inc\.|ETF|SPDR|Invesco/gi, '').trim()} stock when:7d`;
}

function parseGoogleNewsRss(xml: string, scope: 'ASSET' | 'MACRO', limit: number): NewsItem[] {
  const matches = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)];
  const items: NewsItem[] = [];

  for (const m of matches) {
    const block = m[1];
    const rawTitle = block.match(/<title>([\s\S]*?)<\/title>/)?.[1] ?? '';
    const rawLink = block.match(/<link>([\s\S]*?)<\/link>/)?.[1] ?? '';
    const rawPubDate = block.match(/<pubDate>([\s\S]*?)<\/pubDate>/)?.[1] ?? '';
    const rawSource = block.match(/<source[^>]*>([\s\S]*?)<\/source>/)?.[1] ?? '';

    const publisher = decodeHtmlEntities(rawSource) || 'Market News';
    const title = stripPublisherSuffix(decodeHtmlEntities(rawTitle), publisher);
    const url = sanitizeExternalUrl(decodeHtmlEntities(rawLink));
    if (!title || !url) continue;

    const parsedDate = Date.parse(decodeHtmlEntities(rawPubDate));
    const publishedAt = Number.isFinite(parsedDate)
      ? new Date(parsedDate).toISOString()
      : new Date().toISOString();

    const analysis = analyzeHeadlineSentiment(title);
    items.push({
      id: `gn-${scope}-${items.length}-${Buffer.from(title.slice(0, 24)).toString('base64url')}`,
      title,
      url,
      publisher,
      publishedAt,
      scope,
      sourceFeed: 'google-news',
      sentiment: analysis.sentiment,
      sentimentScore: analysis.score,
      impact: analysis.impact,
      category: analysis.category,
    });
    if (items.length >= limit) break;
  }

  return items;
}

async function fetchGoogleNews(query: string, scope: 'ASSET' | 'MACRO', limit: number): Promise<NewsItem[]> {
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(
    query,
  )}&hl=en-US&gl=US&ceid=US:en`;
  const res = await fetch(url, {
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    headers: {
      Accept: 'application/rss+xml, application/xml, text/xml',
      'User-Agent': 'MeridianSignal/1.0',
    },
  });
  if (!res.ok) {
    throw new Error(`Google News RSS HTTP ${res.status}`);
  }
  const xml = await res.text();
  return parseGoogleNewsRss(xml, scope, limit);
}

async function fetchAlpacaNews(instrument: InstrumentMeta, limit: number): Promise<NewsItem[]> {
  const creds = getAlpacaCreds();
  if (!creds) return [];
  if (instrument.symbol.endsWith('=F') || instrument.symbol.endsWith('=X')) return [];

  const alpacaSymbol =
    instrument.providerKind === 'crypto'
      ? instrument.symbol.replace('-', '')
      : instrument.symbol;
  if (!/^[A-Z0-9.\-]{1,12}$/.test(alpacaSymbol)) return [];

  const url = `https://data.alpaca.markets/v1beta1/news?symbols=${encodeURIComponent(
    alpacaSymbol,
  )}&limit=${limit}&sort=desc`;

  const res = await fetch(url, {
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    headers: {
      Accept: 'application/json',
      'APCA-API-KEY-ID': creds.key,
      'APCA-API-SECRET-KEY': creds.secret,
    },
  });
  if (!res.ok) {
    throw new Error(`Alpaca news HTTP ${res.status}`);
  }

  const payload = (await res.json()) as {
    news?: Array<{
      id?: number;
      headline?: string;
      url?: string;
      source?: string;
      created_at?: string;
    }>;
  };
  if (!Array.isArray(payload.news)) return [];

  const items: NewsItem[] = [];
  for (const row of payload.news) {
    const title = row.headline ? decodeHtmlEntities(row.headline) : '';
    const urlStr = row.url ? sanitizeExternalUrl(row.url) : '';
    if (!title || !urlStr) continue;
    const publishedAt =
      row.created_at && Number.isFinite(Date.parse(row.created_at))
        ? new Date(Date.parse(row.created_at)).toISOString()
        : new Date().toISOString();
    const analysis = analyzeHeadlineSentiment(title);
    items.push({
      id: `alp-${String(row.id ?? items.length)}`,
      title,
      url: urlStr,
      publisher: row.source?.trim() || 'Alpaca News',
      publishedAt,
      scope: 'ASSET',
      sourceFeed: 'alpaca',
      sentiment: analysis.sentiment,
      sentimentScore: analysis.score,
      impact: analysis.impact,
      category: analysis.category,
    });
  }
  return items;
}

function dedupeAndSortNews(items: NewsItem[], limit: number): NewsItem[] {
  const seen = new Set<string>();
  const out: NewsItem[] = [];
  const sorted = [...items].sort(
    (a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt),
  );

  for (const item of sorted) {
    const key = item.title
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '')
      .slice(0, 56);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(item);
    if (out.length >= limit) break;
  }
  return out;
}

async function fetchYahooMacroQuote(
  symbol: string,
): Promise<{ price: number; prevClose: number } | null> {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
    symbol,
  )}?range=5d&interval=1d`;
  const res = await fetch(url, {
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    headers: { Accept: 'application/json', 'User-Agent': 'Mozilla/5.0' },
  });
  if (!res.ok) return null;
  const data = (await res.json()) as {
    chart?: {
      result?: Array<{
        meta?: { regularMarketPrice?: number; chartPreviousClose?: number; previousClose?: number };
      }>;
    };
  };
  const meta = data.chart?.result?.[0]?.meta;
  const price = meta?.regularMarketPrice;
  const prevClose = meta?.chartPreviousClose ?? meta?.previousClose;
  if (
    typeof price !== 'number' ||
    !Number.isFinite(price) ||
    typeof prevClose !== 'number' ||
    !Number.isFinite(prevClose) ||
    prevClose <= 0
  ) {
    return null;
  }
  return { price, prevClose };
}

async function fetchMacroDrivers(): Promise<MacroDriver[]> {
  const specs: Array<{
    id: MacroDriver['id'];
    symbol: string;
    name: string;
    unit: string;
  }> = [
    { id: 'vix', symbol: '^VIX', name: 'VIX Volatility', unit: '' },
    { id: 'dxy', symbol: 'DX-Y.NYB', name: 'US Dollar Index', unit: '' },
    { id: 'tnx', symbol: '^TNX', name: 'US 10Y Yield', unit: '%' },
    { id: 'oil', symbol: 'CL=F', name: 'WTI Crude Oil', unit: '$' },
  ];

  const results = await Promise.allSettled(
    specs.map(async (spec) => {
      const q = await fetchYahooMacroQuote(spec.symbol);
      if (!q) return null;
      const change = q.price - q.prevClose;
      const changePercent = (change / q.prevClose) * 100;

      let signal: MacroDriver['signal'] = 'NEUTRAL';
      let impactNote = 'Neutral cross-asset influence.';

      if (spec.id === 'vix') {
        if (q.price >= 22 || changePercent >= 8) {
          signal = 'HEADWIND';
          impactNote = 'Rising volatility signals hedging demand and risk-off stress.';
        } else if (q.price <= 17 && changePercent <= -5) {
          signal = 'TAILWIND';
          impactNote = 'Calm volatility supports trend continuation across equities and crypto.';
        } else {
          impactNote = 'Implied volatility sits in a normal trading range.';
        }
      } else if (spec.id === 'dxy') {
        if (changePercent >= 0.4 || q.price >= 106) {
          signal = 'HEADWIND';
          impactNote = 'Stronger USD typically pressures crypto, gold, EUR/USD, and multinationals.';
        } else if (changePercent <= -0.4) {
          signal = 'TAILWIND';
          impactNote = 'Softer USD eases global liquidity conditions for risk assets and gold.';
        } else {
          impactNote = 'Dollar is steady; limited currency drag on global assets.';
        }
      } else if (spec.id === 'tnx') {
        if (q.price >= 4.5 || changePercent >= 1.5) {
          signal = 'HEADWIND';
          impactNote = 'Elevated yields weigh on growth stocks, tech valuations, and crypto.';
        } else if (changePercent <= -1.5) {
          signal = 'TAILWIND';
          impactNote = 'Easing Treasury yields provide valuation relief for risk assets.';
        } else {
          impactNote = 'Rates remain stable relative to recent sessions.';
        }
      } else if (spec.id === 'oil') {
        if (changePercent >= 3.0) {
          signal = 'HEADWIND';
          impactNote = 'Sharply higher crude adds inflation pressure and rate-hike risk.';
        } else if (changePercent <= -3.0) {
          signal = 'TAILWIND';
          impactNote = 'Lower crude helps ease headline inflation expectations.';
        } else {
          impactNote = 'Energy prices are contained with modest inflation spillover.';
        }
      }

      const driver: MacroDriver = {
        id: spec.id,
        symbol: spec.symbol,
        name: spec.name,
        value: q.price,
        change,
        changePercent,
        unit: spec.unit,
        signal,
        impactNote,
      };
      return driver;
    }),
  );

  return results
    .map((r) => (r.status === 'fulfilled' ? r.value : null))
    .filter((d): d is MacroDriver => d !== null);
}

async function fetchFearGreed(): Promise<FearGreedReading | null> {
  const res = await fetch('https://api.alternative.me/fng/?limit=1', {
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) return null;
  const payload = (await res.json()) as {
    data?: Array<{ value?: string; value_classification?: string; timestamp?: string }>;
  };
  const entry = payload.data?.[0];
  if (!entry) return null;
  const value = Number(entry.value);
  if (!Number.isFinite(value)) return null;
  const ts = Number(entry.timestamp);
  return {
    value,
    classification: entry.value_classification || 'Neutral',
    updatedAt: Number.isFinite(ts) && ts > 0 ? new Date(ts * 1000).toISOString() : new Date().toISOString(),
  };
}

export async function getMarketCatalysts(
  rawSymbol: string,
  bypassCache = false,
): Promise<CatalystsResponse> {
  const instrument = resolveInstrument(rawSymbol);
  if (!instrument) {
    throw new Error('Invalid ticker symbol.');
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
    fetchGoogleNews(buildGoogleNewsQuery(instrument), 'ASSET', 10),
    fetchGoogleNews(
      'Federal Reserve OR inflation OR CPI OR interest rates OR tariffs OR Treasury yields when:7d',
      'MACRO',
      8,
    ),
    fetchMacroDrivers(),
    fetchFearGreed(),
  ]);

  const combinedAssetRaw: NewsItem[] = [
    ...(alpacaRes.status === 'fulfilled' ? alpacaRes.value : []),
    ...(googleAssetRes.status === 'fulfilled' ? googleAssetRes.value : []),
  ];
  const assetNews = dedupeAndSortNews(combinedAssetRaw, 10);
  const macroNews = dedupeAndSortNews(
    googleMacroRes.status === 'fulfilled' ? googleMacroRes.value : [],
    8,
  );
  const macroDrivers = driversRes.status === 'fulfilled' ? driversRes.value : [];
  const fearGreed = fgRes.status === 'fulfilled' ? fgRes.value : null;

  const allScored = [...assetNews, ...macroNews];
  const bullishCount = allScored.filter((n) => n.sentiment === 'BULLISH').length;
  const bearishCount = allScored.filter((n) => n.sentiment === 'BEARISH').length;
  const neutralCount = allScored.filter((n) => n.sentiment === 'NEUTRAL').length;
  const highImpactCount = allScored.filter((n) => n.impact === 'HIGH').length;

  // Weight asset headlines 1.5x higher than broad macro when calculating the symbol's news sentiment score
  let weightedSum = 0;
  let weightTotal = 0;
  for (const item of assetNews) {
    const w = item.impact === 'HIGH' ? 2.0 : item.impact === 'MEDIUM' ? 1.5 : 1.0;
    weightedSum += item.sentimentScore * w * 1.4;
    weightTotal += w * 1.4;
  }
  for (const item of macroNews) {
    const w = item.impact === 'HIGH' ? 1.5 : 1.0;
    weightedSum += item.sentimentScore * w;
    weightTotal += w;
  }
  const newsSentimentScore =
    weightTotal > 0 ? Math.max(-100, Math.min(100, Math.round(weightedSum / weightTotal))) : 0;
  const newsSentimentLabel: NewsSentiment =
    newsSentimentScore >= 12 ? 'BULLISH' : newsSentimentScore <= -12 ? 'BEARISH' : 'NEUTRAL';

  const macro = computeMacroRegime(macroDrivers, fearGreed);

  const response: CatalystsResponse = {
    symbol: instrument.symbol,
    displaySymbol: instrument.displaySymbol,
    fetchedAt: new Date().toISOString(),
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
    macroNews,
  };

  catalystsCache.set(cacheKey, { expiresAt: now + CATALYSTS_CACHE_TTL_MS, data: response });
  return response;
}

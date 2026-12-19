import { InstrumentMeta, Timeframe } from './types';

export const TIMEFRAMES: { value: Timeframe; label: string; description: string }[] = [
  { value: '15m', label: '15m', description: 'Intraday scalping & momentum' },
  { value: '1h', label: '1H', description: 'Short-term swing structure' },
  { value: '4h', label: '4H', description: 'Multi-day swing setups' },
  { value: '1d', label: '1D', description: 'Daily positional trends' },
  { value: '1w', label: '1W', description: 'Macro weekly regimes' },
];

export const WATCHLIST: InstrumentMeta[] = [
  {
    symbol: 'BTC-USD',
    displaySymbol: 'BTC/USD',
    name: 'Bitcoin',
    assetClass: 'Crypto',
    providerKind: 'crypto',
    binanceSymbol: 'BTCUSDT',
    coinbaseProduct: 'BTC-USD',
    krakenPair: 'XBTUSD',
    quoteCurrency: 'USD',
    decimals: 2,
  },
  {
    symbol: 'ETH-USD',
    displaySymbol: 'ETH/USD',
    name: 'Ethereum',
    assetClass: 'Crypto',
    providerKind: 'crypto',
    binanceSymbol: 'ETHUSDT',
    coinbaseProduct: 'ETH-USD',
    krakenPair: 'ETHUSD',
    quoteCurrency: 'USD',
    decimals: 2,
  },
  {
    symbol: 'SOL-USD',
    displaySymbol: 'SOL/USD',
    name: 'Solana',
    assetClass: 'Crypto',
    providerKind: 'crypto',
    binanceSymbol: 'SOLUSDT',
    coinbaseProduct: 'SOL-USD',
    krakenPair: 'SOLUSD',
    quoteCurrency: 'USD',
    decimals: 2,
  },
  {
    symbol: 'XRP-USD',
    displaySymbol: 'XRP/USD',
    name: 'XRP',
    assetClass: 'Crypto',
    providerKind: 'crypto',
    binanceSymbol: 'XRPUSDT',
    coinbaseProduct: 'XRP-USD',
    krakenPair: 'XRPUSD',
    quoteCurrency: 'USD',
    decimals: 4,
  },
  {
    symbol: 'LINK-USD',
    displaySymbol: 'LINK/USD',
    name: 'Chainlink',
    assetClass: 'Crypto',
    providerKind: 'crypto',
    binanceSymbol: 'LINKUSDT',
    coinbaseProduct: 'LINK-USD',
    krakenPair: 'LINKUSD',
    quoteCurrency: 'USD',
    decimals: 3,
  },
  {
    symbol: 'AVAX-USD',
    displaySymbol: 'AVAX/USD',
    name: 'Avalanche',
    assetClass: 'Crypto',
    providerKind: 'crypto',
    binanceSymbol: 'AVAXUSDT',
    coinbaseProduct: 'AVAX-USD',
    krakenPair: 'AVAXUSD',
    quoteCurrency: 'USD',
    decimals: 2,
  },
  {
    symbol: 'NVDA',
    displaySymbol: 'NVDA',
    name: 'NVIDIA Corp.',
    assetClass: 'Equities',
    providerKind: 'yahoo',
    yahooSymbol: 'NVDA',
    quoteCurrency: 'USD',
    decimals: 2,
  },
  {
    symbol: 'AAPL',
    displaySymbol: 'AAPL',
    name: 'Apple Inc.',
    assetClass: 'Equities',
    providerKind: 'yahoo',
    yahooSymbol: 'AAPL',
    quoteCurrency: 'USD',
    decimals: 2,
  },
  {
    symbol: 'MSFT',
    displaySymbol: 'MSFT',
    name: 'Microsoft Corp.',
    assetClass: 'Equities',
    providerKind: 'yahoo',
    yahooSymbol: 'MSFT',
    quoteCurrency: 'USD',
    decimals: 2,
  },
  {
    symbol: 'TSLA',
    displaySymbol: 'TSLA',
    name: 'Tesla Inc.',
    assetClass: 'Equities',
    providerKind: 'yahoo',
    yahooSymbol: 'TSLA',
    quoteCurrency: 'USD',
    decimals: 2,
  },
  {
    symbol: 'AMD',
    displaySymbol: 'AMD',
    name: 'Advanced Micro Devices',
    assetClass: 'Equities',
    providerKind: 'yahoo',
    yahooSymbol: 'AMD',
    quoteCurrency: 'USD',
    decimals: 2,
  },
  {
    symbol: 'SPY',
    displaySymbol: 'SPY',
    name: 'SPDR S&P 500 ETF',
    assetClass: 'ETFs & Macro',
    providerKind: 'yahoo',
    yahooSymbol: 'SPY',
    quoteCurrency: 'USD',
    decimals: 2,
  },
  {
    symbol: 'QQQ',
    displaySymbol: 'QQQ',
    name: 'Invesco QQQ Trust',
    assetClass: 'ETFs & Macro',
    providerKind: 'yahoo',
    yahooSymbol: 'QQQ',
    quoteCurrency: 'USD',
    decimals: 2,
  },
  {
    symbol: 'GC=F',
    displaySymbol: 'GOLD',
    name: 'Gold Futures',
    assetClass: 'ETFs & Macro',
    providerKind: 'yahoo',
    yahooSymbol: 'GC=F',
    quoteCurrency: 'USD',
    decimals: 2,
  },
  {
    symbol: 'EURUSD=X',
    displaySymbol: 'EUR/USD',
    name: 'Euro / US Dollar',
    assetClass: 'ETFs & Macro',
    providerKind: 'yahoo',
    yahooSymbol: 'EURUSD=X',
    quoteCurrency: 'USD',
    decimals: 4,
  },
];

export const WATCHLIST_BY_SYMBOL = new Map<string, InstrumentMeta>(
  WATCHLIST.map((item) => [item.symbol.toUpperCase(), item]),
);

const SAFE_TICKER_PATTERN = /^[A-Z0-9][A-Z0-9.\-=^]{0,14}$/;

export function isValidSymbol(raw: string): boolean {
  const normalized = raw.trim().toUpperCase();
  return SAFE_TICKER_PATTERN.test(normalized);
}

export function resolveInstrument(rawSymbol: string): InstrumentMeta | null {
  const normalized = rawSymbol.trim().toUpperCase();
  if (!isValidSymbol(normalized)) return null;

  const known = WATCHLIST_BY_SYMBOL.get(normalized);
  if (known) return known;

  // Support custom crypto pair format like ADA-USD, DOGE-USD, SUI-USD
  if (/^[A-Z0-9]{2,8}-USD$/.test(normalized)) {
    const base = normalized.replace('-USD', '');
    return {
      symbol: normalized,
      displaySymbol: `${base}/USD`,
      name: `${base} Spot`,
      assetClass: 'Crypto',
      providerKind: 'crypto',
      binanceSymbol: `${base}USDT`,
      coinbaseProduct: normalized,
      quoteCurrency: 'USD',
      decimals: 4,
    };
  }

  // Fallback: Yahoo Finance symbol (stocks, ETFs, FX pairs, indices)
  const isFx = normalized.endsWith('=X');
  return {
    symbol: normalized,
    displaySymbol: normalized.replace('=X', '').replace('=F', ''),
    name: normalized,
    assetClass: isFx || normalized.endsWith('=F') ? 'ETFs & Macro' : 'Equities',
    providerKind: 'yahoo',
    yahooSymbol: normalized,
    quoteCurrency: 'USD',
    decimals: isFx ? 4 : 2,
  };
}

export function inferDecimals(price: number, fallbackDecimals = 2): number {
  if (!Number.isFinite(price) || price <= 0) return fallbackDecimals;
  if (fallbackDecimals >= 4 && price < 10) return 4;
  if (price >= 1000) return 2;
  if (price >= 10) return 2;
  if (price >= 1) return 3;
  if (price >= 0.05) return 4;
  return 5;
}

export function formatPrice(value: number | null | undefined, decimals = 2): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  const d = inferDecimals(Math.abs(value), decimals);
  return value.toLocaleString('en-US', {
    minimumFractionDigits: d,
    maximumFractionDigits: d,
  });
}

export function formatSignedPercent(value: number | null | undefined, digits = 2): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  const sign = value > 0 ? '+' : '';
  return `${sign}${value.toFixed(digits)}%`;
}

export function formatCompactNumber(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  const abs = Math.abs(value);
  if (abs >= 1e9) return `${(value / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${(value / 1e6).toFixed(2)}M`;
  if (abs >= 1e3) return `${(value / 1e3).toFixed(1)}K`;
  return value.toFixed(0);
}

export function formatCandleTime(timestampMs: number, timeframe: Timeframe): string {
  const date = new Date(timestampMs);
  if (timeframe === '1d' || timeframe === '1w') {
    return date.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      timeZone: 'UTC',
    });
  }
  return date.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'UTC',
  });
}

export function formatAxisTime(timestampMs: number, timeframe: Timeframe): string {
  const date = new Date(timestampMs);
  if (timeframe === '1d' || timeframe === '1w') {
    return date.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      timeZone: 'UTC',
    });
  }
  if (timeframe === '15m') {
    return date.toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone: 'UTC',
    });
  }
  return date.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    hour12: false,
    timeZone: 'UTC',
  });
}

export function getSourceDisplayName(source: string): string {
  switch (source) {
    case 'alpaca':
      return 'Alpaca Market Data';
    case 'polygon':
      return 'Massive (Polygon.io)';
    case 'binance':
      return 'Binance Market Data';
    case 'coinbase':
      return 'Coinbase Exchange';
    case 'kraken':
      return 'Kraken Public Feed';
    case 'yahoo':
      return 'Yahoo Finance';
    default:
      return source;
  }
}

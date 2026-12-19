import { useCallback, useEffect, useState } from 'react';
import { PanelLeft, RefreshCw } from 'lucide-react';
import { BacktestView } from './components/BacktestView';
import { CatalystsView } from './components/CatalystsView';
import { MarketCatalystsCard } from './components/MarketCatalystsCard';
import { MarketChart } from './components/MarketChart';
import { MethodologyView } from './components/MethodologyView';
import { ScannerView } from './components/ScannerView';
import { FactorBreakdown, TradePlanPanel } from './components/TradePlanPanel';
import { WatchlistSidebar } from './components/WatchlistSidebar';
import {
  TIMEFRAMES,
  formatCompactNumber,
  formatPrice,
  formatSignedPercent,
  getSourceDisplayName,
} from './lib/markets';
import { STRATEGY_PRESETS } from './lib/signals';
import {
  AutoTraderStatusResponse,
  BrokerStatusResponse,
  CatalystsResponse,
  LiveQuoteResponse,
  MarketDataResponse,
  ScannerResponse,
  StrategyPreset,
  Timeframe,
} from './lib/types';

type ActiveView = 'chart' | 'scanner' | 'backtest' | 'news' | 'methodology';

const STORAGE_KEY_SYMBOL = 'meridian_selected_symbol';
const STORAGE_KEY_TIMEFRAME = 'meridian_selected_timeframe';
const STORAGE_KEY_PRESET = 'meridian_selected_preset';

export default function App() {
  const [activeView, setActiveView] = useState<ActiveView>('chart');
  const [selectedSymbol, setSelectedSymbol] = useState<string>(() => {
    try {
      return localStorage.getItem(STORAGE_KEY_SYMBOL) || 'BTC-USD';
    } catch {
      return 'BTC-USD';
    }
  });
  const [timeframe, setTimeframe] = useState<Timeframe>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_TIMEFRAME) as Timeframe | null;
      return saved && ['15m', '1h', '4h', '1d', '1w'].includes(saved) ? saved : '1h';
    } catch {
      return '1h';
    }
  });
  const [preset, setPreset] = useState<StrategyPreset>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_PRESET) as StrategyPreset | null;
      return saved && ['balanced', 'trend', 'mean_reversion'].includes(saved) ? saved : 'balanced';
    } catch {
      return 'balanced';
    }
  });

  const [autoRefresh, setAutoRefresh] = useState<boolean>(true);
  const [useOptimalPlan, setUseOptimalPlan] = useState<boolean>(false);
  const [mobileWatchlistOpen, setMobileWatchlistOpen] = useState<boolean>(false);

  const [marketData, setMarketData] = useState<MarketDataResponse | null>(null);
  const [marketLoading, setMarketLoading] = useState<boolean>(true);
  const [marketError, setMarketError] = useState<string | null>(null);

  const [scannerData, setScannerData] = useState<ScannerResponse | null>(null);
  const [scannerLoading, setScannerLoading] = useState<boolean>(true);
  const [scannerError, setScannerError] = useState<string | null>(null);

  const [catalystsData, setCatalystsData] = useState<CatalystsResponse | null>(null);
  const [catalystsLoading, setCatalystsLoading] = useState<boolean>(true);
  const [catalystsError, setCatalystsError] = useState<string | null>(null);

  const [brokerStatus, setBrokerStatus] = useState<BrokerStatusResponse | null>(null);
  const [brokerLoading, setBrokerLoading] = useState<boolean>(true);
  const [autoTraderStatus, setAutoTraderStatus] = useState<AutoTraderStatusResponse | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_SYMBOL, selectedSymbol);
      localStorage.setItem(STORAGE_KEY_TIMEFRAME, timeframe);
      localStorage.setItem(STORAGE_KEY_PRESET, preset);
    } catch {
      // Ignore storage quota errors
    }
  }, [selectedSymbol, timeframe, preset]);

  const fetchMarket = useCallback(
    async (
      symbol: string,
      tf: Timeframe,
      pr: StrategyPreset,
      bypassCache = false,
      silent = false,
    ) => {
      if (!silent) {
        setMarketLoading(true);
        setMarketError(null);
      }
      try {
        const params = new URLSearchParams({
          symbol,
          timeframe: tf,
          preset: pr,
        });
        if (bypassCache) params.set('refresh', '1');
        const res = await fetch(`/api/market/ohlcv?${params.toString()}`);
        const payload = (await res.json()) as MarketDataResponse & { error?: string };
        if (!res.ok) {
          throw new Error(payload.error || `Failed to load market data (HTTP ${res.status})`);
        }
        setMarketData(payload);
        setMarketError(null);
      } catch (err) {
        if (!silent) {
          setMarketError(err instanceof Error ? err.message : 'Unable to reach market data server.');
        }
      } finally {
        if (!silent) {
          setMarketLoading(false);
        }
      }
    },
    [],
  );

  const fetchScanner = useCallback(
    async (tf: Timeframe, pr: StrategyPreset, bypassCache = false, silent = false) => {
      if (!silent) {
        setScannerLoading(true);
        setScannerError(null);
      }
      try {
        const params = new URLSearchParams({ timeframe: tf, preset: pr });
        if (bypassCache) params.set('refresh', '1');
        const res = await fetch(`/api/market/scanner?${params.toString()}`);
        const payload = (await res.json()) as ScannerResponse & { error?: string };
        if (!res.ok) {
          throw new Error(payload.error || `Failed to scan markets (HTTP ${res.status})`);
        }
        setScannerData(payload);
        setScannerError(null);
      } catch (err) {
        if (!silent) {
          setScannerError(err instanceof Error ? err.message : 'Unable to scan markets.');
        }
      } finally {
        if (!silent) {
          setScannerLoading(false);
        }
      }
    },
    [],
  );

  const fetchCatalysts = useCallback(
    async (symbol: string, bypassCache = false, silent = false) => {
      if (!silent) {
        setCatalystsLoading(true);
        setCatalystsError(null);
      }
      try {
        const params = new URLSearchParams({ symbol });
        if (bypassCache) params.set('refresh', '1');
        const res = await fetch(`/api/market/catalysts?${params.toString()}`);
        const payload = (await res.json()) as CatalystsResponse & { error?: string };
        if (!res.ok) {
          throw new Error(payload.error || `Failed to load news & macro (HTTP ${res.status})`);
        }
        setCatalystsData(payload);
        setCatalystsError(null);
      } catch (err) {
        if (!silent) {
          setCatalystsError(err instanceof Error ? err.message : 'Unable to load market news.');
        }
      } finally {
        if (!silent) {
          setCatalystsLoading(false);
        }
      }
    },
    [],
  );

  const fetchBrokerStatus = useCallback(async () => {
    setBrokerLoading(true);
    try {
      const res = await fetch('/api/broker/exness/status');
      const payload = (await res.json()) as BrokerStatusResponse;
      if (res.ok) {
        setBrokerStatus(payload);
      }
    } catch {
      setBrokerStatus({
        configured: false,
        connected: false,
        mode: 'none',
        broker: 'Exness MT5 (Free EA Bridge)',
        region: null,
        accountIdMasked: null,
        state: 'ERROR',
        fetchedAt: new Date().toISOString(),
        account: null,
        positions: [],
        error: 'Unable to check Exness broker status right now.',
      });
    } finally {
      setBrokerLoading(false);
    }
  }, []);

  const fetchAutoTraderStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/broker/exness/autotrader');
      if (res.ok) {
        const payload = (await res.json()) as AutoTraderStatusResponse;
        setAutoTraderStatus(payload);
      }
    } catch {
      // Ignore transient Auto-Trader poll errors
    }
  }, []);

  // Load selected symbol data
  useEffect(() => {
    void fetchMarket(selectedSymbol, timeframe, preset, false, false);
  }, [selectedSymbol, timeframe, preset, fetchMarket]);

  // Load watchlist & scanner overview
  useEffect(() => {
    void fetchScanner(timeframe, preset, false, false);
  }, [timeframe, preset, fetchScanner]);

  // Load news & macro catalysts for selected symbol
  useEffect(() => {
    void fetchCatalysts(selectedSymbol, false, false);
    const id = window.setInterval(() => {
      void fetchCatalysts(selectedSymbol, false, true);
    }, 120_000);
    return () => window.clearInterval(id);
  }, [selectedSymbol, fetchCatalysts]);

  // Check Exness MT5 bridge & Auto-Trader status on mount, and poll while active
  useEffect(() => {
    void fetchBrokerStatus();
    void fetchAutoTraderStatus();
  }, [fetchBrokerStatus, fetchAutoTraderStatus]);

  useEffect(() => {
    if (brokerStatus?.mode !== 'mt5-bridge') return;
    const id = window.setInterval(async () => {
      try {
        const res = await fetch('/api/broker/exness/status');
        if (!res.ok) return;
        const payload = (await res.json()) as BrokerStatusResponse;
        setBrokerStatus(payload);
      } catch {
        // Ignore transient poll errors
      }
    }, 5_000);
    return () => window.clearInterval(id);
  }, [brokerStatus?.mode]);

  useEffect(() => {
    if (!autoTraderStatus?.config.enabled) return;
    const id = window.setInterval(() => {
      void fetchAutoTraderStatus();
    }, 10_000);
    return () => window.clearInterval(id);
  }, [autoTraderStatus?.config.enabled, fetchAutoTraderStatus]);

  // Fast 3-second real-time spot quote ticking (updates price, change, and forming candle silently)
  useEffect(() => {
    if (!autoRefresh) return;
    let cancelled = false;
    const id = window.setInterval(async () => {
      try {
        const res = await fetch(`/api/market/quote?symbol=${encodeURIComponent(selectedSymbol)}`);
        if (!res.ok || cancelled) return;
        const quote = (await res.json()) as LiveQuoteResponse;
        if (cancelled || !Number.isFinite(quote.price) || quote.price <= 0) return;

        setMarketData((prev) => {
          if (!prev || prev.instrument.symbol.toUpperCase() !== quote.symbol.toUpperCase()) {
            return prev;
          }
          const updatedCandles = prev.candles.length > 0 ? [...prev.candles] : prev.candles;
          if (updatedCandles.length > 0) {
            const last = { ...updatedCandles[updatedCandles.length - 1] };
            last.close = quote.price;
            if (quote.price > last.high) last.high = quote.price;
            if (quote.price < last.low) last.low = quote.price;
            updatedCandles[updatedCandles.length - 1] = last;
          }
          const change = quote.price - prev.previousClose;
          const changePercent = prev.previousClose > 0 ? (change / prev.previousClose) * 100 : 0;
          return {
            ...prev,
            price: quote.price,
            change,
            changePercent,
            high24h: Math.max(prev.high24h, quote.price),
            low24h: Math.min(prev.low24h, quote.price),
            volume24h: quote.volume24h ?? prev.volume24h,
            lastTradeTime: quote.lastTradeTime,
            marketState: quote.marketState,
            fetchedAt: new Date().toISOString(),
            candles: updatedCandles,
          };
        });
        setScannerData((prev) => {
          if (!prev) return prev;
          const idx = prev.rows.findIndex(
            (r) => r.instrument.symbol.toUpperCase() === quote.symbol.toUpperCase(),
          );
          if (idx === -1) return prev;
          const rows = [...prev.rows];
          const existing = rows[idx];
          const nextChangePercent =
            existing.price > 0 && Number.isFinite(existing.changePercent)
              ? (() => {
                  const base = existing.price / (1 + existing.changePercent / 100);
                  return base > 0 ? ((quote.price - base) / base) * 100 : existing.changePercent;
                })()
              : existing.changePercent;
          rows[idx] = {
            ...existing,
            price: quote.price,
            changePercent: nextChangePercent,
          };
          return { ...prev, rows };
        });
      } catch {
        // Ignore transient quote tick errors
      }
    }, 3_000);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [autoRefresh, selectedSymbol]);

  // Silent full candle & indicator refresh every 15s (scanner every 20s)
  useEffect(() => {
    if (!autoRefresh) return;
    const ohlcvId = window.setInterval(() => {
      void fetchMarket(selectedSymbol, timeframe, preset, true, true);
    }, 15_000);
    const scannerId = window.setInterval(() => {
      void fetchScanner(timeframe, preset, true, true);
    }, 20_000);
    return () => {
      window.clearInterval(ohlcvId);
      window.clearInterval(scannerId);
    };
  }, [autoRefresh, selectedSymbol, timeframe, preset, fetchMarket, fetchScanner]);

  // Reset scroll to top whenever switching top-level views so headings are never tucked under the sticky header
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [activeView]);

  const handleManualRefresh = () => {
    void fetchMarket(selectedSymbol, timeframe, preset, true);
    void fetchScanner(timeframe, preset, true);
    void fetchCatalysts(selectedSymbol, true);
    void fetchBrokerStatus();
    void fetchAutoTraderStatus();
  };

  const handleSelectSymbol = (symbol: string) => {
    setSelectedSymbol(symbol);
    setActiveView('chart');
  };

  const isRefreshing = marketLoading || scannerLoading;

  const navItems: { id: ActiveView; label: string }[] = [
    { id: 'chart', label: 'Chart' },
    { id: 'scanner', label: 'Scanner' },
    { id: 'backtest', label: 'Backtest' },
    { id: 'news', label: 'News' },
    { id: 'methodology', label: 'Methodology' },
  ];

  const decimals = marketData?.instrument.decimals ?? 2;

  return (
    <div className="min-h-screen bg-[#0B0F14] text-slate-100 flex flex-col">
      {/* Strict 3-Zone Top Bar */}
      <header className="sticky top-0 z-40 h-14 bg-[#0B0F14]/95 backdrop-blur border-b border-[#1E2733] px-4 sm:px-6 flex items-center justify-between gap-8">
        {/* Zone 1: Single-element brand wordmark */}
        <button
          type="button"
          onClick={() => setActiveView('chart')}
          className="text-base font-semibold tracking-tight text-slate-50 whitespace-nowrap shrink-0 hover:text-white transition-colors"
        >
          Meridian Signal
        </button>

        {/* Zone 2: Clean single-line text navigation */}
        <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-7 text-sm">
          {navItems.map((item) => {
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveView(item.id)}
                className={`py-1 font-medium transition-colors whitespace-nowrap shrink-0 border-b ${
                  active
                    ? 'text-white border-blue-500'
                    : 'text-slate-400 border-transparent hover:text-slate-100'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single primary action */}
        <div className="shrink-0">
          <button
            type="button"
            onClick={handleManualRefresh}
            disabled={isRefreshing}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-60 rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>Refresh Data</span>
          </button>
        </div>
      </header>

      {/* Mobile navigation strip — 5 natural-width tabs with zero edge clipping */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden flex items-center justify-between gap-1 px-2.5 py-2 border-b border-[#1E2733] bg-[#0E131B]"
      >
        {navItems.map((item) => {
          const active = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveView(item.id)}
              className={`px-2.5 py-1.5 text-[11px] font-medium rounded text-center transition-colors whitespace-nowrap shrink-0 ${
                active ? 'bg-[#1B2636] text-white' : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </nav>

      {/* Main Content Area */}
      {activeView === 'chart' && (
        <div className="flex flex-1 min-h-0">
          <WatchlistSidebar
            selectedSymbol={selectedSymbol}
            scannerRows={scannerData?.rows ?? []}
            scannerLoading={scannerLoading}
            onSelectSymbol={handleSelectSymbol}
            isOpenMobile={mobileWatchlistOpen}
            onCloseMobile={() => setMobileWatchlistOpen(false)}
          />

          <main className="flex-1 min-w-0 px-4 sm:px-6 py-5 space-y-5">
            {/* Active Symbol Header & Controls */}
            <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-4 pb-4 border-b border-[#1E2733]">
              <div className="min-w-0">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 min-w-0">
                    <h1 className="text-2xl font-semibold tracking-tight text-slate-50">
                      {marketData?.instrument.displaySymbol ?? selectedSymbol}
                    </h1>
                    <span className="text-sm text-slate-400">
                      {marketData?.instrument.name ?? 'Loading market…'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setMobileWatchlistOpen(true)}
                    aria-label="Open watchlist"
                    className="lg:hidden inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-200 bg-[#151D28] border border-[#253142] rounded-md whitespace-nowrap shrink-0"
                  >
                    <PanelLeft className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Markets</span>
                  </button>
                </div>

                {marketData ? (
                  <div className="mt-1.5 flex flex-wrap items-baseline gap-x-4 gap-y-1 font-mono tabular-nums">
                    <span
                      data-testid="live-price"
                      className="text-2xl font-semibold text-white"
                    >
                      {formatPrice(marketData.price, decimals)}
                    </span>
                    <span
                      className={`text-sm font-medium ${
                        marketData.changePercent >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {marketData.change >= 0 ? '+' : ''}
                      {marketData.change.toLocaleString('en-US', {
                        minimumFractionDigits: decimals,
                        maximumFractionDigits: decimals,
                      })}{' '}
                      ({formatSignedPercent(marketData.changePercent)})
                    </span>
                    <span className="font-sans text-xs text-slate-500">
                      H {formatPrice(marketData.high24h, decimals)} · L{' '}
                      {formatPrice(marketData.low24h, decimals)}
                      {(marketData.volume24h ?? marketData.volumeLatest) > 0 && (
                        <>
                          {' '}· Vol{' '}
                          {formatCompactNumber(marketData.volume24h ?? marketData.volumeLatest)}
                        </>
                      )}{' '}
                      · {getSourceDisplayName(marketData.source)}
                      {marketData.marketState === 'CLOSED' && (
                        <>
                          {' '}· Market closed (last trade{' '}
                          {new Date(marketData.lastTradeTime).toLocaleDateString('en-US', {
                            month: 'short',
                            day: 'numeric',
                          })}
                          )
                        </>
                      )}
                    </span>
                  </div>
                ) : marketError ? (
                  <p className="mt-1.5 text-sm text-rose-400">{marketError}</p>
                ) : (
                  <div className="mt-2 h-7 w-60 bg-[#151D28] rounded animate-pulse" />
                )}
              </div>

              {/* Workspace Toolbar: Timeframe, Strategy Preset, Auto-Refresh */}
              <div className="flex flex-wrap xl:flex-nowrap items-center gap-2 shrink-0">
                <div
                  className="flex items-center p-0.5 bg-[#111720] rounded-md border border-[#1E2733] shrink-0"
                  role="group"
                  aria-label="Chart timeframe"
                >
                  {TIMEFRAMES.map((tf) => (
                    <button
                      key={tf.value}
                      type="button"
                      title={tf.description}
                      onClick={() => setTimeframe(tf.value)}
                      className={`px-2.5 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                        timeframe === tf.value
                          ? 'bg-[#1E2A3A] text-white'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {tf.label}
                    </button>
                  ))}
                </div>

                <div className="shrink-0">
                  <label htmlFor="strategy-preset-select" className="sr-only">
                    Strategy preset
                  </label>
                  <select
                    id="strategy-preset-select"
                    value={preset}
                    onChange={(e) => setPreset(e.target.value as StrategyPreset)}
                    className="h-[34px] px-2.5 text-xs font-medium bg-[#111720] border border-[#1E2733] rounded-md text-slate-200 focus:border-blue-500 whitespace-nowrap"
                  >
                    {(['balanced', 'trend', 'mean_reversion'] as StrategyPreset[]).map((key) => (
                      <option key={key} value={key} className="bg-[#111720] text-slate-100">
                        {STRATEGY_PRESETS[key].label} model
                      </option>
                    ))}
                  </select>
                </div>

                <button
                  type="button"
                  onClick={() => setAutoRefresh((v) => !v)}
                  aria-pressed={autoRefresh}
                  className={`h-[34px] px-2.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
                    autoRefresh
                      ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-300'
                      : 'bg-[#111720] border-[#1E2733] text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {autoRefresh && (
                    <span
                      className="w-1.5 h-1.5 rounded-full bg-emerald-400"
                      aria-hidden="true"
                    />
                  )}
                  <span>{autoRefresh ? 'Auto-refresh on' : 'Auto-refresh'}</span>
                </button>
              </div>
            </div>

            {marketError && !marketData ? (
              <div className="bg-[#111720] border border-rose-500/30 rounded-lg p-10 text-center space-y-3">
                <h2 className="text-base font-semibold text-slate-100">
                  Could not load live market data
                </h2>
                <p className="text-sm text-rose-400 max-w-lg mx-auto">{marketError}</p>
                <button
                  type="button"
                  onClick={handleManualRefresh}
                  className="px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-500 rounded-md transition-colors"
                >
                  Try again
                </button>
              </div>
            ) : marketData ? (
              <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_328px] gap-5 items-start">
                <div className="space-y-5 min-w-0">
                  <MarketChart
                    candles={marketData.candles}
                    analysis={marketData.analysis}
                    timeframe={timeframe}
                    decimals={decimals}
                    displaySymbol={marketData.instrument.displaySymbol}
                    useOptimalPlan={useOptimalPlan}
                  />

                  <FactorBreakdown analysis={marketData.analysis} />

                  <MarketCatalystsCard
                    data={catalystsData}
                    loading={catalystsLoading}
                    error={catalystsError}
                    technicalAction={marketData.analysis.action}
                    onOpenFullView={() => setActiveView('news')}
                    onRetry={() => void fetchCatalysts(selectedSymbol, true)}
                  />

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 pt-1">
                    <span>
                      Updated{' '}
                      {new Date(marketData.fetchedAt).toLocaleTimeString('en-US', {
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                      })}{' '}
                      · {marketData.candles.length} candles analyzed
                    </span>
                    <span>Technical analysis for informational research only</span>
                  </div>
                </div>

                <div className="w-full min-w-0">
                  <TradePlanPanel
                    analysis={marketData.analysis}
                    symbol={marketData.instrument.symbol}
                    displaySymbol={marketData.instrument.displaySymbol}
                    decimals={decimals}
                    useOptimalPlan={useOptimalPlan}
                    onToggleOptimalPlan={() => setUseOptimalPlan((v) => !v)}
                    brokerStatus={brokerStatus}
                    brokerLoading={brokerLoading}
                    onRefreshBroker={() => void fetchBrokerStatus()}
                    autoTraderStatus={autoTraderStatus}
                    onAutoTraderChange={setAutoTraderStatus}
                  />
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_328px] gap-5">
                <div className="h-[540px] bg-[#111720] border border-[#1E2733] rounded-lg animate-pulse" />
                <div className="h-[540px] bg-[#111720] border border-[#1E2733] rounded-lg animate-pulse" />
              </div>
            )}
          </main>
        </div>
      )}

      {activeView === 'scanner' && (
        <main className="flex-1">
          <ScannerView
            data={scannerData}
            loading={scannerLoading}
            error={scannerError}
            timeframe={timeframe}
            onChangeTimeframe={setTimeframe}
            onSelectSymbol={handleSelectSymbol}
            onRetry={() => void fetchScanner(timeframe, preset, true)}
          />
        </main>
      )}

      {activeView === 'backtest' && (
        <main className="flex-1">
          <BacktestView
            marketData={marketData}
            loading={marketLoading}
            onChangePreset={setPreset}
          />
        </main>
      )}

      {activeView === 'news' && (
        <main className="flex-1">
          <CatalystsView
            data={catalystsData}
            loading={catalystsLoading}
            error={catalystsError}
            displaySymbol={marketData?.instrument.displaySymbol ?? selectedSymbol}
            onRefresh={() => void fetchCatalysts(selectedSymbol, true)}
          />
        </main>
      )}

      {activeView === 'methodology' && (
        <main className="flex-1">
          <MethodologyView />
        </main>
      )}
    </div>
  );
}

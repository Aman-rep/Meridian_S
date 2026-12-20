import { useEffect, useState } from 'react';
import {
  Bot,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  AUTO_TRADER_PRESETS,
  DEFAULT_AUTO_TRADER_CONFIG,
} from '../lib/autoTrader';
import { clampLotSize, mapToExnessSymbol } from '../lib/broker';
import { formatPrice } from '../lib/markets';
import { STRATEGY_PRESETS } from '../lib/signals';
import type {
  AutoTraderConfig,
  AutoTraderStatusResponse,
  BrokerOrderResult,
  BrokerStatusResponse,
  MarketAnalysis,
  StrategyPreset,
  Timeframe,
} from '../lib/types';
import { MERIDIAN_BRIDGE_MQ5 } from '../lib/mt5EaTemplate';

interface ExnessAccountCardProps {
  status: BrokerStatusResponse | null;
  loading: boolean;
  onRefresh: () => void;
  autoTraderStatus: AutoTraderStatusResponse | null;
  onAutoTraderChange: (next: AutoTraderStatusResponse) => void;
  symbol: string;
  decimals: number;
  analysis: MarketAnalysis;
  useOptimalPlan: boolean;
}

const FRIENDLY_MARKETS: { symbol: string; label: string }[] = [
  { symbol: 'BTC-USD', label: 'Bitcoin' },
  { symbol: 'ETH-USD', label: 'Ethereum' },
  { symbol: 'SOL-USD', label: 'Solana' },
  { symbol: 'XRP-USD', label: 'XRP' },
  { symbol: 'GC=F', label: 'Gold' },
  { symbol: 'EURUSD=X', label: 'EUR/USD' },
  { symbol: 'NVDA', label: 'Nvidia' },
  { symbol: 'SPY', label: 'S&P 500' },
];

const SIMPLE_SAFETY_LEVELS: {
  id: 'ultra' | 'gentle' | 'balanced' | 'offensive';
  title: string;
  subtitle: string;
  riskPercent: number;
  maxLots: number;
  maxDailyLossPercent: number;
  maxOpenPositions: number;
  minScore: number;
  accent?: 'amber';
}[] = [
  {
    id: 'ultra',
    title: 'Ultra-Safe',
    subtitle: '0.02% risk · tiniest size',
    riskPercent: 0.02,
    maxLots: 0.02,
    maxDailyLossPercent: 0.25,
    maxOpenPositions: 1,
    minScore: 45,
  },
  {
    id: 'gentle',
    title: 'Gentle (Recommended)',
    subtitle: '0.05% risk · near zero',
    riskPercent: 0.05,
    maxLots: 0.05,
    maxDailyLossPercent: 0.5,
    maxOpenPositions: 2,
    minScore: 35,
  },
  {
    id: 'balanced',
    title: 'Balanced Micro',
    subtitle: '0.15% risk · still tiny',
    riskPercent: 0.15,
    maxLots: 0.1,
    maxDailyLossPercent: 1.0,
    maxOpenPositions: 2,
    minScore: 30,
  },
  {
    id: 'offensive',
    title: 'Offensive',
    subtitle: '1.00% risk · bold & active',
    riskPercent: 1.0,
    maxLots: 0.5,
    maxDailyLossPercent: 3.0,
    maxOpenPositions: 3,
    minScore: 25,
    accent: 'amber',
  },
];

const SIMPLE_SPEED_OPTIONS: { value: Timeframe; label: string }[] = [
  { value: '15m', label: 'Fast (every 15 min)' },
  { value: '1h', label: 'Steady (every 1 hour)' },
  { value: '4h', label: 'Patient (every 4 hours)' },
  { value: '1d', label: 'Long-term (daily)' },
];

export function ExnessAccountCard({
  status,
  loading,
  onRefresh,
  autoTraderStatus,
  onAutoTraderChange,
  symbol,
  decimals,
  analysis,
  useOptimalPlan,
}: ExnessAccountCardProps) {
  const [setupOpen, setSetupOpen] = useState(false);
  const [positionsOpen, setPositionsOpen] = useState(false);
  const [orderOpen, setOrderOpen] = useState(false);
  const [autoOpen, setAutoOpen] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [copiedEa, setCopiedEa] = useState(false);

  // Manual order form state
  const [orderSymbol, setOrderSymbol] = useState(() => mapToExnessSymbol(symbol));
  const [orderSide, setOrderSide] = useState<'BUY' | 'SELL'>(
    analysis.action === 'SHORT' ? 'SELL' : 'BUY',
  );
  const [orderVolume, setOrderVolume] = useState('0.01');
  const [orderSl, setOrderSl] = useState('');
  const [orderTp, setOrderTp] = useState('');
  const [orderConfirmed, setOrderConfirmed] = useState(false);
  const [orderSubmitting, setOrderSubmitting] = useState(false);
  const [orderResult, setOrderResult] = useState<BrokerOrderResult | null>(null);

  // Auto-Trader draft state
  const activeConfig = autoTraderStatus?.config ?? DEFAULT_AUTO_TRADER_CONFIG;
  const [draftConfig, setDraftConfig] = useState<AutoTraderConfig>(activeConfig);
  const [autoConfirmed, setAutoConfirmed] = useState(false);
  const [autoSaving, setAutoSaving] = useState(false);
  const [autoScanning, setAutoScanning] = useState(false);
  const [autoFeedback, setAutoFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const serverOrigin =
    typeof window !== 'undefined' ? window.location.origin : 'https://your-app-url';

  useEffect(() => {
    if (!autoOpen) {
      setDraftConfig(activeConfig);
    }
  }, [activeConfig, autoOpen]);

  // Close open modals on Escape
  useEffect(() => {
    if (!setupOpen && !positionsOpen && !orderOpen && !autoOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSetupOpen(false);
        setPositionsOpen(false);
        setOrderOpen(false);
        setAutoOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [setupOpen, positionsOpen, orderOpen, autoOpen]);

  const handleCopyOrigin = async () => {
    try {
      await navigator.clipboard.writeText(serverOrigin);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      setCopiedUrl(false);
    }
  };

  const handleDownloadEa = () => {
    const blob = new Blob([MERIDIAN_BRIDGE_MQ5], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'MeridianBridge.mq5';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleCopyEa = async () => {
    try {
      await navigator.clipboard.writeText(MERIDIAN_BRIDGE_MQ5);
      setCopiedEa(true);
      window.setTimeout(() => setCopiedEa(false), 2500);
    } catch {
      setCopiedEa(false);
    }
  };

  const openOrderTicket = () => {
    const mapped = mapToExnessSymbol(symbol);
    const optimal = useOptimalPlan ? analysis.optimalSlTp : null;
    const plan = analysis.tradePlan;

    const side: 'BUY' | 'SELL' = optimal
      ? optimal.projectedAction === 'SHORT'
        ? 'SELL'
        : 'BUY'
      : analysis.action === 'SHORT'
        ? 'SELL'
        : 'BUY';

    const sl = optimal ? optimal.stopLoss : plan && plan.action !== 'NEUTRAL' ? plan.stopLoss : null;
    const tp = optimal ? optimal.takeProfit : plan && plan.action !== 'NEUTRAL' ? plan.tp2 : null;

    setOrderSymbol(mapped);
    setOrderSide(side);
    setOrderVolume('0.01');
    setOrderSl(sl !== null ? String(Number(sl.toFixed(decimals))) : '');
    setOrderTp(tp !== null ? String(Number(tp.toFixed(decimals))) : '');
    setOrderConfirmed(false);
    setOrderResult(null);
    setOrderOpen(true);
  };

  const openAutoModal = () => {
    setDraftConfig(activeConfig);
    setAutoConfirmed(activeConfig.enabled);
    setAutoFeedback(null);
    setAdvancedOpen(false);
    setAutoOpen(true);
  };

  const applySafetyPreset = (level: (typeof SIMPLE_SAFETY_LEVELS)[number]) => {
    setDraftConfig((prev) => ({
      ...prev,
      riskPercent: level.riskPercent,
      maxLots: level.maxLots,
      maxDailyLossPercent: level.maxDailyLossPercent,
      maxOpenPositions: level.maxOpenPositions,
      minScore: level.minScore,
      useOptimalSlTp: true,
    }));
  };

  const toggleSymbolInDraft = (sym: string) => {
    setDraftConfig((prev) => {
      const exists = prev.symbols.includes(sym);
      if (exists && prev.symbols.length <= 1) return prev;
      return {
        ...prev,
        symbols: exists
          ? prev.symbols.filter((s) => s !== sym)
          : [...prev.symbols, sym].slice(0, 8),
      };
    });
  };

  const saveAutoConfig = async (nextEnabled: boolean) => {
    if (nextEnabled && !activeConfig.enabled && !autoConfirmed) {
      setAutoFeedback({
        ok: false,
        text: 'Please tick the box below to confirm turning on Auto-Trading.',
      });
      return;
    }

    setAutoSaving(true);
    setAutoFeedback(null);
    try {
      const res = await fetch('/api/broker/exness/autotrader', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...draftConfig,
          enabled: nextEnabled,
          confirmed: nextEnabled ? autoConfirmed || activeConfig.enabled : false,
        }),
      });
      const payload = (await res.json()) as AutoTraderStatusResponse & { error?: string };
      if (!res.ok) {
        setAutoFeedback({ ok: false, text: payload.error || 'Could not save settings.' });
        return;
      }
      onAutoTraderChange(payload);
      setDraftConfig(payload.config);
      setAutoFeedback({
        ok: true,
        text: payload.config.enabled
          ? 'Auto-Trading is now ON. It will watch your chosen markets and place protected trades.'
          : 'Auto-Trading is now OFF.',
      });
    } catch {
      setAutoFeedback({ ok: false, text: 'Could not reach the server. Please try again.' });
    } finally {
      setAutoSaving(false);
    }
  };

  const handleManualAutoScan = async () => {
    setAutoScanning(true);
    setAutoFeedback(null);
    try {
      const res = await fetch('/api/broker/exness/autotrader/scan', { method: 'POST' });
      const payload = (await res.json()) as AutoTraderStatusResponse & { error?: string };
      if (!res.ok) {
        setAutoFeedback({ ok: false, text: payload.error || 'Check failed.' });
        return;
      }
      onAutoTraderChange(payload);
      setAutoFeedback({ ok: true, text: 'Checked all selected markets — see results below.' });
    } catch {
      setAutoFeedback({ ok: false, text: 'Could not reach the server right now.' });
    } finally {
      setAutoScanning(false);
    }
  };

  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!orderConfirmed || orderSubmitting) return;

    setOrderSubmitting(true);
    setOrderResult(null);
    try {
      const res = await fetch('/api/broker/exness/order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          symbol: orderSymbol.trim().toUpperCase(),
          side: orderSide,
          volume: clampLotSize(Number(orderVolume)),
          stopLoss: orderSl.trim() ? Number(orderSl) : null,
          takeProfit: orderTp.trim() ? Number(orderTp) : null,
          confirmed: true,
        }),
      });
      const data = (await res.json()) as BrokerOrderResult;
      setOrderResult(data);
      if (data.ok) {
        setOrderConfirmed(false);
        onRefresh();
      }
    } catch {
      setOrderResult({
        ok: false,
        orderId: null,
        stringCode: 'NETWORK_ERROR',
        message: 'Could not reach server to send order.',
      });
    } finally {
      setOrderSubmitting(false);
    }
  };

  const connected = Boolean(status?.connected && status.account);
  const account = status?.account ?? null;
  const openCount = status?.positions.length ?? 0;

  const statusLabel =
    loading && !status
      ? 'Checking…'
      : connected
        ? 'Connected'
        : status?.state === 'WAITING_EA'
          ? 'Waiting for MT5'
          : status?.state === 'DISCONNECTED' || status?.state === 'ERROR'
            ? 'Offline'
            : 'Setup needed';

  const statusColor = connected
    ? 'text-emerald-400'
    : status?.state === 'WAITING_EA'
      ? 'text-blue-400'
      : status?.state === 'DISCONNECTED' || status?.state === 'ERROR'
        ? 'text-amber-400'
        : 'text-slate-500';

  const isOffensiveActive = activeConfig.riskPercent >= 0.5;
  const autoState = autoTraderStatus?.state ?? 'OFF';
  const autoBadgeText =
    autoState === 'SCANNING'
      ? `Running · ${activeConfig.riskPercent.toFixed(2)}% risk${isOffensiveActive ? ' (Offensive)' : ''}`
      : autoState === 'WAITING_BROKER'
        ? 'Waiting for MT5'
        : autoState === 'PAUSED_DAILY_LOSS'
          ? 'Paused (daily limit)'
          : 'Off';

  const marketChoices = FRIENDLY_MARKETS.some((m) => m.symbol === symbol)
    ? FRIENDLY_MARKETS
    : [{ symbol, label: mapToExnessSymbol(symbol) }, ...FRIENDLY_MARKETS];

  const referenceEquity = account?.equity ?? 10000;
  const currencyLabel = account?.currency ?? 'USD';
  const estimatedRiskDollars = (referenceEquity * draftConfig.riskPercent) / 100;
  const estimatedDailyStopDollars = (referenceEquity * draftConfig.maxDailyLossPercent) / 100;

  return (
    <>
      <section
        className="bg-[#111720] border border-[#1E2733] rounded-lg p-5"
        aria-label="Exness MT5 account connection"
      >
        <div className="flex items-center justify-between gap-2 mb-3">
          <h3 className="text-sm font-semibold text-slate-100">Exness MT5</h3>
          <div className="flex items-center gap-2">
            <span className={`text-[11px] font-medium whitespace-nowrap ${statusColor}`}>
              {statusLabel}
            </span>
            <button
              type="button"
              onClick={onRefresh}
              disabled={loading}
              aria-label="Refresh Exness account status"
              className="p-1 text-slate-400 hover:text-slate-100 disabled:opacity-50 rounded transition-colors"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
            </button>
          </div>
        </div>

        {connected && account ? (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-y-2.5 gap-x-4 text-xs font-mono tabular-nums">
              <div>
                <div className="font-sans text-[11px] text-slate-500">Balance</div>
                <div className="text-slate-100 font-medium" data-testid="exness-balance">
                  {account.balance.toLocaleString('en-US', {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}{' '}
                  {account.currency}
                </div>
              </div>
              <div>
                <div className="font-sans text-[11px] text-slate-500">Equity</div>
                <div className="text-slate-100 font-medium">
                  {account.equity.toLocaleString('en-US', {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}{' '}
                  {account.currency}
                </div>
              </div>
              <div>
                <div className="font-sans text-[11px] text-slate-500">Free margin</div>
                <div className="text-slate-300">
                  {account.freeMargin.toLocaleString('en-US', {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}
                </div>
              </div>
              <div>
                <div className="font-sans text-[11px] text-slate-500">Leverage</div>
                <div className="text-slate-300">
                  {account.leverage ? `1:${account.leverage}` : '—'}
                </div>
              </div>
            </div>

            <div className="pt-2.5 border-t border-[#1A2330] text-[11px] text-slate-500 flex items-center justify-between gap-2">
              <span className="truncate">{account.server}</span>
              <span className="font-mono shrink-0">
                {status?.region === 'Direct MT5' ? 'Free EA' : status?.accountIdMasked}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setPositionsOpen(true)}
                className="h-9 px-2.5 text-xs font-medium bg-[#151D28] border border-[#253142] text-slate-200 hover:text-white rounded-md transition-colors whitespace-nowrap"
              >
                Positions ({openCount})
              </button>
              <button
                type="button"
                onClick={openOrderTicket}
                disabled={!account.tradeAllowed}
                className="h-9 px-2.5 text-xs font-medium bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white rounded-md transition-colors whitespace-nowrap"
              >
                Send Order
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-xs text-slate-400 leading-relaxed">
              {status?.error && !status.error.includes('MT5_BRIDGE_SECRET')
                ? status.error
                : 'Connect your Exness MT5 app for free so this page can show your live balance and run Auto-Trade.'}
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setSetupOpen(true)}
                className="h-9 px-2.5 text-xs font-medium bg-blue-600 hover:bg-blue-500 text-white rounded-md transition-colors whitespace-nowrap"
              >
                How to Connect
              </button>
              <button
                type="button"
                onClick={onRefresh}
                disabled={loading}
                className="h-9 px-2.5 text-xs font-medium bg-[#151D28] border border-[#253142] text-slate-200 hover:text-white disabled:opacity-50 rounded-md transition-colors whitespace-nowrap"
              >
                {loading ? 'Checking…' : 'Check Connection'}
              </button>
            </div>
            <p className="text-[11px] text-slate-500 flex items-start gap-1.5 leading-snug">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-500/80 shrink-0 mt-0.5" aria-hidden="true" />
              <span>Your Exness password is never entered here.</span>
            </p>
          </div>
        )}

        {/* Simple Auto-Trader Row */}
        <div className="mt-4 pt-3.5 border-t border-[#1A2330] flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-xs font-medium text-slate-200">
              <Bot className="w-3.5 h-3.5 text-blue-400 shrink-0" aria-hidden="true" />
              <span className="truncate">
                {isOffensiveActive ? 'Auto-Trade (Offensive)' : 'Auto-Trade (Near-Zero Risk)'}
              </span>
            </div>
            <div
              data-testid="autotrader-status"
              className={`text-[11px] mt-0.5 ${
                autoState === 'SCANNING'
                  ? 'text-emerald-400'
                  : autoState === 'PAUSED_DAILY_LOSS'
                    ? 'text-rose-400'
                    : autoState === 'WAITING_BROKER'
                      ? 'text-amber-400'
                      : 'text-slate-500'
              }`}
            >
              {autoBadgeText}
            </div>
          </div>
          <button
            type="button"
            onClick={openAutoModal}
            className="h-8 px-3 text-xs font-medium bg-[#151D28] border border-[#253142] text-slate-200 hover:text-white rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            {activeConfig.enabled ? 'Manage' : 'Set Up'}
          </button>
        </div>
      </section>

      {/* Plain-English Auto-Trader Modal */}
      {autoOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="autotrader-title"
          onClick={() => setAutoOpen(false)}
        >
          <div
            className="w-full max-w-xl bg-[#111720] border border-[#253041] rounded-lg p-6 space-y-5 shadow-2xl max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 id="autotrader-title" className="text-base font-semibold text-slate-50">
                  Auto-Trade Settings
                </h2>
                <p className="mt-1 text-xs text-slate-400">
                  Automatically takes protected trades on your Exness MT5 account when our signals find a clear Buy or Sell setup.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAutoOpen(false)}
                aria-label="Close Auto-Trader settings"
                className="p-1 text-slate-400 hover:text-white rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Step 1: Pick a Risk Level */}
            <div className="space-y-2">
              <div className="text-xs font-medium text-slate-200">
                1. Pick how much risk to take per trade
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {SIMPLE_SAFETY_LEVELS.map((level) => {
                  const selected = Math.abs(draftConfig.riskPercent - level.riskPercent) < 0.005;
                  const activeTone =
                    level.accent === 'amber'
                      ? 'bg-amber-500/15 border-amber-500 text-slate-50'
                      : 'bg-blue-600/15 border-blue-500 text-slate-50';
                  return (
                    <button
                      key={level.id}
                      type="button"
                      onClick={() => applySafetyPreset(level)}
                      className={`p-3 text-left rounded-md border transition-colors ${
                        selected
                          ? activeTone
                          : 'bg-[#0B0F14] border-[#243040] text-slate-300 hover:border-slate-500'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold">{level.title}</span>
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5">{level.subtitle}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Plain-English Safety Summary */}
            <div className="bg-[#0B0F14] border border-[#1E2733] rounded-md p-3.5 space-y-1.5 text-xs">
              <div className="font-medium text-slate-200">Your built-in safety limits:</div>
              <ul className="space-y-1 text-[11px] text-slate-400">
                <li>
                  •{' '}
                  <strong className="text-slate-200">
                    {draftConfig.riskPercent >= 0.5 ? 'Offensive trade size:' : 'Tiny trade size:'}
                  </strong>{' '}
                  Max risk per trade is{' '}
                  <span className="font-mono text-slate-200">
                    ~${estimatedRiskDollars.toFixed(2)} {currencyLabel}
                  </span>{' '}
                  ({draftConfig.riskPercent.toFixed(2)}% of{' '}
                  {account ? 'your equity' : 'a $10,000 example'}).
                </li>
                <li>
                  • <strong className="text-slate-200">Daily safety brake:</strong> Stops automatically for the day if total loss reaches{' '}
                  <span className="font-mono text-slate-200">
                    ~${estimatedDailyStopDollars.toFixed(2)} {currencyLabel}
                  </span>{' '}
                  ({draftConfig.maxDailyLossPercent.toFixed(2)}%).
                </li>
                <li>
                  • <strong className="text-slate-200">Always protected:</strong> Every trade includes a Stop Loss &amp; Take Profit and won&apos;t open twice on the same market.
                </li>
              </ul>
            </div>

            {/* Step 2: Choose Markets */}
            <div className="space-y-2">
              <div className="text-xs font-medium text-slate-200">
                2. Pick which markets it can trade
              </div>
              <div className="flex flex-wrap gap-2">
                {marketChoices.map((item) => {
                  const active = draftConfig.symbols.includes(item.symbol);
                  return (
                    <button
                      key={item.symbol}
                      type="button"
                      onClick={() => toggleSymbolInDraft(item.symbol)}
                      className={`h-8 px-3 text-xs rounded-md border transition-colors ${
                        active
                          ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300 font-medium'
                          : 'bg-[#0B0F14] border-[#243040] text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Step 3: Speed */}
            <div>
              <label htmlFor="at-speed" className="block text-xs font-medium text-slate-200 mb-1.5">
                3. How often should a signal form?
              </label>
              <select
                id="at-speed"
                value={draftConfig.timeframe}
                onChange={(e) =>
                  setDraftConfig((p) => ({ ...p, timeframe: e.target.value as Timeframe }))
                }
                className="w-full h-9 px-3 text-xs bg-[#0B0F14] border border-[#243040] rounded-md text-slate-100 focus:border-blue-500"
              >
                {SIMPLE_SPEED_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Optional Advanced Toggle */}
            <div className="border-t border-[#1E2733] pt-3">
              <button
                type="button"
                onClick={() => setAdvancedOpen((v) => !v)}
                className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-slate-200 transition-colors"
              >
                {advancedOpen ? (
                  <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span>Advanced options (optional)</span>
              </button>

              {advancedOpen && (
                <div className="mt-3 grid grid-cols-2 sm:grid-cols-3 gap-3 bg-[#0B0F14] border border-[#1E2733] rounded-md p-3.5">
                  <div>
                    <label htmlFor="at-risk-pct" className="block text-[11px] text-slate-400 mb-1">
                      Custom risk % (max 2.00)
                    </label>
                    <input
                      id="at-risk-pct"
                      type="number"
                      min="0.01"
                      max="2.00"
                      step="0.01"
                      value={draftConfig.riskPercent}
                      onChange={(e) =>
                        setDraftConfig((p) => ({
                          ...p,
                          riskPercent: Math.max(0.01, Math.min(2.0, Number(e.target.value) || 0.05)),
                        }))
                      }
                      className="w-full h-8 px-2.5 text-xs font-mono tabular-nums bg-[#111720] border border-[#243040] rounded-md text-slate-100"
                    />
                  </div>
                  <div>
                    <label htmlFor="at-max-lots" className="block text-[11px] text-slate-400 mb-1">
                      Max lots per trade
                    </label>
                    <input
                      id="at-max-lots"
                      type="number"
                      min="0.01"
                      max="1.00"
                      step="0.01"
                      value={draftConfig.maxLots}
                      onChange={(e) =>
                        setDraftConfig((p) => ({
                          ...p,
                          maxLots: Math.max(0.01, Math.min(1, Number(e.target.value) || 0.05)),
                        }))
                      }
                      className="w-full h-8 px-2.5 text-xs font-mono tabular-nums bg-[#111720] border border-[#243040] rounded-md text-slate-100"
                    />
                  </div>
                  <div>
                    <label htmlFor="at-daily-loss" className="block text-[11px] text-slate-400 mb-1">
                      Daily loss stop %
                    </label>
                    <input
                      id="at-daily-loss"
                      type="number"
                      min="0.10"
                      max="5.00"
                      step="0.10"
                      value={draftConfig.maxDailyLossPercent}
                      onChange={(e) =>
                        setDraftConfig((p) => ({
                          ...p,
                          maxDailyLossPercent: Math.max(0.1, Math.min(5, Number(e.target.value) || 0.5)),
                        }))
                      }
                      className="w-full h-8 px-2.5 text-xs font-mono tabular-nums bg-[#111720] border border-[#243040] rounded-md text-slate-100"
                    />
                  </div>
                  <div>
                    <label htmlFor="at-max-pos" className="block text-[11px] text-slate-400 mb-1">
                      Max open trades
                    </label>
                    <input
                      id="at-max-pos"
                      type="number"
                      min="1"
                      max="5"
                      step="1"
                      value={draftConfig.maxOpenPositions}
                      onChange={(e) =>
                        setDraftConfig((p) => ({
                          ...p,
                          maxOpenPositions: Math.max(1, Math.min(5, Math.round(Number(e.target.value) || 2))),
                        }))
                      }
                      className="w-full h-8 px-2.5 text-xs font-mono tabular-nums bg-[#111720] border border-[#243040] rounded-md text-slate-100"
                    />
                  </div>
                  <div>
                    <label htmlFor="at-preset" className="block text-[11px] text-slate-400 mb-1">
                      Strategy style
                    </label>
                    <select
                      id="at-preset"
                      value={draftConfig.preset}
                      onChange={(e) =>
                        setDraftConfig((p) => ({ ...p, preset: e.target.value as StrategyPreset }))
                      }
                      className="w-full h-8 px-2 text-xs bg-[#111720] border border-[#243040] rounded-md text-slate-100"
                    >
                      {AUTO_TRADER_PRESETS.map((pr) => (
                        <option key={pr} value={pr}>
                          {STRATEGY_PRESETS[pr].label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="at-min-score" className="block text-[11px] text-slate-400 mb-1">
                      Signal strength (25–80)
                    </label>
                    <input
                      id="at-min-score"
                      type="number"
                      min="25"
                      max="80"
                      step="5"
                      value={draftConfig.minScore}
                      onChange={(e) =>
                        setDraftConfig((p) => ({
                          ...p,
                          minScore: Math.max(25, Math.min(80, Math.round(Number(e.target.value) || 35))),
                        }))
                      }
                      className="w-full h-8 px-2.5 text-xs font-mono tabular-nums bg-[#111720] border border-[#243040] rounded-md text-slate-100"
                    />
                  </div>
                  <label className="col-span-2 sm:col-span-3 flex items-center gap-2 text-[11px] text-slate-300 cursor-pointer pt-1">
                    <input
                      type="checkbox"
                      checked={draftConfig.useOptimalSlTp}
                      onChange={(e) =>
                        setDraftConfig((p) => ({ ...p, useOptimalSlTp: e.target.checked }))
                      }
                      className="rounded border-[#243040] bg-[#111720]"
                    />
                    <span>Use Best Win-Rate Stop Loss &amp; Take Profit automatically</span>
                  </label>
                </div>
              )}
            </div>

            {!activeConfig.enabled && (
              <label className="flex items-start gap-2.5 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoConfirmed}
                  onChange={(e) => setAutoConfirmed(e.target.checked)}
                  className="mt-0.5 rounded border-[#243040] bg-[#0B0F14]"
                />
                <span>
                  I confirm letting this app place protected trades on my connected Exness MT5 account (you can turn it off anytime).
                </span>
              </label>
            )}

            {autoFeedback && (
              <div
                className={`rounded-md border p-3 text-xs ${
                  autoFeedback.ok
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                    : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
                }`}
              >
                {autoFeedback.text}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={() => void handleManualAutoScan()}
                disabled={autoScanning || autoSaving}
                className="h-9 px-3.5 text-xs font-medium bg-[#151D28] border border-[#253142] text-slate-200 hover:text-white disabled:opacity-50 rounded-md transition-colors"
              >
                {autoScanning ? 'Checking…' : 'Check Markets Now'}
              </button>

              <div className="flex items-center gap-2">
                {activeConfig.enabled ? (
                  <>
                    <button
                      type="button"
                      onClick={() => void saveAutoConfig(false)}
                      disabled={autoSaving}
                      className="h-9 px-3.5 text-xs font-medium bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white rounded-md transition-colors"
                    >
                      Turn Off
                    </button>
                    <button
                      type="button"
                      onClick={() => void saveAutoConfig(true)}
                      disabled={autoSaving}
                      className="h-9 px-4 text-xs font-medium bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white rounded-md transition-colors"
                    >
                      {autoSaving ? 'Saving…' : 'Save Changes'}
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => void saveAutoConfig(true)}
                    disabled={autoSaving || !autoConfirmed}
                    className="h-9 px-4 text-xs font-medium bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white rounded-md transition-colors"
                  >
                    {autoSaving ? 'Starting…' : 'Turn On Auto-Trade'}
                  </button>
                )}
              </div>
            </div>

            {/* Simple Activity Feed */}
            <div className="border-t border-[#1E2733] pt-4 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-200">What it&apos;s doing</span>
                <span className="text-[11px] text-slate-500">
                  {autoTraderStatus?.tradesToday
                    ? `${autoTraderStatus.tradesToday} trade(s) today`
                    : 'No trades today'}
                </span>
              </div>

              {autoTraderStatus && autoTraderStatus.logs.length > 0 ? (
                <div className="max-h-36 overflow-y-auto divide-y divide-[#18202C] border border-[#1E2733] rounded-md bg-[#0B0F14]">
                  {autoTraderStatus.logs.slice(0, 8).map((log) => (
                    <div key={log.id} className="px-3 py-2 flex items-start justify-between gap-3 text-[11px]">
                      <div className="min-w-0">
                        <span className="font-medium text-slate-200 mr-1.5">
                          {log.exnessSymbol}:
                        </span>
                        <span className="text-slate-400">{log.reason}</span>
                      </div>
                      <span className="font-mono text-slate-500 shrink-0">
                        {new Date(log.time).toLocaleTimeString('en-US', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-[11px] text-slate-500">
                  Tap &ldquo;Check Markets Now&rdquo; to see what it would do right now, or turn it on above.
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Free MT5 EA Bridge Setup Guide Modal */}
      {setupOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="exness-setup-title"
          onClick={() => setSetupOpen(false)}
        >
          <div
            className="w-full max-w-xl bg-[#111720] border border-[#253041] rounded-lg p-6 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 id="exness-setup-title" className="text-base font-semibold text-slate-50">
                  Free Exness MT5 Bridge Setup
                </h2>
                <p className="mt-1 text-xs text-slate-400">
                  Connect directly from your Exness MetaTrader 5 desktop app using a lightweight Expert Advisor — 100% free, no paid APIs.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSetupOpen(false)}
                aria-label="Close setup guide"
                className="p-1 text-slate-400 hover:text-white rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="bg-[#0B0F14] border border-[#1E2733] rounded-md p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-slate-400">
                  Bridge Server URL (whitelist in MT5)
                </span>
                <button
                  type="button"
                  onClick={() => void handleCopyOrigin()}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-400 hover:text-blue-300"
                >
                  {copiedUrl ? (
                    <>
                      <Check className="w-3 h-3" aria-hidden="true" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3" aria-hidden="true" />
                      <span>Copy URL</span>
                    </>
                  )}
                </button>
              </div>
              <div className="font-mono text-[11px] text-slate-200 break-all">
                {serverOrigin}
              </div>
              <p className="text-[11px] text-amber-300/90 leading-snug">
                Note: AI Studio preview URLs (<code className="font-mono">ais-dev</code> / <code className="font-mono">ais-pre</code>) block external MT5 requests. Host on Render or run locally and paste that URL into MT5.
              </p>
            </div>

            <ol className="space-y-3 text-xs text-slate-300 leading-relaxed list-decimal list-inside">
              <li>
                Add an environment variable named{' '}
                <code className="font-mono text-slate-100 bg-[#0B0F14] px-1.5 py-0.5 rounded">
                  MT5_BRIDGE_SECRET
                </code>{' '}
                with any random passphrase you choose (16+ letters &amp; numbers).
              </li>
              <li>
                Download or copy the free bridge Expert Advisor source code:
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleDownloadEa}
                    className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium bg-blue-600 hover:bg-blue-500 text-white rounded-md transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Download MeridianBridge.mq5</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCopyEa()}
                    className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium bg-[#151D28] border border-[#253142] text-slate-200 hover:text-white rounded-md transition-colors"
                  >
                    {copiedEa ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                        <span>Copied EA Code</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Copy EA Code</span>
                      </>
                    )}
                  </button>
                </div>
              </li>
              <li>
                In <strong className="text-slate-100">Exness MT5</strong> desktop, click{' '}
                <strong className="text-slate-100">File → Open Data Folder</strong>, open{' '}
                <code className="font-mono text-slate-200 bg-[#0B0F14] px-1 py-0.5 rounded">
                  MQL5\Experts
                </code>
                , and paste <code className="font-mono text-slate-200">MeridianBridge.mq5</code>. Open{' '}
                <strong className="text-slate-100">MetaEditor</strong> (F4), open the file, and press{' '}
                <strong className="text-slate-100">F7</strong> (Compile) — 0 errors.
              </li>
              <li>
                In MT5, open <strong className="text-slate-100">Tools → Options → Expert Advisors</strong>, check{' '}
                <strong className="text-slate-100">Allow WebRequest for listed URL</strong>, and paste the{' '}
                <strong className="text-slate-100">Bridge Server URL</strong> shown above. Click OK.
              </li>
              <li>
                Enable <strong className="text-slate-100">Algo Trading</strong> in the top toolbar, drag{' '}
                <code className="font-mono text-slate-200">MeridianBridge</code> onto any chart, fill in{' '}
                <code className="font-mono text-slate-200">InpServerUrl</code>,{' '}
                <code className="font-mono text-slate-200">InpBridgeSecret</code> (matching your secret), and optional{' '}
                <code className="font-mono text-slate-200">InpSymbolSuffix</code> (use{' '}
                <code className="font-mono text-slate-200">m</code> for Exness Standard/Demo accounts).
              </li>
            </ol>

            <div className="bg-[#0B0F14] border border-[#1E2733] rounded-md p-3 text-[11px] text-slate-400 flex items-start gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                Zero passwords leave your PC. MT5 only sends live balance/positions every 3 seconds and checks for orders you explicitly confirm in this app. Keep MT5 open while using the bridge.
              </span>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={onRefresh}
                disabled={loading}
                className="h-9 px-3.5 text-xs font-medium bg-[#151D28] border border-[#253142] text-slate-200 hover:text-white disabled:opacity-50 rounded-md transition-colors"
              >
                {loading ? 'Checking…' : 'Test Connection'}
              </button>
              <button
                type="button"
                onClick={() => setSetupOpen(false)}
                className="h-9 px-4 text-xs font-medium bg-blue-600 hover:bg-blue-500 text-white rounded-md transition-colors"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Open Positions Modal */}
      {positionsOpen && connected && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="exness-positions-title"
          onClick={() => setPositionsOpen(false)}
        >
          <div
            className="w-full max-w-2xl bg-[#111720] border border-[#253041] rounded-lg p-6 space-y-4 shadow-2xl max-h-[85vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-4">
              <h2 id="exness-positions-title" className="text-base font-semibold text-slate-50">
                Open Exness Positions ({openCount})
              </h2>
              <button
                type="button"
                onClick={() => setPositionsOpen(false)}
                aria-label="Close positions dialog"
                className="p-1 text-slate-400 hover:text-white rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {status && status.positions.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs font-mono tabular-nums">
                  <thead>
                    <tr className="border-b border-[#1E2733] text-[11px] font-sans text-slate-500">
                      <th className="py-2 pr-3">Symbol</th>
                      <th className="py-2 px-2">Side</th>
                      <th className="py-2 px-2 text-right">Lots</th>
                      <th className="py-2 px-2 text-right">Open</th>
                      <th className="py-2 px-2 text-right">Current</th>
                      <th className="py-2 px-2 text-right">SL / TP</th>
                      <th className="py-2 pl-2 text-right">P/L</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#18202C]">
                    {status.positions.map((pos) => (
                      <tr key={pos.id}>
                        <td className="py-2.5 pr-3 text-slate-100 font-medium">{pos.symbol}</td>
                        <td
                          className={`py-2.5 px-2 font-sans font-medium ${
                            pos.type === 'BUY' ? 'text-emerald-400' : 'text-rose-400'
                          }`}
                        >
                          {pos.type}
                        </td>
                        <td className="py-2.5 px-2 text-right text-slate-300">
                          {pos.volume.toFixed(2)}
                        </td>
                        <td className="py-2.5 px-2 text-right text-slate-300">
                          {formatPrice(pos.openPrice, pos.openPrice < 10 ? 5 : 2)}
                        </td>
                        <td className="py-2.5 px-2 text-right text-slate-300">
                          {formatPrice(pos.currentPrice, pos.currentPrice < 10 ? 5 : 2)}
                        </td>
                        <td className="py-2.5 px-2 text-right text-slate-400">
                          {pos.stopLoss !== null ? pos.stopLoss : '—'} /{' '}
                          {pos.takeProfit !== null ? pos.takeProfit : '—'}
                        </td>
                        <td
                          className={`py-2.5 pl-2 text-right font-medium ${
                            pos.profit >= 0 ? 'text-emerald-400' : 'text-rose-400'
                          }`}
                        >
                          {pos.profit >= 0 ? '+' : ''}
                          {pos.profit.toFixed(2)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-xs text-slate-400 py-6 text-center">
                No open positions on this Exness MT5 account right now.
              </p>
            )}
          </div>
        </div>
      )}

      {/* Manual Order Confirmation Modal */}
      {orderOpen && connected && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="exness-order-title"
          onClick={() => setOrderOpen(false)}
        >
          <form
            onSubmit={handleSubmitOrder}
            className="w-full max-w-md bg-[#111720] border border-[#253041] rounded-lg p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 id="exness-order-title" className="text-base font-semibold text-slate-50">
                  Confirm Exness Order
                </h2>
                <p className="mt-0.5 text-xs text-slate-400">
                  {account?.server} · {useOptimalPlan ? 'Best Win-Rate SL/TP' : 'Standard SL/TP'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOrderOpen(false)}
                aria-label="Close order ticket"
                className="p-1 text-slate-400 hover:text-white rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="exness-symbol" className="block text-[11px] text-slate-400 mb-1">
                  Exness MT5 symbol
                </label>
                <input
                  id="exness-symbol"
                  type="text"
                  value={orderSymbol}
                  onChange={(e) => setOrderSymbol(e.target.value.toUpperCase())}
                  className="w-full h-9 px-3 text-xs font-mono bg-[#0B0F14] border border-[#243040] rounded-md text-slate-100 focus:border-blue-500"
                />
              </div>
              <div>
                <label htmlFor="exness-side" className="block text-[11px] text-slate-400 mb-1">
                  Side
                </label>
                <select
                  id="exness-side"
                  value={orderSide}
                  onChange={(e) => setOrderSide(e.target.value as 'BUY' | 'SELL')}
                  className="w-full h-9 px-3 text-xs font-medium bg-[#0B0F14] border border-[#243040] rounded-md text-slate-100 focus:border-blue-500"
                >
                  <option value="BUY">BUY (Long)</option>
                  <option value="SELL">SELL (Short)</option>
                </select>
              </div>
              <div>
                <label htmlFor="exness-volume" className="block text-[11px] text-slate-400 mb-1">
                  Volume (lots)
                </label>
                <input
                  id="exness-volume"
                  type="number"
                  min="0.01"
                  max="50"
                  step="0.01"
                  value={orderVolume}
                  onChange={(e) => setOrderVolume(e.target.value)}
                  className="w-full h-9 px-3 text-xs font-mono tabular-nums bg-[#0B0F14] border border-[#243040] rounded-md text-slate-100 focus:border-blue-500"
                />
              </div>
              <div>
                <label htmlFor="exness-sl" className="block text-[11px] text-slate-400 mb-1">
                  Stop Loss
                </label>
                <input
                  id="exness-sl"
                  type="number"
                  step="any"
                  value={orderSl}
                  onChange={(e) => setOrderSl(e.target.value)}
                  placeholder="Optional"
                  className="w-full h-9 px-3 text-xs font-mono tabular-nums bg-[#0B0F14] border border-[#243040] rounded-md text-slate-100 focus:border-blue-500"
                />
              </div>
              <div className="col-span-2">
                <label htmlFor="exness-tp" className="block text-[11px] text-slate-400 mb-1">
                  Take Profit
                </label>
                <input
                  id="exness-tp"
                  type="number"
                  step="any"
                  value={orderTp}
                  onChange={(e) => setOrderTp(e.target.value)}
                  placeholder="Optional"
                  className="w-full h-9 px-3 text-xs font-mono tabular-nums bg-[#0B0F14] border border-[#243040] rounded-md text-slate-100 focus:border-blue-500"
                />
              </div>
            </div>

            <label className="flex items-start gap-2.5 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={orderConfirmed}
                onChange={(e) => setOrderConfirmed(e.target.checked)}
                className="mt-0.5 rounded border-[#243040] bg-[#0B0F14]"
              />
              <span>
                I confirm sending this {orderSide} market order ({orderVolume || '0.01'} lots on{' '}
                {orderSymbol || mapToExnessSymbol(symbol)}) to my connected Exness MT5 account.
              </span>
            </label>

            {orderResult && (
              <div
                className={`rounded-md border p-3 text-xs ${
                  orderResult.ok
                    ? orderResult.status === 'QUEUED' || orderResult.status === 'SENT'
                      ? 'bg-blue-500/10 border-blue-500/30 text-blue-300'
                      : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                    : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
                }`}
              >
                {orderResult.message}
                {(orderResult.ticket || orderResult.orderId) && (
                  <div className="mt-1 font-mono text-[11px] text-slate-300">
                    {orderResult.ticket
                      ? `MT5 Ticket: ${orderResult.ticket}`
                      : `Order Ref: ${orderResult.orderId}`}
                  </div>
                )}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setOrderOpen(false)}
                className="h-9 px-3.5 text-xs font-medium bg-[#151D28] border border-[#253142] text-slate-200 hover:text-white rounded-md transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!orderConfirmed || orderSubmitting}
                className={`h-9 px-4 text-xs font-medium text-white rounded-md transition-colors disabled:opacity-50 ${
                  orderSide === 'BUY'
                    ? 'bg-emerald-600 hover:bg-emerald-500'
                    : 'bg-rose-600 hover:bg-rose-500'
                }`}
              >
                {orderSubmitting ? 'Sending…' : `Execute ${orderSide}`}
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}

import { useEffect, useState } from 'react';
import { Check, Copy, Download, RefreshCw, ShieldCheck, X } from 'lucide-react';
import { clampLotSize, mapToExnessSymbol } from '../lib/broker';
import { formatPrice } from '../lib/markets';
import { MERIDIAN_BRIDGE_MQ5 } from '../lib/mt5EaTemplate';
import type {
  BrokerOrderResult,
  BrokerStatusResponse,
  MarketAnalysis,
} from '../lib/types';

interface ExnessAccountCardProps {
  status: BrokerStatusResponse | null;
  loading: boolean;
  onRefresh: () => void;
  symbol: string;
  decimals: number;
  analysis: MarketAnalysis;
  useOptimalPlan: boolean;
}

export function ExnessAccountCard({
  status,
  loading,
  onRefresh,
  symbol,
  decimals,
  analysis,
  useOptimalPlan,
}: ExnessAccountCardProps) {
  const [setupOpen, setSetupOpen] = useState(false);
  const [positionsOpen, setPositionsOpen] = useState(false);
  const [orderOpen, setOrderOpen] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [copiedEa, setCopiedEa] = useState(false);

  // Order form state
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

  const serverOrigin =
    typeof window !== 'undefined' ? window.location.origin : 'https://your-app-url';

  // Close open modals on Escape
  useEffect(() => {
    if (!setupOpen && !positionsOpen && !orderOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSetupOpen(false);
        setPositionsOpen(false);
        setOrderOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [setupOpen, positionsOpen, orderOpen]);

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
              {status?.error
                ? status.error
                : 'Connect your Exness MT5 desktop app with the free MeridianBridge EA — $0/month, no MetaApi required.'}
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setSetupOpen(true)}
                className="h-9 px-2.5 text-xs font-medium bg-blue-600 hover:bg-blue-500 text-white rounded-md transition-colors whitespace-nowrap"
              >
                Setup Guide
              </button>
              <button
                type="button"
                onClick={onRefresh}
                disabled={loading}
                className="h-9 px-2.5 text-xs font-medium bg-[#151D28] border border-[#253142] text-slate-200 hover:text-white disabled:opacity-50 rounded-md transition-colors whitespace-nowrap"
              >
                {loading ? 'Checking…' : 'Test Connection'}
              </button>
            </div>
            <p className="text-[11px] text-slate-500 flex items-start gap-1.5 leading-snug">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-500/80 shrink-0 mt-0.5" aria-hidden="true" />
              <span>Your Exness password is never entered in this app.</span>
            </p>
          </div>
        )}
      </section>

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
                Note: AI Studio preview URLs (<code className="font-mono">ais-dev</code> / <code className="font-mono">ais-pre</code>) block external MT5 requests. <strong>Publish</strong> the app first and paste your published URL into MT5.
              </p>
            </div>

            <ol className="space-y-3 text-xs text-slate-300 leading-relaxed list-decimal list-inside">
              <li>
                Open <strong className="text-slate-100">AI Studio Settings → Secrets</strong> and add a new secret named{' '}
                <code className="font-mono text-slate-100 bg-[#0B0F14] px-1.5 py-0.5 rounded">
                  MT5_BRIDGE_SECRET
                </code>{' '}
                with any random passphrase you choose (16+ letters & numbers).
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

      {/* Order Confirmation Modal */}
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

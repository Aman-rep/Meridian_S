import { useEffect, useMemo, useRef, useState } from 'react';
import { STRATEGY_PRESETS, runBacktest } from '../lib/signals';
import { formatCandleTime, formatPrice, formatSignedPercent } from '../lib/markets';
import { MarketDataResponse, StrategyPreset } from '../lib/types';

interface BacktestViewProps {
  marketData: MarketDataResponse | null;
  loading: boolean;
  onChangePreset: (preset: StrategyPreset) => void;
}

export function BacktestView({ marketData, loading, onChangePreset }: BacktestViewProps) {
  const [preset, setPreset] = useState<StrategyPreset>(marketData?.analysis.preset ?? 'balanced');
  const [initialCapital, setInitialCapital] = useState<number>(10000);
  const [riskPercent, setRiskPercent] = useState<number>(1.5);
  const [entryThreshold, setEntryThreshold] = useState<number>(22);
  const [stopAtrMult, setStopAtrMult] = useState<number>(1.5);
  const [targetR, setTargetR] = useState<number>(2.0);
  const [feeBps, setFeeBps] = useState<number>(5);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const chartBoxRef = useRef<HTMLDivElement | null>(null);
  const [chartWidth, setChartWidth] = useState<number>(900);

  useEffect(() => {
    if (marketData?.analysis.preset) {
      setPreset(marketData.analysis.preset);
    }
  }, [marketData?.analysis.preset]);

  useEffect(() => {
    const el = chartBoxRef.current;
    if (!el) return;
    const update = () => {
      const w = Math.floor(el.getBoundingClientRect().width);
      if (w > 0) setChartWidth(w);
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const result = useMemo(() => {
    if (!marketData || marketData.candles.length < 40) return null;
    return runBacktest(
      marketData.candles,
      {
        preset,
        initialCapital: Math.max(100, initialCapital),
        riskPercent: Math.min(10, Math.max(0.25, riskPercent)),
        entryThreshold: Math.min(70, Math.max(10, entryThreshold)),
        stopAtrMultiplier: Math.min(4, Math.max(0.7, stopAtrMult)),
        targetRMultiple: Math.min(6, Math.max(0.8, targetR)),
        feeBps: Math.min(50, Math.max(0, feeBps)),
      },
      marketData.analysis.series,
    );
  }, [marketData, preset, initialCapital, riskPercent, entryThreshold, stopAtrMult, targetR, feeBps]);

  // Draw equity curve vs buy & hold baseline
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !result || result.equityCurve.length < 2) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = chartWidth;
    const height = 270;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(dpr, dpr);

    ctx.fillStyle = '#0B0F14';
    ctx.fillRect(0, 0, width, height);

    const padLeft = 64;
    const padRight = 20;
    const padTop = 20;
    const padBottom = 30;
    const plotW = Math.max(100, width - padLeft - padRight);
    const plotH = Math.max(100, height - padTop - padBottom);

    let minEq = Infinity;
    let maxEq = -Infinity;
    for (const p of result.equityCurve) {
      minEq = Math.min(minEq, p.equity, p.buyHoldEquity);
      maxEq = Math.max(maxEq, p.equity, p.buyHoldEquity);
    }
    const pad = Math.max((maxEq - minEq) * 0.1, result.initialCapital * 0.02);
    minEq -= pad;
    maxEq += pad;

    const toX = (idx: number) =>
      padLeft + (idx / (result.equityCurve.length - 1)) * plotW;
    const toY = (val: number) =>
      padTop + ((maxEq - val) / (maxEq - minEq)) * plotH;

    // Grid
    ctx.strokeStyle = '#18202B';
    ctx.lineWidth = 1;
    ctx.font = '11px "JetBrains Mono", monospace';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';

    for (let t = 0; t <= 4; t++) {
      const r = t / 4;
      const y = padTop + r * plotH;
      const v = maxEq - r * (maxEq - minEq);
      ctx.beginPath();
      ctx.moveTo(padLeft, y);
      ctx.lineTo(width - padRight, y);
      ctx.stroke();

      ctx.fillStyle = '#64748B';
      ctx.fillText(`$${Math.round(v).toLocaleString('en-US')}`, padLeft - 8, y);
    }

    // Starting capital baseline
    const baseY = toY(result.initialCapital);
    ctx.save();
    ctx.strokeStyle = '#2C3849';
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(padLeft, baseY);
    ctx.lineTo(width - padRight, baseY);
    ctx.stroke();
    ctx.restore();

    // Buy & Hold line
    ctx.strokeStyle = '#64748B';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    result.equityCurve.forEach((p, idx) => {
      const x = toX(idx);
      const y = toY(p.buyHoldEquity);
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();

    // Strategy Equity line + subtle fill
    const stratColor = result.netReturnPct >= 0 ? '#10B981' : '#F43F5E';
    ctx.strokeStyle = stratColor;
    ctx.lineWidth = 2;
    ctx.beginPath();
    result.equityCurve.forEach((p, idx) => {
      const x = toX(idx);
      const y = toY(p.equity);
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();

    // Subtle fill to bottom
    ctx.save();
    ctx.lineTo(toX(result.equityCurve.length - 1), padTop + plotH);
    ctx.lineTo(toX(0), padTop + plotH);
    ctx.closePath();
    ctx.fillStyle =
      result.netReturnPct >= 0 ? 'rgba(16, 185, 129, 0.10)' : 'rgba(244, 63, 94, 0.10)';
    ctx.fill();
    ctx.restore();

    // X-axis endpoints
    ctx.fillStyle = '#64748B';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    if (marketData) {
      ctx.fillText(
        formatCandleTime(result.equityCurve[0].time, marketData.timeframe),
        padLeft,
        padTop + plotH + 8,
      );
      ctx.textAlign = 'right';
      ctx.fillText(
        formatCandleTime(
          result.equityCurve[result.equityCurve.length - 1].time,
          marketData.timeframe,
        ),
        width - padRight,
        padTop + plotH + 8,
      );
    }
  }, [result, chartWidth, marketData]);

  const handlePresetChange = (next: StrategyPreset) => {
    setPreset(next);
    setEntryThreshold(STRATEGY_PRESETS[next].entryThreshold);
    setStopAtrMult(STRATEGY_PRESETS[next].stopAtrMultiplier);
    onChangePreset(next);
  };

  if (loading && !marketData) {
    return (
      <div className="max-w-[1400px] mx-auto px-4 sm:px-6 py-12 text-sm text-slate-400">
        Loading live market history for backtesting…
      </div>
    );
  }

  if (!marketData || !result) {
    return (
      <div className="max-w-[1400px] mx-auto px-4 sm:px-6 py-12 text-sm text-slate-400">
        Select an instrument with at least 40 candles of history to run a strategy backtest.
      </div>
    );
  }

  return (
    <div className="max-w-[1400px] mx-auto px-4 sm:px-6 py-6 space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-100">
            Historical Strategy Backtest — {marketData.instrument.displaySymbol}
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Zero-lookahead simulation across {marketData.candles.length} live {marketData.timeframe.toUpperCase()} bars with ATR stops and trading fees.
          </p>
        </div>

        <div className="flex items-center p-0.5 bg-[#111720] rounded-md border border-[#1E2733] self-start md:self-auto">
          {(['balanced', 'trend', 'mean_reversion'] as StrategyPreset[]).map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => handlePresetChange(key)}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                preset === key
                  ? 'bg-[#1E2A3A] text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {STRATEGY_PRESETS[key].label}
            </button>
          ))}
        </div>
      </div>

      {/* Parameter Control Strip */}
      <section className="bg-[#111720] border border-[#1E2733] rounded-lg p-5">
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
          <div>
            <label htmlFor="bt-capital" className="block text-[11px] text-slate-400 mb-1">
              Starting capital ($)
            </label>
            <input
              id="bt-capital"
              type="number"
              min="500"
              step="500"
              value={initialCapital}
              onChange={(e) => setInitialCapital(Number(e.target.value) || 10000)}
              className="w-full h-9 px-3 text-xs font-mono tabular-nums bg-[#0B0F14] border border-[#243040] rounded-md text-slate-100"
            />
          </div>
          <div>
            <label htmlFor="bt-risk" className="block text-[11px] text-slate-400 mb-1">
              Risk per trade (%)
            </label>
            <input
              id="bt-risk"
              type="number"
              min="0.25"
              max="10"
              step="0.25"
              value={riskPercent}
              onChange={(e) => setRiskPercent(Number(e.target.value) || 1.5)}
              className="w-full h-9 px-3 text-xs font-mono tabular-nums bg-[#0B0F14] border border-[#243040] rounded-md text-slate-100"
            />
          </div>
          <div>
            <label htmlFor="bt-thresh" className="block text-[11px] text-slate-400 mb-1">
              Entry score threshold
            </label>
            <input
              id="bt-thresh"
              type="number"
              min="10"
              max="65"
              step="2"
              value={entryThreshold}
              onChange={(e) => setEntryThreshold(Number(e.target.value) || 22)}
              className="w-full h-9 px-3 text-xs font-mono tabular-nums bg-[#0B0F14] border border-[#243040] rounded-md text-slate-100"
            />
          </div>
          <div>
            <label htmlFor="bt-atr" className="block text-[11px] text-slate-400 mb-1">
              Stop ATR multiplier
            </label>
            <input
              id="bt-atr"
              type="number"
              min="0.8"
              max="4"
              step="0.1"
              value={stopAtrMult}
              onChange={(e) => setStopAtrMult(Number(e.target.value) || 1.5)}
              className="w-full h-9 px-3 text-xs font-mono tabular-nums bg-[#0B0F14] border border-[#243040] rounded-md text-slate-100"
            />
          </div>
          <div>
            <label htmlFor="bt-target" className="block text-[11px] text-slate-400 mb-1">
              Target R-multiple
            </label>
            <input
              id="bt-target"
              type="number"
              min="0.8"
              max="6"
              step="0.25"
              value={targetR}
              onChange={(e) => setTargetR(Number(e.target.value) || 2.0)}
              className="w-full h-9 px-3 text-xs font-mono tabular-nums bg-[#0B0F14] border border-[#243040] rounded-md text-slate-100"
            />
          </div>
          <div>
            <label htmlFor="bt-fee" className="block text-[11px] text-slate-400 mb-1">
              Fee per side (bps)
            </label>
            <input
              id="bt-fee"
              type="number"
              min="0"
              max="50"
              step="1"
              value={feeBps}
              onChange={(e) => setFeeBps(Number(e.target.value) || 0)}
              className="w-full h-9 px-3 text-xs font-mono tabular-nums bg-[#0B0F14] border border-[#243040] rounded-md text-slate-100"
            />
          </div>
        </div>
      </section>

      {/* KPI Metrics Row */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
        <div className="bg-[#111720] border border-[#1E2733] rounded-lg px-4 py-3.5">
          <div className="text-[11px] text-slate-400">Net return</div>
          <div
            data-testid="bt-net-return"
            className={`mt-1 text-xl font-semibold font-mono tabular-nums ${
              result.netReturnPct >= 0 ? 'text-emerald-400' : 'text-rose-400'
            }`}
          >
            {formatSignedPercent(result.netReturnPct)}
          </div>
          <div className="mt-0.5 text-[11px] font-mono tabular-nums text-slate-500">
            B&H {formatSignedPercent(result.buyHoldReturnPct)}
          </div>
        </div>
        <div className="bg-[#111720] border border-[#1E2733] rounded-lg px-4 py-3.5">
          <div className="text-[11px] text-slate-400">Win rate</div>
          <div className="mt-1 text-xl font-semibold font-mono tabular-nums text-slate-100">
            {result.winRatePct.toFixed(1)}%
          </div>
          <div className="mt-0.5 text-[11px] font-mono tabular-nums text-slate-500">
            {result.winCount}W / {result.lossCount}L
          </div>
        </div>
        <div className="bg-[#111720] border border-[#1E2733] rounded-lg px-4 py-3.5">
          <div className="text-[11px] text-slate-400">Profit factor</div>
          <div className="mt-1 text-xl font-semibold font-mono tabular-nums text-slate-100">
            {result.profitFactor === null ? '∞' : result.profitFactor.toFixed(2)}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">Gross win / loss</div>
        </div>
        <div className="bg-[#111720] border border-[#1E2733] rounded-lg px-4 py-3.5">
          <div className="text-[11px] text-slate-400">Max drawdown</div>
          <div className="mt-1 text-xl font-semibold font-mono tabular-nums text-rose-400">
            -{result.maxDrawdownPct.toFixed(2)}%
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">Peak to trough</div>
        </div>
        <div className="bg-[#111720] border border-[#1E2733] rounded-lg px-4 py-3.5">
          <div className="text-[11px] text-slate-400">Long trades</div>
          <div className="mt-1 text-xl font-semibold font-mono tabular-nums text-emerald-400">
            {result.longTrades}
          </div>
          <div className="mt-0.5 text-[11px] font-mono tabular-nums text-slate-500">
            {result.longWinRatePct.toFixed(0)}% win
          </div>
        </div>
        <div className="bg-[#111720] border border-[#1E2733] rounded-lg px-4 py-3.5">
          <div className="text-[11px] text-slate-400">Short trades</div>
          <div className="mt-1 text-xl font-semibold font-mono tabular-nums text-rose-400">
            {result.shortTrades}
          </div>
          <div className="mt-0.5 text-[11px] font-mono tabular-nums text-slate-500">
            {result.shortWinRatePct.toFixed(0)}% win
          </div>
        </div>
      </div>

      {/* Equity Curve */}
      <section className="bg-[#111720] border border-[#1E2733] rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#1E2733] flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-100">Equity Curve vs. Buy & Hold</h2>
          <div className="flex items-center gap-4 text-xs text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <span
                className={`w-3 h-0.5 ${
                  result.netReturnPct >= 0 ? 'bg-emerald-400' : 'bg-rose-400'
                }`}
              />
              Strategy (${result.finalEquity.toLocaleString('en-US', { maximumFractionDigits: 0 })})
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-0.5 bg-slate-500" />
              Buy & Hold
            </span>
          </div>
        </div>
        <div ref={chartBoxRef} className="w-full p-2 bg-[#0B0F14]">
          <canvas
            ref={canvasRef}
            aria-label={`Equity curve chart for ${marketData.instrument.displaySymbol} backtest`}
            style={{ width: `${chartWidth - 16}px`, height: '270px' }}
            className="block"
          />
        </div>
      </section>

      {/* Trade Ledger */}
      <section className="bg-[#111720] border border-[#1E2733] rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#1E2733] flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-100">
            Executed Trades ({result.totalTrades})
          </h2>
          <span className="text-xs font-mono tabular-nums text-slate-400">
            Avg R: {result.avgRMultiple >= 0 ? '+' : ''}
            {result.avgRMultiple.toFixed(2)}R · Avg hold {result.avgBarsHeld.toFixed(1)} bars
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#1A2330] text-[11px] font-medium text-slate-500">
                <th className="py-2.5 px-4">#</th>
                <th className="py-2.5 px-3">Side</th>
                <th className="py-2.5 px-3">Entry Time (UTC)</th>
                <th className="py-2.5 px-3 text-right">Entry</th>
                <th className="py-2.5 px-3 text-right">Exit</th>
                <th className="py-2.5 px-3">Exit Reason</th>
                <th className="py-2.5 px-3 text-right">R-Mult</th>
                <th className="py-2.5 px-4 text-right">Net P&L</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#18202C] text-xs font-mono tabular-nums">
              {result.trades.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 px-4 text-center font-sans text-slate-400">
                    No trades triggered at threshold {entryThreshold}. Lower the threshold to inspect more setups.
                  </td>
                </tr>
              ) : (
                [...result.trades].reverse().map((t) => (
                  <tr key={t.id} className="hover:bg-[#151D29] transition-colors">
                    <td className="py-2.5 px-4 text-slate-500">{t.id}</td>
                    <td
                      className={`py-2.5 px-3 font-sans font-medium ${
                        t.side === 'LONG' ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {t.side === 'LONG' ? 'Long' : 'Short'}
                    </td>
                    <td className="py-2.5 px-3 text-slate-300 whitespace-nowrap">
                      {formatCandleTime(t.entryTime, marketData.timeframe)}
                    </td>
                    <td className="py-2.5 px-3 text-right text-slate-200">
                      {formatPrice(t.entryPrice, marketData.instrument.decimals)}
                    </td>
                    <td className="py-2.5 px-3 text-right text-slate-200">
                      {formatPrice(t.exitPrice, marketData.instrument.decimals)}
                    </td>
                    <td className="py-2.5 px-3 font-sans text-slate-400 whitespace-nowrap">
                      {t.exitReason}
                    </td>
                    <td
                      className={`py-2.5 px-3 text-right ${
                        t.rMultiple >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {t.rMultiple >= 0 ? '+' : ''}
                      {t.rMultiple.toFixed(2)}R
                    </td>
                    <td
                      className={`py-2.5 px-4 text-right font-medium whitespace-nowrap ${
                        t.netPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {t.netPnl >= 0 ? '+' : '-'}${Math.abs(t.netPnl).toFixed(2)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

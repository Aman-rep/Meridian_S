import { useEffect, useState } from 'react';
import { getSourceDisplayName } from '../lib/markets';
import { STRATEGY_PRESETS } from '../lib/signals';
import { ProviderStatusResponse } from '../lib/types';

export function MethodologyView() {
  const [providerStatus, setProviderStatus] = useState<ProviderStatusResponse | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/market/providers')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: ProviderStatusResponse | null) => {
        if (active && data) setProviderStatus(data);
      })
      .catch(() => {
        // Leave null if unreachable
      });
    return () => {
      active = false;
    };
  }, []);

  const factors = [
    {
      name: 'Trend Alignment',
      balanced: '28%',
      formula: 'EMA(9) vs EMA(21), EMA(21) vs EMA(50), Price vs EMA(200), and EMA(21) slope',
      rule: 'Bullish when moving averages stack upward with positive slope; scales smoothly through zero normalized by ATR so flat chop remains neutral.',
    },
    {
      name: 'RSI Momentum (14)',
      balanced: '18%',
      formula: "Wilder's smoothed 14-period Relative Strength Index",
      rule: 'In Balanced and Trend modes, readings 50–66 support bullish continuation while >74 warns of pullback risk. In Mean Reversion mode, <30 favors Long reversals and >70 favors Short reversals.',
    },
    {
      name: 'MACD Impulse (12/26/9)',
      balanced: '20%',
      formula: 'EMA(12) − EMA(26) line, EMA(9) signal, and histogram acceleration',
      rule: 'Detects fresh signal-line crossovers and ATR-normalized histogram expansion to confirm directional momentum shifts.',
    },
    {
      name: 'Bollinger Position (%B)',
      balanced: '12%',
      formula: 'SMA(20) ± 2 × standard deviation envelope',
      rule: 'Flags statistical discount near the lower band and overextension above the upper band.',
    },
    {
      name: 'Volume Confirmation',
      balanced: '10%',
      formula: 'Current bar volume divided by 20-bar volume SMA',
      rule: 'High relative volume (>1.5x) amplifies conviction in the bar direction. Automatically re-normalized if an instrument reports no volume (such as spot FX).',
    },
    {
      name: 'Pivot Structure',
      balanced: '12%',
      formula: 'Clustered swing-high and swing-low pivots over the prior 90 bars',
      rule: 'Rewards entering Long near swing support and Short near overhead resistance to improve asymmetry.',
    },
  ];

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8 space-y-8">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-100">
          Signal Methodology & Data Sources
        </h1>
        <p className="mt-2 text-sm text-slate-400 leading-relaxed max-w-2xl">
          Every Long, Short, and Neutral call in Meridian Signal is produced deterministically from live OHLCV market candles—no black-box scores and no lookahead bias.
        </p>
      </div>

      {/* Live Market Data Provider Router Status */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-base font-semibold text-slate-100">1. Live Market Data Routing</h2>
          {providerStatus && (
            <span className="text-xs text-slate-400">
              Equities primary:{' '}
              <span className="text-slate-200 font-medium">
                {getSourceDisplayName(providerStatus.activeEquitiesPrimary)}
              </span>
              <span aria-hidden="true"> · </span>
              Crypto primary:{' '}
              <span className="text-slate-200 font-medium">
                {getSourceDisplayName(providerStatus.activeCryptoPrimary)}
              </span>
            </span>
          )}
        </div>

        <div className="bg-[#111720] border border-[#1E2733] rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#1A2330] text-[11px] font-medium text-slate-500">
                  <th className="py-2.5 px-4">Provider</th>
                  <th className="py-2.5 px-3">Tier</th>
                  <th className="py-2.5 px-3">Coverage</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-4 hidden sm:table-cell">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#18202C]">
                {(providerStatus?.providers ?? []).map((p) => (
                  <tr key={p.id} className="hover:bg-[#141B26] transition-colors">
                    <td className="py-3 px-4 font-medium text-slate-100 whitespace-nowrap">
                      {p.name}
                    </td>
                    <td className="py-3 px-3 text-slate-400 whitespace-nowrap">{p.tier}</td>
                    <td className="py-3 px-3 text-slate-300 whitespace-nowrap">
                      {p.assetCoverage}
                    </td>
                    <td
                      className={`py-3 px-3 font-medium whitespace-nowrap ${
                        p.configured ? 'text-emerald-400' : 'text-slate-400'
                      }`}
                    >
                      {p.configured ? 'Active' : 'Not configured'}
                    </td>
                    <td className="py-3 px-4 text-slate-400 hidden sm:table-cell leading-relaxed">
                      {p.note}
                    </td>
                  </tr>
                ))}
                {!providerStatus && (
                  <tr>
                    <td colSpan={5} className="py-6 px-4 text-slate-500 text-center">
                      Checking configured server-side data providers…
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <div className="px-4 py-3 border-t border-[#1A2330] text-[11px] text-slate-400 leading-relaxed">
            API keys stay exclusively in server environment variables (<span className="font-mono text-slate-300">ALPACA_API_KEY</span>, <span className="font-mono text-slate-300">ALPACA_API_SECRET</span>, <span className="font-mono text-slate-300">POLYGON_API_KEY</span>) and are never sent to the browser. When unset, the router uses free keyless feeds automatically.
          </div>
        </div>
      </section>

      {/* Entry Decision Rules */}
      <section className="space-y-3">
        <h2 className="text-base font-semibold text-slate-100">2. Decision Thresholds</h2>
        <div className="bg-[#111720] border border-[#1E2733] rounded-lg divide-y divide-[#1A2330] text-sm">
          <div className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <span className="font-medium text-emerald-400">Strong Long</span>
            <span className="font-mono tabular-nums text-xs text-slate-300">
              Confluence score ≥ +50 (Balanced) · ≥ +52 (Trend) · ≥ +46 (Mean Reversion)
            </span>
          </div>
          <div className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <span className="font-medium text-emerald-300">Moderate Long</span>
            <span className="font-mono tabular-nums text-xs text-slate-300">
              Confluence score between +entry threshold and strong threshold
            </span>
          </div>
          <div className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <span className="font-medium text-slate-300">Neutral (Stand Aside)</span>
            <span className="font-mono tabular-nums text-xs text-slate-300">
              Score between -{STRATEGY_PRESETS.balanced.entryThreshold - 1} and +
              {STRATEGY_PRESETS.balanced.entryThreshold - 1}
            </span>
          </div>
          <div className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <span className="font-medium text-rose-300">Moderate Short</span>
            <span className="font-mono tabular-nums text-xs text-slate-300">
              Confluence score between -entry threshold and -strong threshold
            </span>
          </div>
          <div className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <span className="font-medium text-rose-400">Strong Short</span>
            <span className="font-mono tabular-nums text-xs text-slate-300">
              Confluence score ≤ -50 (Balanced) · ≤ -52 (Trend) · ≤ -46 (Mean Reversion)
            </span>
          </div>
        </div>
      </section>

      {/* Factor Weights */}
      <section className="space-y-3">
        <h2 className="text-base font-semibold text-slate-100">3. Six-Factor Technical Model</h2>
        <div className="bg-[#111720] border border-[#1E2733] rounded-lg divide-y divide-[#1A2330]">
          {factors.map((f) => (
            <div key={f.name} className="p-5 space-y-1.5">
              <div className="flex items-center justify-between gap-4">
                <h3 className="text-sm font-semibold text-slate-100">{f.name}</h3>
                <span className="text-xs font-mono tabular-nums text-slate-400">
                  Balanced weight {f.balanced}
                </span>
              </div>
              <div className="text-xs font-mono text-sky-400/90">{f.formula}</div>
              <p className="text-xs text-slate-400 leading-relaxed">{f.rule}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Risk & Execution Geometry */}
      <section className="space-y-3">
        <h2 className="text-base font-semibold text-slate-100">
          4. Stop-Loss, Take-Profit & Position Sizing
        </h2>
        <div className="bg-[#111720] border border-[#1E2733] rounded-lg p-5 space-y-3 text-xs text-slate-300 leading-relaxed">
          <p>
            <strong className="text-slate-100">Volatility-adjusted stops:</strong> Initial stop-loss distance starts at <span className="font-mono">ATR(14) × preset multiplier</span> (1.5x Balanced, 1.8x Trend, 1.35x Mean Reversion) and anchors behind the nearest swing pivot if it sits within a reasonable 0.9–2.6× ATR window.
          </p>
          <p>
            <strong className="text-slate-100">Asymmetric R-multiple targets:</strong> Take Profit 1 is placed at <span className="font-mono">1.5R</span>, Take Profit 2 at <span className="font-mono">2.5R</span>, and Take Profit 3 at <span className="font-mono">3.5R</span> relative to initial stop risk.
          </p>
          <p>
            <strong className="text-slate-100">Conservative backtest assumptions:</strong> If both stop-loss and take-profit occur inside the same candle, the simulator assumes the stop-loss triggered first. Commission fees are deducted on both entry and exit.
          </p>
        </div>
      </section>

      {/* Disclaimer */}
      <section className="pt-4 border-t border-[#1E2733] space-y-2 text-xs text-slate-500 leading-relaxed">
        <p>
          <strong className="text-slate-400">Note on legacy APIs:</strong> IEX Cloud shut down on August 31, 2024, and Polygon.io rebranded to Massive. For cloud web apps, Alpaca Markets (free Basic tier) or Massive are stronger choices than Interactive Brokers, which requires a local gateway daemon.
        </p>
        <p>
          <strong className="text-slate-400">Disclaimer:</strong> Meridian Signal provides quantitative technical analysis for informational and educational research only. It does not constitute financial, investment, or trading advice. Always verify live broker execution prices and manage risk carefully.
        </p>
      </section>
    </div>
  );
}

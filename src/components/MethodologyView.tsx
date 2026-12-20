import { useEffect, useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { getSourceDisplayName } from '../lib/markets';
import { ProviderStatusResponse } from '../lib/types';

export function MethodologyView() {
  const [providerStatus, setProviderStatus] = useState<ProviderStatusResponse | null>(null);
  const [showProviders, setShowProviders] = useState(false);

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

  const steps = [
    {
      title: '1. Clear Buy, Sell, or Wait Signals',
      body: 'Every signal checks six things on the live price chart: overall trend, buying strength, momentum shifts, price stretch, trading volume, and nearby support or resistance. When most agree, you get a Buy or Sell signal. When they conflict, it tells you to Wait.',
    },
    {
      title: '2. Best Win-Rate Stop Loss & Take Profit',
      body: 'Instead of guessing where to exit, Meridian Signal tests dozens of stop-loss and profit-target distances against recent history on that chart and highlights the pair with the highest past success rate.',
    },
    {
      title: '3. Free Exness MT5 Connection & Tiny-Risk Auto-Trade',
      body: 'You can connect your Exness MetaTrader 5 app for free without entering any broker password. Optional Auto-Trade risks just 0.01% to 0.50% per trade and automatically pauses for the day if a small daily loss limit is reached.',
    },
  ];

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-100">
          How Meridian Signal Works
        </h1>
        <p className="mt-1.5 text-sm text-slate-400 leading-relaxed">
          Plain-English guide to reading signals, managing risk, and connecting your MT5 account.
        </p>
      </div>

      {/* 3 Simple Steps */}
      <section className="bg-[#111720] border border-[#1E2733] rounded-lg divide-y divide-[#1A2330]">
        {steps.map((step) => (
          <div key={step.title} className="p-5 space-y-1.5">
            <h2 className="text-sm font-semibold text-slate-100">{step.title}</h2>
            <p className="text-xs text-slate-300 leading-relaxed">{step.body}</p>
          </div>
        ))}
      </section>

      {/* Collapsible Live Data Sources */}
      <section className="bg-[#111720] border border-[#1E2733] rounded-lg overflow-hidden">
        <button
          type="button"
          onClick={() => setShowProviders((v) => !v)}
          aria-expanded={showProviders}
          className="w-full px-5 py-3.5 flex items-center justify-between gap-2 text-left hover:bg-[#141B26] transition-colors"
        >
          <div>
            <div className="text-sm font-semibold text-slate-100">Live Market Data Connections</div>
            {providerStatus && (
              <div className="text-xs text-slate-400 mt-0.5">
                Stocks: {getSourceDisplayName(providerStatus.activeEquitiesPrimary)} · Crypto:{' '}
                {getSourceDisplayName(providerStatus.activeCryptoPrimary)}
              </div>
            )}
          </div>
          {showProviders ? (
            <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
          ) : (
            <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
          )}
        </button>

        {showProviders && (
          <div className="border-t border-[#1E2733] overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#1A2330] text-[11px] font-medium text-slate-500">
                  <th className="py-2.5 px-5">Data Feed</th>
                  <th className="py-2.5 px-3">Markets</th>
                  <th className="py-2.5 px-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#18202C]">
                {(providerStatus?.providers ?? []).map((p) => (
                  <tr key={p.id}>
                    <td className="py-3 px-5 font-medium text-slate-100 whitespace-nowrap">
                      {p.name}
                    </td>
                    <td className="py-3 px-3 text-slate-300 whitespace-nowrap">
                      {p.assetCoverage}
                    </td>
                    <td
                      className={`py-3 px-3 font-medium whitespace-nowrap ${
                        p.configured ? 'text-emerald-400' : 'text-slate-500'
                      }`}
                    >
                      {p.configured ? 'Active' : 'Standby'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <p className="text-xs text-slate-500 leading-relaxed">
        All signals and backtests are for informational research only and do not guarantee future results. Always verify trade sizes and stop-loss levels before executing live orders.
      </p>
    </div>
  );
}

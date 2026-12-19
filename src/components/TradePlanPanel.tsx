import { useMemo, useState } from 'react';
import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';
import { formatPrice } from '../lib/markets';
import { calculatePositionSize } from '../lib/signals';
import { AutoTraderStatusResponse, BrokerStatusResponse, MarketAnalysis } from '../lib/types';
import { ExnessAccountCard } from './ExnessAccountCard';
import { SignalText, formatSignedScore } from './SignalLabel';

interface TradePlanPanelProps {
  analysis: MarketAnalysis;
  symbol: string;
  displaySymbol: string;
  decimals: number;
  useOptimalPlan?: boolean;
  onToggleOptimalPlan?: () => void;
  brokerStatus?: BrokerStatusResponse | null;
  brokerLoading?: boolean;
  onRefreshBroker?: () => void;
  autoTraderStatus?: AutoTraderStatusResponse | null;
  onAutoTraderChange?: (next: AutoTraderStatusResponse) => void;
}

export function TradePlanPanel({
  analysis,
  symbol,
  displaySymbol,
  decimals,
  useOptimalPlan = false,
  onToggleOptimalPlan,
  brokerStatus = null,
  brokerLoading = false,
  onRefreshBroker,
  autoTraderStatus = null,
  onAutoTraderChange,
}: TradePlanPanelProps) {
  const [accountSize, setAccountSize] = useState<string>('10000');
  const [riskPercent, setRiskPercent] = useState<string>('1.5');

  const plan = analysis.tradePlan;
  const optimal = analysis.optimalSlTp;
  const optimalActive = Boolean(useOptimalPlan && optimal);

  const sizing = useMemo(() => {
    if (!plan) return null;
    const stopLoss = optimalActive && optimal ? optimal.stopLoss : plan.stopLoss;
    const tp1 = optimalActive && optimal ? optimal.takeProfit : plan.tp1;
    const tp2 = optimalActive && optimal ? optimal.takeProfit : plan.tp2;
    const action = optimalActive && optimal ? optimal.projectedAction : plan.action;
    return calculatePositionSize({
      accountSize: Number(accountSize),
      riskPercent: Number(riskPercent),
      entryPrice: plan.entryPrice,
      stopLoss,
      tp1,
      tp2,
      action,
    });
  }, [accountSize, riskPercent, plan, optimal, optimalActive]);

  const verdictAccent =
    analysis.action === 'LONG'
      ? 'text-emerald-400'
      : analysis.action === 'SHORT'
        ? 'text-rose-400'
        : 'text-slate-200';

  const verdictSurface =
    analysis.action === 'LONG'
      ? 'bg-emerald-500/10 border-emerald-500/30'
      : analysis.action === 'SHORT'
        ? 'bg-rose-500/10 border-rose-500/30'
        : 'bg-[#151C27] border-[#253041]';

  // Position of bipolar score marker (-100..+100 mapped to 0%..100%)
  const meterPct = Math.max(2, Math.min(98, (analysis.score + 100) / 2));

  const basisLabel =
    optimal?.sampleBasis === 'LONG'
      ? 'Long setups'
      : optimal?.sampleBasis === 'SHORT'
        ? 'Short setups'
        : 'All setups';

  return (
    <div className="space-y-4">
      {/* Primary Signal Verdict Card */}
      <section className={`rounded-lg border p-5 ${verdictSurface}`} aria-label="Trade signal verdict">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="text-xs text-slate-400">
              {displaySymbol} trade setup
            </div>
            <div className={`mt-1 flex items-center gap-2 text-2xl font-semibold tracking-tight ${verdictAccent}`}>
              {analysis.action === 'LONG' && <ArrowUpRight className="w-6 h-6 shrink-0" aria-hidden="true" />}
              {analysis.action === 'SHORT' && <ArrowDownRight className="w-6 h-6 shrink-0" aria-hidden="true" />}
              {analysis.action === 'NEUTRAL' && <Minus className="w-6 h-6 shrink-0" aria-hidden="true" />}
              <span data-testid="signal-verdict">
                {analysis.action === 'LONG'
                  ? 'Enter Long'
                  : analysis.action === 'SHORT'
                    ? 'Enter Short'
                    : 'Stand Aside'}
              </span>
            </div>
            <div className="mt-1 text-xs text-slate-400">
              <span>{analysis.tier}</span>
              <span aria-hidden="true"> · </span>
              <span>
                {analysis.bullishCount} bullish / {analysis.bearishCount} bearish / {analysis.neutralCount} neutral
              </span>
            </div>
          </div>

          <div className="text-right font-mono tabular-nums shrink-0">
            <div className="text-xs text-slate-400">Confluence</div>
            <div className={`text-2xl font-semibold ${verdictAccent}`}>
              {formatSignedScore(analysis.score)}
            </div>
            <div className="text-[11px] text-slate-400">
              out of ±100
            </div>
          </div>
        </div>

        {/* Bipolar Confluence Bar */}
        <div className="mt-4">
          <div className="flex items-center justify-between text-[11px] text-slate-500 mb-1.5">
            <span>Short bias (-100)</span>
            <span>Neutral (0)</span>
            <span>Long bias (+100)</span>
          </div>
          <div className="relative h-2 w-full rounded-full bg-[#0B0F14] overflow-hidden border border-[#1E2733]">
            <div className="absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-rose-500/45 to-transparent" />
            <div className="absolute inset-y-0 right-0 w-1/2 bg-gradient-to-l from-emerald-500/45 to-transparent" />
            <div className="absolute inset-y-0 left-1/2 w-px bg-slate-500/60" />
            <div
              style={{ left: `${meterPct}%` }}
              className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-3 h-3 rounded-full bg-white border-2 border-[#0B0F14]"
            />
          </div>
        </div>

        <p className="mt-4 text-xs text-slate-300 leading-relaxed">{analysis.summary}</p>
      </section>

      {/* Best Historical Success-Rate SL & TP Optimizer */}
      {optimal && (
        <section
          className="bg-[#111720] border border-[#1E2733] rounded-lg p-5"
          aria-label="Best success rate stop loss and take profit"
        >
          <div className="flex items-center justify-between gap-2 mb-3">
            <h3 className="text-sm font-semibold text-slate-100">Best Win-Rate SL / TP</h3>
            {onToggleOptimalPlan && (
              <button
                type="button"
                onClick={onToggleOptimalPlan}
                aria-pressed={optimalActive}
                className={`px-2.5 py-1 text-[11px] font-medium rounded border transition-colors whitespace-nowrap shrink-0 ${
                  optimalActive
                    ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                    : 'bg-[#151D28] border-[#253142] text-slate-300 hover:text-white'
                }`}
              >
                {optimalActive ? 'Applied on chart' : 'Apply to chart'}
              </button>
            )}
          </div>

          <div className="pb-3 border-b border-[#1A2330]">
            <div className="text-[11px] text-slate-500">
              Historical success rate ({basisLabel})
            </div>
            <div className="mt-1 flex items-end justify-between gap-3">
              <div
                data-testid="best-win-rate"
                className={`text-2xl font-semibold font-mono tabular-nums leading-none ${
                  optimal.winRatePct >= 55 ? 'text-emerald-400' : 'text-slate-100'
                }`}
              >
                {optimal.winRatePct.toFixed(1)}%
              </div>
              <div className="text-right text-[11px] font-mono tabular-nums text-slate-400 shrink-0">
                <div className="whitespace-nowrap">
                  {optimal.wins}W / {optimal.losses}L · {optimal.totalTrades} trades
                </div>
                <div
                  className={`whitespace-nowrap mt-0.5 ${
                    optimal.expectancyR >= 0 ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  EV {optimal.expectancyR >= 0 ? '+' : ''}
                  {optimal.expectancyR.toFixed(2)}R
                  {optimal.profitFactor !== null && ` · PF ${optimal.profitFactor.toFixed(2)}`}
                </div>
              </div>
            </div>
          </div>

          <div className="divide-y divide-[#1A2330] text-xs font-mono tabular-nums">
            <div className="py-2.5 flex items-center justify-between gap-2">
              <span className="font-sans text-slate-400">
                Stop Loss ({optimal.stopAtrMultiplier}x ATR)
              </span>
              <span className="text-rose-400 font-medium" data-testid="best-sl-price">
                {formatPrice(optimal.stopLoss, decimals)}
                <span className="text-slate-500 ml-1.5">
                  ({optimal.projectedAction === 'LONG' ? '-' : '+'}
                  {optimal.stopPercent.toFixed(2)}%)
                </span>
              </span>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-2">
              <span className="font-sans text-slate-400">
                Take Profit ({optimal.targetRMultiple}R)
              </span>
              <span className="text-emerald-400 font-medium" data-testid="best-tp-price">
                {formatPrice(optimal.takeProfit, decimals)}
                <span className="text-slate-500 ml-1.5">
                  ({optimal.projectedAction === 'LONG' ? '+' : '-'}
                  {optimal.takeProfitPercent.toFixed(2)}%)
                </span>
              </span>
            </div>
          </div>

          {optimal.topCandidates.length > 1 && (
            <div className="mt-2 pt-2.5 border-t border-[#1A2330]">
              <div className="text-[11px] text-slate-500 mb-1.5">
                Top tested brackets ({optimal.evaluatedCombos} combos)
              </div>
              <table className="w-full text-[11px] font-mono tabular-nums">
                <thead>
                  <tr className="text-slate-500 border-b border-[#18202C]">
                    <th className="py-1 text-left font-sans font-medium">SL</th>
                    <th className="py-1 text-left font-sans font-medium">TP</th>
                    <th className="py-1 text-right font-sans font-medium">Win %</th>
                    <th className="py-1 text-right font-sans font-medium">EV</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#18202C]">
                  {optimal.topCandidates.map((c, idx) => (
                    <tr
                      key={`${c.stopAtrMultiplier}-${c.targetRMultiple}`}
                      className={idx === 0 ? 'text-slate-100' : 'text-slate-400'}
                    >
                      <td className="py-1">{c.stopAtrMultiplier}x ATR</td>
                      <td className="py-1">{c.targetRMultiple}R</td>
                      <td className={`py-1 text-right ${idx === 0 ? 'text-emerald-400 font-medium' : ''}`}>
                        {c.winRatePct.toFixed(1)}%
                      </td>
                      <td className={`py-1 text-right ${c.expectancyR >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                        {c.expectancyR >= 0 ? '+' : ''}
                        {c.expectancyR.toFixed(2)}R
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <p className="mt-2.5 text-[11px] text-slate-500 leading-relaxed">
            {analysis.action === 'NEUTRAL'
              ? `Signal is neutral; prices reflect a reference ${optimal.projectedAction} bracket.`
              : `Optimized strictly forward on historical signals (SL wins ties).`}{' '}
            {optimal.totalTrades < 8 ? 'Small sample — treat as indicative.' : ''}
          </p>
        </section>
      )}

      {/* Actionable Price Levels */}
      {plan && (
        <section className="bg-[#111720] border border-[#1E2733] rounded-lg p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-slate-100">
              {plan.action === 'NEUTRAL' ? 'Key Breakout Reference Levels' : 'Standard Execution Levels'}
            </h3>
            {analysis.latestIndicators.atrPercent !== null && (
              <span className="text-[11px] font-mono tabular-nums text-slate-400">
                ATR {analysis.latestIndicators.atrPercent.toFixed(2)}%
              </span>
            )}
          </div>

          <div className="divide-y divide-[#1A2330] text-xs font-mono tabular-nums">
            <div className="py-2.5 flex items-center justify-between gap-2">
              <span className="font-sans text-slate-400">
                {plan.action === 'NEUTRAL' ? 'Current Reference' : 'Entry Zone'}
              </span>
              <span className="text-slate-100 font-medium">
                {formatPrice(plan.entryLow, decimals)} – {formatPrice(plan.entryHigh, decimals)}
              </span>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-2">
              <span className="font-sans text-slate-400">
                {plan.action === 'NEUTRAL' ? 'Support Trigger' : 'Stop Loss'}
              </span>
              <span className="text-rose-400 font-medium">
                {formatPrice(plan.stopLoss, decimals)}
                {plan.action !== 'NEUTRAL' && (
                  <span className="text-slate-500 ml-1.5">(-{plan.stopPercent.toFixed(2)}%)</span>
                )}
              </span>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-2">
              <span className="font-sans text-slate-400">
                {plan.action === 'NEUTRAL' ? 'Resistance Trigger' : 'Take Profit 1 (1.5R)'}
              </span>
              <span className="text-emerald-400 font-medium">
                {formatPrice(plan.tp1, decimals)}
              </span>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-2">
              <span className="font-sans text-slate-400">Take Profit 2 (2.5R)</span>
              <span className="text-emerald-400 font-medium">
                {formatPrice(plan.tp2, decimals)}
              </span>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-2">
              <span className="font-sans text-slate-400">Take Profit 3 (3.5R)</span>
              <span className="text-emerald-300 font-medium">
                {formatPrice(plan.tp3, decimals)}
              </span>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-2">
              <span className="font-sans text-slate-400">Risk / Reward (TP2)</span>
              <span className="text-slate-100">1 : {plan.riskRewardTp2.toFixed(2)}</span>
            </div>
          </div>

          <p className="mt-3 pt-3 border-t border-[#1A2330] text-[11px] text-slate-400 leading-relaxed">
            {plan.invalidationRule}
          </p>
        </section>
      )}

      {/* Position Sizing Calculator */}
      {plan && (
        <section className="bg-[#111720] border border-[#1E2733] rounded-lg p-5">
          <div className="flex items-center justify-between gap-2 mb-3">
            <h3 className="text-sm font-semibold text-slate-100">Position Size Calculator</h3>
            <span className="text-[11px] text-slate-500">
              {optimalActive ? 'Best SL/TP' : 'Standard SL/TP'}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="calc-capital" className="block text-[11px] text-slate-400 mb-1">
                Account capital ($)
              </label>
              <input
                id="calc-capital"
                type="number"
                min="100"
                step="100"
                value={accountSize}
                onChange={(e) => setAccountSize(e.target.value)}
                className="w-full h-9 px-3 text-xs font-mono tabular-nums bg-[#0B0F14] border border-[#243040] rounded-md text-slate-100 focus:border-blue-500"
              />
            </div>
            <div>
              <label htmlFor="calc-risk" className="block text-[11px] text-slate-400 mb-1">
                Risk per trade (%)
              </label>
              <input
                id="calc-risk"
                type="number"
                min="0.1"
                max="10"
                step="0.25"
                value={riskPercent}
                onChange={(e) => setRiskPercent(e.target.value)}
                className="w-full h-9 px-3 text-xs font-mono tabular-nums bg-[#0B0F14] border border-[#243040] rounded-md text-slate-100 focus:border-blue-500"
              />
            </div>
          </div>

          {sizing && sizing.valid ? (
            <div className="mt-4 pt-3 border-t border-[#1A2330] grid grid-cols-2 gap-y-2.5 gap-x-4 text-xs font-mono tabular-nums">
              <div>
                <div className="font-sans text-[11px] text-slate-500">Max loss at SL</div>
                <div className="text-rose-400 font-medium">-${sizing.riskAmount.toFixed(2)}</div>
              </div>
              <div>
                <div className="font-sans text-[11px] text-slate-500">Position size</div>
                <div className="text-slate-100 font-medium" data-testid="calc-units">
                  {sizing.units >= 100
                    ? sizing.units.toFixed(2)
                    : sizing.units >= 1
                      ? sizing.units.toFixed(3)
                      : sizing.units.toFixed(5)}{' '}
                  units
                </div>
              </div>
              <div>
                <div className="font-sans text-[11px] text-slate-500">Notional value</div>
                <div className="text-slate-100">
                  ${sizing.positionValue.toLocaleString('en-US', { maximumFractionDigits: 0 })}
                  <span className="text-slate-500 ml-1">({sizing.leverageRequired.toFixed(2)}x)</span>
                </div>
              </div>
              <div>
                <div className="font-sans text-[11px] text-slate-500">
                  {optimalActive ? `Profit at TP (${optimal?.targetRMultiple}R)` : 'Profit at TP2'}
                </div>
                <div className="text-emerald-400 font-medium">+${sizing.profitAtTp2.toFixed(2)}</div>
              </div>
            </div>
          ) : (
            <p className="mt-3 text-[11px] text-slate-500">
              Enter positive capital and risk values to calculate sizing.
            </p>
          )}
        </section>
      )}

      {onRefreshBroker && (
        <ExnessAccountCard
          status={brokerStatus}
          loading={brokerLoading}
          onRefresh={onRefreshBroker}
          autoTraderStatus={autoTraderStatus}
          onAutoTraderChange={onAutoTraderChange ?? (() => {})}
          symbol={symbol}
          decimals={decimals}
          analysis={analysis}
          useOptimalPlan={optimalActive}
        />
      )}
    </div>
  );
}

interface FactorBreakdownProps {
  analysis: MarketAnalysis;
}

export function FactorBreakdown({ analysis }: FactorBreakdownProps) {
  return (
    <section className="bg-[#111720] border border-[#1E2733] rounded-lg overflow-hidden">
      <div className="px-5 py-3.5 border-b border-[#1E2733] flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-slate-100">Indicator Confluence Breakdown</h3>
        <span className="text-xs text-slate-400">
          Weighted model across 6 independent technical factors
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-[#1A2330] text-[11px] font-medium text-slate-500">
              <th className="py-2.5 px-5">Factor</th>
              <th className="py-2.5 px-3">Reading</th>
              <th className="py-2.5 px-3">Bias</th>
              <th className="py-2.5 px-3 text-right">Weight</th>
              <th className="py-2.5 px-3 text-right">Score</th>
              <th className="py-2.5 px-5 hidden md:table-cell">Rationale</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#18202C] text-xs">
            {analysis.factors.map((f) => (
              <tr key={f.id} className="hover:bg-[#141B26] transition-colors">
                <td className="py-3 px-5 font-medium text-slate-100 whitespace-nowrap">
                  {f.name}
                </td>
                <td className="py-3 px-3 font-mono tabular-nums text-slate-300 whitespace-nowrap">
                  {f.reading}
                </td>
                <td className="py-3 px-3">
                  <SignalText action={f.bias} />
                </td>
                <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-400 whitespace-nowrap">
                  {Math.round(f.weight * 100)}%
                </td>
                <td
                  className={`py-3 px-3 text-right font-mono tabular-nums font-medium whitespace-nowrap ${
                    f.score >= 15
                      ? 'text-emerald-400'
                      : f.score <= -15
                        ? 'text-rose-400'
                        : 'text-slate-400'
                  }`}
                >
                  {formatSignedScore(f.score)}
                </td>
                <td className="py-3 px-5 text-slate-400 hidden md:table-cell leading-relaxed">
                  {f.explanation}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

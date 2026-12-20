import { useMemo, useState } from 'react';
import { ArrowDownRight, ArrowUpRight, ChevronDown, ChevronUp, Minus } from 'lucide-react';
import { formatPrice } from '../lib/markets';
import { calculatePositionSize } from '../lib/signals';
import { AutoTraderStatusResponse, BrokerStatusResponse, MarketAnalysis } from '../lib/types';
import { ExnessAccountCard } from './ExnessAccountCard';
import { SignalText } from './SignalLabel';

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
  const [riskPercent, setRiskPercent] = useState<string>('1');
  const [showPlanDetails, setShowPlanDetails] = useState(false);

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

  // Position of market balance meter (-100..+100 mapped to 4%..96%)
  const meterPct = Math.max(4, Math.min(96, (analysis.score + 100) / 2));

  const strengthLabel =
    analysis.action === 'NEUTRAL'
      ? 'Mixed market — best to wait'
      : Math.abs(analysis.score) >= 50
        ? 'Strong setup'
        : 'Clear setup';

  const checksLabel =
    analysis.action === 'LONG'
      ? `${analysis.bullishCount} of ${analysis.factors.length} checks say Buy`
      : analysis.action === 'SHORT'
        ? `${analysis.bearishCount} of ${analysis.factors.length} checks say Sell`
        : `${analysis.bullishCount} Buy · ${analysis.bearishCount} Sell · ${analysis.neutralCount} Wait`;

  const plainSummary =
    analysis.action === 'LONG'
      ? `${analysis.bullishCount} of ${analysis.factors.length} market checks point up. You can look to buy near the current price with a safety stop below support.`
      : analysis.action === 'SHORT'
        ? `${analysis.bearishCount} of ${analysis.factors.length} market checks point down. Avoid buying right now, or consider selling with a safety stop above resistance.`
        : `Signals are split (${analysis.bullishCount} say buy, ${analysis.bearishCount} say sell). Best to wait until more checks agree on a clear direction.`;

  return (
    <div className="space-y-4">
      {/* 1. Clear Plain-English Verdict */}
      <section className={`rounded-lg border p-5 ${verdictSurface}`} aria-label="Trade signal verdict">
        <div className="text-xs text-slate-400">
          {displaySymbol} Signal
        </div>
        <div className={`mt-1 flex items-center gap-2 text-2xl font-semibold tracking-tight ${verdictAccent}`}>
          {analysis.action === 'LONG' && <ArrowUpRight className="w-6 h-6 shrink-0" aria-hidden="true" />}
          {analysis.action === 'SHORT' && <ArrowDownRight className="w-6 h-6 shrink-0" aria-hidden="true" />}
          {analysis.action === 'NEUTRAL' && <Minus className="w-6 h-6 shrink-0" aria-hidden="true" />}
          <span data-testid="signal-verdict">
            {analysis.action === 'LONG'
              ? 'Buy (Long)'
              : analysis.action === 'SHORT'
                ? 'Sell (Short)'
                : 'Wait'}
          </span>
        </div>
        <div className="mt-1 text-xs text-slate-300">
          {strengthLabel} · {checksLabel}
        </div>

        {/* Simple Sell / Wait / Buy Bar */}
        <div className="mt-4">
          <div className="flex items-center justify-between text-[11px] text-slate-500 mb-1.5">
            <span>Sell</span>
            <span>Wait</span>
            <span>Buy</span>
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

        <p className="mt-3.5 text-xs text-slate-300 leading-relaxed">{plainSummary}</p>
      </section>

      {/* 2. Unified Trade Plan (Entry, Stop Loss & Take Profit) */}
      {(plan || optimal) && (
        <section
          className="bg-[#111720] border border-[#1E2733] rounded-lg p-5"
          aria-label="Trade plan stop loss and take profit"
        >
          <div className="flex items-center justify-between gap-2 mb-3">
            <h3 className="text-sm font-semibold text-slate-100">Trade Plan</h3>
            {optimal && onToggleOptimalPlan && (
              <div
                className="flex items-center p-0.5 bg-[#0B0F14] rounded-md border border-[#1E2733]"
                role="group"
                aria-label="Stop loss and target mode"
              >
                <button
                  type="button"
                  onClick={() => {
                    if (!useOptimalPlan) onToggleOptimalPlan();
                  }}
                  className={`px-2 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap ${
                    optimalActive
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Best Win-Rate
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (useOptimalPlan) onToggleOptimalPlan();
                  }}
                  className={`px-2 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap ${
                    !optimalActive
                      ? 'bg-[#1D2634] text-slate-100'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Standard
                </button>
              </div>
            )}
          </div>

          {optimal && (
            <div className="pb-3 mb-1 border-b border-[#1A2330] flex items-end justify-between gap-3">
              <div>
                <div className="text-[11px] text-slate-400">Past win rate</div>
                <div
                  data-testid="best-win-rate"
                  className={`text-xl font-semibold font-mono tabular-nums leading-tight ${
                    optimal.winRatePct >= 55 ? 'text-emerald-400' : 'text-slate-100'
                  }`}
                >
                  {optimal.winRatePct.toFixed(1)}%
                </div>
              </div>
              <div className="text-right text-[11px] text-slate-400 font-mono tabular-nums">
                <div>
                  {optimal.wins} wins · {optimal.losses} losses
                </div>
                <div className="text-slate-500 font-sans">
                  from {optimal.totalTrades} past setups
                </div>
              </div>
            </div>
          )}

          <div className="divide-y divide-[#1A2330] text-xs font-mono tabular-nums">
            {plan && (
              <div className="py-2.5 flex items-center justify-between gap-2">
                <span className="font-sans text-slate-400">Entry Price</span>
                <span className="text-slate-100 font-medium">
                  {formatPrice(plan.entryPrice, decimals)}
                </span>
              </div>
            )}

            <div className="py-2.5 flex items-center justify-between gap-2">
              <span className="font-sans text-slate-400">Stop Loss (Safety Exit)</span>
              <span
                className="text-rose-400 font-medium"
                data-testid={optimal ? 'best-sl-price' : undefined}
              >
                {optimalActive && optimal
                  ? formatPrice(optimal.stopLoss, decimals)
                  : plan
                    ? formatPrice(plan.stopLoss, decimals)
                    : '—'}
                <span className="text-slate-500 ml-1.5">
                  ({(optimalActive && optimal ? optimal.projectedAction : plan?.action) === 'LONG' ? '-' : '+'}
                  {(optimalActive && optimal ? optimal.stopPercent : plan?.stopPercent ?? 0).toFixed(2)}%)
                </span>
              </span>
            </div>

            <div className="py-2.5 flex items-center justify-between gap-2">
              <span className="font-sans text-slate-400">Take Profit (Goal)</span>
              <span
                className="text-emerald-400 font-medium"
                data-testid={optimal ? 'best-tp-price' : undefined}
              >
                {optimalActive && optimal
                  ? formatPrice(optimal.takeProfit, decimals)
                  : plan
                    ? formatPrice(plan.tp2, decimals)
                    : '—'}
                {optimalActive && optimal && (
                  <span className="text-slate-500 ml-1.5">
                    ({optimal.projectedAction === 'LONG' ? '+' : '-'}
                    {optimal.takeProfitPercent.toFixed(2)}%)
                  </span>
                )}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowPlanDetails((v) => !v)}
            aria-expanded={showPlanDetails}
            className="mt-3 pt-2.5 border-t border-[#1A2330] w-full flex items-center justify-between text-[11px] text-slate-400 hover:text-slate-200 transition-colors"
          >
            <span>{showPlanDetails ? 'Hide extra levels' : 'More targets & tested history'}</span>
            {showPlanDetails ? (
              <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
            )}
          </button>

          {showPlanDetails && (
            <div className="mt-3 pt-3 border-t border-[#1A2330] space-y-3 text-xs">
              {plan && (
                <div className="space-y-1.5 font-mono tabular-nums text-[11px]">
                  <div className="flex justify-between text-slate-400">
                    <span className="font-sans">Target 1 (Conservative)</span>
                    <span className="text-emerald-400">{formatPrice(plan.tp1, decimals)}</span>
                  </div>
                  <div className="flex justify-between text-slate-400">
                    <span className="font-sans">Target 2 (Standard)</span>
                    <span className="text-emerald-400">{formatPrice(plan.tp2, decimals)}</span>
                  </div>
                  <div className="flex justify-between text-slate-400">
                    <span className="font-sans">Target 3 (Extended)</span>
                    <span className="text-emerald-300">{formatPrice(plan.tp3, decimals)}</span>
                  </div>
                  <p className="pt-1 font-sans text-slate-500 leading-relaxed">
                    {plan.invalidationRule}
                  </p>
                </div>
              )}

              {optimal && optimal.topCandidates.length > 1 && (
                <div className="pt-2 border-t border-[#18202C]">
                  <div className="text-[11px] text-slate-400 mb-1.5">
                    Top tested stop &amp; target pairs
                  </div>
                  <table className="w-full text-[11px] font-mono tabular-nums">
                    <thead>
                      <tr className="text-slate-500 border-b border-[#18202C]">
                        <th className="py-1 text-left font-sans font-medium">Stop</th>
                        <th className="py-1 text-left font-sans font-medium">Reward</th>
                        <th className="py-1 text-right font-sans font-medium">Win Rate</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#18202C]">
                      {optimal.topCandidates.slice(0, 3).map((c, idx) => (
                        <tr
                          key={`${c.stopAtrMultiplier}-${c.targetRMultiple}`}
                          className={idx === 0 ? 'text-slate-100' : 'text-slate-400'}
                        >
                          <td className="py-1">{c.stopAtrMultiplier}x volatility</td>
                          <td className="py-1">{c.targetRMultiple}x risk</td>
                          <td className={`py-1 text-right ${idx === 0 ? 'text-emerald-400 font-medium' : ''}`}>
                            {c.winRatePct.toFixed(1)}%
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* 3. Simple Trade Size Calculator */}
      {plan && (
        <section className="bg-[#111720] border border-[#1E2733] rounded-lg p-5">
          <div className="flex items-center justify-between gap-2 mb-3">
            <h3 className="text-sm font-semibold text-slate-100">Trade Size Calculator</h3>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="calc-capital" className="block text-[11px] text-slate-400 mb-1">
                Your balance ($)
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
                <div className="font-sans text-[11px] text-slate-500">Suggested size</div>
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
                <div className="font-sans text-[11px] text-slate-500">Max loss if stopped</div>
                <div className="text-rose-400 font-medium">-${sizing.riskAmount.toFixed(2)}</div>
              </div>
              <div>
                <div className="font-sans text-[11px] text-slate-500">Goal profit at TP</div>
                <div className="text-emerald-400 font-medium">+${sizing.profitAtTp2.toFixed(2)}</div>
              </div>
              <div>
                <div className="font-sans text-[11px] text-slate-500">Trade value</div>
                <div className="text-slate-300">
                  ${sizing.positionValue.toLocaleString('en-US', { maximumFractionDigits: 0 })}
                </div>
              </div>
            </div>
          ) : (
            <p className="mt-3 text-[11px] text-slate-500">
              Enter your balance and risk % above.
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

const SIMPLE_FACTOR_NAMES: Record<string, string> = {
  trend: 'Price Trend',
  momentum: 'Buying Pressure',
  macd: 'Momentum Shift',
  volatility: 'Price Stretch',
  volume: 'Trading Volume',
  structure: 'Support & Ceiling',
};

function getSimpleFactorMeaning(id: string, bias: 'LONG' | 'SHORT' | 'NEUTRAL'): string {
  switch (id) {
    case 'trend':
      return bias === 'LONG'
        ? 'Short-term price averages are rising above longer-term averages.'
        : bias === 'SHORT'
          ? 'Short-term price averages are falling below longer-term averages.'
          : 'Trend lines are close together, showing sideways movement.';
    case 'momentum':
      return bias === 'LONG'
        ? 'Buying pressure is healthy with room to move higher.'
        : bias === 'SHORT'
          ? 'Selling pressure is stronger or price has stretched too high.'
          : 'Buying and selling pressure look balanced right now.';
    case 'macd':
      return bias === 'LONG'
        ? 'Upward momentum is picking up speed.'
        : bias === 'SHORT'
          ? 'Downward momentum is picking up speed.'
          : 'Momentum is flat with no strong push either way.';
    case 'volatility':
      return bias === 'LONG'
        ? 'Price sits in a healthy range with room to rise.'
        : bias === 'SHORT'
          ? 'Price is stretched near the top of its recent range.'
          : 'Price is near the middle of its normal recent range.';
    case 'volume':
      return bias === 'LONG'
        ? 'Strong trading activity supports the move higher.'
        : bias === 'SHORT'
          ? 'Heavy trading activity backs up the move lower.'
          : 'Trading activity is normal or quiet right now.';
    case 'structure':
      return bias === 'LONG'
        ? 'Price is near a recent floor (support) where buyers often step in.'
        : bias === 'SHORT'
          ? 'Price is near a recent ceiling (resistance) where rallies often pause.'
          : 'Price sits roughly halfway between its recent floor and ceiling.';
    default:
      return '';
  }
}

export function FactorBreakdown({ analysis }: FactorBreakdownProps) {
  const [showNumbers, setShowNumbers] = useState(false);

  return (
    <section className="bg-[#111720] border border-[#1E2733] rounded-lg overflow-hidden">
      <div className="px-5 py-3.5 border-b border-[#1E2733] flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-slate-100">Why This Signal?</h3>
          <p className="text-xs text-slate-400 mt-0.5">
            6 simple checks combined into one clear Buy, Sell, or Wait signal
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowNumbers((v) => !v)}
          aria-expanded={showNumbers}
          className="text-xs font-medium text-blue-400 hover:text-blue-300 whitespace-nowrap"
        >
          {showNumbers ? 'Hide numbers' : 'Show numbers'}
        </button>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-[#1A2330] text-[11px] font-medium text-slate-500">
              <th className="py-2.5 px-5">Check</th>
              <th className="py-2.5 px-3">Signal</th>
              {showNumbers && <th className="py-2.5 px-3">Reading</th>}
              <th className="py-2.5 px-5">What it means</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#18202C] text-xs">
            {analysis.factors.map((f) => (
              <tr key={f.id} className="hover:bg-[#141B26] transition-colors">
                <td className="py-3 px-5 font-medium text-slate-100 whitespace-nowrap">
                  {SIMPLE_FACTOR_NAMES[f.id] ?? f.name}
                </td>
                <td className="py-3 px-3 whitespace-nowrap">
                  <SignalText action={f.bias} />
                </td>
                {showNumbers && (
                  <td className="py-3 px-3 font-mono tabular-nums text-slate-300 whitespace-nowrap">
                    {f.reading}
                  </td>
                )}
                <td className="py-3 px-5 text-slate-400 leading-relaxed">
                  {showNumbers ? f.explanation : getSimpleFactorMeaning(f.id, f.bias) || f.explanation}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

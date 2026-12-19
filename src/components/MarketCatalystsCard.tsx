import { ArrowUpRight, ExternalLink } from 'lucide-react';
import { computeCatalystAlignment, formatRelativeTime } from '../lib/catalysts';
import { CatalystsResponse, MacroDriver, NewsSentiment, SignalAction } from '../lib/types';

interface MarketCatalystsCardProps {
  data: CatalystsResponse | null;
  loading: boolean;
  error: string | null;
  technicalAction: SignalAction;
  onOpenFullView: () => void;
  onRetry: () => void;
}

function sentimentColor(sentiment: NewsSentiment): string {
  if (sentiment === 'BULLISH') return 'text-emerald-400';
  if (sentiment === 'BEARISH') return 'text-rose-400';
  return 'text-slate-400';
}

function sentimentLabel(sentiment: NewsSentiment): string {
  if (sentiment === 'BULLISH') return 'Bullish';
  if (sentiment === 'BEARISH') return 'Bearish';
  return 'Neutral';
}

function driverValueText(d: MacroDriver): string {
  if (d.unit === '$') return `$${d.value.toFixed(2)}`;
  if (d.unit === '%') return `${d.value.toFixed(2)}%`;
  return d.value.toFixed(2);
}

function driverSignalClass(signal: MacroDriver['signal']): string {
  if (signal === 'TAILWIND') return 'text-emerald-400';
  if (signal === 'HEADWIND') return 'text-rose-400';
  return 'text-slate-400';
}

export function MarketCatalystsCard({
  data,
  loading,
  error,
  technicalAction,
  onOpenFullView,
  onRetry,
}: MarketCatalystsCardProps) {
  if (loading && !data) {
    return (
      <section
        className="bg-[#111720] border border-[#1E2733] rounded-lg p-5 space-y-3"
        aria-label="Market catalysts loading"
      >
        <div className="h-4 w-48 bg-[#1A2330] rounded animate-pulse" />
        <div className="h-20 bg-[#151D28] rounded animate-pulse" />
      </section>
    );
  }

  if (error && !data) {
    return (
      <section className="bg-[#111720] border border-[#1E2733] rounded-lg p-5 flex items-center justify-between gap-4">
        <div className="text-xs text-slate-400">
          Could not load live news & macro catalysts: <span className="text-rose-400">{error}</span>
        </div>
        <button
          type="button"
          onClick={onRetry}
          className="px-3 py-1.5 text-xs font-medium text-slate-200 bg-[#18212E] border border-[#283446] rounded hover:text-white shrink-0"
        >
          Retry
        </button>
      </section>
    );
  }

  if (!data) return null;

  const alignment = computeCatalystAlignment(
    technicalAction,
    data.newsSentimentScore,
    data.macroRegime,
  );
  const alignmentClass =
    alignment.label === 'Aligned'
      ? 'text-emerald-400'
      : alignment.label === 'Divergent'
        ? 'text-rose-400'
        : 'text-slate-200';

  const regimeClass =
    data.macroRegime === 'Risk-On'
      ? 'text-emerald-400'
      : data.macroRegime === 'Risk-Off'
        ? 'text-rose-400'
        : 'text-slate-200';

  const topHeadlines = [
    ...data.assetNews.slice(0, 3),
    ...data.macroNews.filter((m) => m.impact === 'HIGH').slice(0, 2),
  ].slice(0, 4);

  return (
    <section
      className="bg-[#111720] border border-[#1E2733] rounded-lg overflow-hidden"
      aria-label="News and macro catalysts"
    >
      <div className="px-5 py-3.5 border-b border-[#1E2733] flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-slate-100">
            News & Macro Catalysts
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">{alignment.detail}</p>
        </div>
        <button
          type="button"
          onClick={onOpenFullView}
          className="inline-flex items-center gap-1 text-xs font-medium text-blue-400 hover:text-blue-300 whitespace-nowrap shrink-0"
        >
          <span>Full news & macro feed</span>
          <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>

      {/* 4-column summary strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[#1A2330] border-b border-[#1E2733]">
        <div className="px-5 py-3">
          <div className="text-[11px] text-slate-500">News Sentiment</div>
          <div className={`mt-1 text-sm font-semibold font-mono tabular-nums ${sentimentColor(data.newsSentimentLabel)}`}>
            {sentimentLabel(data.newsSentimentLabel)} ({data.newsSentimentScore >= 0 ? '+' : ''}
            {data.newsSentimentScore})
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            {data.bullishCount} bull · {data.bearishCount} bear · {data.highImpactCount} high-impact
          </div>
        </div>

        <div className="px-5 py-3">
          <div className="text-[11px] text-slate-500">Macro Regime</div>
          <div className={`mt-1 text-sm font-semibold ${regimeClass}`}>
            {data.macroRegime}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5 font-mono tabular-nums">
            Score {data.macroScore >= 0 ? '+' : ''}
            {data.macroScore} / ±100
          </div>
        </div>

        <div className="px-5 py-3">
          <div className="text-[11px] text-slate-500">Fear & Greed Index</div>
          <div className="mt-1 text-sm font-semibold font-mono tabular-nums text-slate-100">
            {data.fearGreed ? `${data.fearGreed.value} · ${data.fearGreed.classification}` : '—'}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">Crypto market sentiment</div>
        </div>

        <div className="px-5 py-3">
          <div className="text-[11px] text-slate-500">Signal Alignment</div>
          <div className={`mt-1 text-sm font-semibold ${alignmentClass}`}>
            {alignment.label}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            vs. {technicalAction === 'NEUTRAL' ? 'Neutral' : technicalAction} chart call
          </div>
        </div>
      </div>

      {/* Macro Drivers quick strip */}
      {data.macroDrivers.length > 0 && (
        <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[#1A2330] border-b border-[#1E2733] bg-[#0E131B]">
          {data.macroDrivers.map((d) => (
            <div key={d.id} className="px-5 py-2.5 flex items-baseline justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[11px] text-slate-400 truncate">{d.name}</div>
                <div className={`text-[11px] ${driverSignalClass(d.signal)}`}>
                  {d.signal === 'HEADWIND' ? 'Headwind' : d.signal === 'TAILWIND' ? 'Tailwind' : 'Neutral'}
                </div>
              </div>
              <div className="text-right font-mono tabular-nums shrink-0">
                <div className="text-xs font-medium text-slate-100">{driverValueText(d)}</div>
                <div className="text-[11px] text-slate-400">
                  {d.changePercent >= 0 ? '+' : ''}
                  {d.changePercent.toFixed(2)}%
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Top headlines */}
      {topHeadlines.length > 0 ? (
        <div className="divide-y divide-[#18202C]">
          {topHeadlines.map((item) => (
            <a
              key={item.id}
              href={item.url}
              target="_blank"
              rel="noopener noreferrer"
              className="px-5 py-3 flex items-start justify-between gap-4 hover:bg-[#141B26] transition-colors group"
            >
              <div className="min-w-0">
                <div className="text-xs text-slate-100 font-medium leading-snug group-hover:text-white">
                  {item.title}
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500">
                  <span className={`font-medium ${sentimentColor(item.sentiment)}`}>
                    {sentimentLabel(item.sentiment)}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{item.category}</span>
                  {item.impact === 'HIGH' && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-amber-400">High impact</span>
                    </>
                  )}
                  <span aria-hidden="true">·</span>
                  <span>{item.publisher}</span>
                  <span aria-hidden="true">·</span>
                  <span>{formatRelativeTime(item.publishedAt)}</span>
                </div>
              </div>
              <ExternalLink
                className="w-3.5 h-3.5 text-slate-500 group-hover:text-slate-300 shrink-0 mt-0.5"
                aria-hidden="true"
              />
            </a>
          ))}
        </div>
      ) : (
        <div className="px-5 py-6 text-xs text-slate-500">
          No recent headlines returned for {data.displaySymbol}.
        </div>
      )}
    </section>
  );
}

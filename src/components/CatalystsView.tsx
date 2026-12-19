import { useMemo, useState } from 'react';
import { ExternalLink, RefreshCw, Search } from 'lucide-react';
import { formatRelativeTime } from '../lib/catalysts';
import { CatalystsResponse, MacroDriver, NewsSentiment } from '../lib/types';

interface CatalystsViewProps {
  data: CatalystsResponse | null;
  loading: boolean;
  error: string | null;
  displaySymbol: string;
  onRefresh: () => void;
}

type NewsFilter = 'ALL' | 'ASSET' | 'MACRO' | 'BULLISH' | 'BEARISH' | 'HIGH';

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

export function CatalystsView({
  data,
  loading,
  error,
  displaySymbol,
  onRefresh,
}: CatalystsViewProps) {
  const [filter, setFilter] = useState<NewsFilter>('ALL');
  const [query, setQuery] = useState<string>('');

  const allNews = useMemo(() => {
    if (!data) return [];
    const combined = [...data.assetNews, ...data.macroNews];
    combined.sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
    return combined;
  }, [data]);

  const filteredNews = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allNews.filter((item) => {
      if (filter === 'ASSET' && item.scope !== 'ASSET') return false;
      if (filter === 'MACRO' && item.scope !== 'MACRO') return false;
      if (filter === 'BULLISH' && item.sentiment !== 'BULLISH') return false;
      if (filter === 'BEARISH' && item.sentiment !== 'BEARISH') return false;
      if (filter === 'HIGH' && item.impact !== 'HIGH') return false;
      if (
        q &&
        !item.title.toLowerCase().includes(q) &&
        !item.publisher.toLowerCase().includes(q) &&
        !item.category.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [allNews, filter, query]);

  const filterOptions: { id: NewsFilter; label: string }[] = [
    { id: 'ALL', label: 'All' },
    { id: 'ASSET', label: displaySymbol },
    { id: 'MACRO', label: 'Macro & Fed' },
    { id: 'BULLISH', label: 'Bullish' },
    { id: 'BEARISH', label: 'Bearish' },
    { id: 'HIGH', label: 'High Impact' },
  ];

  const regimeClass =
    data?.macroRegime === 'Risk-On'
      ? 'text-emerald-400'
      : data?.macroRegime === 'Risk-Off'
        ? 'text-rose-400'
        : 'text-slate-100';

  return (
    <div className="max-w-[1400px] mx-auto px-4 sm:px-6 py-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-50">
            News & Macro Catalysts
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Live headlines, central-bank macro drivers, and sentiment gauges influencing{' '}
            <span className="text-slate-200 font-medium">{displaySymbol}</span> and broader markets.
          </p>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-100 bg-[#151D28] border border-[#253142] hover:border-slate-500 rounded-md transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          <span>Refresh News</span>
        </button>
      </div>

      {error && !data && (
        <div className="bg-[#111720] border border-rose-500/30 rounded-lg p-6 text-sm text-rose-400">
          {error}
        </div>
      )}

      {loading && !data && (
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-24 bg-[#111720] border border-[#1E2733] rounded-lg animate-pulse" />
          ))}
        </div>
      )}

      {data && (
        <>
          {/* KPI Summary Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-[#111720] border border-[#1E2733] rounded-lg p-4">
              <div className="text-xs text-slate-400">News Sentiment</div>
              <div className={`mt-1 text-lg sm:text-xl font-semibold font-mono tabular-nums whitespace-nowrap ${sentimentColor(data.newsSentimentLabel)}`}>
                {sentimentLabel(data.newsSentimentLabel)}{' '}
                <span className="text-sm sm:text-base">
                  ({data.newsSentimentScore >= 0 ? '+' : ''}
                  {data.newsSentimentScore})
                </span>
              </div>
              <div className="mt-1 text-xs text-slate-500">
                {data.bullishCount} bull · {data.bearishCount} bear · {data.neutralCount} neutral
              </div>
            </div>

            <div className="bg-[#111720] border border-[#1E2733] rounded-lg p-4">
              <div className="text-xs text-slate-400">Macro Regime</div>
              <div className={`mt-1 text-lg sm:text-xl font-semibold ${regimeClass}`}>{data.macroRegime}</div>
              <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
                Score {data.macroScore >= 0 ? '+' : ''}
                {data.macroScore} / ±100
              </div>
            </div>

            <div className="bg-[#111720] border border-[#1E2733] rounded-lg p-4">
              <div className="text-xs text-slate-400">Fear & Greed Index</div>
              <div className="mt-1 text-lg sm:text-xl font-semibold font-mono tabular-nums text-slate-100">
                {data.fearGreed ? `${data.fearGreed.value} / 100` : '—'}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                {data.fearGreed ? data.fearGreed.classification : 'Unavailable'}
              </div>
            </div>

            <div className="bg-[#111720] border border-[#1E2733] rounded-lg p-4">
              <div className="text-xs text-slate-400">Tracked Headlines</div>
              <div className="mt-1 text-lg sm:text-xl font-semibold font-mono tabular-nums text-slate-100">
                {allNews.length}
              </div>
              <div className="mt-1 text-xs text-amber-400">
                {data.highImpactCount} flagged high-impact
              </div>
            </div>
          </div>

          {/* Macro Drivers Table */}
          {data.macroDrivers.length > 0 && (
            <section className="bg-[#111720] border border-[#1E2733] rounded-lg overflow-hidden">
              <div className="px-5 py-3.5 border-b border-[#1E2733] flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-slate-100">
                    Cross-Asset Macro Drivers
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">{data.macroSummary}</p>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#1A2330] text-[11px] font-medium text-slate-500">
                      <th className="py-2.5 px-5">Benchmark</th>
                      <th className="py-2.5 px-3 text-right">Current</th>
                      <th className="py-2.5 px-3 text-right">5D Change</th>
                      <th className="py-2.5 px-3">Effect</th>
                      <th className="py-2.5 px-5">Market Impact</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#18202C] text-xs">
                    {data.macroDrivers.map((d) => (
                      <tr key={d.id} className="hover:bg-[#141B26] transition-colors">
                        <td className="py-3 px-5 whitespace-nowrap">
                          <div className="font-medium text-slate-100">{d.name}</div>
                          <div className="text-[11px] font-mono text-slate-500">{d.symbol}</div>
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-100 font-medium whitespace-nowrap">
                          {driverValueText(d)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-300 whitespace-nowrap">
                          {d.changePercent >= 0 ? '+' : ''}
                          {d.changePercent.toFixed(2)}%
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <span
                            className={`font-medium ${
                              d.signal === 'TAILWIND'
                                ? 'text-emerald-400'
                                : d.signal === 'HEADWIND'
                                  ? 'text-rose-400'
                                  : 'text-slate-400'
                            }`}
                          >
                            {d.signal === 'TAILWIND'
                              ? 'Tailwind'
                              : d.signal === 'HEADWIND'
                                ? 'Headwind'
                                : 'Neutral'}
                          </span>
                        </td>
                        <td className="py-3 px-5 text-slate-400 leading-relaxed min-w-[240px]">
                          {d.impactNote}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* Filterable News Headlines */}
          <section className="bg-[#111720] border border-[#1E2733] rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#1E2733] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter news">
                {filterOptions.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setFilter(opt.id)}
                    className={`px-2.5 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                      filter === opt.id
                        ? 'bg-[#1E2A3A] text-white'
                        : 'text-slate-400 hover:text-slate-100 hover:bg-[#161E29]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <div className="relative w-full lg:w-64">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search headlines…"
                  aria-label="Search market news headlines"
                  className="w-full h-8 pl-8 pr-3 text-xs bg-[#0B0F14] border border-[#243040] rounded-md text-slate-100 placeholder:text-slate-500 focus:border-blue-500"
                />
              </div>
            </div>

            {filteredNews.length > 0 ? (
              <div className="divide-y divide-[#18202C]">
                {filteredNews.map((item) => (
                  <a
                    key={item.id}
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-5 py-3.5 flex items-start justify-between gap-4 hover:bg-[#141B26] transition-colors group"
                  >
                    <div className="min-w-0">
                      <div className="text-sm text-slate-100 font-medium leading-snug group-hover:text-white">
                        {item.title}
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-slate-500">
                        <span className={`font-medium ${sentimentColor(item.sentiment)}`}>
                          {sentimentLabel(item.sentiment)} ({item.sentimentScore >= 0 ? '+' : ''}
                          {item.sentimentScore})
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="text-slate-400">
                          {item.scope === 'ASSET' ? displaySymbol : 'Macro'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{item.category}</span>
                        {item.impact === 'HIGH' && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-amber-400 font-medium">High impact</span>
                          </>
                        )}
                        <span aria-hidden="true">·</span>
                        <span>{item.publisher}</span>
                        <span aria-hidden="true">·</span>
                        <span>{formatRelativeTime(item.publishedAt)}</span>
                      </div>
                    </div>
                    <ExternalLink
                      className="w-4 h-4 text-slate-500 group-hover:text-slate-300 shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                  </a>
                ))}
              </div>
            ) : (
              <div className="px-5 py-10 text-center text-sm text-slate-500">
                No headlines match the selected filter.
              </div>
            )}
          </section>

          <p className="text-xs text-slate-500">
            Updated {new Date(data.fetchedAt).toLocaleTimeString('en-US')} · Sources: Google News RSS, Alpaca News (when configured), Yahoo Finance macro benchmarks, and Alternative.me Fear & Greed Index.
          </p>
        </>
      )}
    </div>
  );
}

import { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Search } from 'lucide-react';
import { formatPrice, formatSignedPercent } from '../lib/markets';
import { AssetClass, ScannerResponse, SignalAction, Timeframe } from '../lib/types';
import { SignalText } from './SignalLabel';

interface ScannerViewProps {
  data: ScannerResponse | null;
  loading: boolean;
  error: string | null;
  timeframe: Timeframe;
  onChangeTimeframe: (tf: Timeframe) => void;
  onSelectSymbol: (symbol: string) => void;
  onRetry: () => void;
}

type SortKey = 'absScore' | 'score' | 'changePercent' | 'symbol';

export function ScannerView({
  data,
  loading,
  error,
  timeframe,
  onChangeTimeframe,
  onSelectSymbol,
  onRetry,
}: ScannerViewProps) {
  const [classFilter, setClassFilter] = useState<'ALL' | AssetClass>('ALL');
  const [signalFilter, setSignalFilter] = useState<'ALL' | SignalAction>('ALL');
  const [search, setSearch] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('absScore');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir(key === 'symbol' ? 'asc' : 'desc');
    }
  };

  const filteredRows = useMemo(() => {
    if (!data) return [];
    const q = search.trim().toLowerCase();
    const list = data.rows.filter((r) => {
      if (classFilter !== 'ALL' && r.instrument.assetClass !== classFilter) return false;
      if (signalFilter !== 'ALL' && r.action !== signalFilter) return false;
      if (q) {
        return (
          r.instrument.symbol.toLowerCase().includes(q) ||
          r.instrument.displaySymbol.toLowerCase().includes(q) ||
          r.instrument.name.toLowerCase().includes(q)
        );
      }
      return true;
    });

    const mult = sortDir === 'asc' ? 1 : -1;
    list.sort((a, b) => {
      switch (sortKey) {
        case 'symbol':
          return a.instrument.name.localeCompare(b.instrument.name) * mult;
        case 'absScore':
          return (Math.abs(a.score) - Math.abs(b.score)) * mult;
        case 'score':
          return (a.score - b.score) * mult;
        case 'changePercent':
          return (a.changePercent - b.changePercent) * mult;
      }
    });
    return list;
  }, [data, classFilter, signalFilter, search, sortKey, sortDir]);

  const sortIndicator = (key: SortKey) => {
    if (sortKey !== key) return null;
    return sortDir === 'asc' ? (
      <ArrowUp className="w-3 h-3 inline ml-1" aria-hidden="true" />
    ) : (
      <ArrowDown className="w-3 h-3 inline ml-1" aria-hidden="true" />
    );
  };

  return (
    <div className="max-w-[1400px] mx-auto px-4 sm:px-6 py-6 space-y-6">
      {/* Header row */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-100">
            All Markets
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Compare live prices and spot clear Buy or Sell setups across crypto, stocks, gold, and currencies.
          </p>
        </div>

        <div className="flex items-center p-0.5 bg-[#111720] rounded-md border border-[#1E2733] self-start md:self-auto">
          {(['15m', '1h', '4h', '1d', '1w'] as Timeframe[]).map((tf) => (
            <button
              key={tf}
              type="button"
              onClick={() => onChangeTimeframe(tf)}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                timeframe === tf
                  ? 'bg-[#1E2A3A] text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {tf.toUpperCase()}
            </button>
          ))}
        </div>
      </div>

      {/* Simple Summary KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#111720] border border-[#1E2733] rounded-lg px-5 py-4">
          <div className="text-xs text-slate-400">Markets watched</div>
          <div className="mt-1 text-2xl font-semibold font-mono tabular-nums text-slate-100">
            {data ? data.breadth.total : loading ? '—' : '0'}
          </div>
          <div className="mt-1 text-xs text-slate-500">Crypto · Stocks · Gold &amp; FX</div>
        </div>
        <div className="bg-[#111720] border border-[#1E2733] rounded-lg px-5 py-4">
          <div className="text-xs text-slate-400">Buy signals</div>
          <div className="mt-1 text-2xl font-semibold font-mono tabular-nums text-emerald-400">
            {data ? data.breadth.longCount : loading ? '—' : '0'}
          </div>
          <div className="mt-1 text-xs text-slate-500">Trending upward</div>
        </div>
        <div className="bg-[#111720] border border-[#1E2733] rounded-lg px-5 py-4">
          <div className="text-xs text-slate-400">Sell signals</div>
          <div className="mt-1 text-2xl font-semibold font-mono tabular-nums text-rose-400">
            {data ? data.breadth.shortCount : loading ? '—' : '0'}
          </div>
          <div className="mt-1 text-xs text-slate-500">Trending downward</div>
        </div>
        <div className="bg-[#111720] border border-[#1E2733] rounded-lg px-5 py-4">
          <div className="text-xs text-slate-400">Overall Market Pace</div>
          <div className="mt-1 text-2xl font-semibold text-slate-100">
            {data && data.breadth.avgRsi !== null
              ? data.breadth.avgRsi >= 60
                ? 'Fast / Hot'
                : data.breadth.avgRsi <= 40
                  ? 'Weak / Slow'
                  : 'Steady'
              : '—'}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {data && data.breadth.avgRsi !== null
              ? `Average strength ${data.breadth.avgRsi.toFixed(0)} / 100`
              : 'Loading feed'}
          </div>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center p-0.5 bg-[#111720] rounded-md border border-[#1E2733]">
            {(
              [
                { value: 'ALL', label: 'All' },
                { value: 'Crypto', label: 'Crypto' },
                { value: 'Equities', label: 'Stocks' },
                { value: 'ETFs & Macro', label: 'Gold & FX' },
              ] as const
            ).map((cls) => (
              <button
                key={cls.value}
                type="button"
                onClick={() => setClassFilter(cls.value)}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                  classFilter === cls.value
                    ? 'bg-[#1E2A3A] text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {cls.label}
              </button>
            ))}
          </div>

          <div className="flex items-center p-0.5 bg-[#111720] rounded-md border border-[#1E2733]">
            {(['ALL', 'LONG', 'SHORT', 'NEUTRAL'] as const).map((sig) => (
              <button
                key={sig}
                type="button"
                onClick={() => setSignalFilter(sig)}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                  signalFilter === sig
                    ? 'bg-[#1E2A3A] text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {sig === 'ALL' ? 'All signals' : sig === 'LONG' ? 'Buy' : sig === 'SHORT' ? 'Sell' : 'Wait'}
              </button>
            ))}
          </div>
        </div>

        <div className="relative w-full sm:w-64">
          <label htmlFor="scanner-search" className="sr-only">
            Search markets
          </label>
          <Search
            className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            id="scanner-search"
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search Bitcoin, Apple, Gold…"
            className="w-full h-9 pl-8 pr-3 text-xs bg-[#111720] border border-[#243040] rounded-md text-slate-100 placeholder:text-slate-500 focus:border-blue-500"
          />
        </div>
      </div>

      {/* Markets Table */}
      <div className="bg-[#111720] border border-[#1E2733] rounded-lg overflow-hidden">
        {error && !data ? (
          <div className="p-10 text-center space-y-3">
            <p className="text-sm text-rose-400">{error}</p>
            <button
              type="button"
              onClick={onRetry}
              className="px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-500 rounded-md transition-colors"
            >
              Try again
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#1E2733] text-[11px] font-medium text-slate-400">
                  <th className="py-3 px-4">
                    <button
                      type="button"
                      onClick={() => handleSort('symbol')}
                      className="hover:text-slate-100 whitespace-nowrap"
                    >
                      Market{sortIndicator('symbol')}
                    </button>
                  </th>
                  <th className="py-3 px-3 text-right whitespace-nowrap">Price</th>
                  <th className="py-3 px-3 text-right">
                    <button
                      type="button"
                      onClick={() => handleSort('changePercent')}
                      className="hover:text-slate-100 whitespace-nowrap"
                    >
                      24h Change{sortIndicator('changePercent')}
                    </button>
                  </th>
                  <th className="py-3 px-3 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => handleSort('score')}
                      className="hover:text-slate-100 whitespace-nowrap"
                    >
                      Signal{sortIndicator('score')}
                    </button>
                  </th>
                  <th className="py-3 px-3 text-right whitespace-nowrap hidden sm:table-cell">Stop Loss</th>
                  <th className="py-3 px-3 text-right whitespace-nowrap hidden sm:table-cell">Goal Target</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Chart</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#18202C] text-xs">
                {loading && !data ? (
                  Array.from({ length: 8 }).map((_, i) => (
                    <tr key={i} className="animate-pulse">
                      <td className="py-3 px-4" colSpan={7}>
                        <div className="h-4 bg-[#192230] rounded w-full" />
                      </td>
                    </tr>
                  ))
                ) : filteredRows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-12 px-4 text-center text-slate-400">
                      No markets match your selected filters.
                    </td>
                  </tr>
                ) : (
                  filteredRows.map((row) => (
                    <tr
                      key={row.instrument.symbol}
                      className="hover:bg-[#151D29] transition-colors cursor-pointer"
                      onClick={() => onSelectSymbol(row.instrument.symbol)}
                    >
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="font-semibold text-slate-100">
                          {row.instrument.name}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {row.instrument.displaySymbol}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-100 whitespace-nowrap">
                        {formatPrice(row.price, row.instrument.decimals)}
                      </td>
                      <td
                        className={`py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap ${
                          row.changePercent >= 0 ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {formatSignedPercent(row.changePercent)}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <SignalText action={row.action} />
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-rose-400 whitespace-nowrap hidden sm:table-cell">
                        {row.action === 'NEUTRAL'
                          ? '—'
                          : formatPrice(row.stopLoss, row.instrument.decimals)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-emerald-400 whitespace-nowrap hidden sm:table-cell">
                        {row.action === 'NEUTRAL'
                          ? '—'
                          : formatPrice(row.tp2, row.instrument.decimals)}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectSymbol(row.instrument.symbol);
                          }}
                          className="text-xs font-medium text-blue-400 hover:text-blue-300 whitespace-nowrap"
                        >
                          View
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

import React, { useMemo, useState } from 'react';
import { Search, X } from 'lucide-react';
import { WATCHLIST, formatPrice, formatSignedPercent, isValidSymbol } from '../lib/markets';
import { AssetClass, ScannerRow, SignalAction } from '../lib/types';
import { SignalText, formatSignedScore } from './SignalLabel';

interface WatchlistSidebarProps {
  selectedSymbol: string;
  scannerRows: ScannerRow[];
  scannerLoading: boolean;
  onSelectSymbol: (symbol: string) => void;
  isOpenMobile: boolean;
  onCloseMobile: () => void;
}

type SignalFilter = 'ALL' | SignalAction;

const GROUPS: AssetClass[] = ['Crypto', 'Equities', 'ETFs & Macro'];

export function WatchlistSidebar({
  selectedSymbol,
  scannerRows,
  scannerLoading,
  onSelectSymbol,
  isOpenMobile,
  onCloseMobile,
}: WatchlistSidebarProps) {
  const [query, setQuery] = useState('');
  const [signalFilter, setSignalFilter] = useState<SignalFilter>('ALL');
  const [customError, setCustomError] = useState<string | null>(null);

  const rowMap = useMemo(() => {
    const map = new Map<string, ScannerRow>();
    for (const r of scannerRows) {
      map.set(r.instrument.symbol.toUpperCase(), r);
    }
    return map;
  }, [scannerRows]);

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    return WATCHLIST.filter((item) => {
      const row = rowMap.get(item.symbol.toUpperCase());
      if (signalFilter !== 'ALL') {
        if (!row || row.action !== signalFilter) return false;
      }
      if (!q) return true;
      return (
        item.symbol.toLowerCase().includes(q) ||
        item.displaySymbol.toLowerCase().includes(q) ||
        item.name.toLowerCase().includes(q)
      );
    });
  }, [query, signalFilter, rowMap]);

  const handleSubmitLookup = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = query.trim().toUpperCase();
    if (!cleaned) return;
    if (!isValidSymbol(cleaned)) {
      setCustomError('Use a valid ticker (e.g. BTC-USD, AAPL, EURUSD=X).');
      return;
    }
    setCustomError(null);
    onSelectSymbol(cleaned);
    onCloseMobile();
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#0E131B] border-r border-[#1E2733]">
      {/* Header & Search */}
      <div className="p-4 border-b border-[#1E2733]">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-xs font-semibold tracking-wider uppercase text-slate-400">
            Watchlist
          </h2>
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close watchlist"
            className="lg:hidden p-1.5 rounded-md text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmitLookup} className="space-y-2">
          <label htmlFor="watchlist-search" className="sr-only">
            Filter watchlist or enter any ticker symbol
          </label>
          <div className="relative">
            <Search
              className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              id="watchlist-search"
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                if (customError) setCustomError(null);
              }}
              placeholder="Filter or load ticker…"
              className="w-full h-9 pl-8 pr-3 text-xs bg-[#0B0F14] border border-[#243040] rounded-md text-slate-100 placeholder:text-slate-500 focus:border-blue-500 transition-colors"
            />
          </div>
          {customError && (
            <p className="text-[11px] text-rose-400 leading-snug">{customError}</p>
          )}
          {query.trim().length > 0 && isValidSymbol(query.trim()) && filteredItems.length === 0 && (
            <button
              type="submit"
              className="w-full py-1.5 px-3 text-xs font-medium text-white bg-blue-600 hover:bg-blue-500 rounded-md transition-colors whitespace-nowrap"
            >
              Load {query.trim().toUpperCase()}
            </button>
          )}
        </form>

        {/* Interactive filter segmented control */}
        <div className="grid grid-cols-4 gap-1 mt-3 p-0.5 bg-[#0B0F14] rounded-md border border-[#1E2733]">
          {(['ALL', 'LONG', 'SHORT', 'NEUTRAL'] as SignalFilter[]).map((tab) => {
            const active = signalFilter === tab;
            const label = tab === 'ALL' ? 'All' : tab === 'LONG' ? 'Long' : tab === 'SHORT' ? 'Short' : 'Wait';
            return (
              <button
                key={tab}
                type="button"
                onClick={() => setSignalFilter(tab)}
                className={`py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#1D2634] text-slate-100'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Grouped Watchlist Rows */}
      <div className="flex-1 overflow-y-auto divide-y divide-[#18202C]">
        {filteredItems.length === 0 ? (
          <div className="p-5 text-center">
            <p className="text-xs text-slate-400">
              {scannerLoading
                ? 'Analyzing markets for matching signals…'
                : 'No watchlist instruments match this filter.'}
            </p>
            {signalFilter !== 'ALL' && (
              <button
                type="button"
                onClick={() => setSignalFilter('ALL')}
                className="mt-2 text-xs font-medium text-blue-400 hover:text-blue-300"
              >
                Show all symbols
              </button>
            )}
          </div>
        ) : (
          GROUPS.map((group) => {
            const items = filteredItems.filter((item) => item.assetClass === group);
            if (items.length === 0) return null;

            return (
              <div key={group} className="py-2">
                <div className="px-4 py-1.5 text-[11px] font-medium text-slate-500">
                  {group}
                </div>
                <div>
                  {items.map((item) => {
                    const row = rowMap.get(item.symbol.toUpperCase());
                    const isSelected = selectedSymbol.toUpperCase() === item.symbol.toUpperCase();
                    return (
                      <button
                        key={item.symbol}
                        type="button"
                        onClick={() => {
                          onSelectSymbol(item.symbol);
                          onCloseMobile();
                        }}
                        className={`w-full px-4 py-2.5 text-left transition-colors flex items-center justify-between gap-2 border-b border-transparent ${
                          isSelected
                            ? 'bg-[#172130] text-slate-50'
                            : 'hover:bg-[#131A24] text-slate-200'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`text-xs font-semibold truncate ${
                                isSelected ? 'text-white' : 'text-slate-100'
                              }`}
                            >
                              {item.displaySymbol}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-500 truncate mt-0.5">
                            {row ? (
                              <span className="inline-flex items-center gap-1.5">
                                <SignalText action={row.action} showIcon={false} className="text-[11px]" />
                                <span aria-hidden="true">·</span>
                                <span className="font-mono tabular-nums text-slate-400">
                                  {formatSignedScore(row.score)}
                                </span>
                              </span>
                            ) : scannerLoading ? (
                              'Scanning…'
                            ) : (
                              item.name
                            )}
                          </div>
                        </div>

                        <div className="text-right shrink-0 font-mono tabular-nums">
                          <div className="text-xs font-medium text-slate-100">
                            {row ? formatPrice(row.price, item.decimals) : '—'}
                          </div>
                          <div
                            className={`text-[11px] mt-0.5 ${
                              !row
                                ? 'text-slate-600'
                                : row.changePercent >= 0
                                  ? 'text-emerald-400'
                                  : 'text-rose-400'
                            }`}
                          >
                            {row ? formatSignedPercent(row.changePercent) : '—'}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Tip footer */}
      <div className="px-4 py-3 border-t border-[#1E2733] text-[11px] text-slate-500 leading-relaxed">
        Type any equity (e.g. <span className="font-mono text-slate-400">AMZN</span>) or crypto pair (e.g.{' '}
        <span className="font-mono text-slate-400">DOGE-USD</span>) above and press Enter.
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop rail */}
      <aside className="hidden lg:block w-[256px] shrink-0 h-[calc(100vh-56px)] sticky top-[56px]">
        {sidebarContent}
      </aside>

      {/* Mobile slide-over drawer */}
      {isOpenMobile && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <button
            type="button"
            aria-label="Close watchlist backdrop"
            onClick={onCloseMobile}
            className="fixed inset-0 bg-black/60 backdrop-blur-[1px]"
          />
          <aside className="relative z-10 w-[280px] max-w-[85vw] h-full shadow-2xl">
            {sidebarContent}
          </aside>
        </div>
      )}
    </>
  );
}

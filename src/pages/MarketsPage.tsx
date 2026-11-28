import React, { useMemo, useState } from 'react';
import { Calendar, Newspaper, Search, Star, TrendingDown, TrendingUp } from 'lucide-react';
import { useLuma } from '../context/LumaContext';
import type { MarketCategory } from '../types/luma';

const CATEGORIES: ('All' | 'Favorites' | MarketCategory)[] = [
  'All',
  'Favorites',
  'Forex',
  'Crypto',
  'Stocks',
  'Indices',
  'Commodities',
];

interface MarketsPageProps {
  embedded?: boolean;
  onTradeClick?: () => void;
}

export const MarketsPage: React.FC<MarketsPageProps> = ({ embedded = false, onTradeClick }) => {
  const {
    markets,
    toggleFavoriteSymbol,
    setSelectedSymbol,
    setActivePage,
    news,
    calendar,
  } = useLuma();

  const [category, setCategory] = useState<'All' | 'Favorites' | MarketCategory>('All');
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return markets.filter((m) => {
      if (category === 'Favorites' && !m.favorite) return false;
      if (category !== 'All' && category !== 'Favorites' && m.category !== category) return false;
      if (q && !m.symbol.toLowerCase().includes(q) && !m.name.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [markets, category, search]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        {!embedded ? (
          <div>
            <p className="text-xs font-semibold text-[#FF0055]">
              MULTI-MARKET OVERVIEW · LIVE WORKSPACE QUOTES
            </p>
            <h1 className="mt-1 font-display text-2xl font-bold uppercase tracking-wide text-[#0D0303]">Markets</h1>
          </div>
        ) : (
          <div>
            <p className="text-xs font-semibold text-[#FF0055]">
              MULTI-MARKET OVERVIEW · LIVE WORKSPACE QUOTES
            </p>
            <p className="mt-0.5 text-xs text-[#475569]">
              Browse Forex, Crypto, Stocks, Indices, and Commodities — click Trade to load directly in the chart terminal
            </p>
          </div>
        )}

        <div className="relative w-full sm:w-72">
          <Search className="absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-gray-500" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter symbol or asset name..."
            className="w-full rounded-lg border border-white/10 bg-[#12141A] py-2 pr-3 pl-9 text-xs text-white placeholder-gray-500 outline-none focus:border-[#FF5A1F]"
          />
        </div>
      </div>

      {/* Category Filter Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-white/8 bg-[#12141A] p-1.5">
        {CATEGORIES.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setCategory(cat)}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              category === cat
                ? 'bg-[#FF5A1F] text-white'
                : 'text-gray-400 hover:bg-white/5 hover:text-white'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {/* Markets Table */}
      <div className="overflow-x-auto rounded-xl border border-white/8 bg-[#12141A]">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-white/8 text-gray-400">
              <th className="px-4 py-3 font-medium">Instrument</th>
              <th className="px-4 py-3 font-medium">Category</th>
              <th className="px-4 py-3 font-medium text-right">Price</th>
              <th className="px-4 py-3 font-medium text-right">24h Change</th>
              <th className="px-4 py-3 font-medium">Daily Range (Low – High)</th>
              <th className="px-4 py-3 font-medium text-right">Volume</th>
              <th className="px-4 py-3 font-medium">Trend</th>
              <th className="px-4 py-3 font-medium text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/6">
            {filtered.map((m) => {
              const span = Math.max(m.high24h - m.low24h, 0.0001);
              const pct = Math.min(100, Math.max(0, ((m.price - m.low24h) / span) * 100));
              return (
                <tr key={m.symbol} className="hover:bg-white/[0.02]">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => toggleFavoriteSymbol(m.symbol)}
                        className="text-gray-500 hover:text-amber-400"
                        aria-label={`Toggle favorite ${m.symbol}`}
                      >
                        <Star
                          className={`h-3.5 w-3.5 ${
                            m.favorite ? 'fill-amber-400 text-amber-400' : ''
                          }`}
                        />
                      </button>
                      <div>
                        <div className="font-semibold text-white">{m.symbol}</div>
                        <div className="text-[11px] text-gray-500">{m.name}</div>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-gray-400">{m.category}</td>
                  <td className="px-4 py-3 text-right font-mono-tabular font-semibold text-white">
                    {m.price.toFixed(m.decimals)}
                  </td>
                  <td
                    className={`px-4 py-3 text-right font-mono-tabular font-semibold ${
                      m.changePercent >= 0 ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {m.changePercent >= 0 ? '+' : ''}
                    {m.changePercent.toFixed(2)}%
                  </td>
                  <td className="px-4 py-3">
                    <div className="w-36 space-y-1">
                      <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#FF5A1F]"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <div className="flex justify-between font-mono-tabular text-[10px] text-gray-500">
                        <span>{m.low24h.toFixed(m.decimals)}</span>
                        <span>{m.high24h.toFixed(m.decimals)}</span>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-right font-mono-tabular text-gray-300">
                    {m.volume}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`inline-flex items-center gap-1 capitalize ${
                        m.trend === 'bullish'
                          ? 'text-emerald-400'
                          : m.trend === 'bearish'
                          ? 'text-rose-400'
                          : 'text-gray-400'
                      }`}
                    >
                      {m.trend === 'bullish' ? (
                        <TrendingUp className="h-3.5 w-3.5" />
                      ) : m.trend === 'bearish' ? (
                        <TrendingDown className="h-3.5 w-3.5" />
                      ) : null}
                      <span>{m.trend}</span>
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedSymbol(m.symbol);
                        if (onTradeClick) {
                          onTradeClick();
                        } else {
                          setActivePage('terminal');
                        }
                      }}
                      className="rounded-lg border border-white/12 px-2.5 py-1 text-[11px] font-medium text-white hover:border-[#FF5A1F] hover:bg-[#FF5A1F]/15 transition-colors"
                    >
                      Trade
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* News Wire & Economic Calendar */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-white/8 bg-[#12141A] p-5">
          <div className="mb-4 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Newspaper className="h-4 w-4 text-[#FF5A1F]" />
              <h2 className="font-display text-base font-semibold text-white">
                Market News Feed (Demo)
              </h2>
            </div>
            <span className="text-[11px] text-gray-500">Routed to SCOUT</span>
          </div>
          <div className="space-y-3">
            {news.map((item) => (
              <div
                key={item.id}
                className="rounded-lg border border-white/8 bg-[#171A21] p-3.5"
              >
                <div className="flex items-center justify-between text-[11px] text-gray-500">
                  <span>
                    {item.source} · {item.timestamp}
                  </span>
                  <span
                    className={`font-semibold uppercase ${
                      item.sentiment === 'bullish'
                        ? 'text-emerald-400'
                        : item.sentiment === 'bearish'
                        ? 'text-rose-400'
                        : 'text-gray-400'
                    }`}
                  >
                    {item.sentiment}
                  </span>
                </div>
                <p className="mt-1.5 text-xs font-medium leading-relaxed text-gray-200">
                  {item.title}
                </p>
                <div className="mt-2 text-[11px] text-gray-400">
                  Symbols: {item.relatedSymbols.join(', ')}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-white/8 bg-[#12141A] p-5">
          <div className="mb-4 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Calendar className="h-4 w-4 text-[#FF5A1F]" />
              <h2 className="font-display text-base font-semibold text-white">
                Economic Calendar (Demo)
              </h2>
            </div>
            <span className="text-[11px] text-gray-500">Provider-Ready</span>
          </div>
          <div className="divide-y divide-white/6">
            {calendar.map((ev) => (
              <div key={ev.id} className="flex items-center justify-between gap-3 py-3 text-xs">
                <div>
                  <div className="font-semibold text-white">
                    {ev.currency} · {ev.event}
                  </div>
                  <div className="mt-0.5 font-mono-tabular text-[11px] text-gray-500">
                    {ev.time} · Forecast {ev.forecast} · Prev {ev.previous}
                  </div>
                </div>
                <span
                  className={`rounded px-2 py-0.5 text-[10px] font-semibold uppercase ${
                    ev.impact === 'high'
                      ? 'bg-rose-500/20 text-rose-300'
                      : 'bg-amber-500/20 text-amber-300'
                  }`}
                >
                  {ev.impact}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

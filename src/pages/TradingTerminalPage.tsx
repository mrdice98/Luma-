import React, { useEffect, useMemo, useState } from 'react';
import {
  CandlestickChart as CandlestickIcon,
  ChevronDown,
  Globe,
  Link2,
  Search,
  ShieldAlert,
  Star,
  X,
  XCircle,
} from 'lucide-react';
import { CandlestickChart, type ChartStyleMode } from '../components/CandlestickChart';
import { MarketChatPanel } from '../components/MarketChatPanel';
import { useLuma } from '../context/LumaContext';
import { TRADINGVIEW_TIMEFRAMES } from '../services/marketFeed';
import type { MarketCategory } from '../types/luma';
import { MarketsPage } from './MarketsPage';

const ASSET_CATEGORIES: ('All' | 'Favorites' | MarketCategory)[] = [
  'All',
  'Favorites',
  'Forex',
  'Crypto',
  'Stocks',
  'Indices',
  'Commodities',
];

const CHART_STYLES: { id: ChartStyleMode; label: string }[] = [
  { id: 'candles', label: 'Candles' },
  { id: 'hollow', label: 'Hollow' },
  { id: 'line', label: 'Line' },
  { id: 'area', label: 'Area' },
];

interface TradingTerminalPageProps {
  initialTab?: 'terminal' | 'markets';
}

export const TradingTerminalPage: React.FC<TradingTerminalPageProps> = ({
  initialTab = 'terminal',
}) => {
  const {
    markets,
    priceDirections,
    selectedSymbol,
    setSelectedSymbol,
    toggleFavoriteSymbol,
    positions,
    orders,
    paperBalance,
    safety,
    connectedAccounts,
    submitPaperOrder,
    submitBrokerOrder,
    cancelOrder,
    closePaperPosition,
    closeBrokerPosition,
    closeAllPositionsRealTime,
    setActivePage,
  } = useLuma();

  const instrument = markets.find((m) => m.symbol === selectedSymbol) ?? markets[0];
  const [marketView, setMarketView] = useState<'terminal' | 'markets'>(initialTab);
  const [timeframe, setTimeframe] = useState<string>('1H');
  const [chartStyle, setChartStyle] = useState<ChartStyleMode>('candles');
  const [showEma20, setShowEma20] = useState(true);
  const [showEma50, setShowEma50] = useState(true);
  const [showBollinger, setShowBollinger] = useState(false);
  const [showRsi, setShowRsi] = useState(true);
  const [bottomTab, setBottomTab] = useState<'positions' | 'orders'>('positions');
  const [selectedExecTarget, setSelectedExecTarget] = useState<string>('paper');
  const [closingPosId, setClosingPosId] = useState<string | null>(null);
  const [closingAll, setClosingAll] = useState(false);
  const [submittingOrder, setSubmittingOrder] = useState(false);
  const [positionFeedback, setPositionFeedback] = useState<{ ok: boolean; msg: string } | null>(null);

  // Watchlist & TradingView Symbol Search Modal state
  const [watchlistSearch, setWatchlistSearch] = useState('');
  const [watchlistCat, setWatchlistCat] = useState<'All' | 'Favorites' | MarketCategory>('All');
  const [symbolModalOpen, setSymbolModalOpen] = useState(false);
  const [modalSearch, setModalSearch] = useState('');
  const [modalCat, setModalCat] = useState<'All' | 'Favorites' | MarketCategory>('All');

  useEffect(() => {
    if (selectedExecTarget !== 'paper') {
      const stillExists = connectedAccounts.some((a) => a.exchangeId === selectedExecTarget);
      if (!stillExists) {
        setSelectedExecTarget('paper');
      }
    }
  }, [connectedAccounts, selectedExecTarget]);

  useEffect(() => {
    setMarketView(initialTab);
  }, [initialTab]);

  // Order ticket state
  const [side, setSide] = useState<'BUY' | 'SELL'>('BUY');
  const [orderType, setOrderType] = useState<'MARKET' | 'LIMIT' | 'STOP'>('MARKET');
  const [quantity, setQuantity] = useState<string>(instrument.category === 'Forex' ? '50000' : '2');
  const [limitPrice, setLimitPrice] = useState<string>(instrument.price.toFixed(instrument.decimals));
  const [stopLoss, setStopLoss] = useState<string>('');
  const [takeProfit, setTakeProfit] = useState<string>('');
  const [ticketFeedback, setTicketFeedback] = useState<{ ok: boolean; msg: string } | null>(null);

  useEffect(() => {
    const step = instrument.price * (instrument.category === 'Forex' ? 0.0025 : 0.015);
    setQuantity(
      instrument.category === 'Forex'
        ? '50000'
        : instrument.category === 'Crypto'
        ? '0.25'
        : '10'
    );
    setLimitPrice(instrument.price.toFixed(instrument.decimals));
    setStopLoss(
      (side === 'BUY' ? instrument.price - step : instrument.price + step).toFixed(
        instrument.decimals
      )
    );
    setTakeProfit(
      (side === 'BUY' ? instrument.price + step * 2.2 : instrument.price - step * 2.2).toFixed(
        instrument.decimals
      )
    );
    setTicketFeedback(null);
    // Reset defaults when switching symbol or side
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [instrument.symbol, side]);

  const filteredWatchlist = useMemo(() => {
    const q = watchlistSearch.trim().toLowerCase();
    return markets.filter((m) => {
      if (watchlistCat === 'Favorites' && !m.favorite) return false;
      if (watchlistCat !== 'All' && watchlistCat !== 'Favorites' && m.category !== watchlistCat) {
        return false;
      }
      if (
        q &&
        !m.symbol.toLowerCase().includes(q) &&
        !m.name.toLowerCase().includes(q) &&
        !m.category.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [markets, watchlistCat, watchlistSearch]);

  const filteredModalSymbols = useMemo(() => {
    const q = modalSearch.trim().toLowerCase();
    return markets.filter((m) => {
      if (modalCat === 'Favorites' && !m.favorite) return false;
      if (modalCat !== 'All' && modalCat !== 'Favorites' && m.category !== modalCat) {
        return false;
      }
      if (
        q &&
        !m.symbol.toLowerCase().includes(q) &&
        !m.name.toLowerCase().includes(q) &&
        !m.category.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [markets, modalCat, modalSearch]);

  const selectedBrokerAccount =
    selectedExecTarget === 'paper'
      ? null
      : connectedAccounts.find((a) => a.exchangeId === selectedExecTarget) ?? null;

  const unrealizedTotal = selectedBrokerAccount
    ? selectedBrokerAccount.unrealizedPnl
    : positions.reduce((sum, p) => sum + p.unrealizedPnl, 0);
  const usedMargin = selectedBrokerAccount
    ? selectedBrokerAccount.usedMargin
    : positions.reduce((sum, p) => sum + p.marginUsed, 0);
  const displayBalance = selectedBrokerAccount ? selectedBrokerAccount.balance : paperBalance;
  const equity = selectedBrokerAccount ? selectedBrokerAccount.equity : paperBalance + unrealizedTotal;
  const freeMargin = selectedBrokerAccount
    ? selectedBrokerAccount.freeMargin
    : Math.max(0, equity - usedMargin);

  const unifiedOpenPositions = useMemo(() => {
    const paperRows = positions.map((pos) => ({
      rowKey: `paper-${pos.id}`,
      sourceKey: 'paper' as const,
      sourceLabel: 'Paper Sandbox',
      accountMode: 'paper' as const,
      positionId: pos.id,
      symbol: pos.symbol,
      side: pos.side,
      size: pos.size,
      entryPrice: pos.entryPrice,
      markPrice: pos.currentPrice,
      stopLoss: pos.stopLoss,
      takeProfit: pos.takeProfit,
      unrealizedPnl: pos.unrealizedPnl,
    }));

    const brokerRows = connectedAccounts.flatMap((acc) =>
      acc.positions.map((pos) => ({
        rowKey: `${acc.exchangeId}-${pos.id}`,
        sourceKey: acc.exchangeId,
        sourceLabel: `${acc.exchangeName} · ${acc.accountMode === 'live' ? 'Real' : 'Demo'}`,
        accountMode: acc.accountMode,
        positionId: pos.id,
        symbol: pos.symbol,
        side: pos.side,
        size: pos.size,
        entryPrice: pos.entryPrice,
        markPrice: pos.markPrice,
        stopLoss: undefined as number | undefined,
        takeProfit: undefined as number | undefined,
        unrealizedPnl: pos.unrealizedPnl,
      }))
    );

    return [...brokerRows, ...paperRows];
  }, [positions, connectedAccounts]);

  const totalOpenPositionsCount = unifiedOpenPositions.length;
  const totalOpenPositionsPnl = unifiedOpenPositions.reduce((s, p) => s + p.unrealizedPnl, 0);

  // Dynamic L2 Market Depth levels derived from live quote
  const depthAsks = [5, 4, 3, 2, 1].map((lvl) => ({
    price: (instrument.price + lvl * (instrument.price * 0.00035)).toFixed(instrument.decimals),
    size: (lvl * 1.4 + 2.1).toFixed(2),
    pct: 25 + lvl * 13,
  }));
  const depthBids = [1, 2, 3, 4, 5].map((lvl) => ({
    price: (instrument.price - lvl * (instrument.price * 0.00035)).toFixed(instrument.decimals),
    size: (lvl * 1.6 + 1.8).toFixed(2),
    pct: 25 + lvl * 12,
  }));

  const handleCloseSinglePosition = async (
    sourceKey: string,
    positionId: string,
    symbol: string
  ) => {
    const key = `${sourceKey}-${positionId}`;
    setClosingPosId(key);
    setPositionFeedback(null);
    if (sourceKey === 'paper') {
      closePaperPosition(positionId);
      setPositionFeedback({ ok: true, msg: `Closed ${symbol} paper position in real time.` });
      setClosingPosId(null);
      return;
    }
    const res = await closeBrokerPosition(sourceKey, positionId);
    setPositionFeedback({ ok: res.ok, msg: res.message });
    setClosingPosId(null);
  };

  const handleCloseAllPositions = async () => {
    if (totalOpenPositionsCount === 0) return;
    setClosingAll(true);
    setPositionFeedback(null);
    const res = await closeAllPositionsRealTime('all');
    setPositionFeedback({ ok: res.ok, msg: res.message });
    setClosingAll(false);
  };

  const handleOrderSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const orderPrice =
      orderType === 'MARKET' ? instrument.price : Number(limitPrice) || instrument.price;

    if (selectedBrokerAccount) {
      setSubmittingOrder(true);
      const res = await submitBrokerOrder(selectedBrokerAccount.exchangeId, {
        symbol: instrument.symbol,
        side,
        type: orderType,
        quantity: Number(quantity) || 1,
        price: orderPrice,
        stopLoss: Number(stopLoss) || undefined,
        takeProfit: Number(takeProfit) || undefined,
      });
      setSubmittingOrder(false);
      setTicketFeedback({ ok: res.ok, msg: res.message });
      return;
    }

    const res = submitPaperOrder({
      symbol: instrument.symbol,
      side,
      type: orderType,
      quantity: Number(quantity) || 1,
      price: orderPrice,
      stopLoss: Number(stopLoss) || undefined,
      takeProfit: Number(takeProfit) || undefined,
      proposedBy: 'Manual Terminal (Paper)',
    });
    setTicketFeedback({ ok: res.ok, msg: res.message });
  };

  const handleApplyChartSetup = (setup: {
    side: 'BUY' | 'SELL';
    entry: number;
    stopLoss: number;
    takeProfit: number;
  }) => {
    setSide(setup.side);
    setOrderType('LIMIT');
    setLimitPrice(setup.entry.toFixed(instrument.decimals));
    setStopLoss(setup.stopLoss.toFixed(instrument.decimals));
    setTakeProfit(setup.takeProfit.toFixed(instrument.decimals));
    setTicketFeedback({
      ok: true,
      msg: `Loaded ${setup.side === 'BUY' ? 'Long' : 'Short'} setup from chart into order ticket.`,
    });
  };

  const activeDir = priceDirections[instrument.symbol] ?? 'flat';

  return (
    <div className="space-y-4">
      {/* Unified Market Header & View Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold text-[#FF0055]">
            MULTI-MARKET TERMINAL ·{' '}
            {selectedBrokerAccount
              ? `${selectedBrokerAccount.exchangeName.toUpperCase()} (${
                  selectedBrokerAccount.accountMode === 'live' ? 'REAL / LIVE' : 'DEMO'
                })`
              : 'PAPER SANDBOX'}
          </p>
          <h1 className="mt-0.5 font-display text-2xl font-bold uppercase tracking-wide text-[#0D0303]">
            Market
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1.5 rounded-xl border border-[#2A2E39] bg-[#131722] px-2.5 py-1">
            <span className="text-[11px] text-gray-400">Account:</span>
            <select
              value={selectedExecTarget}
              onChange={(e) => setSelectedExecTarget(e.target.value)}
              aria-label="Execution trading account"
              className="bg-transparent text-xs font-semibold text-white outline-none cursor-pointer"
            >
              <option value="paper" className="bg-[#131722] text-white">
                Paper Sandbox ($0–$100k Sim)
              </option>
              {connectedAccounts.map((acc) => (
                <option
                  key={acc.exchangeId}
                  value={acc.exchangeId}
                  className="bg-[#131722] text-white"
                >
                  {acc.exchangeName} · {acc.accountMode === 'live' ? 'REAL / LIVE' : 'DEMO'} (
                  {acc.accountNumber})
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setActivePage('wallet')}
              title="Connect MT5, MT4 or Forex broker in Wallet"
              className="inline-flex items-center gap-1 rounded-md bg-[#2962FF]/20 px-2 py-0.5 text-[10px] font-semibold text-blue-300 hover:bg-[#2962FF] hover:text-white transition-colors"
            >
              <Link2 className="h-3 w-3" />
              <span>{connectedAccounts.length > 0 ? 'Manage' : 'Connect Broker'}</span>
            </button>
          </div>

          <div className="inline-flex items-center gap-1 rounded-xl border border-[#2A2E39] bg-[#131722] p-1">
            <button
              type="button"
              onClick={() => setMarketView('terminal')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                marketView === 'terminal'
                  ? 'bg-[#2962FF] text-white'
                  : 'text-gray-400 hover:bg-white/5 hover:text-white'
              }`}
            >
              <CandlestickIcon className="h-3.5 w-3.5" />
              <span>Superchart Terminal</span>
            </button>
            <button
              type="button"
              onClick={() => setMarketView('markets')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                marketView === 'markets'
                  ? 'bg-[#2962FF] text-white'
                  : 'text-gray-400 hover:bg-white/5 hover:text-white'
              }`}
            >
              <Globe className="h-3.5 w-3.5" />
              <span>All Assets & News ({markets.length})</span>
            </button>
          </div>
        </div>
      </div>

      {marketView === 'markets' ? (
        <MarketsPage embedded onTradeClick={() => setMarketView('terminal')} />
      ) : (
        <>
          {/* Live Account Telemetry Strip */}
          <div className="grid grid-cols-2 gap-3 rounded-xl border border-[#2A2E39] bg-[#131722] p-3.5 sm:grid-cols-5">
            <div>
              <div className="text-[11px] text-gray-400">
                {selectedBrokerAccount
                  ? `Balance (${selectedBrokerAccount.accountMode === 'live' ? 'Real/Live' : 'Demo'})`
                  : 'Account Balance (Paper)'}
              </div>
              <div className="font-mono-tabular text-sm font-bold text-white">
                ${displayBalance.toLocaleString('en-US', { minimumFractionDigits: 2 })}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-gray-400">Live Equity</div>
              <div className="font-mono-tabular text-sm font-bold text-white">
                ${equity.toLocaleString('en-US', { minimumFractionDigits: 2 })}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-gray-400">Available Margin</div>
              <div className="font-mono-tabular text-sm font-bold text-gray-200">
                ${freeMargin.toLocaleString('en-US', { minimumFractionDigits: 2 })}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-gray-400">Live Unrealized P&L</div>
              <div
                className={`font-mono-tabular text-sm font-bold ${
                  unrealizedTotal >= 0 ? 'text-[#089981]' : 'text-[#F23645]'
                }`}
              >
                {unrealizedTotal >= 0 ? '+' : ''}${unrealizedTotal.toFixed(2)}
              </div>
            </div>
            <div className="col-span-2 sm:col-span-1 flex items-center sm:justify-end gap-2">
              {totalOpenPositionsCount > 0 && (
                <button
                  type="button"
                  disabled={closingAll}
                  onClick={handleCloseAllPositions}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#F23645] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#D92D3B] disabled:opacity-50 transition-colors cursor-pointer"
                >
                  <XCircle className="h-3.5 w-3.5" />
                  <span>{closingAll ? 'Closing...' : `Close All (${totalOpenPositionsCount})`}</span>
                </button>
              )}
              {totalOpenPositionsCount === 0 && (
                <span
                  className={`text-[11px] font-medium ${
                    selectedBrokerAccount?.accountMode === 'live'
                      ? 'text-emerald-400'
                      : 'text-amber-300'
                  }`}
                >
                  {selectedBrokerAccount
                    ? `${selectedBrokerAccount.exchangeName} · ${selectedBrokerAccount.serverName}`
                    : 'LIVE SIMULATED TICKS · PAPER'}
                </span>
              )}
            </div>
          </div>

          {/* TradingView 3-Column Terminal Grid */}
          <div className="grid grid-cols-1 gap-3.5 xl:grid-cols-12">
            {/* Left Watchlist: All Assets + Search + Category Filter */}
            <div className="xl:col-span-2 flex flex-col rounded-xl border border-[#2A2E39] bg-[#131722] p-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wide text-white">
                  Watchlist ({filteredWatchlist.length})
                </span>
                <button
                  type="button"
                  onClick={() => setSymbolModalOpen(true)}
                  className="text-[11px] font-semibold text-[#2962FF] hover:text-blue-400"
                >
                  + Search
                </button>
              </div>

              <div className="relative mb-2">
                <Search className="absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-gray-500" />
                <input
                  value={watchlistSearch}
                  onChange={(e) => setWatchlistSearch(e.target.value)}
                  placeholder="Filter symbol..."
                  className="w-full rounded-lg border border-[#2A2E39] bg-[#1E222D] py-1.5 pr-2 pl-8 text-[11px] text-white placeholder-gray-500 outline-none focus:border-[#2962FF]"
                />
              </div>

              <div className="mb-2 flex flex-wrap gap-1">
                {ASSET_CATEGORIES.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setWatchlistCat(cat)}
                    className={`rounded px-1.5 py-0.5 text-[10px] font-medium transition-colors whitespace-nowrap ${
                      watchlistCat === cat
                        ? 'bg-[#2962FF] text-white'
                        : 'bg-[#1E222D] text-gray-400 hover:text-white'
                    }`}
                  >
                    {cat === 'Favorites' ? '★ Fav' : cat}
                  </button>
                ))}
              </div>

              <div className="max-h-[580px] flex-1 space-y-1 overflow-y-auto pr-0.5">
                {filteredWatchlist.map((m) => {
                  const active = m.symbol === instrument.symbol;
                  const dir = priceDirections[m.symbol] ?? 'flat';
                  return (
                    <div
                      key={m.symbol}
                      className={`flex items-center justify-between rounded-lg px-2 py-1.5 text-xs transition-colors ${
                        active
                          ? 'bg-[#2962FF]/20 border border-[#2962FF]/45 text-white'
                          : 'border border-transparent text-gray-300 hover:bg-[#1E222D]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedSymbol(m.symbol)}
                        className="flex-1 text-left min-w-0"
                      >
                        <div className="font-semibold truncate">{m.symbol}</div>
                        <div className="text-[10px] text-gray-500 truncate">{m.category}</div>
                      </button>
                      <div className="text-right font-mono-tabular">
                        <div
                          className={`text-[11px] font-semibold transition-colors ${
                            dir === 'up'
                              ? 'text-[#089981]'
                              : dir === 'down'
                              ? 'text-[#F23645]'
                              : 'text-white'
                          }`}
                        >
                          {m.price.toFixed(m.decimals)}
                        </div>
                        <div
                          className={`text-[10px] ${
                            m.changePercent >= 0 ? 'text-[#089981]' : 'text-[#F23645]'
                          }`}
                        >
                          {m.changePercent >= 0 ? '+' : ''}
                          {m.changePercent.toFixed(2)}%
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => toggleFavoriteSymbol(m.symbol)}
                        className="ml-1.5 text-gray-500 hover:text-amber-400"
                        aria-label={`Favorite ${m.symbol}`}
                      >
                        <Star
                          className={`h-3 w-3 ${m.favorite ? 'fill-amber-400 text-amber-400' : ''}`}
                        />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Center TradingView Superchart + Positions/Orders */}
            <div className="xl:col-span-7 space-y-3.5">
              <div className="rounded-xl border border-[#2A2E39] bg-[#131722] p-3">
                {/* TradingView Top Ticker & Timeframe Bar */}
                <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 border-b border-[#2A2E39] pb-2.5">
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setSymbolModalOpen(true)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#2A2E39] bg-[#1E222D] px-2.5 py-1.5 text-xs font-bold text-white hover:border-[#2962FF] transition-colors"
                    >
                      <Search className="h-3.5 w-3.5 text-[#2962FF]" />
                      <span>{instrument.symbol}</span>
                      <span className="text-[10px] font-normal text-gray-400">
                        · {instrument.category}
                      </span>
                      <ChevronDown className="h-3.5 w-3.5 text-gray-400" />
                    </button>

                    <div className="flex items-baseline gap-2 font-mono-tabular">
                      <span
                        className={`text-base font-bold transition-colors ${
                          activeDir === 'up'
                            ? 'text-[#089981]'
                            : activeDir === 'down'
                            ? 'text-[#F23645]'
                            : 'text-white'
                        }`}
                      >
                        {instrument.price.toFixed(instrument.decimals)}
                      </span>
                      <span
                        className={`text-xs font-semibold ${
                          instrument.changePercent >= 0 ? 'text-[#089981]' : 'text-[#F23645]'
                        }`}
                      >
                        {instrument.changePercent >= 0 ? '+' : ''}
                        {instrument.changePercent.toFixed(2)}%
                      </span>
                    </div>
                  </div>

                  {/* Chart Type & Indicator Toggles */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <div className="flex items-center rounded-md border border-[#2A2E39] bg-[#1E222D] p-0.5">
                      {CHART_STYLES.map((st) => (
                        <button
                          key={st.id}
                          type="button"
                          onClick={() => setChartStyle(st.id)}
                          className={`rounded px-2 py-1 text-[10px] font-medium transition-colors whitespace-nowrap ${
                            chartStyle === st.id
                              ? 'bg-[#2962FF] text-white'
                              : 'text-gray-400 hover:text-white'
                          }`}
                        >
                          {st.label}
                        </button>
                      ))}
                    </div>

                    <button
                      type="button"
                      onClick={() => setShowEma20((v) => !v)}
                      className={`rounded border px-2 py-1 text-[10px] font-medium whitespace-nowrap ${
                        showEma20
                          ? 'border-amber-500/50 bg-amber-500/15 text-amber-200'
                          : 'border-[#2A2E39] text-gray-400'
                      }`}
                    >
                      EMA 20
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowEma50((v) => !v)}
                      className={`rounded border px-2 py-1 text-[10px] font-medium whitespace-nowrap ${
                        showEma50
                          ? 'border-blue-500/50 bg-blue-500/15 text-blue-200'
                          : 'border-[#2A2E39] text-gray-400'
                      }`}
                    >
                      EMA 50
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowBollinger((v) => !v)}
                      className={`rounded border px-2 py-1 text-[10px] font-medium whitespace-nowrap ${
                        showBollinger
                          ? 'border-cyan-500/50 bg-cyan-500/15 text-cyan-200'
                          : 'border-[#2A2E39] text-gray-400'
                      }`}
                    >
                      BB 20
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowRsi((v) => !v)}
                      className={`rounded border px-2 py-1 text-[10px] font-medium whitespace-nowrap ${
                        showRsi
                          ? 'border-violet-500/50 bg-violet-500/15 text-violet-200'
                          : 'border-[#2A2E39] text-gray-400'
                      }`}
                    >
                      RSI 14
                    </button>
                  </div>
                </div>

                {/* All TradingView Timeframes Bar */}
                <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1 rounded-md border border-[#2A2E39] bg-[#1E222D] p-0.5">
                    {TRADINGVIEW_TIMEFRAMES.map((tf) => (
                      <button
                        key={tf}
                        type="button"
                        onClick={() => setTimeframe(tf)}
                        className={`rounded px-2 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                          timeframe === tf
                            ? 'bg-[#2962FF] text-white'
                            : 'text-gray-400 hover:bg-white/5 hover:text-white'
                        }`}
                      >
                        {tf}
                      </button>
                    ))}
                  </div>
                  <div className="hidden sm:flex items-center gap-3 font-mono-tabular text-[11px] text-gray-400">
                    <span>
                      24h H:{' '}
                      <strong className="text-gray-200">
                        {instrument.high24h.toFixed(instrument.decimals)}
                      </strong>
                    </span>
                    <span>
                      24h L:{' '}
                      <strong className="text-gray-200">
                        {instrument.low24h.toFixed(instrument.decimals)}
                      </strong>
                    </span>
                    <span>
                      Vol: <strong className="text-gray-200">{instrument.volume}</strong>
                    </span>
                  </div>
                </div>

                <CandlestickChart
                  instrument={instrument}
                  timeframe={timeframe}
                  chartStyle={chartStyle}
                  showEma20={showEma20}
                  showEma50={showEma50}
                  showBollinger={showBollinger}
                  showRsi={showRsi}
                  height={600}
                  openPositionsCount={totalOpenPositionsCount}
                  openPositionsPnl={totalOpenPositionsPnl}
                  closingPositions={closingAll}
                  onCloseAllPositions={handleCloseAllPositions}
                  onApplySetup={handleApplyChartSetup}
                />
              </div>

              {/* Open Positions & Order History Tabs */}
              <div className="rounded-xl border border-[#2A2E39] bg-[#131722] p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[#2A2E39] pb-2">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setBottomTab('positions')}
                      className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                        bottomTab === 'positions'
                          ? 'bg-[#2962FF]/20 text-white'
                          : 'text-gray-400 hover:text-white'
                      }`}
                    >
                      Open Positions ({totalOpenPositionsCount})
                    </button>
                    <button
                      type="button"
                      onClick={() => setBottomTab('orders')}
                      className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                        bottomTab === 'orders'
                          ? 'bg-[#2962FF]/20 text-white'
                          : 'text-gray-400 hover:text-white'
                      }`}
                    >
                      Order History ({orders.length})
                    </button>
                  </div>

                  {totalOpenPositionsCount > 0 && (
                    <button
                      type="button"
                      disabled={closingAll}
                      onClick={handleCloseAllPositions}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#F23645] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-[#D92D3B] disabled:opacity-50 transition-colors cursor-pointer"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      <span>
                        {closingAll
                          ? 'Closing All Positions...'
                          : `Close All Positions (${totalOpenPositionsCount})`}
                      </span>
                    </button>
                  )}
                </div>

                {positionFeedback && (
                  <div
                    className={`mb-3 rounded-lg border px-3 py-2 text-xs ${
                      positionFeedback.ok
                        ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                        : 'border-rose-500/30 bg-rose-500/10 text-rose-300'
                    }`}
                  >
                    {positionFeedback.msg}
                  </div>
                )}

                {bottomTab === 'positions' ? (
                  <div className="overflow-x-auto">
                    {unifiedOpenPositions.length === 0 ? (
                      <div className="py-6 text-center text-xs text-gray-500">
                        No open positions right now. Submit an order on the ticket or connect MT5/Broker to view live trades.
                      </div>
                    ) : (
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-[#2A2E39] text-gray-400">
                            <th className="py-2 pr-3 font-medium">Symbol</th>
                            <th className="py-2 pr-3 font-medium">Source</th>
                            <th className="py-2 pr-3 font-medium">Side</th>
                            <th className="py-2 pr-3 font-medium text-right">Size</th>
                            <th className="py-2 pr-3 font-medium text-right">Entry</th>
                            <th className="py-2 pr-3 font-medium text-right">SL / TP</th>
                            <th className="py-2 pr-3 font-medium text-right">Unrealized P&L</th>
                            <th className="py-2 font-medium text-right">Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#2A2E39]/70 font-mono-tabular">
                          {unifiedOpenPositions.map((pos) => {
                            const rowClosing = closingPosId === pos.rowKey;
                            return (
                              <tr key={pos.rowKey}>
                                <td className="py-2.5 pr-3 font-sans font-semibold text-white">
                                  {pos.symbol}
                                </td>
                                <td className="py-2.5 pr-3 font-sans">
                                  <span
                                    className={`inline-block rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                                      pos.accountMode === 'live'
                                        ? 'bg-emerald-500/15 text-emerald-300'
                                        : pos.accountMode === 'demo'
                                        ? 'bg-blue-500/15 text-blue-300'
                                        : 'bg-gray-500/15 text-gray-300'
                                    }`}
                                  >
                                    {pos.sourceLabel}
                                  </span>
                                </td>
                                <td
                                  className={`py-2.5 pr-3 font-semibold ${
                                    pos.side === 'BUY' ? 'text-[#089981]' : 'text-[#F23645]'
                                  }`}
                                >
                                  {pos.side}
                                </td>
                                <td className="py-2.5 pr-3 text-right text-gray-300">
                                  {pos.size.toLocaleString()}
                                </td>
                                <td className="py-2.5 pr-3 text-right text-gray-300">
                                  {pos.entryPrice}
                                </td>
                                <td className="py-2.5 pr-3 text-right text-gray-400">
                                  {pos.stopLoss || '—'} / {pos.takeProfit || '—'}
                                </td>
                                <td
                                  className={`py-2.5 pr-3 text-right font-semibold ${
                                    pos.unrealizedPnl >= 0 ? 'text-[#089981]' : 'text-[#F23645]'
                                  }`}
                                >
                                  {pos.unrealizedPnl >= 0 ? '+' : ''}${pos.unrealizedPnl.toFixed(2)}
                                </td>
                                <td className="py-2.5 text-right font-sans">
                                  <button
                                    type="button"
                                    disabled={rowClosing || closingAll}
                                    onClick={() =>
                                      void handleCloseSinglePosition(
                                        pos.sourceKey,
                                        pos.positionId,
                                        pos.symbol
                                      )
                                    }
                                    className="inline-flex items-center gap-1 rounded bg-[#F23645]/15 px-2 py-1 text-[11px] font-semibold text-rose-300 hover:bg-[#F23645] hover:text-white disabled:opacity-40 transition-colors cursor-pointer"
                                  >
                                    <X className="h-3 w-3" />
                                    <span>{rowClosing ? 'Closing...' : 'Close'}</span>
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    )}
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-[#2A2E39] text-gray-400">
                          <th className="py-2 pr-3 font-medium">Symbol</th>
                          <th className="py-2 pr-3 font-medium">Type</th>
                          <th className="py-2 pr-3 font-medium text-right">Price</th>
                          <th className="py-2 pr-3 font-medium">Status</th>
                          <th className="py-2 font-medium text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#2A2E39]/70">
                        {orders.map((ord) => (
                          <tr key={ord.id}>
                            <td className="py-2.5 pr-3 font-semibold text-white">
                              {ord.side} {ord.symbol}
                            </td>
                            <td className="py-2.5 pr-3 text-gray-400">{ord.type}</td>
                            <td className="py-2.5 pr-3 text-right font-mono-tabular text-gray-200">
                              {ord.price}
                            </td>
                            <td className="py-2.5 pr-3 text-gray-300 capitalize">
                              {ord.status.replace('_', ' ')}
                            </td>
                            <td className="py-2.5 text-right">
                              {(ord.status === 'pending' || ord.status === 'awaiting_approval') && (
                                <button
                                  type="button"
                                  onClick={() => cancelOrder(ord.id)}
                                  className="inline-flex items-center gap-1 text-[11px] text-gray-400 hover:text-rose-400"
                                >
                                  <X className="h-3 w-3" />
                                  <span>Cancel</span>
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>

            {/* Right: Real-Time Market Chat + Paper Order Ticket + Depth */}
            <div className="xl:col-span-3 space-y-3.5">
              {/* Real-Time Market Chat (First & Immediately Accessible) */}
              <MarketChatPanel instrument={instrument} timeframe={timeframe} />

              {/* Order Ticket */}
              <form
                onSubmit={handleOrderSubmit}
                className="rounded-xl border border-[#2A2E39] bg-[#131722] p-4 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display text-sm font-bold uppercase tracking-wide text-white">
                    {selectedBrokerAccount ? `${selectedBrokerAccount.exchangeName} Ticket` : 'Paper Order Ticket'}
                  </h2>
                  <span
                    className={`text-[11px] font-semibold ${
                      selectedBrokerAccount
                        ? selectedBrokerAccount.accountMode === 'live'
                          ? 'text-emerald-400'
                          : 'text-blue-400'
                        : 'text-[#089981]'
                    }`}
                  >
                    {selectedBrokerAccount
                      ? selectedBrokerAccount.accountMode === 'live'
                        ? 'Real / Live'
                        : 'Demo Broker'
                      : 'Sandbox'}
                  </span>
                </div>

                {connectedAccounts.length > 0 && (
                  <div>
                    <label className="mb-1 block text-[10px] uppercase tracking-wide text-gray-400">
                      Execution Account
                    </label>
                    <select
                      value={selectedExecTarget}
                      onChange={(e) => setSelectedExecTarget(e.target.value)}
                      className="w-full rounded-lg border border-[#2A2E39] bg-[#1E222D] px-2.5 py-1.5 text-xs text-white outline-none focus:border-[#2962FF]"
                    >
                      <option value="paper">Paper Sandbox (Local Sim)</option>
                      {connectedAccounts.map((acc) => (
                        <option key={acc.exchangeId} value={acc.exchangeId}>
                          {acc.exchangeName} · {acc.accountMode === 'live' ? 'REAL/LIVE' : 'DEMO'} (
                          {acc.accountNumber})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-1.5 rounded-lg bg-[#1E222D] p-1">
                  <button
                    type="button"
                    onClick={() => setSide('BUY')}
                    className={`rounded-md py-2 text-xs font-bold transition-colors ${
                      side === 'BUY'
                        ? 'bg-[#089981] text-white'
                        : 'text-gray-400 hover:text-white'
                    }`}
                  >
                    BUY / LONG
                  </button>
                  <button
                    type="button"
                    onClick={() => setSide('SELL')}
                    className={`rounded-md py-2 text-xs font-bold transition-colors ${
                      side === 'SELL'
                        ? 'bg-[#F23645] text-white'
                        : 'text-gray-400 hover:text-white'
                    }`}
                  >
                    SELL / SHORT
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-1 rounded-lg bg-[#1E222D] p-1">
                  {(['MARKET', 'LIMIT', 'STOP'] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setOrderType(t)}
                      className={`rounded-md py-1.5 text-[11px] font-semibold transition-colors ${
                        orderType === t
                          ? 'bg-[#2962FF] text-white'
                          : 'text-gray-400 hover:text-white'
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>

                {orderType !== 'MARKET' && (
                  <div>
                    <label className="mb-1 block text-[11px] text-gray-400">
                      Trigger / Limit Price
                    </label>
                    <input
                      type="number"
                      step="any"
                      value={limitPrice}
                      onChange={(e) => setLimitPrice(e.target.value)}
                      className="w-full rounded-lg border border-[#2A2E39] bg-[#1E222D] px-3 py-1.5 font-mono-tabular text-xs text-white outline-none focus:border-[#2962FF]"
                    />
                  </div>
                )}

                <div>
                  <label className="mb-1 block text-[11px] text-gray-400">
                    Quantity ({instrument.category === 'Forex' ? 'Units' : 'Size'})
                  </label>
                  <input
                    type="number"
                    step="any"
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    className="w-full rounded-lg border border-[#2A2E39] bg-[#1E222D] px-3 py-1.5 font-mono-tabular text-xs text-white outline-none focus:border-[#2962FF]"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="mb-1 block text-[11px] text-gray-400">Stop-Loss</label>
                    <input
                      type="number"
                      step="any"
                      value={stopLoss}
                      onChange={(e) => setStopLoss(e.target.value)}
                      className="w-full rounded-lg border border-[#2A2E39] bg-[#1E222D] px-2.5 py-1.5 font-mono-tabular text-xs text-rose-300 outline-none focus:border-[#2962FF]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] text-gray-400">Take-Profit</label>
                    <input
                      type="number"
                      step="any"
                      value={takeProfit}
                      onChange={(e) => setTakeProfit(e.target.value)}
                      className="w-full rounded-lg border border-[#2A2E39] bg-[#1E222D] px-2.5 py-1.5 font-mono-tabular text-xs text-emerald-300 outline-none focus:border-[#2962FF]"
                    />
                  </div>
                </div>

                {ticketFeedback && (
                  <div
                    className={`rounded-lg border p-2 text-xs ${
                      ticketFeedback.ok
                        ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                        : 'border-rose-500/30 bg-rose-500/10 text-rose-300'
                    }`}
                  >
                    {ticketFeedback.msg}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={safety.emergencyStopped || submittingOrder}
                  className={`w-full rounded-lg py-2.5 text-xs font-bold text-white transition-colors disabled:opacity-40 cursor-pointer ${
                    side === 'BUY'
                      ? 'bg-[#089981] hover:bg-[#07826D]'
                      : 'bg-[#F23645] hover:bg-[#D92D3B]'
                  }`}
                >
                  {submittingOrder
                    ? 'Submitting...'
                    : selectedBrokerAccount
                    ? `Execute ${side} ${instrument.symbol} (${
                        selectedBrokerAccount.accountMode === 'live' ? 'Real / Live' : 'Demo'
                      })`
                    : `Simulate ${side} ${instrument.symbol} (Paper)`}
                </button>

                <div className="flex items-start gap-2 text-[11px] text-gray-500">
                  <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
                  <span>
                    {selectedBrokerAccount
                      ? `Routing via ${selectedBrokerAccount.exchangeName} (${selectedBrokerAccount.serverName} · ${
                          selectedBrokerAccount.accountMode === 'live' ? 'Real/Live Account' : 'Demo Account'
                        }).`
                      : 'Paper Sandbox active. Connect MT5, MT4 or a Forex Broker in Wallet to trade Demo or Real accounts.'}
                  </span>
                </div>
              </form>

              {/* Market Depth Placeholder */}
              <div className="rounded-xl border border-[#2A2E39] bg-[#131722] p-3.5">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-semibold text-white">Order Book Depth</span>
                  <span className="text-[10px] text-gray-500">Spread {instrument.spread}</span>
                </div>
                <div className="space-y-1 font-mono-tabular text-[11px]">
                  {depthAsks.map((a, i) => (
                    <div key={`ask-${i}`} className="relative flex justify-between px-1.5 py-0.5">
                      <div
                        className="absolute inset-y-0 right-0 bg-[#F23645]/15"
                        style={{ width: `${a.pct}%` }}
                      />
                      <span className="relative text-[#F23645]">{a.price}</span>
                      <span className="relative text-gray-300">{a.size}</span>
                    </div>
                  ))}
                  <div className="my-1 border-y border-[#2A2E39] py-1 text-center font-bold text-white">
                    {instrument.price.toFixed(instrument.decimals)}
                  </div>
                  {depthBids.map((b, i) => (
                    <div key={`bid-${i}`} className="relative flex justify-between px-1.5 py-0.5">
                      <div
                        className="absolute inset-y-0 right-0 bg-[#089981]/15"
                        style={{ width: `${b.pct}%` }}
                      />
                      <span className="relative text-[#089981]">{b.price}</span>
                      <span className="relative text-gray-300">{b.size}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* TradingView-Style Symbol Search Modal */}
          {symbolModalOpen && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs">
              <div className="w-full max-w-2xl overflow-hidden rounded-xl border border-[#2A2E39] bg-[#1E222D] shadow-2xl">
                <div className="flex items-center justify-between border-b border-[#2A2E39] px-4 py-3">
                  <h2 className="font-display text-sm font-bold uppercase tracking-wide text-white">
                    Symbol Search · All Tradable Assets ({markets.length})
                  </h2>
                  <button
                    type="button"
                    onClick={() => setSymbolModalOpen(false)}
                    className="rounded p-1 text-gray-400 hover:bg-white/5 hover:text-white"
                    aria-label="Close symbol search"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="space-y-3 border-b border-[#2A2E39] p-4">
                  <div className="relative">
                    <Search className="absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-gray-400" />
                    <input
                      autoFocus
                      value={modalSearch}
                      onChange={(e) => setModalSearch(e.target.value)}
                      placeholder="Search Forex, Crypto, Stocks, Indices, Synthetics, Commodities..."
                      className="w-full rounded-lg border border-[#2A2E39] bg-[#131722] py-2 pr-3 pl-9 text-xs text-white placeholder-gray-500 outline-none focus:border-[#2962FF]"
                    />
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {ASSET_CATEGORIES.map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setModalCat(cat)}
                        className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                          modalCat === cat
                            ? 'bg-[#2962FF] text-white'
                            : 'bg-[#131722] text-gray-400 hover:text-white'
                        }`}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="max-h-[380px] divide-y divide-[#2A2E39] overflow-y-auto">
                  {filteredModalSymbols.map((m) => (
                    <button
                      key={m.symbol}
                      type="button"
                      onClick={() => {
                        setSelectedSymbol(m.symbol);
                        setSymbolModalOpen(false);
                      }}
                      className="flex w-full items-center justify-between px-4 py-2.5 text-left text-xs hover:bg-[#2A2E39]/50 transition-colors"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="font-bold text-white w-24 shrink-0">{m.symbol}</span>
                        <span className="text-gray-300 truncate">{m.name}</span>
                      </div>
                      <div className="flex items-center gap-4 shrink-0 font-mono-tabular">
                        <span className="text-[11px] text-gray-400 font-sans">{m.category}</span>
                        <span className="font-semibold text-white">
                          {m.price.toFixed(m.decimals)}
                        </span>
                        <span
                          className={`w-16 text-right font-semibold ${
                            m.changePercent >= 0 ? 'text-[#089981]' : 'text-[#F23645]'
                          }`}
                        >
                          {m.changePercent >= 0 ? '+' : ''}
                          {m.changePercent.toFixed(2)}%
                        </span>
                      </div>
                    </button>
                  ))}
                  {filteredModalSymbols.length === 0 && (
                    <div className="p-8 text-center text-xs text-gray-400">
                      No matching trading symbols found.
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};

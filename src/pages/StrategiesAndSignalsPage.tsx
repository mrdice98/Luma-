import React, { useState } from 'react';
import { ArrowUpRight, Cpu, Plus, X } from 'lucide-react';
import { useLuma } from '../context/LumaContext';
import type { MarketCategory } from '../types/luma';

export const StrategiesPage: React.FC = () => {
  const { strategies, createStrategy, setActivePage } = useLuma();
  const [modalOpen, setModalOpen] = useState(false);

  const [name, setName] = useState('');
  const [category, setCategory] = useState<MarketCategory>('Forex');
  const [timeframe, setTimeframe] = useState<'1m' | '5m' | '15m' | '1H' | '4H' | '1D'>('1H');
  const [description, setDescription] = useState('');
  const [indicatorsText, setIndicatorsText] = useState('EMA 20, EMA 50, RSI 14');
  const [entryRule, setEntryRule] = useState('Price closes above EMA 20 with RSI > 52');
  const [exitRule, setExitRule] = useState('Close at 2.2R target or below EMA 50');
  const [stopLossRule, setStopLossRule] = useState('1.5 × ATR(14)');
  const [takeProfitRule, setTakeProfitRule] = useState('2.5 × Risk');

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    createStrategy({
      name: name.trim(),
      category,
      timeframe,
      description: description.trim() || 'Custom rule-based trading strategy.',
      instruments: category === 'Forex' ? ['EUR/USD', 'GBP/USD'] : category === 'Crypto' ? ['BTC/USD', 'SOL/USD'] : ['NVDA', 'SPX500'],
      indicators: indicatorsText.split(',').map((s) => s.trim()).filter(Boolean),
      entryRules: [entryRule],
      exitRules: [exitRule],
      stopLossRule,
      takeProfitRule,
      status: 'active',
    });
    setName('');
    setDescription('');
    setModalOpen(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-[#FF0055]">FORGE STRATEGY LIBRARY</p>
          <h1 className="mt-1 font-display text-2xl font-bold uppercase tracking-wide text-[#0D0303]">Trading Strategies</h1>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setActivePage('backtesting')}
            className="rounded-lg border border-white/12 bg-[#12141A] px-3.5 py-2 text-xs font-medium text-gray-200 hover:border-white/25"
          >
            Open Backtesting Lab
          </button>
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="flex items-center gap-1.5 rounded-lg bg-[#FF5A1F] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#FF703D]"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>New Strategy</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {strategies.map((strat) => (
          <div
            key={strat.id}
            className="rounded-xl border border-white/8 bg-[#12141A] p-5 space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-bold text-white">{strat.name}</h2>
                <p className="text-xs text-gray-400">
                  {strat.category} · {strat.timeframe} · {strat.instruments.join(', ')}
                </p>
              </div>
              <span className="text-xs font-semibold text-emerald-400 uppercase">
                {strat.status}
              </span>
            </div>

            <p className="text-xs leading-relaxed text-gray-400">{strat.description}</p>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
              <div className="rounded-lg border border-white/6 bg-[#171A21] p-3">
                <div className="font-semibold text-white">Entry Conditions</div>
                <ul className="mt-1.5 space-y-1 text-gray-400">
                  {strat.entryRules.map((r, i) => (
                    <li key={i}>• {r}</li>
                  ))}
                </ul>
              </div>
              <div className="rounded-lg border border-white/6 bg-[#171A21] p-3">
                <div className="font-semibold text-white">Exit & Risk Rules</div>
                <ul className="mt-1.5 space-y-1 text-gray-400">
                  {strat.exitRules.map((r, i) => (
                    <li key={i}>• {r}</li>
                  ))}
                  <li>• SL: {strat.stopLossRule}</li>
                  <li>• TP: {strat.takeProfitRule}</li>
                </ul>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/8 pt-3 text-xs">
              <div className="text-gray-400">
                Indicators: <span className="text-gray-200">{strat.indicators.join(', ')}</span>
              </div>
              <div className="font-mono-tabular text-gray-300">
                {strat.sampleWinRate > 0
                  ? `Sample Win ${strat.sampleWinRate}% · PF ${strat.sampleProfitFactor}`
                  : 'Not yet backtested'}
              </div>
            </div>
          </div>
        ))}
      </div>

      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          onClick={() => setModalOpen(false)}
        >
          <div
            className="w-full max-w-lg rounded-xl border border-white/15 bg-[#12141A] p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/8 pb-3">
              <h3 className="font-display text-lg font-bold text-white">Create Strategy Blueprint</h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="text-gray-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="mt-4 space-y-3.5 text-xs">
              <div>
                <label className="mb-1 block text-gray-300">Strategy Name</label>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. London Opening Range Breakout"
                  className="w-full rounded-lg border border-white/10 bg-[#0D0F14] px-3 py-2 text-sm text-white outline-none focus:border-[#FF5A1F]"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-gray-300">Market</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as MarketCategory)}
                    className="w-full rounded-lg border border-white/10 bg-[#0D0F14] px-3 py-2 text-white outline-none"
                  >
                    <option value="Forex">Forex</option>
                    <option value="Crypto">Crypto</option>
                    <option value="Stocks">Stocks</option>
                    <option value="Indices">Indices</option>
                    <option value="Commodities">Commodities</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-gray-300">Timeframe</label>
                  <select
                    value={timeframe}
                    onChange={(e) => setTimeframe(e.target.value as typeof timeframe)}
                    className="w-full rounded-lg border border-white/10 bg-[#0D0F14] px-3 py-2 text-white outline-none"
                  >
                    {['1m', '5m', '15m', '1H', '4H', '1D'].map((tf) => (
                      <option key={tf} value={tf}>
                        {tf}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="mb-1 block text-gray-300">Indicators (comma-separated)</label>
                <input
                  value={indicatorsText}
                  onChange={(e) => setIndicatorsText(e.target.value)}
                  className="w-full rounded-lg border border-white/10 bg-[#0D0F14] px-3 py-2 text-white outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-gray-300">Entry Condition</label>
                <input
                  value={entryRule}
                  onChange={(e) => setEntryRule(e.target.value)}
                  className="w-full rounded-lg border border-white/10 bg-[#0D0F14] px-3 py-2 text-white outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-gray-300">Exit Condition</label>
                <input
                  value={exitRule}
                  onChange={(e) => setExitRule(e.target.value)}
                  className="w-full rounded-lg border border-white/10 bg-[#0D0F14] px-3 py-2 text-white outline-none"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-gray-300">Stop-Loss Rule</label>
                  <input
                    value={stopLossRule}
                    onChange={(e) => setStopLossRule(e.target.value)}
                    className="w-full rounded-lg border border-white/10 bg-[#0D0F14] px-3 py-2 text-white outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-gray-300">Take-Profit Rule</label>
                  <input
                    value={takeProfitRule}
                    onChange={(e) => setTakeProfitRule(e.target.value)}
                    className="w-full rounded-lg border border-white/10 bg-[#0D0F14] px-3 py-2 text-white outline-none"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-gray-300">Notes</label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full rounded-lg border border-white/10 bg-[#0D0F14] px-3 py-2 text-white outline-none"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-lg border border-white/10 px-4 py-2 text-gray-300 hover:bg-white/5"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-[#FF5A1F] px-4 py-2 font-semibold text-white hover:bg-[#FF703D]"
                >
                  Save Strategy
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export const SignalsPage: React.FC = () => {
  const { signals, setSelectedSymbol, setActivePage, sendUserPromptToLuma } = useLuma();
  const [filterCat, setFilterCat] = useState<'All' | MarketCategory>('All');

  const visible =
    filterCat === 'All' ? signals : signals.filter((s) => s.category === filterCat);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-[#FF0055]">PULSE SIGNALS STREAM</p>
          <h1 className="mt-1 font-display text-2xl font-bold uppercase tracking-wide text-[#0D0303]">Trading Signals</h1>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {(['All', 'Forex', 'Crypto', 'Stocks', 'Indices', 'Commodities'] as const).map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setFilterCat(cat)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                filterCat === cat
                  ? 'bg-[#FF5A1F] text-white'
                  : 'border border-white/8 bg-[#12141A] text-gray-400 hover:text-white'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {visible.length === 0 ? (
          <div className="md:col-span-2 rounded-xl border border-dashed border-black/15 bg-[#12141A] px-6 py-10 text-center text-xs text-gray-400">
            No live or webhook signals received yet. Connect TradingView webhooks or run AI Chart Analysis in the Trading Terminal.
          </div>
        ) : (
          visible.map((sig) => (
          <div
            key={sig.id}
            className="rounded-xl border border-white/8 bg-[#12141A] p-5 space-y-3"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <span
                  className={`rounded px-2 py-0.5 text-[11px] font-bold ${
                    sig.direction === 'BUY'
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : 'bg-rose-500/20 text-rose-300'
                  }`}
                >
                  {sig.direction}
                </span>
                <span className="font-display text-lg font-bold text-white">{sig.symbol}</span>
                <span className="text-xs text-gray-400">
                  {sig.timeframe} · {sig.sourceAgent}
                </span>
              </div>
              <span className="font-mono-tabular text-xs text-gray-400">
                Confidence {sig.confidence}%
              </span>
            </div>

            <div className="grid grid-cols-4 gap-2 rounded-lg border border-white/6 bg-[#171A21] p-3 font-mono-tabular text-xs">
              <div>
                <div className="text-[10px] text-gray-500">Entry</div>
                <div className="font-semibold text-white">{sig.entryPrice}</div>
              </div>
              <div>
                <div className="text-[10px] text-gray-500">Stop-Loss</div>
                <div className="font-semibold text-rose-400">{sig.stopLoss}</div>
              </div>
              <div>
                <div className="text-[10px] text-gray-500">Take-Profit</div>
                <div className="font-semibold text-emerald-400">{sig.takeProfit}</div>
              </div>
              <div>
                <div className="text-[10px] text-gray-500">R:R</div>
                <div className="font-semibold text-gray-200">{sig.riskReward}</div>
              </div>
            </div>

            <p className="text-xs leading-relaxed text-gray-400">{sig.rationale}</p>

            <div className="flex items-center justify-between pt-1">
              <span className="font-mono-tabular text-[11px] text-gray-500">
                {sig.timestamp} · Status: {sig.status}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setActivePage('agent-workspace');
                    sendUserPromptToLuma(
                      `Ask Scout, Forge, and Guardian to review the ${sig.direction} signal on ${sig.symbol} at ${sig.entryPrice} without executing a trade.`,
                      'squad-eurusd'
                    );
                  }}
                  className="flex items-center gap-1 rounded-lg border border-white/12 px-2.5 py-1.5 text-xs font-medium text-gray-200 hover:border-white/25"
                >
                  <Cpu className="h-3.5 w-3.5 text-[#FF5A1F]" />
                  <span>Ask LUMA</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedSymbol(sig.symbol);
                    setActivePage('terminal');
                  }}
                  className="flex items-center gap-1 rounded-lg bg-[#FF5A1F] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#FF703D]"
                >
                  <span>Terminal</span>
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>
          ))
        )}
      </div>
    </div>
  );
};

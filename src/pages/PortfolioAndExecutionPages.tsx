import React, { useState } from 'react';
import { CheckCircle2, Play, RotateCcw, ShieldCheck, X } from 'lucide-react';
import { EquityChart } from '../components/EquityChart';
import { RobotAvatar } from '../components/RobotAvatar';
import { useLuma } from '../context/LumaContext';

export const PortfolioPage: React.FC = () => {
  const { paperBalance, positions, bots, agents, orders, connectedAccounts } = useLuma();
  const [dateRange, setDateRange] = useState<'7D' | '30D' | '90D'>('30D');

  const paperUnrealized = positions.reduce((s, p) => s + p.unrealizedPnl, 0);
  const connectedEquity = connectedAccounts.reduce((s, a) => s + a.equity, 0);
  const connectedAvailable = connectedAccounts.reduce((s, a) => s + a.freeMargin, 0);
  const connectedUnrealized = connectedAccounts.reduce((s, a) => s + a.unrealizedPnl, 0);
  const connectedRealized = connectedAccounts.reduce((s, a) => s + (a.realizedProfit - a.realizedLoss), 0);
  const paperRealized = orders.reduce((s, o) => s + (o.realizedPnl ?? 0), 0);

  const totalValue = connectedEquity + paperBalance + paperUnrealized;
  const totalAvailable = connectedAvailable + paperBalance;
  const totalNetPnl = connectedUnrealized + connectedRealized + paperUnrealized + paperRealized;

  const evaluatedTrades = orders.filter((o) => typeof o.realizedPnl === 'number');
  const winningTrades = evaluatedTrades.filter((o) => (o.realizedPnl ?? 0) >= 0).length;
  const losingTrades = evaluatedTrades.filter((o) => (o.realizedPnl ?? 0) < 0).length;
  const totalTrades = evaluatedTrades.length + bots.reduce((s, b) => s + b.totalTrades, 0);
  const winRatePct = evaluatedTrades.length > 0 ? (winningTrades / evaluatedTrades.length) * 100 : 0;

  const equitySeries = connectedAccounts.map((a) => ({
    label: a.exchangeName,
    equity: a.equity,
  }));

  const categoryWeights = new Map<string, number>();
  positions.forEach((p) => {
    categoryWeights.set(p.category, (categoryWeights.get(p.category) ?? 0) + Math.abs(p.marginUsed || 1));
  });
  const totalWeight = Array.from(categoryWeights.values()).reduce((s, v) => s + v, 0);
  const palette: Record<string, string> = {
    Forex: '#FF5A1F',
    Crypto: '#8B5CF6',
    Commodities: '#F59E0B',
    Indices: '#10B981',
    Stocks: '#38BDF8',
  };
  const allocation = Array.from(categoryWeights.entries()).map(([label, weight]) => ({
    label,
    pct: totalWeight > 0 ? Math.round((weight / totalWeight) * 100) : 0,
    color: palette[label] ?? '#FF5A1F',
  }));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-[#FF0055]">
            PORTFOLIO ANALYTICS · CONNECTED & PAPER ACCOUNTS
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold uppercase tracking-wide text-[#0D0303]">
            Portfolio & Performance
          </h1>
        </div>
        <div className="flex items-center gap-1 rounded-lg border border-white/10 bg-[#12141A] p-1">
          {(['7D', '30D', '90D'] as const).map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setDateRange(r)}
              className={`rounded-md px-3 py-1 text-xs font-medium ${
                dateRange === r ? 'bg-[#FF5A1F] text-white' : 'text-gray-400 hover:text-white'
              }`}
            >
              {r}
            </button>
          ))}
        </div>
      </div>

      {/* KPI Grid */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-xl border border-white/8 bg-[#12141A] p-4">
          <div className="text-xs text-gray-400">Total Portfolio Value</div>
          <div className="mt-1 font-mono-tabular text-2xl font-bold text-white">
            ${totalValue.toLocaleString('en-US', { minimumFractionDigits: 2 })}
          </div>
          <div className="mt-1 font-mono-tabular text-xs text-gray-400">
            Available: ${totalAvailable.toLocaleString('en-US', { minimumFractionDigits: 2 })}
          </div>
        </div>
        <div className="rounded-xl border border-white/8 bg-[#12141A] p-4">
          <div className="text-xs text-gray-400">Net Portfolio P&L</div>
          <div
            className={`mt-1 font-mono-tabular text-2xl font-bold ${
              totalNetPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
            }`}
          >
            {totalNetPnl >= 0 ? '+' : '-'}${Math.abs(totalNetPnl).toFixed(2)}
          </div>
          <div className="mt-1 font-mono-tabular text-xs text-gray-400">
            {connectedAccounts.length} linked account(s) ({dateRange})
          </div>
        </div>
        <div className="rounded-xl border border-white/8 bg-[#12141A] p-4">
          <div className="text-xs text-gray-400">Win Rate & Trade Split</div>
          <div className="mt-1 font-mono-tabular text-2xl font-bold text-white">
            {winRatePct.toFixed(1)}%
          </div>
          <div className="mt-1 font-mono-tabular text-xs text-gray-400">
            {totalTrades} total · {winningTrades}W / {losingTrades}L
          </div>
        </div>
        <div className="rounded-xl border border-white/8 bg-[#12141A] p-4">
          <div className="text-xs text-gray-400">Open Positions</div>
          <div className="mt-1 font-mono-tabular text-2xl font-bold text-white">
            {positions.length + connectedAccounts.reduce((s, a) => s + a.positions.length, 0)}
          </div>
          <div className="mt-1 font-mono-tabular text-xs text-gray-400">
            Unrealized: {paperUnrealized + connectedUnrealized >= 0 ? '+' : '-'}$
            {Math.abs(paperUnrealized + connectedUnrealized).toFixed(2)}
          </div>
        </div>
      </div>

      {/* Equity Chart + Asset Allocation */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-8 rounded-xl border border-white/8 bg-[#12141A] p-5">
          <h2 className="mb-3 font-display text-base font-semibold text-white">
            Account Equity Breakdown ({dateRange})
          </h2>
          <EquityChart data={equitySeries} height={240} />
        </div>

        <div className="lg:col-span-4 rounded-xl border border-white/8 bg-[#12141A] p-5 space-y-4">
          <h2 className="font-display text-base font-semibold text-white">Asset Allocation</h2>
          {allocation.length === 0 ? (
            <p className="text-xs text-gray-500">
              No active margin exposure across asset classes yet.
            </p>
          ) : (
            <div className="space-y-3">
              {allocation.map((item) => (
                <div key={item.label} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="text-gray-300">{item.label}</span>
                    <span className="font-mono-tabular font-semibold text-white">{item.pct}%</span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-white/8 overflow-hidden">
                    <div
                      className="h-full rounded-full"
                      style={{ width: `${item.pct}%`, backgroundColor: item.color }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Bot Performance & Agent Contribution */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-white/8 bg-[#12141A] p-5">
          <h2 className="mb-3 font-display text-base font-semibold text-white">
            Bot Performance
          </h2>
          {bots.length === 0 ? (
            <p className="text-xs text-gray-500">No trading bots created yet.</p>
          ) : (
            <div className="space-y-2.5">
              {bots.map((b) => (
                <div
                  key={b.id}
                  className="flex items-center justify-between rounded-lg border border-white/6 bg-[#171A21] px-3 py-2.5 text-xs"
                >
                  <div className="flex items-center gap-2.5">
                    <RobotAvatar color={b.avatarColor} chassisStyle={b.chassisStyle} size="xs" />
                    <div>
                      <div className="font-semibold text-white">{b.name}</div>
                      <div className="text-[11px] text-gray-500">
                        {b.totalTrades} trades · Win {b.winRate}%
                      </div>
                    </div>
                  </div>
                  <span className="font-mono-tabular font-semibold text-emerald-400">
                    +${b.demoPnl.toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-white/8 bg-[#12141A] p-5">
          <h2 className="mb-3 font-display text-base font-semibold text-white">
            Agent Contribution
          </h2>
          <div className="space-y-2.5">
            {agents.map((a) => (
              <div
                key={a.id}
                className="flex items-center justify-between rounded-lg border border-white/6 bg-[#171A21] px-3 py-2.5 text-xs"
              >
                <div className="flex items-center gap-2.5">
                  <RobotAvatar color={a.color} chassisStyle={a.chassisStyle} size="xs" />
                  <div>
                    <div className="font-semibold text-white">{a.name}</div>
                    <div className="text-[11px] text-gray-500">{a.role}</div>
                  </div>
                </div>
                <div className="text-right font-mono-tabular">
                  <div className="text-white">{a.tasksCompleted} tasks</div>
                  <div className="text-[11px] text-gray-500">
                    Accuracy {a.winContribution ?? 0}%
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Trade History */}
      <div className="rounded-xl border border-white/8 bg-[#12141A] p-5">
        <h2 className="mb-3 font-display text-base font-semibold text-white">
          Trade & Order Ledger
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-white/8 text-gray-400">
                <th className="py-2 pr-3 font-medium">Time</th>
                <th className="py-2 pr-3 font-medium">Symbol</th>
                <th className="py-2 pr-3 font-medium">Side / Type</th>
                <th className="py-2 pr-3 font-medium text-right">Price</th>
                <th className="py-2 pr-3 font-medium">Source</th>
                <th className="py-2 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/6">
              {orders.map((o) => (
                <tr key={o.id}>
                  <td className="py-2.5 pr-3 font-mono-tabular text-gray-400">{o.timestamp}</td>
                  <td className="py-2.5 pr-3 font-semibold text-white">{o.symbol}</td>
                  <td className="py-2.5 pr-3 text-gray-300">
                    {o.side} · {o.type}
                  </td>
                  <td className="py-2.5 pr-3 text-right font-mono-tabular text-white">{o.price}</td>
                  <td className="py-2.5 pr-3 text-gray-400">{o.proposedBy}</td>
                  <td className="py-2.5 capitalize text-gray-300">{o.status.replace('_', ' ')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export const OpenPositionsPage: React.FC = () => {
  const { positions, closePaperPosition, updatePositionSlTp } = useLuma();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [slInput, setSlInput] = useState('');
  const [tpInput, setTpInput] = useState('');

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold text-[#FF0055]">PAPER SANDBOX POSITIONS</p>
        <h1 className="mt-1 font-display text-2xl font-bold uppercase tracking-wide text-[#0D0303]">Open Positions</h1>
      </div>

      <div className="overflow-x-auto rounded-xl border border-white/8 bg-[#12141A]">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-white/8 text-gray-400">
              <th className="px-4 py-3 font-medium">Symbol</th>
              <th className="px-4 py-3 font-medium">Side</th>
              <th className="px-4 py-3 font-medium text-right">Size</th>
              <th className="px-4 py-3 font-medium text-right">Entry</th>
              <th className="px-4 py-3 font-medium text-right">Current</th>
              <th className="px-4 py-3 font-medium text-right">Stop-Loss</th>
              <th className="px-4 py-3 font-medium text-right">Take-Profit</th>
              <th className="px-4 py-3 font-medium text-right">Unrealized P&L</th>
              <th className="px-4 py-3 font-medium text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/6 font-mono-tabular">
            {positions.length === 0 ? (
              <tr>
                <td colSpan={9} className="px-4 py-10 text-center font-sans text-gray-500">
                  No open positions yet. Connect a broker or place a paper order in the Trading Terminal.
                </td>
              </tr>
            ) : (
              positions.map((pos) => (
                <tr key={pos.id} className="hover:bg-white/[0.02]">
                  <td className="px-4 py-3 font-sans">
                    <div className="font-semibold text-white">{pos.symbol}</div>
                    <div className="text-[11px] text-gray-500">{pos.botName ?? 'Terminal'}</div>
                  </td>
                  <td
                    className={`px-4 py-3 font-semibold ${
                      pos.side === 'BUY' ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {pos.side}
                  </td>
                  <td className="px-4 py-3 text-right text-gray-200">{pos.size.toLocaleString()}</td>
                  <td className="px-4 py-3 text-right text-gray-300">{pos.entryPrice}</td>
                  <td className="px-4 py-3 text-right text-white">{pos.currentPrice}</td>
                  <td className="px-4 py-3 text-right text-rose-300">
                    {editingId === pos.id ? (
                      <input
                        type="number"
                        step="any"
                        value={slInput}
                        onChange={(e) => setSlInput(e.target.value)}
                        className="w-24 rounded border border-white/20 bg-[#0D0F14] px-2 py-1 text-right text-white"
                      />
                    ) : (
                      pos.stopLoss
                    )}
                  </td>
                  <td className="px-4 py-3 text-right text-emerald-300">
                    {editingId === pos.id ? (
                      <input
                        type="number"
                        step="any"
                        value={tpInput}
                        onChange={(e) => setTpInput(e.target.value)}
                        className="w-24 rounded border border-white/20 bg-[#0D0F14] px-2 py-1 text-right text-white"
                      />
                    ) : (
                      pos.takeProfit
                    )}
                  </td>
                  <td
                    className={`px-4 py-3 text-right font-semibold ${
                      pos.unrealizedPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {pos.unrealizedPnl >= 0 ? '+' : ''}${pos.unrealizedPnl.toFixed(2)}
                  </td>
                  <td className="px-4 py-3 text-right font-sans">
                    <div className="flex justify-end gap-2">
                      {editingId === pos.id ? (
                        <button
                          type="button"
                          onClick={() => {
                            updatePositionSlTp(pos.id, Number(slInput), Number(tpInput));
                            setEditingId(null);
                          }}
                          className="rounded bg-[#FF5A1F] px-2.5 py-1 text-[11px] font-semibold text-white"
                        >
                          Save
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(pos.id);
                            setSlInput(String(pos.stopLoss));
                            setTpInput(String(pos.takeProfit));
                          }}
                          className="rounded border border-white/10 px-2.5 py-1 text-[11px] text-gray-300 hover:text-white"
                        >
                          Edit SL/TP
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => closePaperPosition(pos.id)}
                        className="rounded border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-[11px] text-rose-300 hover:bg-rose-500/20"
                      >
                        Close
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export const OrdersPage: React.FC = () => {
  const { orders, approveOrder, cancelOrder, safety } = useLuma();

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold text-[#FF0055]">ORDER APPROVAL QUEUE & LEDGER</p>
        <h1 className="mt-1 font-display text-2xl font-bold uppercase tracking-wide text-[#0D0303]">Orders</h1>
      </div>

      <div className="overflow-x-auto rounded-xl border border-white/8 bg-[#12141A]">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-white/8 text-gray-400">
              <th className="px-4 py-3 font-medium">Order ID</th>
              <th className="px-4 py-3 font-medium">Symbol</th>
              <th className="px-4 py-3 font-medium">Side / Type</th>
              <th className="px-4 py-3 font-medium text-right">Qty</th>
              <th className="px-4 py-3 font-medium text-right">Price</th>
              <th className="px-4 py-3 font-medium">Proposed By</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="px-4 py-3 font-medium text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/6">
            {orders.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-10 text-center text-gray-500">
                  No staged or executed orders yet. Use the Trading Terminal or LUMA Agent to stage a trade proposal.
                </td>
              </tr>
            ) : (
              orders.map((ord) => (
              <tr key={ord.id} className="hover:bg-white/[0.02]">
                <td className="px-4 py-3 font-mono-tabular text-gray-400">{ord.id}</td>
                <td className="px-4 py-3 font-semibold text-white">{ord.symbol}</td>
                <td className="px-4 py-3">
                  <span
                    className={
                      ord.side === 'BUY' ? 'font-semibold text-emerald-400' : 'font-semibold text-rose-400'
                    }
                  >
                    {ord.side}
                  </span>{' '}
                  <span className="text-gray-400">· {ord.type}</span>
                </td>
                <td className="px-4 py-3 text-right font-mono-tabular text-gray-200">
                  {ord.quantity.toLocaleString()}
                </td>
                <td className="px-4 py-3 text-right font-mono-tabular text-white">{ord.price}</td>
                <td className="px-4 py-3 text-gray-400">{ord.proposedBy}</td>
                <td className="px-4 py-3 capitalize text-gray-200">
                  {ord.status.replace('_', ' ')}
                </td>
                <td className="px-4 py-3 text-right">
                  <div className="flex justify-end gap-2">
                    {ord.status === 'awaiting_approval' && (
                      <button
                        type="button"
                        onClick={() => approveOrder(ord.id)}
                        disabled={safety.emergencyStopped}
                        className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-500 disabled:opacity-40"
                      >
                        <CheckCircle2 className="h-3 w-3" />
                        <span>Approve Paper</span>
                      </button>
                    )}
                    {(ord.status === 'pending' || ord.status === 'awaiting_approval') && (
                      <button
                        type="button"
                        onClick={() => cancelOrder(ord.id)}
                        className="inline-flex items-center gap-1 rounded border border-white/10 px-2.5 py-1 text-[11px] text-gray-300 hover:text-rose-400"
                      >
                        <X className="h-3 w-3" />
                        <span>Cancel</span>
                      </button>
                    )}
                  </div>
                </td>
              </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export const BacktestingPage: React.FC = () => {
  const { strategies, markets, backtests, runSampleBacktest } = useLuma();
  const [strategyName, setStrategyName] = useState(strategies[0]?.name ?? 'EMA Pullback + Liquidity Sweep');
  const [symbol, setSymbol] = useState('EUR/USD');
  const [timeframe, setTimeframe] = useState('15m');
  const [dateRange, setDateRange] = useState('Last 90 Days');
  const [capital, setCapital] = useState(100000);
  const [activeId, setActiveId] = useState(backtests[0]?.id ?? '');

  const current = backtests.find((b) => b.id === activeId) ?? backtests[0];

  const handleRun = (e: React.FormEvent) => {
    e.preventDefault();
    const res = runSampleBacktest({
      strategyName,
      symbol,
      timeframe,
      dateRange,
      initialCapital: capital,
    });
    setActiveId(res.id);
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold text-[#FF0055]">
          STRATEGY LAB · SAMPLE PREVIEW RESULTS (CONNECT BACKEND FOR HISTORICAL ENGINE)
        </p>
        <h1 className="mt-1 font-display text-2xl font-bold uppercase tracking-wide text-[#0D0303]">Backtesting Lab</h1>
      </div>

      {/* Config Form */}
      <form
        onSubmit={handleRun}
        className="grid grid-cols-1 gap-3 rounded-xl border border-white/8 bg-[#12141A] p-4 sm:grid-cols-2 lg:grid-cols-6 items-end"
      >
        <div>
          <label className="mb-1 block text-[11px] text-gray-400">Strategy</label>
          <select
            value={strategyName}
            onChange={(e) => setStrategyName(e.target.value)}
            className="w-full rounded-lg border border-white/10 bg-[#0D0F14] px-2.5 py-2 text-xs text-white"
          >
            {strategies.map((s) => (
              <option key={s.id} value={s.name}>
                {s.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="mb-1 block text-[11px] text-gray-400">Instrument</label>
          <select
            value={symbol}
            onChange={(e) => setSymbol(e.target.value)}
            className="w-full rounded-lg border border-white/10 bg-[#0D0F14] px-2.5 py-2 text-xs text-white"
          >
            {markets.map((m) => (
              <option key={m.symbol} value={m.symbol}>
                {m.symbol}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="mb-1 block text-[11px] text-gray-400">Timeframe</label>
          <select
            value={timeframe}
            onChange={(e) => setTimeframe(e.target.value)}
            className="w-full rounded-lg border border-white/10 bg-[#0D0F14] px-2.5 py-2 text-xs text-white"
          >
            {['5m', '15m', '1H', '4H', '1D'].map((tf) => (
              <option key={tf} value={tf}>
                {tf}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="mb-1 block text-[11px] text-gray-400">Window</label>
          <select
            value={dateRange}
            onChange={(e) => setDateRange(e.target.value)}
            className="w-full rounded-lg border border-white/10 bg-[#0D0F14] px-2.5 py-2 text-xs text-white"
          >
            <option>Last 30 Days</option>
            <option>Last 90 Days</option>
            <option>Last 180 Days</option>
          </select>
        </div>
        <div>
          <label className="mb-1 block text-[11px] text-gray-400">Initial Capital ($)</label>
          <input
            type="number"
            value={capital}
            onChange={(e) => setCapital(Number(e.target.value) || 10000)}
            className="w-full rounded-lg border border-white/10 bg-[#0D0F14] px-2.5 py-2 font-mono-tabular text-xs text-white"
          />
        </div>
        <button
          type="submit"
          className="flex items-center justify-center gap-1.5 rounded-lg bg-[#FF5A1F] px-4 py-2 text-xs font-semibold text-white hover:bg-[#FF703D]"
        >
          <Play className="h-3.5 w-3.5" />
          <span>Run Sample Test</span>
        </button>
      </form>

      {current && (
        <>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
            <div className="rounded-xl border border-white/8 bg-[#12141A] p-4">
              <div className="text-[11px] text-gray-400">Sample Final Equity</div>
              <div className="mt-1 font-mono-tabular text-lg font-bold text-white">
                ${current.finalEquity.toLocaleString()}
              </div>
            </div>
            <div className="rounded-xl border border-white/8 bg-[#12141A] p-4">
              <div className="text-[11px] text-gray-400">Profit Factor</div>
              <div className="mt-1 font-mono-tabular text-lg font-bold text-emerald-400">
                {current.profitFactor}
              </div>
            </div>
            <div className="rounded-xl border border-white/8 bg-[#12141A] p-4">
              <div className="text-[11px] text-gray-400">Win Rate</div>
              <div className="mt-1 font-mono-tabular text-lg font-bold text-white">
                {current.winRate}%
              </div>
            </div>
            <div className="rounded-xl border border-white/8 bg-[#12141A] p-4">
              <div className="text-[11px] text-gray-400">Max Drawdown</div>
              <div className="mt-1 font-mono-tabular text-lg font-bold text-rose-400">
                {current.maxDrawdownPct}%
              </div>
            </div>
            <div className="rounded-xl border border-white/8 bg-[#12141A] p-4">
              <div className="text-[11px] text-gray-400">Total Trades</div>
              <div className="mt-1 font-mono-tabular text-lg font-bold text-white">
                {current.totalTrades}
              </div>
            </div>
            <div className="rounded-xl border border-white/8 bg-[#12141A] p-4">
              <div className="text-[11px] text-gray-400">Avg Trade / R:R</div>
              <div className="mt-1 font-mono-tabular text-lg font-bold text-white">
                +{current.avgTradeReturnPct}% · {current.riskReward}
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-white/8 bg-[#12141A] p-5">
            <div className="mb-3 flex items-center justify-between">
              <div>
                <h2 className="font-display text-base font-semibold text-white">
                  {current.strategyName} · {current.symbol} ({current.timeframe})
                </h2>
                <p className="text-xs text-gray-400">
                  Sample demo curve — connect Antigravity VectorBT / Python engine for historical tick replay
                </p>
              </div>
            </div>
            <EquityChart data={current.equityCurve} accentColor="#10B981" height={230} />
          </div>
        </>
      )}

      {/* Strategy Comparison Table */}
      <div className="rounded-xl border border-white/8 bg-[#12141A] p-5">
        <h2 className="mb-3 font-display text-base font-semibold text-white">
          Strategy Comparison (Sample Results)
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-white/8 text-gray-400">
                <th className="py-2 pr-3 font-medium">Strategy</th>
                <th className="py-2 pr-3 font-medium">Symbol</th>
                <th className="py-2 pr-3 font-medium text-right">Return</th>
                <th className="py-2 pr-3 font-medium text-right">Profit Factor</th>
                <th className="py-2 pr-3 font-medium text-right">Win Rate</th>
                <th className="py-2 pr-3 font-medium text-right">Max DD</th>
                <th className="py-2 font-medium text-right">Inspect</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/6 font-mono-tabular">
              {backtests.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center font-sans text-gray-500">
                    No backtests run yet. Select a strategy and instrument above to run a test.
                  </td>
                </tr>
              ) : (
                backtests.map((bt) => (
                  <tr key={bt.id}>
                    <td className="py-2.5 pr-3 font-sans font-semibold text-white">
                      {bt.strategyName}
                    </td>
                    <td className="py-2.5 pr-3 text-gray-300">
                      {bt.symbol} · {bt.timeframe}
                    </td>
                    <td className="py-2.5 pr-3 text-right text-emerald-400">+{bt.netReturnPct}%</td>
                    <td className="py-2.5 pr-3 text-right text-white">{bt.profitFactor}</td>
                    <td className="py-2.5 pr-3 text-right text-white">{bt.winRate}%</td>
                    <td className="py-2.5 pr-3 text-right text-rose-400">{bt.maxDrawdownPct}%</td>
                    <td className="py-2.5 text-right font-sans">
                      <button
                        type="button"
                        onClick={() => setActiveId(bt.id)}
                        className="text-xs font-medium text-[#FF5A1F] hover:underline"
                      >
                        View Curve
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export const PaperTradingPage: React.FC = () => {
  const { paperBalance, resetPaperAccount, positions, setActivePage } = useLuma();
  const [customBalance, setCustomBalance] = useState('100000');

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold text-emerald-700">RISK-FREE SIMULATION SANDBOX</p>
        <h1 className="mt-1 font-display text-2xl font-bold uppercase tracking-wide text-[#0D0303]">Paper Trading</h1>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-7 rounded-xl border border-white/8 bg-[#12141A] p-6 space-y-4">
          <div className="flex items-center gap-3">
            <ShieldCheck className="h-6 w-6 text-emerald-400" />
            <div>
              <h2 className="font-display text-lg font-bold text-white">
                Virtual Paper Balance: ${paperBalance.toLocaleString()}
              </h2>
              <p className="text-xs text-gray-400">
                All terminal tickets, bot runs, and LUMA approvals execute strictly in Paper Mode.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-end gap-3 border-t border-white/8 pt-4">
            <div>
              <label className="mb-1 block text-xs text-gray-400">Reset Virtual Capital ($)</label>
              <input
                type="number"
                value={customBalance}
                onChange={(e) => setCustomBalance(e.target.value)}
                className="w-44 rounded-lg border border-white/10 bg-[#0D0F14] px-3 py-2 font-mono-tabular text-xs text-white outline-none focus:border-[#FF5A1F]"
              />
            </div>
            <button
              type="button"
              onClick={() => resetPaperAccount(Number(customBalance) || 100000)}
              className="flex items-center gap-1.5 rounded-lg border border-white/12 bg-[#171A21] px-4 py-2 text-xs font-semibold text-white hover:border-white/25"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reset Sandbox</span>
            </button>
            <button
              type="button"
              onClick={() => setActivePage('terminal')}
              className="rounded-lg bg-[#FF5A1F] px-4 py-2 text-xs font-semibold text-white hover:bg-[#FF703D]"
            >
              Open Trading Terminal
            </button>
          </div>
        </div>

        <div className="lg:col-span-5 rounded-xl border border-white/8 bg-[#12141A] p-6 space-y-3">
          <h2 className="font-display text-base font-semibold text-white">Sandbox Summary</h2>
          <div className="space-y-2 text-xs">
            <div className="flex justify-between">
              <span className="text-gray-400">Open Paper Positions</span>
              <span className="font-mono-tabular text-white">{positions.length}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-400">Real Capital At Risk</span>
              <span className="font-mono-tabular text-emerald-400">$0.00 (Locked)</span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-400">Withdrawal Permissions</span>
              <span className="text-emerald-400">Disabled by Policy</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

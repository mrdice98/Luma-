import React from 'react';
import {
  ArrowRight,
  Bot,
  CheckCircle2,
  Cpu,
  Pause,
  Play,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';
import { AgentChatSection } from '../components/AgentChatSection';
import { EquityChart } from '../components/EquityChart';
import { RobotAvatar } from '../components/RobotAvatar';
import { useLuma } from '../context/LumaContext';
import { AgentStage3D } from '../three/AgentStage3D';

export const OverviewPage: React.FC = () => {
  const {
    agents,
    selectedAgentId,
    setSelectedAgentId,
    isOrchestrating,
    bots,
    updateBot,
    positions,
    orders,
    markets,
    paperBalance,
    connectedAccounts,
    safety,
    setActivePage,
    setSelectedSymbol,
    setSelectedBotId,
    approveOrder,
  } = useLuma();

  const unrealized =
    positions.reduce((sum, p) => sum + p.unrealizedPnl, 0) +
    connectedAccounts.reduce((sum, a) => sum + a.unrealizedPnl, 0);
  const connectedEquity = connectedAccounts.reduce((sum, a) => sum + a.equity, 0);
  const totalEquity = connectedEquity + paperBalance + positions.reduce((sum, p) => sum + p.unrealizedPnl, 0);
  const equitySeries = connectedAccounts.map((a) => ({
    label: a.shortCode,
    equity: a.equity,
  }));
  const runningBots = bots.filter((b) => b.status === 'running').length;
  const pendingOrders = orders.filter((o) => o.status === 'awaiting_approval');

  return (
    <div className="space-y-5">
      {/* Cinematic Agent Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <RobotAvatar
            color="#FF5A1F"
            chassisStyle="orchestrator"
            expression={isOrchestrating ? 'working' : 'normal'}
            size="md"
          />
          <h1 className="font-display text-3xl font-bold uppercase tracking-wider text-[#0D0303] sm:text-4xl">
            Agent <span className="text-[#FF0055]">LUMA</span>
          </h1>
        </div>
      </div>

      {/* Grok-Bot Style Full-Screen Agent Chat & History Section with Same-Size Prompt Bar */}
      <AgentChatSection />

      {/* Compact KPI Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-white/8 bg-[#12141A] p-4">
          <div className="text-xs text-gray-400">
            {connectedAccounts.length > 0 ? 'Connected & Paper Equity' : 'Paper Portfolio Equity'}
          </div>
          <div className="mt-1.5 font-mono-tabular text-2xl font-bold text-white">
            ${totalEquity.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </div>
          <div className="mt-1 text-xs text-gray-400 font-mono-tabular">
            {unrealized >= 0 ? '+' : '-'}${Math.abs(unrealized).toFixed(2)} unrealized · {connectedAccounts.length} linked account(s)
          </div>
        </div>

        <div className="rounded-xl border border-white/8 bg-[#12141A] p-4">
          <div className="text-xs text-gray-400">Active Agents & Bots</div>
          <div className="mt-1.5 font-mono-tabular text-2xl font-bold text-white">
            {agents.filter((a) => a.status !== 'paused').length}/{agents.length} Agents · {runningBots} Bots
          </div>
          <div className="mt-1 text-xs text-gray-400">
            Executor locked · Manual approval enabled
          </div>
        </div>

        <div className="rounded-xl border border-white/8 bg-[#12141A] p-4">
          <div className="text-xs text-gray-400">Open Paper Positions</div>
          <div className="mt-1.5 font-mono-tabular text-2xl font-bold text-white">
            {positions.length} / {safety.maxOpenPositions}
          </div>
          <div className="mt-1 text-xs text-gray-400">
            Max risk/trade {safety.maxRiskPerTradePct}% · Daily cap {safety.maxDailyLossPct}%
          </div>
        </div>

        <div className="rounded-xl border border-white/8 bg-[#12141A] p-4">
          <div className="text-xs text-gray-400">Safety & Execution Guard</div>
          <div className="mt-1.5 flex items-center gap-2 font-display text-lg font-bold text-emerald-400">
            <ShieldCheck className="h-5 w-5" />
            <span>{safety.emergencyStopped ? 'EMERGENCY HALT' : 'Paper Mode Protected'}</span>
          </div>
          <div className="mt-1 text-xs text-gray-400">
            Brokers read-only · No withdrawal scopes
          </div>
        </div>
      </div>

      {/* Main Split: 3D Agent Command Stage + Equity Curve */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <div className="xl:col-span-7 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-lg font-bold uppercase tracking-wide text-[#0D0303]">
                3D Multi-Agent Squad
              </h2>
              <p className="text-xs text-[#475569]">
                Scout → Forge → Pulse → Guardian → Luma → Executor (Locked)
              </p>
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setActivePage('bot-builder')}
                className="flex items-center gap-1.5 rounded-lg border border-black/12 bg-[#121014] px-2.5 py-1.5 text-xs font-medium text-[#EFF8FF] hover:border-[#FF0055]/60"
              >
                <Bot className="h-3.5 w-3.5 text-[#BBEF1F]" />
                <span>Bot Builder</span>
              </button>
              <button
                type="button"
                onClick={() => setActivePage('agent-workspace')}
                className="flex items-center gap-1 text-xs font-semibold text-[#FF0055] hover:underline"
              >
                <Cpu className="h-3.5 w-3.5" />
                <span>3D Workspace</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
          <AgentStage3D
            agents={agents}
            selectedAgentId={selectedAgentId}
            onSelectAgent={setSelectedAgentId}
            compact
          />
        </div>

        <div className="xl:col-span-5 flex flex-col justify-between rounded-xl border border-white/8 bg-[#12141A] p-5">
          <div>
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-display text-base font-semibold text-white">
                  Account Equity Overview
                </h2>
                <p className="text-xs text-gray-400">Live connected account equity snapshot</p>
              </div>
              <button
                type="button"
                onClick={() => setActivePage('portfolio')}
                className="text-xs font-medium text-[#FF5A1F] hover:underline"
              >
                Analytics
              </button>
            </div>
            <div className="mt-4">
              <EquityChart data={equitySeries} height={210} />
            </div>
          </div>

          {/* Pending Approval Quick Card */}
          <div className="mt-4 border-t border-white/8 pt-4">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-white">
                Pending Approvals ({pendingOrders.length})
              </span>
              <button
                type="button"
                onClick={() => setActivePage('orders')}
                className="text-gray-400 hover:text-white"
              >
                View all orders
              </button>
            </div>
            {pendingOrders.length === 0 ? (
              <p className="mt-2 text-xs text-gray-500">
                No staged orders awaiting approval right now.
              </p>
            ) : (
              <div className="mt-2 space-y-2">
                {pendingOrders.slice(0, 2).map((ord) => (
                  <div
                    key={ord.id}
                    className="flex items-center justify-between rounded-lg border border-white/8 bg-[#171A21] px-3 py-2"
                  >
                    <div className="text-xs">
                      <span className="font-semibold text-white">
                        {ord.side} {ord.symbol}
                      </span>
                      <span className="ml-2 font-mono-tabular text-gray-400">@ {ord.price}</span>
                      <div className="text-[11px] text-gray-500">{ord.proposedBy} · Paper</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => approveOrder(ord.id)}
                      disabled={safety.emergencyStopped}
                      className="flex items-center gap-1 rounded-md bg-emerald-600/90 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-500 disabled:opacity-40"
                    >
                      <CheckCircle2 className="h-3 w-3" />
                      <span>Approve Paper</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Bottom Grid: Active Bots + Top Watchlist */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-7 rounded-xl border border-white/8 bg-[#12141A] p-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="font-display text-base font-semibold text-white">Trading Bots</h2>
              <p className="text-xs text-gray-400">Multi-market automated bots (Paper Mode)</p>
            </div>
            <button
              type="button"
              onClick={() => setActivePage('bots')}
              className="text-xs font-medium text-[#FF5A1F] hover:underline"
            >
              Manage all
            </button>
          </div>

          <div className="space-y-3">
            {bots.length === 0 ? (
              <div className="rounded-lg border border-dashed border-white/10 bg-[#171A21]/60 px-4 py-6 text-center text-xs text-gray-400">
                No automated bots created yet. Open Bot Builder to configure a strategy bot.
              </div>
            ) : (
              bots.map((bot) => (
              <div
                key={bot.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-white/8 bg-[#171A21] px-4 py-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <RobotAvatar
                    color={bot.avatarColor}
                    chassisStyle={bot.chassisStyle}
                    expression={bot.status === 'running' ? 'working' : 'idle'}
                    paused={bot.status !== 'running'}
                    size="sm"
                  />
                  <div className="min-w-0">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedBotId(bot.id);
                        setActivePage('bots');
                      }}
                      className="truncate text-sm font-semibold text-white hover:text-[#FF5A1F] text-left"
                    >
                      {bot.name}
                    </button>
                    <div className="truncate text-xs text-gray-400">
                      {bot.marketCategory} · {bot.instruments.join(', ')} · {bot.timeframe}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-4">
                  <div className="text-right font-mono-tabular">
                    <div className="text-xs font-semibold text-emerald-400">
                      +${bot.demoPnl.toLocaleString()}
                    </div>
                    <div className="text-[11px] text-gray-500">Win {bot.winRate}%</div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      updateBot(bot.id, {
                        status: bot.status === 'running' ? 'paused' : 'running',
                      })
                    }
                    disabled={safety.emergencyStopped}
                    className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors disabled:opacity-40 ${
                      bot.status === 'running'
                        ? 'bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                        : 'bg-white/8 text-gray-300 hover:bg-white/12'
                    }`}
                  >
                    {bot.status === 'running' ? (
                      <>
                        <Pause className="h-3 w-3" />
                        <span>Running</span>
                      </>
                    ) : (
                      <>
                        <Play className="h-3 w-3" />
                        <span>Paused</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            ))
            )}
          </div>
        </div>

        <div className="lg:col-span-5 rounded-xl border border-white/8 bg-[#12141A] p-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="font-display text-base font-semibold text-white">
                Market Watchlist
              </h2>
              <p className="text-xs text-gray-400">Live workspace quotes across asset classes</p>
            </div>
            <button
              type="button"
              onClick={() => setActivePage('markets')}
              className="text-xs font-medium text-[#FF5A1F] hover:underline"
            >
              All markets
            </button>
          </div>

          <div className="divide-y divide-white/6">
            {markets
              .filter((m) => m.favorite)
              .slice(0, 6)
              .map((m) => (
                <button
                  key={m.symbol}
                  type="button"
                  onClick={() => {
                    setSelectedSymbol(m.symbol);
                    setActivePage('terminal');
                  }}
                  className="flex w-full items-center justify-between py-2.5 text-left hover:bg-white/[0.02] px-1.5 rounded transition-colors"
                >
                  <div>
                    <div className="text-xs font-semibold text-white">{m.symbol}</div>
                    <div className="text-[11px] text-gray-500">
                      {m.category} · Spread {m.spread}
                    </div>
                  </div>
                  <div className="text-right font-mono-tabular">
                    <div className="text-xs font-semibold text-gray-100">
                      {m.price.toFixed(m.decimals)}
                    </div>
                    <div
                      className={`flex items-center justify-end gap-1 text-[11px] ${
                        m.changePercent >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      <TrendingUp className="h-3 w-3" />
                      <span>
                        {m.changePercent >= 0 ? '+' : ''}
                        {m.changePercent.toFixed(2)}%
                      </span>
                    </div>
                  </div>
                </button>
              ))}
          </div>
        </div>
      </div>
    </div>
  );
};

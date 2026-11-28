import React, { useState } from 'react';
import {
  ArrowLeft,
  Copy,
  Pause,
  Play,
  Plus,
  ShieldCheck,
  Square,
  Trash2,
} from 'lucide-react';
import { EquityChart } from '../components/EquityChart';
import { RobotAvatar } from '../components/RobotAvatar';
import { useLuma } from '../context/LumaContext';
import type { MarketCategory } from '../types/luma';

export const MyBotsPage: React.FC = () => {
  const {
    bots,
    selectedBotId,
    setSelectedBotId,
    updateBot,
    duplicateBot,
    deleteBot,
    agents,
    logs,
    safety,
    setActivePage,
  } = useLuma();

  const [categoryFilter, setCategoryFilter] = useState<'All' | MarketCategory>('All');

  const selectedBot = bots.find((b) => b.id === selectedBotId) ?? null;

  if (selectedBot) {
    const botAgents = agents.filter((a) => selectedBot.assignedAgentIds.includes(a.id));
    const sampleCurve = [
      { label: 'D1', equity: 10000 },
      { label: 'D5', equity: 10320 },
      { label: 'D10', equity: 10180 },
      { label: 'D15', equity: 10940 },
      { label: 'D20', equity: 11420 },
      { label: 'D25', equity: 10000 + Math.max(0, Math.round(selectedBot.demoPnl)) },
    ];

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSelectedBotId(null)}
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-[#12141A] text-gray-300 hover:text-white"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <RobotAvatar
              color={selectedBot.avatarColor}
              chassisStyle={selectedBot.chassisStyle}
              expression={selectedBot.status === 'running' ? 'working' : 'idle'}
              paused={selectedBot.status !== 'running'}
              size="md"
            />
            <div>
              <h1 className="font-display text-2xl font-bold uppercase tracking-wide text-[#0D0303]">{selectedBot.name}</h1>
              <p className="text-xs text-[#475569]">
                {selectedBot.marketCategory} · {selectedBot.instruments.join(', ')} ·{' '}
                {selectedBot.timeframe} · Paper Mode
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                updateBot(selectedBot.id, {
                  status: selectedBot.status === 'running' ? 'paused' : 'running',
                })
              }
              disabled={safety.emergencyStopped}
              className={`flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors disabled:opacity-40 ${
                selectedBot.status === 'running'
                  ? 'bg-amber-500/20 text-amber-300 hover:bg-amber-500/30'
                  : 'bg-emerald-600 text-white hover:bg-emerald-500'
              }`}
            >
              {selectedBot.status === 'running' ? (
                <>
                  <Pause className="h-3.5 w-3.5" />
                  <span>Pause Bot</span>
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5" />
                  <span>Start Paper Bot</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => duplicateBot(selectedBot.id)}
              className="flex items-center gap-1.5 rounded-lg border border-white/12 bg-[#12141A] px-3 py-2 text-xs font-medium text-gray-200 hover:border-white/25"
            >
              <Copy className="h-3.5 w-3.5" />
              <span>Duplicate</span>
            </button>
            <button
              type="button"
              onClick={() => deleteBot(selectedBot.id)}
              className="flex items-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs font-medium text-rose-300 hover:bg-rose-500/20"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Delete</span>
            </button>
          </div>
        </div>

        {/* Metrics */}
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <div className="rounded-xl border border-white/8 bg-[#12141A] p-4">
            <div className="text-xs text-gray-400">Demo P&L</div>
            <div className="mt-1 font-mono-tabular text-xl font-bold text-emerald-400">
              +${selectedBot.demoPnl.toLocaleString()}
            </div>
          </div>
          <div className="rounded-xl border border-white/8 bg-[#12141A] p-4">
            <div className="text-xs text-gray-400">Win Rate</div>
            <div className="mt-1 font-mono-tabular text-xl font-bold text-white">
              {selectedBot.winRate}%
            </div>
          </div>
          <div className="rounded-xl border border-white/8 bg-[#12141A] p-4">
            <div className="text-xs text-gray-400">Simulated Trades</div>
            <div className="mt-1 font-mono-tabular text-xl font-bold text-white">
              {selectedBot.totalTrades}
            </div>
          </div>
          <div className="rounded-xl border border-white/8 bg-[#12141A] p-4">
            <div className="text-xs text-gray-400">Risk / Trade</div>
            <div className="mt-1 font-mono-tabular text-xl font-bold text-white">
              {selectedBot.riskPerTradePct}%
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="lg:col-span-7 rounded-xl border border-white/8 bg-[#12141A] p-5">
            <h2 className="font-display text-base font-semibold text-white">
              Bot Performance Curve (DEMO)
            </h2>
            <div className="mt-4">
              <EquityChart data={sampleCurve} accentColor={selectedBot.avatarColor} height={220} />
            </div>
          </div>

          <div className="lg:col-span-5 rounded-xl border border-white/8 bg-[#12141A] p-5 space-y-4">
            <h2 className="font-display text-base font-semibold text-white">
              Configuration & Assigned Agents
            </h2>
            <div className="space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-gray-400">Strategy</span>
                <span className="font-medium text-white">{selectedBot.strategyName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-400">Indicators</span>
                <span className="text-gray-200">{selectedBot.indicators.join(', ')}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-400">AI Model</span>
                <span className="font-mono-tabular text-gray-200">{selectedBot.modelId}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-400">Broker Adapter</span>
                <span className="uppercase text-gray-200">{selectedBot.brokerId} (Paper)</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-400">Schedule</span>
                <span className="text-gray-200">{selectedBot.schedule}</span>
              </div>
            </div>

            <div className="border-t border-white/8 pt-3">
              <div className="mb-2 text-xs font-semibold text-gray-300">Assigned Agents</div>
              <div className="flex flex-wrap gap-2">
                {botAgents.map((a) => (
                  <div
                    key={a.id}
                    className="flex items-center gap-2 rounded-lg border border-white/10 bg-[#171A21] px-2.5 py-1.5 text-xs"
                  >
                    <RobotAvatar color={a.color} chassisStyle={a.chassisStyle} size="xs" />
                    <span className="font-medium text-white">{a.name}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Bot Logs */}
        <div className="rounded-xl border border-white/8 bg-[#12141A] p-5">
          <h2 className="mb-3 font-display text-base font-semibold text-white">Recent Bot Logs</h2>
          <div className="space-y-2 text-xs">
            {logs.slice(0, 4).map((l) => (
              <div
                key={l.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/6 bg-[#171A21] px-3 py-2"
              >
                <div>
                  <span className="font-semibold text-white">{l.message}</span>
                  <span className="ml-2 text-gray-400">{l.details}</span>
                </div>
                <span className="font-mono-tabular text-[11px] text-gray-500">{l.timestamp}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  const filteredBots =
    categoryFilter === 'All' ? bots : bots.filter((b) => b.marketCategory === categoryFilter);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-[#FF0055]">MULTI-BOT TRADING SYSTEM</p>
          <h1 className="mt-1 font-display text-2xl font-bold uppercase tracking-wide text-[#0D0303]">My Trading Bots</h1>
        </div>
        <button
          type="button"
          onClick={() => setActivePage('bot-builder')}
          className="flex items-center gap-1.5 rounded-lg bg-[#FF5A1F] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#FF703D]"
        >
          <Plus className="h-4 w-4" />
          <span>New Bot in Builder</span>
        </button>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {(['All', 'Forex', 'Crypto', 'Stocks', 'Indices', 'Commodities'] as const).map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setCategoryFilter(cat)}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
              categoryFilter === cat
                ? 'bg-[#FF5A1F] text-white'
                : 'border border-white/8 bg-[#12141A] text-gray-400 hover:text-white'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {filteredBots.map((bot) => (
          <div
            key={bot.id}
            className="flex flex-col justify-between rounded-xl border border-white/8 bg-[#12141A] p-5"
          >
            <div>
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <RobotAvatar
                    color={bot.avatarColor}
                    chassisStyle={bot.chassisStyle}
                    expression={bot.status === 'running' ? 'working' : 'idle'}
                    paused={bot.status !== 'running'}
                    size="md"
                  />
                  <div>
                    <button
                      type="button"
                      onClick={() => setSelectedBotId(bot.id)}
                      className="text-left font-display text-base font-bold text-white hover:text-[#FF5A1F]"
                    >
                      {bot.name}
                    </button>
                    <div className="text-xs text-gray-400">
                      {bot.marketCategory} · {bot.timeframe} · {bot.instruments.join(', ')}
                    </div>
                  </div>
                </div>
                <span className="flex items-center gap-1 text-[11px] font-medium text-emerald-400">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  <span>Paper</span>
                </span>
              </div>

              <p className="mt-3 text-xs leading-relaxed text-gray-400">{bot.description}</p>

              <div className="mt-4 grid grid-cols-3 gap-2 border-y border-white/8 py-3 font-mono-tabular text-xs">
                <div>
                  <div className="text-[10px] text-gray-500">Demo P&L</div>
                  <div className="font-semibold text-emerald-400">
                    +${bot.demoPnl.toLocaleString()}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-gray-500">Win Rate</div>
                  <div className="font-semibold text-white">{bot.winRate}%</div>
                </div>
                <div>
                  <div className="text-[10px] text-gray-500">Trades</div>
                  <div className="font-semibold text-white">{bot.totalTrades}</div>
                </div>
              </div>
            </div>

            <div className="mt-4 flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    updateBot(bot.id, {
                      status: bot.status === 'running' ? 'paused' : 'running',
                    })
                  }
                  disabled={safety.emergencyStopped}
                  className={`flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium disabled:opacity-40 ${
                    bot.status === 'running'
                      ? 'bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                      : 'bg-white/8 text-gray-200 hover:bg-white/15'
                  }`}
                >
                  {bot.status === 'running' ? (
                    <>
                      <Pause className="h-3.5 w-3.5" />
                      <span>Running</span>
                    </>
                  ) : (
                    <>
                      <Play className="h-3.5 w-3.5" />
                      <span>Start</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => updateBot(bot.id, { status: 'stopped' })}
                  className="rounded-lg border border-white/10 p-1.5 text-gray-400 hover:text-white"
                  title="Stop bot"
                >
                  <Square className="h-3.5 w-3.5" />
                </button>
              </div>

              <button
                type="button"
                onClick={() => setSelectedBotId(bot.id)}
                className="text-xs font-semibold text-[#FF5A1F] hover:underline"
              >
                Inspect Bot →
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

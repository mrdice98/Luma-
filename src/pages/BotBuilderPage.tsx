import React, { useState } from 'react';
import { Check, ShieldCheck, Sparkles } from 'lucide-react';
import { RobotAvatar } from '../components/RobotAvatar';
import { useLuma } from '../context/LumaContext';
import { BOT_TEMPLATES } from '../services/demoData';
import type { Agent, BotConfig, BotTemplate, MarketCategory } from '../types/luma';

const AVAILABLE_INDICATORS = [
  'EMA 9/21',
  'EMA 20/50',
  'EMA 200',
  'RSI 14',
  'MACD',
  'Bollinger Bands',
  'ATR 14',
  'VWAP',
  'SuperTrend',
  'Volume Delta',
];

const AVATAR_COLORS = ['#FF5A1F', '#38BDF8', '#10B981', '#8B5CF6', '#F59E0B', '#EC4899'];

export const BotBuilderPage: React.FC = () => {
  const {
    agents,
    providers,
    integrations,
    markets,
    strategies,
    createBot,
    setActivePage,
  } = useLuma();

  const [name, setName] = useState('New LUMA Momentum Bot');
  const [description, setDescription] = useState(
    'Multi-agent supervised trading bot running in paper simulation.'
  );
  const [avatarColor, setAvatarColor] = useState('#FF5A1F');
  const [chassisStyle, setChassisStyle] = useState<Agent['chassisStyle']>('orchestrator');
  const [marketCategory, setMarketCategory] = useState<MarketCategory>('Forex');
  const [instruments, setInstruments] = useState<string[]>(['EUR/USD', 'GBP/USD']);
  const [strategyName, setStrategyName] = useState(strategies[0]?.name ?? 'EMA Pullback + Liquidity Sweep');
  const [timeframe, setTimeframe] = useState<BotConfig['timeframe']>('15m');
  const [indicators, setIndicators] = useState<string[]>(['EMA 20/50', 'RSI 14', 'VWAP']);
  const [providerId, setProviderId] = useState('anthropic');
  const [modelId, setModelId] = useState('claude-sonnet-4-5');
  const [assignedAgentIds, setAssignedAgentIds] = useState<string[]>(['luma', 'scout', 'forge', 'guardian']);
  const [brokerId, setBrokerId] = useState('oanda');
  const [riskPerTradePct, setRiskPerTradePct] = useState(0.5);
  const [maxDailyLossPct, setMaxDailyLossPct] = useState(2.0);
  const [stopLossRequired, setStopLossRequired] = useState(true);
  const [notificationsEnabled, setNotificationsEnabled] = useState(true);
  const [schedule, setSchedule] = useState('07:00 – 16:30 UTC (London / NY)');

  const applyTemplate = (tpl: BotTemplate) => {
    setName(tpl.name);
    setDescription(tpl.description);
    setMarketCategory(tpl.marketCategory);
    setInstruments(tpl.instruments);
    setTimeframe(tpl.timeframe);
    setIndicators(tpl.indicators);
    setStrategyName(tpl.strategyName);
    setRiskPerTradePct(tpl.riskPerTradePct);
    setAvatarColor(tpl.avatarColor);
    setChassisStyle(tpl.chassisStyle);
    setAssignedAgentIds(tpl.recommendedAgents);
  };

  const toggleItem = (list: string[], value: string, setter: (v: string[]) => void) => {
    if (list.includes(value)) {
      if (list.length > 1) setter(list.filter((x) => x !== value));
    } else {
      setter([...list, value]);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    createBot({
      name: name.trim() || 'Untitled Bot',
      description: description.trim(),
      avatarColor,
      chassisStyle,
      status: 'running',
      marketCategory,
      instruments,
      strategyId: strategies.find((s) => s.name === strategyName)?.id ?? 'custom',
      strategyName,
      timeframe,
      indicators,
      providerId,
      modelId,
      assignedAgentIds,
      brokerId,
      tradingMode: 'paper',
      riskPerTradePct,
      maxDailyLossPct,
      stopLossRequired,
      notificationsEnabled,
      schedule,
    });
    setActivePage('bots');
  };

  const categoryInstruments = markets.filter((m) => m.category === marketCategory);
  const currentProvider = providers.find((p) => p.id === providerId) ?? providers[0];

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold text-[#FF0055]">BOT BUILDER · PAPER MODE SAFE DEFAULTS</p>
        <h1 className="mt-1 font-display text-2xl font-bold uppercase tracking-wide text-[#0D0303]">Create Trading Bot</h1>
      </div>

      {/* Bot Templates Strip */}
      <div>
        <div className="mb-2.5 flex items-center gap-2 text-xs font-semibold text-[#0D0303]">
          <Sparkles className="h-3.5 w-3.5 text-[#FF0055]" />
          <span>Quick-Start Templates</span>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
          {BOT_TEMPLATES.map((tpl) => (
            <button
              key={tpl.id}
              type="button"
              onClick={() => applyTemplate(tpl)}
              className="flex flex-col items-start rounded-xl border border-white/8 bg-[#12141A] p-3 text-left hover:border-[#FF5A1F]/50 transition-colors"
            >
              <RobotAvatar color={tpl.avatarColor} chassisStyle={tpl.chassisStyle} size="sm" />
              <div className="mt-2 text-xs font-semibold text-white">{tpl.name}</div>
              <div className="mt-0.5 text-[11px] text-gray-500">
                {tpl.marketCategory} · {tpl.timeframe}
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Main Builder Form */}
      <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-8 space-y-5">
          {/* Identity */}
          <div className="rounded-xl border border-white/8 bg-[#12141A] p-5 space-y-4">
            <h2 className="font-display text-base font-semibold text-white">1. Bot Identity & 3D Avatar</h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs text-gray-400">Bot Name</label>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full rounded-lg border border-white/10 bg-[#0D0F14] px-3 py-2 text-sm text-white outline-none focus:border-[#FF5A1F]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-gray-400">Chassis Style</label>
                <select
                  value={chassisStyle}
                  onChange={(e) => setChassisStyle(e.target.value as Agent['chassisStyle'])}
                  className="w-full rounded-lg border border-white/10 bg-[#0D0F14] px-3 py-2 text-sm text-white outline-none focus:border-[#FF5A1F]"
                >
                  <option value="orchestrator">LUMA Crown</option>
                  <option value="scout">Scout Dual Radar</option>
                  <option value="forge">Forge Hex Core</option>
                  <option value="pulse">Pulse Wave Array</option>
                  <option value="guardian">Guardian Shield</option>
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs text-gray-400">Description</label>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full rounded-lg border border-white/10 bg-[#0D0F14] px-3 py-2 text-sm text-white outline-none focus:border-[#FF5A1F]"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs text-gray-400">Robot Accent Color</label>
              <div className="flex items-center gap-2.5">
                {AVATAR_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setAvatarColor(c)}
                    className={`h-7 w-7 rounded-lg border-2 ${
                      avatarColor === c ? 'border-white scale-105' : 'border-transparent'
                    }`}
                    style={{ backgroundColor: c }}
                  />
                ))}
              </div>
            </div>
          </div>

          {/* Markets & Strategy */}
          <div className="rounded-xl border border-white/8 bg-[#12141A] p-5 space-y-4">
            <h2 className="font-display text-base font-semibold text-white">2. Market, Strategy & Indicators</h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs text-gray-400">Market Category</label>
                <select
                  value={marketCategory}
                  onChange={(e) => {
                    const cat = e.target.value as MarketCategory;
                    setMarketCategory(cat);
                    const first = markets.find((m) => m.category === cat);
                    if (first) setInstruments([first.symbol]);
                  }}
                  className="w-full rounded-lg border border-white/10 bg-[#0D0F14] px-3 py-2 text-xs text-white outline-none focus:border-[#FF5A1F]"
                >
                  <option value="Forex">Forex</option>
                  <option value="Crypto">Cryptocurrency</option>
                  <option value="Stocks">Stocks</option>
                  <option value="Indices">Indices</option>
                  <option value="Commodities">Commodities</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs text-gray-400">Timeframe</label>
                <select
                  value={timeframe}
                  onChange={(e) => setTimeframe(e.target.value as BotConfig['timeframe'])}
                  className="w-full rounded-lg border border-white/10 bg-[#0D0F14] px-3 py-2 text-xs text-white outline-none focus:border-[#FF5A1F]"
                >
                  {['1m', '5m', '15m', '1H', '4H', '1D'].map((tf) => (
                    <option key={tf} value={tf}>
                      {tf}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs text-gray-400">Strategy Playbook</label>
                <select
                  value={strategyName}
                  onChange={(e) => setStrategyName(e.target.value)}
                  className="w-full rounded-lg border border-white/10 bg-[#0D0F14] px-3 py-2 text-xs text-white outline-none focus:border-[#FF5A1F]"
                >
                  {strategies.map((s) => (
                    <option key={s.id} value={s.name}>
                      {s.name}
                    </option>
                  ))}
                  <option value="Session VWAP Scalp">Session VWAP Scalp</option>
                  <option value="Macro Structure Swing">Macro Structure Swing</option>
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs text-gray-400">Trading Instruments</label>
              <div className="flex flex-wrap gap-2">
                {categoryInstruments.map((inst) => {
                  const selected = instruments.includes(inst.symbol);
                  return (
                    <button
                      key={inst.symbol}
                      type="button"
                      onClick={() => toggleItem(instruments, inst.symbol, setInstruments)}
                      className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                        selected
                          ? 'border-[#FF5A1F] bg-[#FF5A1F]/15 text-white'
                          : 'border-white/10 bg-[#0D0F14] text-gray-400 hover:text-white'
                      }`}
                    >
                      {inst.symbol}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs text-gray-400">Technical Indicators</label>
              <div className="flex flex-wrap gap-2">
                {AVAILABLE_INDICATORS.map((ind) => {
                  const selected = indicators.includes(ind);
                  return (
                    <button
                      key={ind}
                      type="button"
                      onClick={() => toggleItem(indicators, ind, setIndicators)}
                      className={`rounded-lg border px-2.5 py-1 text-xs transition-colors ${
                        selected
                          ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200'
                          : 'border-white/10 bg-[#0D0F14] text-gray-400 hover:text-white'
                      }`}
                    >
                      {ind}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* AI Model, Agents, Broker & Risk */}
          <div className="rounded-xl border border-white/8 bg-[#12141A] p-5 space-y-4">
            <h2 className="font-display text-base font-semibold text-white">
              3. AI Intelligence, Broker & Risk Guardrails
            </h2>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs text-gray-400">AI Provider</label>
                <select
                  value={providerId}
                  onChange={(e) => {
                    const p = providers.find((x) => x.id === e.target.value);
                    setProviderId(e.target.value);
                    if (p) setModelId(p.defaultModel);
                  }}
                  className="w-full rounded-lg border border-white/10 bg-[#0D0F14] px-3 py-2 text-xs text-white outline-none focus:border-[#FF5A1F]"
                >
                  {providers.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs text-gray-400">AI Model</label>
                <select
                  value={modelId}
                  onChange={(e) => setModelId(e.target.value)}
                  className="w-full rounded-lg border border-white/10 bg-[#0D0F14] px-3 py-2 text-xs text-white outline-none focus:border-[#FF5A1F]"
                >
                  {currentProvider.models.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs text-gray-400">Broker / Exchange Adapter</label>
                <select
                  value={brokerId}
                  onChange={(e) => setBrokerId(e.target.value)}
                  className="w-full rounded-lg border border-white/10 bg-[#0D0F14] px-3 py-2 text-xs text-white outline-none focus:border-[#FF5A1F]"
                >
                  {integrations
                    .filter((i) => i.category !== 'Charting & Data')
                    .map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name} (Paper/Sandbox)
                      </option>
                    ))}
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs text-gray-400">Assigned Collaborating Agents</label>
              <div className="flex flex-wrap gap-2">
                {agents.map((a) => {
                  const active = assignedAgentIds.includes(a.id);
                  return (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => toggleItem(assignedAgentIds, a.id, setAssignedAgentIds)}
                      className={`flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs font-medium ${
                        active
                          ? 'border-[#FF5A1F] bg-[#FF5A1F]/15 text-white'
                          : 'border-white/10 bg-[#0D0F14] text-gray-400'
                      }`}
                    >
                      <RobotAvatar color={a.color} chassisStyle={a.chassisStyle} size="xs" />
                      <span>{a.name}</span>
                      {active && <Check className="h-3 w-3 text-[#FF5A1F]" />}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs text-gray-400">Max Risk per Trade (%)</label>
                <input
                  type="number"
                  step="0.1"
                  min="0.1"
                  max="2"
                  value={riskPerTradePct}
                  onChange={(e) => setRiskPerTradePct(Number(e.target.value))}
                  className="w-full rounded-lg border border-white/10 bg-[#0D0F14] px-3 py-2 font-mono-tabular text-xs text-white outline-none focus:border-[#FF5A1F]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-gray-400">Max Daily Loss (%)</label>
                <input
                  type="number"
                  step="0.25"
                  min="0.5"
                  max="5"
                  value={maxDailyLossPct}
                  onChange={(e) => setMaxDailyLossPct(Number(e.target.value))}
                  className="w-full rounded-lg border border-white/10 bg-[#0D0F14] px-3 py-2 font-mono-tabular text-xs text-white outline-none focus:border-[#FF5A1F]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-gray-400">Operating Schedule</label>
                <input
                  value={schedule}
                  onChange={(e) => setSchedule(e.target.value)}
                  className="w-full rounded-lg border border-white/10 bg-[#0D0F14] px-3 py-2 text-xs text-white outline-none focus:border-[#FF5A1F]"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-6 pt-1 text-xs text-gray-300">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={stopLossRequired}
                  onChange={(e) => setStopLossRequired(e.target.checked)}
                  className="accent-[#FF5A1F]"
                />
                <span>Enforce mandatory Stop-Loss</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={notificationsEnabled}
                  onChange={(e) => setNotificationsEnabled(e.target.checked)}
                  className="accent-[#FF5A1F]"
                />
                <span>Send approval & signal alerts</span>
              </label>
            </div>
          </div>
        </div>

        {/* Live Bot Preview Card */}
        <div className="lg:col-span-4">
          <div className="sticky top-20 rounded-xl border border-white/10 bg-[#12141A] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-gray-300">Bot Identity Preview</span>
              <span className="flex items-center gap-1 text-[11px] font-medium text-emerald-400">
                <ShieldCheck className="h-3.5 w-3.5" />
                <span>Paper Mode</span>
              </span>
            </div>

            <div className="flex flex-col items-center rounded-xl border border-white/8 bg-[#0D0F14] py-6">
              <RobotAvatar
                color={avatarColor}
                chassisStyle={chassisStyle}
                expression="happy"
                size="xl"
              />
              <h3 className="mt-3 font-display text-lg font-bold text-white">{name || 'Untitled Bot'}</h3>
              <p className="mt-0.5 text-xs text-gray-400">
                {marketCategory} · {timeframe} · {instruments.join(', ')}
              </p>
            </div>

            <div className="space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-gray-400">Strategy</span>
                <span className="font-medium text-white">{strategyName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-400">Model</span>
                <span className="font-mono-tabular text-gray-200">{modelId}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-400">Agents</span>
                <span className="text-gray-200">{assignedAgentIds.length} assigned</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-400">Risk Limit</span>
                <span className="font-mono-tabular text-gray-200">
                  {riskPerTradePct}% / trade · {maxDailyLossPct}% daily
                </span>
              </div>
            </div>

            <button
              type="submit"
              className="w-full rounded-lg bg-[#FF5A1F] py-2.5 text-xs font-semibold text-white hover:bg-[#FF703D] transition-colors"
            >
              Launch Bot in Paper Mode
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};

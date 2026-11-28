import React, { useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Download,
  FolderOpen,
  OctagonAlert,
  Plus,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Terminal,
  X,
} from 'lucide-react';
import { useLuma } from '../context/LumaContext';
import type { AgentSkill } from '../types/luma';

export const AgentMemoryAndSkillsPage: React.FC = () => {
  const { agentSkills, addAgentSkill, deleteAgentSkill, toggleAgentSkill } = useLuma();
  const [catFilter, setCatFilter] = useState<string>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [name, setName] = useState('');
  const [category, setCategory] = useState<AgentSkill['category']>('Strategy');
  const [description, setDescription] = useState('');
  const [confidence, setConfidence] = useState(95);

  const visibleSkills =
    catFilter === 'all' ? agentSkills : agentSkills.filter((s) => s.category === catFilter);

  const handleAddSkill = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !description.trim()) return;
    addAgentSkill({
      name: name.trim(),
      category,
      description: description.trim(),
      confidence: Number(confidence) || 90,
      status: 'active',
      source: 'User Custom (Hermes Memory)',
    });
    setName('');
    setDescription('');
    setConfidence(95);
    setModalOpen(false);
  };

  const exportJson = () => {
    const blob = new Blob([JSON.stringify(agentSkills, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'luma-agent-memory-skills.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-[#FF0055]">ADAPTIVE INTELLIGENCE & KNOWLEDGE BASE</p>
          <h1 className="mt-1 font-display text-2xl font-bold uppercase tracking-wide text-[#0D0303]">
            Agent Memory & Skills
          </h1>
          <p className="mt-1 text-xs text-gray-500">
            Hermes & Grok style adaptive memory and self-improving skills base. Add custom trading strategies, risk guardrails, and decision heuristics that grow with you.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={exportJson}
            className="flex items-center gap-1.5 rounded-lg border border-white/12 bg-[#12141A] px-3.5 py-2 text-xs font-medium text-white hover:border-white/25"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export Memory JSON</span>
          </button>
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="flex items-center gap-1.5 rounded-lg bg-[#FF5A1F] px-4 py-2 text-xs font-bold text-white hover:bg-[#FF703D]"
          >
            <Plus className="h-4 w-4" />
            <span>+ Add Skill / Memory</span>
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {(['all', 'Strategy', 'Risk Rule', 'Execution', 'Indicator', 'Custom'] as const).map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setCatFilter(cat)}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium capitalize transition-colors ${
              catFilter === cat
                ? 'bg-[#FF5A1F] text-white'
                : 'border border-white/8 bg-[#12141A] text-gray-400 hover:text-white'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {visibleSkills.map((skill) => (
          <div
            key={skill.id}
            className={`rounded-xl border p-5 transition-all ${
              skill.status === 'active'
                ? 'border-white/10 bg-[#12141A]'
                : 'border-white/5 bg-[#0D0F14] opacity-70'
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="rounded bg-white/10 px-2 py-0.5 text-[10px] font-bold text-gray-300 uppercase">
                    {skill.category}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-semibold ${
                      skill.status === 'active' ? 'bg-emerald-500/15 text-emerald-300' : 'bg-amber-500/15 text-amber-300'
                    }`}
                  >
                    {skill.status === 'active' ? 'Active Skill' : 'Archived'}
                  </span>
                </div>
                <h3 className="mt-2 font-display text-base font-bold text-white">{skill.name}</h3>
              </div>
              <div className="text-right font-mono-tabular">
                <div className="text-xs font-bold text-[#BBEF1F]">{skill.confidence}% Conf</div>
                <div className="text-[10px] text-gray-500">{skill.source}</div>
              </div>
            </div>

            <p className="mt-2.5 text-xs text-gray-300 leading-relaxed">{skill.description}</p>

            <div className="mt-4 flex items-center justify-between border-t border-white/8 pt-3 text-[11px] text-gray-500">
              <span>Learned: {skill.learnedAt}</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => toggleAgentSkill(skill.id)}
                  className="rounded border border-white/12 px-2.5 py-1 text-xs font-medium text-gray-300 hover:text-white hover:border-white/25"
                >
                  {skill.status === 'active' ? 'Archive' : 'Activate'}
                </button>
                <button
                  type="button"
                  onClick={() => deleteAgentSkill(skill.id)}
                  className="rounded border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-xs font-medium text-rose-300 hover:bg-rose-500/20"
                >
                  Delete
                </button>
              </div>
            </div>
          </div>
        ))}
        {visibleSkills.length === 0 && (
          <div className="col-span-2 rounded-xl border border-white/8 bg-[#12141A] p-10 text-center text-xs text-gray-500">
            No agent skills found in this category. Click "+ Add Skill / Memory" to teach LUMA a new trading rule or strategy.
          </div>
        )}
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleAddSkill}
            className="w-full max-w-lg space-y-4 rounded-xl border border-white/12 bg-[#12141A] p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-white/8 pb-3">
              <h3 className="font-display text-base font-bold text-white">Teach New Agent Skill / Memory</h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="text-gray-400 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-gray-300">Skill / Memory Name</label>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., London Session Breakout Strategy"
                className="w-full rounded-lg border border-white/10 bg-[#0D0F14] px-3 py-2 text-xs text-white outline-none focus:border-[#FF5A1F]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-gray-300">Category</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as AgentSkill['category'])}
                  className="w-full rounded-lg border border-white/10 bg-[#0D0F14] px-3 py-2 text-xs text-white outline-none focus:border-[#FF5A1F]"
                >
                  <option value="Strategy">Strategy</option>
                  <option value="Risk Rule">Risk Rule</option>
                  <option value="Execution">Execution</option>
                  <option value="Indicator">Indicator</option>
                  <option value="Custom">Custom</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-gray-300">Confidence (%)</label>
                <input
                  type="number"
                  min="50"
                  max="100"
                  value={confidence}
                  onChange={(e) => setConfidence(Number(e.target.value))}
                  className="w-full rounded-lg border border-white/10 bg-[#0D0F14] px-3 py-2 font-mono-tabular text-xs text-white outline-none focus:border-[#FF5A1F]"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-gray-300">Description & Heuristic Rule</label>
              <textarea
                required
                rows={4}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Explain the trading logic, trigger condition, or risk rule for LUMA to memorize..."
                className="w-full rounded-lg border border-white/10 bg-[#0D0F14] px-3 py-2 text-xs text-white outline-none focus:border-[#FF5A1F] resize-none"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg border border-white/12 px-4 py-2 text-xs font-medium text-gray-300 hover:text-white"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-[#FF5A1F] px-4 py-2 text-xs font-bold text-white hover:bg-[#FF703D]"
              >
                Save Skill to Memory
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

type SettingsTab =
  | 'safety'
  | 'account'
  | 'appearance'
  | 'notifications'
  | 'agents'
  | 'data'
  | 'security'
  | 'developer';

export const SettingsPage: React.FC = () => {
  const {
    safety,
    updateSafety,
    triggerEmergencyStop,
    clearEmergencyStop,
    setActivePage,
    resetDemoWorkspace,
    agents,
    updateAgent,
  } = useLuma();

  const [tab, setTab] = useState<SettingsTab>('safety');
  const [liveWarningOpen, setLiveWarningOpen] = useState(false);
  const [confirmPhrase, setConfirmPhrase] = useState('');
  const [backendUrl, setBackendUrl] = useState('http://localhost:8000/api/v1');

  const tabs: { id: SettingsTab; label: string }[] = [
    { id: 'safety', label: 'Trading Safety' },
    { id: 'account', label: 'Account' },
    { id: 'appearance', label: 'Appearance' },
    { id: 'notifications', label: 'Notifications' },
    { id: 'agents', label: 'Agent Config' },
    { id: 'security', label: 'Security' },
    { id: 'data', label: 'Data Management' },
    { id: 'developer', label: 'Developer & Antigravity' },
  ];

  const handleConfirmLiveUnlock = () => {
    if (confirmPhrase.trim().toUpperCase() !== 'ENABLE SANDBOX') return;
    setLiveWarningOpen(false);
    setConfirmPhrase('');
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold text-[#FF0055]">PLATFORM GOVERNANCE & ARCHITECTURE</p>
        <h1 className="mt-1 font-display text-2xl font-bold uppercase tracking-wide text-[#0D0303]">Settings & Safety</h1>
      </div>

      <div className="flex flex-wrap gap-1.5 border-b border-black/10 pb-3">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
              tab === t.id
                ? 'bg-[#FF5A1F] text-white'
                : 'border border-white/8 bg-[#12141A] text-gray-400 hover:text-white'
            }`}
          >
            {t.label}
          </button>
        ))}
        <button
          type="button"
          onClick={() => setActivePage('ai-providers')}
          className="rounded-lg border border-white/8 bg-[#12141A] px-3 py-1.5 text-xs font-medium text-gray-400 hover:text-white"
        >
          AI Providers →
        </button>
        <button
          type="button"
          onClick={() => setActivePage('integrations')}
          className="rounded-lg border border-white/8 bg-[#12141A] px-3 py-1.5 text-xs font-medium text-gray-400 hover:text-white"
        >
          Brokers & MCP →
        </button>
      </div>

      {tab === 'safety' && (
        <div className="space-y-6">
          {/* Emergency Stop Banner */}
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-rose-500/30 bg-rose-500/10 p-5">
            <div className="flex items-start gap-3">
              <OctagonAlert className="mt-0.5 h-5 w-5 shrink-0 text-rose-400" />
              <div>
                <h2 className="font-display text-base font-bold text-white">
                  Global Emergency STOP & Execution Lock
                </h2>
                <p className="mt-0.5 text-xs text-rose-200/80">
                  Immediately pauses all running bots, locks the Executor agent, and forces Paper Sandbox mode.
                </p>
              </div>
            </div>
            {safety.emergencyStopped ? (
              <button
                type="button"
                onClick={clearEmergencyStop}
                className="flex items-center gap-1.5 rounded-lg bg-amber-500 px-4 py-2 text-xs font-bold text-black hover:bg-amber-400"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Clear Emergency Halt</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={triggerEmergencyStop}
                className="flex items-center gap-1.5 rounded-lg bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-500"
              >
                <OctagonAlert className="h-3.5 w-3.5" />
                <span>Trigger Emergency STOP</span>
              </button>
            )}
          </div>

          {/* Risk Guardrails Form */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="rounded-xl border border-white/8 bg-[#12141A] p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-base font-semibold text-white">
                  Quantitative Risk Limits
                </h3>
                <span className="font-mono-tabular text-[11px] text-emerald-400">
                  Synced with Backend Risk Engine
                </span>
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 text-xs">
                <div>
                  <label className="mb-1 block text-gray-400">Max Daily Loss (%)</label>
                  <input
                    type="number"
                    step="0.25"
                    value={safety.maxDailyLossPct}
                    onChange={(e) => updateSafety({ maxDailyLossPct: Number(e.target.value) })}
                    className="w-full rounded-lg border border-white/10 bg-[#0D0F14] px-3 py-2 font-mono-tabular text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-gray-400">Max Account Drawdown (%)</label>
                  <input
                    type="number"
                    step="0.5"
                    value={safety.maxAccountDrawdownPct}
                    onChange={(e) =>
                      updateSafety({ maxAccountDrawdownPct: Number(e.target.value) })
                    }
                    className="w-full rounded-lg border border-white/10 bg-[#0D0F14] px-3 py-2 font-mono-tabular text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-gray-400">Max Risk Per Trade (%)</label>
                  <input
                    type="number"
                    step="0.1"
                    value={safety.maxRiskPerTradePct}
                    onChange={(e) => updateSafety({ maxRiskPerTradePct: Number(e.target.value) })}
                    className="w-full rounded-lg border border-white/10 bg-[#0D0F14] px-3 py-2 font-mono-tabular text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-gray-400">Max Open Positions</label>
                  <input
                    type="number"
                    value={safety.maxOpenPositions}
                    onChange={(e) => updateSafety({ maxOpenPositions: Number(e.target.value) })}
                    className="w-full rounded-lg border border-white/10 bg-[#0D0F14] px-3 py-2 font-mono-tabular text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-gray-400">Max Position Size ($ USD)</label>
                  <input
                    type="number"
                    value={safety.maxPositionSizeUsd}
                    onChange={(e) => updateSafety({ maxPositionSizeUsd: Number(e.target.value) })}
                    className="w-full rounded-lg border border-white/10 bg-[#0D0F14] px-3 py-2 font-mono-tabular text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-gray-400">Max Leverage (x)</label>
                  <input
                    type="number"
                    value={safety.maxLeverage}
                    onChange={(e) => updateSafety({ maxLeverage: Number(e.target.value) })}
                    className="w-full rounded-lg border border-white/10 bg-[#0D0F14] px-3 py-2 font-mono-tabular text-white"
                  />
                </div>
              </div>
              <div className="text-xs">
                <label className="mb-1 block text-gray-400">Allowed Trading Hours Window</label>
                <input
                  value={safety.tradingHoursWindow}
                  onChange={(e) => updateSafety({ tradingHoursWindow: e.target.value })}
                  className="w-full rounded-lg border border-white/10 bg-[#0D0F14] px-3 py-2 text-white"
                />
              </div>
            </div>

            <div className="rounded-xl border border-white/8 bg-[#12141A] p-5 space-y-4">
              <h3 className="font-display text-base font-semibold text-white">
                Execution & Permission Policies
              </h3>
              <div className="space-y-3 text-xs">
                <label className="flex items-center justify-between rounded-lg border border-white/8 bg-[#171A21] p-3 cursor-pointer">
                  <div>
                    <div className="font-semibold text-white">Paper Trading Mode</div>
                    <div className="text-[11px] text-gray-400">Enabled by default</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={safety.tradingMode === 'paper'}
                    onChange={() => updateSafety({ tradingMode: 'paper', liveExecutionUnlocked: false })}
                    className="accent-[#FF5A1F]"
                  />
                </label>

                <label className="flex items-center justify-between rounded-lg border border-white/8 bg-[#171A21] p-3 cursor-pointer">
                  <div>
                    <div className="font-semibold text-white">Manual Trade Approval Required</div>
                    <div className="text-[11px] text-gray-400">
                      Agents stage proposals; human sign-off required
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={safety.manualApprovalRequired}
                    onChange={(e) => updateSafety({ manualApprovalRequired: e.target.checked })}
                    className="accent-[#FF5A1F]"
                  />
                </label>

                <label className="flex items-center justify-between rounded-lg border border-white/8 bg-[#171A21] p-3 cursor-pointer">
                  <div>
                    <div className="font-semibold text-white">Mandatory Stop-Loss Enforcement</div>
                    <div className="text-[11px] text-gray-400">
                      Reject any order lacking a defined stop-loss
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={safety.mandatoryStopLoss}
                    onChange={(e) => updateSafety({ mandatoryStopLoss: e.target.checked })}
                    className="accent-[#FF5A1F]"
                  />
                </label>

                <div className="flex items-center justify-between rounded-lg border border-white/8 bg-[#171A21] p-3">
                  <div>
                    <div className="font-semibold text-white">Live Broker Execution</div>
                    <div className="text-[11px] text-gray-400">
                      Disabled in frontend prototype; requires Antigravity backend authorization
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setLiveWarningOpen(true)}
                    className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-[11px] font-semibold text-amber-300 hover:bg-amber-500/20"
                  >
                    Review Gate
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === 'agents' && (
        <div className="rounded-xl border border-white/8 bg-[#12141A] p-5 space-y-4">
          <h2 className="font-display text-base font-semibold text-white">
            Agent Execution Guardrails
          </h2>
          <div className="space-y-2.5">
            {agents.map((a) => (
              <div
                key={a.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-white/8 bg-[#171A21] p-3 text-xs"
              >
                <div>
                  <div className="font-semibold text-white">
                    {a.name} · {a.role}
                  </div>
                  <div className="text-[11px] text-gray-400">
                    Provider: {a.providerId} · Model: {a.modelId}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    updateAgent(a.id, {
                      status: a.status === 'paused' ? 'online' : 'paused',
                    })
                  }
                  className="rounded-lg border border-white/10 px-3 py-1.5 text-[11px] font-medium text-gray-200 hover:border-white/25"
                >
                  {a.status === 'paused' ? 'Enable Agent' : 'Pause Agent'}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'developer' && (
        <div className="space-y-5 text-xs">
          {/* Antigravity Desktop Export Card */}
          <div className="rounded-xl border border-white/10 bg-[#12141A] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-[#FF0055] to-[#FF5A1F] text-white shadow-lg shadow-[#FF0055]/20">
                  <Sparkles className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="font-display text-base font-bold text-white">
                    Google Antigravity Export & Sync
                  </h2>
                  <p className="text-gray-400">
                    Export your full project codebase, agents, and configurations to the Antigravity desktop IDE
                  </p>
                </div>
              </div>
              <a
                href="/api/export/project-zip"
                download="luma-trading-agent.zip"
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#FF0055] to-[#FF5A1F] px-4 py-2.5 text-xs font-bold text-white shadow-lg shadow-[#FF0055]/25 hover:brightness-110 active:scale-95 transition-all cursor-pointer"
              >
                <Download className="h-4 w-4" />
                <span>Download Project (.zip)</span>
              </a>
            </div>

            {/* Why browser asks to install again */}
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 space-y-2">
              <div className="flex items-center gap-2 text-amber-300 font-bold">
                <AlertCircle className="h-4 w-4" />
                <span>Fixing "Install Antigravity" loop when you already installed the desktop app</span>
              </div>
              <p className="text-amber-100/80 leading-relaxed">
                When you click "Open in Antigravity" in AI Studio, your browser sends a request to the{' '}
                <code className="rounded bg-black/40 px-1.5 py-0.5 font-mono text-amber-200">
                  antigravity://
                </code>{' '}
                system protocol. If the desktop app was never launched once after running the installer, your OS hasn't registered that protocol with the browser yet.
              </p>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3 pt-1 text-gray-200">
                <div className="rounded-lg bg-black/40 p-2.5 space-y-1">
                  <div className="font-bold text-white flex items-center gap-1.5">
                    <span className="flex h-4 w-4 items-center justify-center rounded-full bg-[#FF5A1F] text-[10px] text-white">1</span>
                    <span>Launch App Once</span>
                  </div>
                  <p className="text-[11px] text-gray-400">
                    Open Antigravity manually from your Start Menu / Applications folder to register the link handler.
                  </p>
                </div>
                <div className="rounded-lg bg-black/40 p-2.5 space-y-1">
                  <div className="font-bold text-white flex items-center gap-1.5">
                    <span className="flex h-4 w-4 items-center justify-center rounded-full bg-[#FF5A1F] text-[10px] text-white">2</span>
                    <span>Sign In With Google</span>
                  </div>
                  <p className="text-[11px] text-gray-400">
                    Log in inside the Antigravity desktop app with the same Google account you use on AI Studio.
                  </p>
                </div>
                <div className="rounded-lg bg-black/40 p-2.5 space-y-1">
                  <div className="font-bold text-white flex items-center gap-1.5">
                    <span className="flex h-4 w-4 items-center justify-center rounded-full bg-[#FF5A1F] text-[10px] text-white">3</span>
                    <span>Open Folder in App</span>
                  </div>
                  <p className="text-[11px] text-gray-400">
                    Alternatively, download the ZIP, extract it, and click <strong>File → Open Folder</strong> in Antigravity.
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Backend REST Wiring */}
          <div className="rounded-xl border border-white/8 bg-[#12141A] p-5 space-y-3">
            <h3 className="font-display text-sm font-semibold text-white">
              Backend REST & WebSocket Wiring
            </h3>
            <p className="text-gray-400 leading-relaxed">
              All adapters (<code className="text-white">IAIProviderService</code>,{' '}
              <code className="text-white">IBrokerAdapter</code>,{' '}
              <code className="text-white">IMCPClient</code>,{' '}
              <code className="text-white">IBacktestEngine</code>) live in{' '}
              <code className="text-white">src/services/interfaces.ts</code>.
            </p>
            <div className="max-w-md">
              <label className="mb-1 block text-gray-400">Backend REST Base URL</label>
              <input
                value={backendUrl}
                onChange={(e) => setBackendUrl(e.target.value)}
                className="w-full rounded-lg border border-white/10 bg-[#0D0F14] px-3 py-2 font-mono-tabular text-white outline-none focus:border-[#FF5A1F]"
              />
            </div>
          </div>
        </div>
      )}

      {tab === 'data' && (
        <div className="rounded-xl border border-white/8 bg-[#12141A] p-5 space-y-4 text-xs">
          <h2 className="font-display text-base font-semibold text-white">
            Local Demo Workspace Data
          </h2>
          <p className="text-gray-400">
            Only safe UI preferences and paper simulation configurations are persisted locally. No secrets or broker credentials are stored in browser storage.
          </p>
          <button
            type="button"
            onClick={resetDemoWorkspace}
            className="flex items-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-2 font-semibold text-rose-300 hover:bg-rose-500/20"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Reset All Demo Data to Defaults</span>
          </button>
        </div>
      )}

      {(tab === 'account' || tab === 'appearance' || tab === 'notifications' || tab === 'security') && (
        <div className="rounded-xl border border-white/8 bg-[#12141A] p-5 space-y-3 text-xs">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-emerald-400" />
            <h2 className="font-display text-base font-semibold text-white capitalize">
              {tab} Preferences
            </h2>
          </div>
          <p className="text-gray-400 leading-relaxed">
            LUMA runs in Obsidian Dark terminal theme with tabular numerals enabled, read-only broker adapters by default, zero withdrawal permissions, and manual confirmation required for every trade proposal.
          </p>
        </div>
      )}

      {/* Live Execution Safety Warning Modal */}
      {liveWarningOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          onClick={() => setLiveWarningOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-xl border border-amber-500/35 bg-[#12141A] p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-2 text-amber-400">
                <AlertTriangle className="h-5 w-5" />
                <h3 className="font-display text-lg font-bold text-white">
                  Live Trading Safeguard
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setLiveWarningOpen(false)}
                className="text-gray-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs leading-relaxed text-gray-300">
              Live order execution cannot be enabled from the frontend alone. It requires an authenticated Google Antigravity backend service, signed broker credentials stored server-side, and explicit risk-limit verification.
            </p>
            <div>
              <label className="mb-1 block text-[11px] text-gray-400">
                Type <code className="text-white">ENABLE SANDBOX</code> to acknowledge paper-only lock
              </label>
              <input
                value={confirmPhrase}
                onChange={(e) => setConfirmPhrase(e.target.value)}
                className="w-full rounded-lg border border-white/10 bg-[#0D0F14] px-3 py-2 text-xs text-white"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setLiveWarningOpen(false)}
                className="rounded-lg border border-white/10 px-4 py-2 text-xs text-gray-300"
              >
                Close
              </button>
              <button
                type="button"
                onClick={handleConfirmLiveUnlock}
                className="rounded-lg bg-[#FF5A1F] px-4 py-2 text-xs font-semibold text-white"
              >
                Acknowledge Policy
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

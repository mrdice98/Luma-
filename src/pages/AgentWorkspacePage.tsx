import React, { useState } from 'react';
import {
  ArrowRight,
  Box,
  CheckCircle2,
  Copy,
  Lock,
  Pause,
  Play,
  Plus,
  ShieldAlert,
  SlidersHorizontal,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { AgentPromptBar } from '../components/AgentPromptBar';
import { RobotAvatar } from '../components/RobotAvatar';
import { useLuma } from '../context/LumaContext';
import { AgentStage3D } from '../three/AgentStage3D';
import type { RobotExpression } from '../types/luma';

const CHANNELS = [
  { id: 'squad-eurusd', title: 'EUR/USD Launch Plan', subtitle: 'Scout · Forge · Pulse · Guardian' },
  { id: 'squad-btc', title: 'BTC Macro Volatility', subtitle: '24/7 Crypto Watch' },
  { id: 'squad-all', title: 'Desk All-Hands', subtitle: 'General Orchestration' },
];

const COLOR_PRESETS = ['#FF5A1F', '#38BDF8', '#10B981', '#8B5CF6', '#F59E0B', '#EC4899'];

export const AgentWorkspacePage: React.FC = () => {
  const {
    agents,
    selectedAgentId,
    setSelectedAgentId,
    messages,
    sendUserPromptToLuma,
    approveRecommendation,
    rejectRecommendation,
    updateAgent,
    createAgent,
    duplicateAgent,
    deleteAgent,
    providers,
    isOrchestrating,
    safety,
  } = useLuma();

  const [activeChannel, setActiveChannel] = useState('squad-eurusd');
  const [promptInput, setPromptInput] = useState('');
  const [show3DStage, setShow3DStage] = useState(true);
  const [createModalOpen, setCreateModalOpen] = useState(false);

  // New agent form state
  const [newName, setNewName] = useState('');
  const [newRole, setNewRole] = useState('Quant Analyst');
  const [newDesc, setNewDesc] = useState('');
  const [newColor, setNewColor] = useState('#38BDF8');
  const [newProviderId, setNewProviderId] = useState('google');

  const selectedAgent = agents.find((a) => a.id === selectedAgentId) ?? agents[0];
  const channelMessages = messages.filter(
    (m) => m.channelId === activeChannel || activeChannel === 'squad-all'
  );

  const handlePromptSend = (text: string) => {
    sendUserPromptToLuma(text, activeChannel);
    setPromptInput('');
  };

  const handleCreateAgent = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    const prov = providers.find((p) => p.id === newProviderId) ?? providers[0];
    createAgent({
      name: newName.trim().toUpperCase(),
      role: newRole.trim() || 'Specialist Agent',
      description: newDesc.trim() || 'Custom AI trading specialist agent.',
      color: newColor,
      accentColor: newColor,
      chassisStyle: 'scout',
      status: 'online',
      expression: 'normal',
      providerId: prov.id,
      modelId: prov.defaultModel,
      connectionStatus: 'ready',
      executionPermitted: false,
      responsibilities: ['Custom market & strategy support', 'Paper recommendation reporting'],
      winContribution: 0,
    });
    setNewName('');
    setNewDesc('');
    setCreateModalOpen(false);
  };

  return (
    <div className="space-y-5">
      {/* Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold text-[#FF0055]">
            3D MULTI-AGENT COMMAND WORKSPACE
          </p>
          <h1 className="mt-0.5 font-display text-2xl font-bold uppercase tracking-wide text-[#0D0303]">
            Agent Collaboration & 3D Stage
          </h1>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setShow3DStage((v) => !v)}
            className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
              show3DStage
                ? 'border-[#0D0303] bg-[#0D0303] text-[#EFF8FF]'
                : 'border-black/15 bg-white/80 text-[#0D0303] hover:bg-white'
            }`}
          >
            <Box className="h-3.5 w-3.5 text-[#BBEF1F]" />
            <span>{show3DStage ? 'Hide 3D Stage' : 'Show 3D Stage'}</span>
          </button>
          <button
            type="button"
            onClick={() => setCreateModalOpen(true)}
            className="flex items-center gap-1.5 rounded-lg bg-[#FF5A1F] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#FF703D] transition-colors whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>New Agent</span>
          </button>
        </div>
      </div>

      {/* Collapsible Full-Width Three.js 3D Multi-Agent Stage */}
      {show3DStage && (
        <AgentStage3D
          agents={agents}
          selectedAgentId={selectedAgentId}
          onSelectAgent={(id) => {
            setSelectedAgentId(id);
            updateAgent(id, { unreadCount: 0 });
          }}
        />
      )}

      {/* 3-Column Collaboration Interface (Inspired by Image 1) */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        {/* Left Sidebar: Agent Roster & Channels */}
        <div className="xl:col-span-3 rounded-xl border border-white/8 bg-[#12141A] p-3 flex flex-col gap-4">
          <div>
            <div className="mb-2 flex items-center justify-between px-1.5">
              <span className="text-xs font-semibold text-gray-300">Agents ({agents.length})</span>
              <span className="text-[11px] text-gray-500">Click to inspect</span>
            </div>
            <div className="space-y-1">
              {agents.map((agent) => {
                const isSelected = agent.id === selectedAgent.id;
                return (
                  <button
                    key={agent.id}
                    type="button"
                    onClick={() => {
                      setSelectedAgentId(agent.id);
                      updateAgent(agent.id, { unreadCount: 0 });
                    }}
                    className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left transition-colors ${
                      isSelected
                        ? 'bg-white/10 text-white'
                        : 'text-gray-300 hover:bg-white/[0.04]'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <RobotAvatar
                        color={agent.color}
                        chassisStyle={agent.chassisStyle}
                        expression={agent.expression}
                        paused={agent.status === 'paused'}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-xs font-semibold text-white">
                            {agent.name}
                          </span>
                          <span className="text-[10px] text-gray-500 truncate">
                            {agent.role}
                          </span>
                        </div>
                        <div className="truncate text-[11px] text-gray-400">
                          {agent.status} · {agent.modelId}
                        </div>
                      </div>
                    </div>
                    {agent.unreadCount > 0 && (
                      <span className="ml-2 flex h-5 min-w-[20px] items-center justify-center rounded-md bg-[#8B5CF6]/25 px-1.5 font-mono-tabular text-[10px] font-bold text-[#C4B5FD]">
                        {agent.unreadCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="border-t border-white/8 pt-3">
            <div className="mb-2 px-1.5 text-xs font-semibold text-gray-300">
              Squad Channels
            </div>
            <div className="space-y-1">
              {CHANNELS.map((ch) => (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => setActiveChannel(ch.id)}
                  className={`w-full rounded-lg px-2.5 py-2 text-left transition-colors ${
                    activeChannel === ch.id
                      ? 'bg-[#FF5A1F]/14 text-white'
                      : 'text-gray-400 hover:bg-white/[0.04] hover:text-gray-200'
                  }`}
                >
                  <div className="text-xs font-semibold">{ch.title}</div>
                  <div className="text-[11px] text-gray-500">{ch.subtitle}</div>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Center Workspace: Conversation, Workflow Visualization, Tables & Approvals */}
        <div className="xl:col-span-6 flex flex-col rounded-xl border border-white/8 bg-[#12141A] min-h-[560px]">
          <div className="flex items-center justify-between border-b border-white/8 px-4 py-3">
            <div className="flex items-center gap-2.5">
              <RobotAvatar color="#FF5A1F" expression="normal" chassisStyle="orchestrator" size="xs" />
              <div>
                <div className="text-xs font-semibold text-white">
                  {CHANNELS.find((c) => c.id === activeChannel)?.title}
                </div>
                <div className="text-[11px] text-gray-500">
                  Orchestrated by LUMA · Execution {safety.liveExecutionUnlocked ? 'Armed' : 'Locked (Paper Only)'}
                </div>
              </div>
            </div>
            <span className="text-[11px] font-medium text-gray-400">
              {isOrchestrating ? 'Agents collaborating...' : 'Ready'}
            </span>
          </div>

          {/* Messages Stream */}
          <div className="flex-1 space-y-5 overflow-y-auto p-4 max-h-[560px]">
            {channelMessages.map((msg) => (
              <div key={msg.id} className="space-y-3">
                <div className="flex items-start gap-3">
                  {msg.senderId === 'user' ? (
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/10 text-xs font-bold text-white">
                      YOU
                    </div>
                  ) : (
                    <RobotAvatar
                      color={msg.senderColor}
                      expression="normal"
                      chassisStyle="orchestrator"
                      size="sm"
                    />
                  )}

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-semibold text-white">{msg.senderName}</span>
                      <span className="text-gray-500">·</span>
                      <span className="text-gray-400">{msg.senderRole}</span>
                      <span className="text-gray-500">·</span>
                      <span className="font-mono-tabular text-[11px] text-gray-500">
                        {msg.timestamp}
                      </span>
                    </div>
                    <p className="mt-1.5 text-sm leading-relaxed text-gray-200">{msg.content}</p>

                    {/* Interactive Workflow Pipeline Diagram (Inspired by Image 1 & Image 3) */}
                    {msg.workflowSteps && (
                      <div className="mt-3 rounded-xl border border-white/10 bg-[#0D0F14] p-3.5">
                        <div className="mb-2.5 flex items-center justify-between text-xs">
                          <span className="font-semibold text-gray-200">
                            Multi-Agent Execution Pipeline
                          </span>
                          <span className="text-[11px] text-gray-500">Sequential + Risk Gate</span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          {msg.workflowSteps.map((step, i) => (
                            <React.Fragment key={step.id}>
                              <button
                                type="button"
                                onClick={() => setSelectedAgentId(step.agentId)}
                                className={`rounded-lg border px-2.5 py-2 text-left transition-colors ${
                                  step.status === 'blocked'
                                    ? 'border-amber-500/30 bg-amber-500/10 text-amber-200'
                                    : 'border-white/10 bg-[#171A21] text-white hover:border-[#FF5A1F]/40'
                                }`}
                              >
                                <div className="flex items-center gap-1.5 text-[11px] font-semibold">
                                  <span>{step.agentName}</span>
                                  {step.status === 'blocked' ? (
                                    <Lock className="h-3 w-3 text-amber-400" />
                                  ) : (
                                    <CheckCircle2 className="h-3 w-3 text-emerald-400" />
                                  )}
                                </div>
                                <div className="mt-0.5 text-[10px] text-gray-400">{step.label}</div>
                              </button>
                              {i < msg.workflowSteps!.length - 1 && (
                                <ArrowRight className="h-3.5 w-3.5 shrink-0 text-gray-600" />
                              )}
                            </React.Fragment>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Structured Research Table */}
                    {msg.tableData && (
                      <div className="mt-3 overflow-x-auto rounded-xl border border-white/10 bg-[#0D0F14]">
                        <table className="w-full text-left text-xs">
                          <thead>
                            <tr className="border-b border-white/8 text-gray-400">
                              {msg.tableData.headers.map((h) => (
                                <th key={h} className="px-3 py-2 font-medium">
                                  {h}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-white/6">
                            {msg.tableData.rows.map((row, rIdx) => (
                              <tr key={rIdx} className="hover:bg-white/[0.02]">
                                {row.map((cell, cIdx) => (
                                  <td
                                    key={cIdx}
                                    className={`px-3 py-2 ${
                                      cIdx === 0
                                        ? 'font-semibold text-white'
                                        : cIdx === 2
                                        ? 'font-mono-tabular text-gray-200'
                                        : 'text-gray-300'
                                    }`}
                                  >
                                    {cell}
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}

                    {/* Recommendation Approval Card */}
                    {msg.recommendation && (
                      <div className="mt-3 rounded-xl border border-white/12 bg-[#171A21] p-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span
                              className={`rounded px-2 py-0.5 text-[11px] font-bold ${
                                msg.recommendation.direction === 'BUY'
                                  ? 'bg-emerald-500/20 text-emerald-300'
                                  : 'bg-rose-500/20 text-rose-300'
                              }`}
                            >
                              {msg.recommendation.direction}
                            </span>
                            <span className="font-display text-base font-bold text-white">
                              {msg.recommendation.symbol}
                            </span>
                            <span className="text-xs text-gray-400">
                              Confidence {msg.recommendation.confidence}%
                            </span>
                          </div>
                          <span className="font-mono-tabular text-xs text-gray-400">
                            R:R {msg.recommendation.riskReward}
                          </span>
                        </div>

                        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4 font-mono-tabular text-xs">
                          <div>
                            <div className="text-[11px] text-gray-500">Entry</div>
                            <div className="font-semibold text-white">{msg.recommendation.entry}</div>
                          </div>
                          <div>
                            <div className="text-[11px] text-gray-500">Stop-Loss</div>
                            <div className="font-semibold text-rose-400">{msg.recommendation.stopLoss}</div>
                          </div>
                          <div>
                            <div className="text-[11px] text-gray-500">Take-Profit</div>
                            <div className="font-semibold text-emerald-400">{msg.recommendation.takeProfit}</div>
                          </div>
                          <div>
                            <div className="text-[11px] text-gray-500">Risk / Size</div>
                            <div className="font-semibold text-gray-200">
                              {msg.recommendation.riskPercent}% · {msg.recommendation.positionSize}
                            </div>
                          </div>
                        </div>

                        <p className="mt-2.5 text-xs leading-relaxed text-gray-400">
                          {msg.recommendation.rationale}
                        </p>

                        <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-white/8 pt-3">
                          {msg.recommendation.status === 'pending_approval' ? (
                            <>
                              <span className="flex items-center gap-1.5 text-[11px] text-amber-300">
                                <ShieldAlert className="h-3.5 w-3.5" />
                                <span>Manual approval required · Paper simulation only</span>
                              </span>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => rejectRecommendation(msg.id)}
                                  className="flex items-center gap-1 rounded-lg border border-white/10 px-3 py-1.5 text-xs font-medium text-gray-300 hover:bg-white/5"
                                >
                                  <XCircle className="h-3.5 w-3.5" />
                                  <span>Decline</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => approveRecommendation(msg.id)}
                                  disabled={safety.emergencyStopped}
                                  className="flex items-center gap-1 rounded-lg bg-[#FF5A1F] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#FF703D] disabled:opacity-40"
                                >
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                  <span>Approve Paper Trade</span>
                                </button>
                              </div>
                            </>
                          ) : (
                            <div className="text-xs font-medium text-gray-300">
                              Status:{' '}
                              <span
                                className={
                                  msg.recommendation.status === 'approved_paper'
                                    ? 'text-emerald-400'
                                    : 'text-gray-400'
                                }
                              >
                                {msg.recommendation.status === 'approved_paper'
                                  ? 'Approved & Simulated in Paper Account'
                                  : msg.recommendation.status === 'rejected'
                                  ? 'Declined by Operator'
                                  : 'Execution Locked'}
                              </span>
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Same-Size Grok-Bot Prompt Bar */}
          <div className="border-t border-white/8 p-3">
            <AgentPromptBar
              value={promptInput}
              onChange={setPromptInput}
              onSubmit={handlePromptSend}
              placeholder="Instruct LUMA to coordinate Scout, Forge, Pulse, and Guardian..."
            />
          </div>
        </div>

        {/* Right Panel: Selected Agent Profile, Tasks, Provider & Controls */}
        <div className="xl:col-span-3 rounded-xl border border-white/8 bg-[#12141A] p-4 space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-3">
              <RobotAvatar
                color={selectedAgent.color}
                chassisStyle={selectedAgent.chassisStyle}
                expression={selectedAgent.expression}
                paused={selectedAgent.status === 'paused'}
                size="lg"
              />
              <div>
                <h2 className="font-display text-lg font-bold text-white">{selectedAgent.name}</h2>
                <p className="text-xs text-gray-400">{selectedAgent.role}</p>
                <p className="mt-0.5 text-[11px] font-mono-tabular text-gray-500">
                  {selectedAgent.tasksCompleted} tasks · {selectedAgent.connectionStatus}
                </p>
              </div>
            </div>
          </div>

          <p className="text-xs leading-relaxed text-gray-400">{selectedAgent.description}</p>

          {/* Agent Controls: Pause, Duplicate, Delete */}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() =>
                updateAgent(selectedAgent.id, {
                  status: selectedAgent.status === 'paused' ? 'online' : 'paused',
                  expression: selectedAgent.status === 'paused' ? 'normal' : 'idle',
                })
              }
              className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#171A21] px-2.5 py-1.5 text-xs font-medium text-gray-200 hover:border-white/25"
            >
              {selectedAgent.status === 'paused' ? (
                <>
                  <Play className="h-3.5 w-3.5 text-emerald-400" />
                  <span>Resume</span>
                </>
              ) : (
                <>
                  <Pause className="h-3.5 w-3.5 text-amber-400" />
                  <span>Pause</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => duplicateAgent(selectedAgent.id)}
              className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#171A21] px-2.5 py-1.5 text-xs font-medium text-gray-200 hover:border-white/25"
            >
              <Copy className="h-3.5 w-3.5" />
              <span>Duplicate</span>
            </button>
            {selectedAgent.id !== 'luma' && (
              <button
                type="button"
                onClick={() => deleteAgent(selectedAgent.id)}
                className="flex items-center gap-1.5 rounded-lg border border-rose-500/25 bg-rose-500/10 px-2.5 py-1.5 text-xs font-medium text-rose-300 hover:bg-rose-500/20"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Delete</span>
              </button>
            )}
          </div>

          {/* Model & Expression Configuration */}
          <div className="space-y-3 border-t border-white/8 pt-3">
            <div>
              <label className="mb-1 block text-[11px] font-medium text-gray-400">
                Assigned AI Provider & Model
              </label>
              <select
                value={`${selectedAgent.providerId}::${selectedAgent.modelId}`}
                onChange={(e) => {
                  const [providerId, modelId] = e.target.value.split('::');
                  updateAgent(selectedAgent.id, { providerId, modelId });
                }}
                className="w-full rounded-lg border border-white/10 bg-[#0D0F14] px-2.5 py-2 text-xs text-white outline-none focus:border-[#FF5A1F]"
              >
                {providers.map((p) =>
                  p.models.map((m) => (
                    <option key={`${p.id}::${m}`} value={`${p.id}::${m}`}>
                      {p.name} — {m}
                    </option>
                  ))
                )}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-medium text-gray-400">
                3D Face Expression
              </label>
              <div className="grid grid-cols-3 gap-1.5">
                {(['normal', 'exploring', 'working', 'happy', 'alert', 'idle'] as RobotExpression[]).map(
                  (exp) => (
                    <button
                      key={exp}
                      type="button"
                      onClick={() => updateAgent(selectedAgent.id, { expression: exp })}
                      className={`rounded-md px-2 py-1 text-[11px] capitalize transition-colors ${
                        selectedAgent.expression === exp
                          ? 'bg-[#FF5A1F] text-white'
                          : 'bg-[#171A21] text-gray-400 hover:text-white'
                      }`}
                    >
                      {exp}
                    </button>
                  )
                )}
              </div>
            </div>
          </div>

          {/* Assigned Tasks */}
          <div className="border-t border-white/8 pt-3">
            <div className="mb-2 flex items-center justify-between text-xs font-semibold text-white">
              <span>Assigned Tasks</span>
              <SlidersHorizontal className="h-3.5 w-3.5 text-gray-500" />
            </div>
            <div className="space-y-2">
              {selectedAgent.tasks.length === 0 ? (
                <p className="text-xs text-gray-500">No active tasks queued.</p>
              ) : (
                selectedAgent.tasks.map((task) => (
                  <div
                    key={task.id}
                    className="rounded-lg border border-white/8 bg-[#171A21] p-2.5 text-xs"
                  >
                    <div className="font-medium text-gray-200">{task.title}</div>
                    <div className="mt-1 flex items-center justify-between text-[11px] text-gray-500">
                      <span>{task.status.replace('_', ' ')}</span>
                      <span className="font-mono-tabular">{task.timestamp}</span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Activity History */}
          <div className="border-t border-white/8 pt-3">
            <div className="mb-2 text-xs font-semibold text-white">Recent Activity</div>
            <div className="space-y-2">
              {selectedAgent.history.slice(0, 3).map((item) => (
                <div key={item.id} className="text-xs">
                  <div className="flex items-center justify-between text-gray-200">
                    <span className="font-medium">{item.action}</span>
                    <span className="font-mono-tabular text-[10px] text-gray-500">
                      {item.timestamp}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-gray-500">{item.detail}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Create New Agent Modal */}
      {createModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          onClick={() => setCreateModalOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-xl border border-white/15 bg-[#12141A] p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/8 pb-3">
              <h3 className="font-display text-lg font-bold text-white">Commission New Agent</h3>
              <button
                type="button"
                onClick={() => setCreateModalOpen(false)}
                className="text-gray-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleCreateAgent} className="mt-4 space-y-4">
              <div>
                <label className="mb-1 block text-xs font-medium text-gray-300">Agent Name</label>
                <input
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="e.g. SENTINEL"
                  className="w-full rounded-lg border border-white/10 bg-[#0D0F14] px-3 py-2 text-sm text-white outline-none focus:border-[#FF5A1F]"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-gray-300">Specialty Role</label>
                <input
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value)}
                  placeholder="e.g. Options & Volatility Analyst"
                  className="w-full rounded-lg border border-white/10 bg-[#0D0F14] px-3 py-2 text-sm text-white outline-none focus:border-[#FF5A1F]"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-gray-300">AI Provider</label>
                <select
                  value={newProviderId}
                  onChange={(e) => setNewProviderId(e.target.value)}
                  className="w-full rounded-lg border border-white/10 bg-[#0D0F14] px-3 py-2 text-sm text-white outline-none focus:border-[#FF5A1F]"
                >
                  {providers.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.defaultModel})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-gray-300">Chassis Color</label>
                <div className="flex items-center gap-2">
                  {COLOR_PRESETS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setNewColor(c)}
                      className={`h-7 w-7 rounded-lg border-2 ${
                        newColor === c ? 'border-white scale-105' : 'border-transparent'
                      }`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-gray-300">Description</label>
                <textarea
                  rows={2}
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  placeholder="Responsibilities and analytical focus..."
                  className="w-full rounded-lg border border-white/10 bg-[#0D0F14] px-3 py-2 text-sm text-white outline-none focus:border-[#FF5A1F]"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCreateModalOpen(false)}
                  className="rounded-lg border border-white/10 px-4 py-2 text-xs font-medium text-gray-300 hover:bg-white/5"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-[#FF5A1F] px-4 py-2 text-xs font-semibold text-white hover:bg-[#FF703D]"
                >
                  Create Agent
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

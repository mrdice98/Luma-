import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowRight,
  CheckCircle2,
  Lock,
  MessageSquarePlus,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
  ShieldAlert,
  Sparkles,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { useLuma } from '../context/LumaContext';
import type { Agent } from '../types/luma';
import { AgentPromptBar } from './AgentPromptBar';
import { RobotAvatar } from './RobotAvatar';

interface ChatSession {
  id: string;
  title: string;
  color: string;
  chassisStyle: Agent['chassisStyle'];
}

const INITIAL_CHATS: ChatSession[] = [
  {
    id: 'squad-eurusd',
    title: 'EUR/USD Launch Plan',
    color: '#FF5A1F',
    chassisStyle: 'orchestrator',
  },
  {
    id: 'squad-btc',
    title: 'BTC Macro Volatility',
    color: '#F59E0B',
    chassisStyle: 'guardian',
  },
  {
    id: 'squad-all',
    title: 'Desk All-Hands',
    color: '#8B5CF6',
    chassisStyle: 'forge',
  },
];

const COLOR_PRESETS = ['#FF5A1F', '#38BDF8', '#10B981', '#8B5CF6', '#F59E0B', '#FF0055'];

export const AgentChatSection: React.FC = () => {
  const {
    agents,
    providers,
    messages,
    sendUserPromptToLuma,
    deleteChannelMessages,
    approveRecommendation,
    rejectRecommendation,
    createAgent,
    setSelectedAgentId,
    isOrchestrating,
    safety,
  } = useLuma();

  const [chatSessions, setChatSessions] = useState<ChatSession[]>(INITIAL_CHATS);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [selection, setSelection] = useState<{ kind: 'agent' | 'chat'; id: string }>({
    kind: 'agent',
    id: 'luma',
  });
  const [searchQuery, setSearchQuery] = useState('');
  const [prompt, setPrompt] = useState('');

  // Create New Agent modal state
  const [createAgentOpen, setCreateAgentOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newRole, setNewRole] = useState('Specialist Analyst');
  const [newColor, setNewColor] = useState('#38BDF8');
  const [newProviderId, setNewProviderId] = useState('google');

  const streamContainerRef = useRef<HTMLDivElement | null>(null);
  const streamEndRef = useRef<HTMLDivElement | null>(null);
  const [showScrollDown, setShowScrollDown] = useState(false);

  const lumaAgent = agents.find((a) => a.id === 'luma') ?? agents[0];

  // Channel ID mapping for agents vs chat sessions
  const activeChannelId = useMemo(() => {
    if (selection.kind === 'chat') return selection.id;
    if (selection.id === 'luma') return 'squad-eurusd';
    return `agent-${selection.id}`;
  }, [selection]);

  const activeAgent = useMemo(() => {
    if (selection.kind === 'agent') {
      return agents.find((a) => a.id === selection.id) ?? lumaAgent;
    }
    return lumaAgent;
  }, [selection, agents, lumaAgent]);

  const activeHeader = useMemo(() => {
    if (selection.kind === 'agent') {
      return {
        title: activeAgent.name,
        color: activeAgent.color,
        chassisStyle: activeAgent.chassisStyle,
        modelId: activeAgent.modelId,
      };
    }
    const chat = chatSessions.find((c) => c.id === selection.id) ?? chatSessions[0];
    return {
      title: chat.title,
      color: chat.color,
      chassisStyle: chat.chassisStyle,
      modelId: lumaAgent.modelId,
    };
  }, [selection, activeAgent, chatSessions, lumaAgent]);

  const threadMessages = useMemo(() => {
    if (activeChannelId === 'squad-all') return messages;
    return messages.filter((m) => m.channelId === activeChannelId);
  }, [messages, activeChannelId]);

  const filteredAgents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return agents;
    return agents.filter((a) => a.name.toLowerCase().includes(q));
  }, [agents, searchQuery]);

  const filteredChats = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return chatSessions;
    return chatSessions.filter((c) => c.title.toLowerCase().includes(q));
  }, [chatSessions, searchQuery]);

  const lastMessage = threadMessages[threadMessages.length - 1];
  const isWaitingFirstToken =
    isOrchestrating && (!lastMessage || lastMessage.senderId === 'user');

  useEffect(() => {
    const el = streamContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    if (distanceFromBottom < 140) {
      el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
      setShowScrollDown(false);
    }
  }, [threadMessages.length, lastMessage?.content, activeChannelId]);

  const handleChatScroll = () => {
    const el = streamContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    setShowScrollDown(distanceFromBottom > 80);
  };

  const scrollToLatest = () => {
    const el = streamContainerRef.current;
    if (el) {
      el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
    } else {
      streamEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
    setShowScrollDown(false);
  };

  const handleNewChat = () => {
    const id = `chat-${Date.now()}`;
    const num = chatSessions.filter((c) => c.id.startsWith('chat-')).length + 1;
    const newSession: ChatSession = {
      id,
      title: `Chat #${num}`,
      color: '#FF5A1F',
      chassisStyle: 'orchestrator',
    };
    setChatSessions((prev) => [newSession, ...prev]);
    setSelection({ kind: 'chat', id });
  };

  const handleDeleteChat = (chatId: string) => {
    const remaining = chatSessions.filter((c) => c.id !== chatId);
    setChatSessions(remaining);
    deleteChannelMessages(chatId);
    if (selection.kind === 'chat' && selection.id === chatId) {
      if (remaining.length > 0) {
        setSelection({ kind: 'chat', id: remaining[0].id });
      } else {
        setSelection({ kind: 'agent', id: lumaAgent.id });
      }
    }
  };

  const handleCreateAgent = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    const prov = providers.find((p) => p.id === newProviderId) ?? providers[0];
    const created = createAgent({
      name: newName.trim().toUpperCase(),
      role: newRole.trim() || 'Specialist Agent',
      description: 'Custom trading specialist agent.',
      color: newColor,
      accentColor: newColor,
      chassisStyle: 'scout',
      status: 'online',
      expression: 'normal',
      providerId: prov.id,
      modelId: prov.defaultModel,
      connectionStatus: 'ready',
      executionPermitted: false,
      responsibilities: ['Market research', 'Strategy evaluation'],
      winContribution: 0,
    });
    setNewName('');
    setCreateAgentOpen(false);
    setSelectedAgentId(created.id);
    setSelection({ kind: 'agent', id: created.id });
  };

  const handleSend = (text: string) => {
    const targetAgentId = selection.kind === 'agent' ? selection.id : 'luma';
    sendUserPromptToLuma(text, activeChannelId, targetAgentId);
    setPrompt('');
    requestAnimationFrame(() => scrollToLatest());
  };

  return (
    <section className="flex h-[calc(100vh-8.5rem)] min-h-[520px] flex-col rounded-2xl border border-white/10 bg-[#121014] overflow-hidden shadow-[0_20px_50px_rgba(13,3,3,0.18)]">
      {/* Grok-Bot Style Top Tab Strip */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] bg-[#0D0303] px-4 py-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => setSidebarOpen((v) => !v)}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-[#18151B] text-[#B6C7D6] hover:border-[#BBEF1F]/50 hover:text-[#EFF8FF] transition-colors"
            aria-label={sidebarOpen ? 'Close sidebar' : 'Open sidebar'}
            title={sidebarOpen ? 'Close sidebar' : 'Open sidebar'}
          >
            {sidebarOpen ? (
              <PanelLeftClose className="h-4 w-4" />
            ) : (
              <PanelLeftOpen className="h-4 w-4" />
            )}
          </button>
          <div className="flex items-center gap-2 rounded-lg border border-white/10 bg-[#18151B] px-3 py-1.5">
            <RobotAvatar
              color={activeHeader.color}
              chassisStyle={activeHeader.chassisStyle}
              expression={isOrchestrating ? 'working' : 'normal'}
              size="xs"
            />
            <span className="text-xs font-semibold text-[#EFF8FF] truncate">
              {activeHeader.title}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setCreateAgentOpen(true)}
            className="flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1.5 text-xs font-medium text-[#B6C7D6] hover:border-[#BBEF1F]/50 hover:text-[#BBEF1F] transition-colors"
            title="Create New Agent"
          >
            <Plus className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Add Agent</span>
          </button>
        </div>

        <div className="flex items-center gap-2.5 text-xs">
          <span className="inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-[#18151B] px-2.5 py-1 font-mono-tabular text-[11px] text-[#EFF8FF]">
            <Sparkles className="h-3 w-3 text-[#BBEF1F]" />
            {activeHeader.modelId}
          </span>
          <span
            className={`flex items-center gap-1.5 text-[11px] font-medium ${
              isOrchestrating ? 'text-[#BBEF1F]' : 'text-emerald-400'
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                isOrchestrating ? 'bg-[#BBEF1F] animate-pulse' : 'bg-emerald-400'
              }`}
            />
            {isOrchestrating ? 'Typing...' : 'Live'}
          </span>
        </div>
      </div>

      {/* Full-Screen Main Split: Collapsible Left Agents & Chat Rail + Right Real-Time Chat Stream */}
      <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-12 overflow-hidden">
        {/* Left Rail: Agents (Name Only) & Chat */}
        {sidebarOpen && (
          <aside className="chat-scroller min-h-0 max-h-56 lg:max-h-none lg:col-span-3 xl:col-span-3 border-b lg:border-b-0 lg:border-r border-white/[0.08] bg-[#141217] p-3 flex flex-col gap-3 overflow-y-auto">
            {/* Search + Add Agent + Close Sidebar Button */}
            <div className="flex items-center gap-1.5">
              <div className="relative flex-1">
                <Search className="absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#7B8D9E]" />
                <input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search"
                  className="w-full rounded-lg border border-white/10 bg-[#1B1820] py-1.5 pr-2.5 pl-8 text-xs text-[#EFF8FF] placeholder-[#7B8D9E] outline-none focus:border-[#FF0055]/60"
                />
              </div>
              <button
                type="button"
                onClick={() => setCreateAgentOpen(true)}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-[#1B1820] text-[#EFF8FF] hover:border-[#BBEF1F]/50 hover:text-[#BBEF1F] transition-colors"
                aria-label="Create new agent"
                title="Create new agent"
              >
                <Plus className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setSidebarOpen(false)}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-[#1B1820] text-[#9EB2C4] hover:border-white/25 hover:text-[#EFF8FF] transition-colors"
                aria-label="Close sidebar"
                title="Close sidebar"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

          {/* Agents Section — Name Only */}
          <div className="space-y-1">
            <div className="px-1.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-[#9EB2C4]">
              Agents
            </div>

            {filteredAgents.map((agent) => {
              const isSelected = selection.kind === 'agent' && selection.id === agent.id;
              return (
                <button
                  key={agent.id}
                  type="button"
                  onClick={() => {
                    setSelectedAgentId(agent.id);
                    setSelection({ kind: 'agent', id: agent.id });
                  }}
                  className={`flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left transition-colors ${
                    isSelected
                      ? 'bg-[#221F28] border border-white/12 text-[#EFF8FF]'
                      : 'border border-transparent text-[#B6C7D6] hover:bg-white/[0.04] hover:text-[#EFF8FF]'
                  }`}
                >
                  <RobotAvatar
                    color={agent.color}
                    chassisStyle={agent.chassisStyle}
                    expression={isSelected && isOrchestrating ? 'working' : agent.expression}
                    paused={agent.status === 'paused'}
                    size="sm"
                  />
                  <span className="truncate text-xs font-semibold">{agent.name}</span>
                </button>
              );
            })}
          </div>

          {/* Chat Section (formerly Sessions) */}
          <div className="space-y-1 border-t border-white/[0.07] pt-2.5">
            <div className="flex items-center justify-between px-1.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-[#9EB2C4]">
              <span>Chat</span>
              <button
                type="button"
                onClick={handleNewChat}
                className="flex h-6 w-6 items-center justify-center rounded-md text-[#9EB2C4] hover:bg-white/10 hover:text-[#BBEF1F] transition-colors"
                aria-label="New chat"
                title="New chat"
              >
                <MessageSquarePlus className="h-3.5 w-3.5" />
              </button>
            </div>

            {filteredChats.length === 0 ? (
              <div className="px-2 py-2 text-[11px] text-[#7B8D9E]">
                No chats yet. Click + to start one.
              </div>
            ) : (
              filteredChats.map((chat) => {
                const isSelected = selection.kind === 'chat' && selection.id === chat.id;
                return (
                  <div
                    key={chat.id}
                    className={`group flex w-full items-center gap-1 rounded-xl px-1.5 py-1 transition-colors ${
                      isSelected
                        ? 'bg-[#221F28] border border-white/12 text-[#EFF8FF]'
                        : 'border border-transparent text-[#B6C7D6] hover:bg-white/[0.04] hover:text-[#EFF8FF]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setSelection({ kind: 'chat', id: chat.id })}
                      className="flex min-w-0 flex-1 items-center gap-2.5 px-1 py-1 text-left"
                    >
                      <RobotAvatar
                        color={chat.color}
                        chassisStyle={chat.chassisStyle}
                        expression="normal"
                        size="xs"
                      />
                      <span className="truncate text-xs font-semibold">{chat.title}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteChat(chat.id)}
                      className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[#7B8D9E] opacity-75 hover:bg-rose-500/20 hover:text-rose-400 group-hover:opacity-100 transition-colors"
                      aria-label={`Delete ${chat.title}`}
                      title={`Delete ${chat.title}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </aside>
        )}

        {/* Right Panel: Real-Time Chatbot Stream + Exact Same-Size Prompt Bar */}
        <div
          className={`${
            sidebarOpen ? 'lg:col-span-9 xl:col-span-9' : 'lg:col-span-12 xl:col-span-12'
          } relative flex min-h-0 flex-1 flex-col justify-between overflow-hidden bg-[#121014]`}
        >
          {/* Messages History Area with Smooth Visible Scroller Liner */}
          <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
          <div
            ref={streamContainerRef}
            onScroll={handleChatScroll}
            className="chat-scroller min-h-0 flex-1 space-y-5 overflow-y-auto p-4 sm:p-6"
          >
            {threadMessages.length === 0 ? (
              <div className="flex h-full min-h-[320px] flex-col items-center justify-center text-center px-4">
                <RobotAvatar
                  color={activeHeader.color}
                  chassisStyle={activeHeader.chassisStyle}
                  expression={isOrchestrating ? 'working' : 'normal'}
                  size="lg"
                />
                <h2 className="mt-3 font-display text-3xl font-bold uppercase tracking-wide text-[#EFF8FF]">
                  {activeHeader.title}
                </h2>
              </div>
            ) : (
              threadMessages.map((msg, index) => {
                const isStreamingThisMsg =
                  isOrchestrating &&
                  index === threadMessages.length - 1 &&
                  msg.senderId !== 'user';
                return (
                  <div key={msg.id} className="space-y-3">
                    <div className="flex items-start gap-3">
                      {msg.senderId === 'user' ? (
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#FF0055]/20 border border-[#FF0055]/40 text-[10px] font-bold text-[#EFF8FF]">
                          YOU
                        </div>
                      ) : (
                        <RobotAvatar
                          color={msg.senderColor}
                          expression={isStreamingThisMsg ? 'working' : 'normal'}
                          chassisStyle="orchestrator"
                          size="sm"
                        />
                      )}

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="font-semibold text-[#EFF8FF]">{msg.senderName}</span>
                          <span className="text-[#7B8D9E]">·</span>
                          <span className="font-mono-tabular text-[11px] text-[#7B8D9E]">
                            {msg.timestamp}
                          </span>
                        </div>

                        <p className="mt-1.5 text-sm leading-relaxed text-[#EFF8FF]/95">
                          {msg.content}
                          {isStreamingThisMsg && (
                            <span className="ml-1 inline-block h-3.5 w-1.5 animate-pulse bg-[#BBEF1F] align-middle" />
                          )}
                        </p>

                        {/* Connected App & MCP Tool Traces */}
                        {msg.toolTraces && msg.toolTraces.length > 0 && (
                          <div className="mt-3 rounded-xl border border-white/10 bg-[#0D0303] p-3">
                            <div className="mb-2 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-[#9EB2C4]">
                              <span>Connected App &amp; MCP Tool Execution</span>
                              <span className="font-mono-tabular text-[#BBEF1F]">
                                {msg.toolTraces.length} call{msg.toolTraces.length === 1 ? '' : 's'}
                              </span>
                            </div>
                            <div className="space-y-1.5">
                              {msg.toolTraces.map((trace, tIdx) => (
                                <div
                                  key={`${trace.appId}-${trace.toolName}-${tIdx}`}
                                  className="flex flex-wrap items-start justify-between gap-2 rounded-lg border border-white/8 bg-[#18151B] px-3 py-2 text-xs"
                                >
                                  <div className="min-w-0 flex-1">
                                    <div className="flex items-center gap-2">
                                      <span className="font-semibold text-[#EFF8FF]">
                                        {trace.appName}
                                      </span>
                                      <span className="text-[#7B8D9E]">·</span>
                                      <code className="font-mono-tabular text-[11px] text-[#38BDF8]">
                                        {trace.toolName}
                                      </code>
                                    </div>
                                    <p className="mt-0.5 text-[11px] text-[#B6C7D6] leading-relaxed">
                                      {trace.summary}
                                    </p>
                                  </div>
                                  <span
                                    className={`font-mono-tabular text-[11px] font-semibold ${
                                      trace.status === 'success' ? 'text-emerald-400' : 'text-rose-400'
                                    }`}
                                  >
                                    {trace.status === 'success' ? 'OK' : 'ERR'}
                                  </span>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* Workflow Pipeline Card */}
                        {msg.workflowSteps && (
                          <div className="mt-3 rounded-xl border border-white/10 bg-[#0D0303] p-3.5">
                            <div className="mb-2.5 flex items-center justify-between text-xs">
                              <span className="font-semibold text-[#EFF8FF]">
                                Multi-Agent Workflow Pipeline
                              </span>
                              <span className="text-[11px] text-[#7B8D9E]">
                                Sequential + Risk Gate
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                              {msg.workflowSteps.map((step, i) => (
                                <React.Fragment key={step.id}>
                                  <button
                                    type="button"
                                    onClick={() => setSelectedAgentId(step.agentId)}
                                    className={`rounded-lg border px-2.5 py-2 text-left transition-colors ${
                                      step.status === 'blocked'
                                        ? 'border-amber-500/35 bg-amber-500/10 text-amber-200'
                                        : 'border-white/10 bg-[#18151B] text-[#EFF8FF] hover:border-[#BBEF1F]/50'
                                    }`}
                                  >
                                    <div className="flex items-center gap-1.5 text-[11px] font-semibold">
                                      <span>{step.agentName}</span>
                                      {step.status === 'blocked' ? (
                                        <Lock className="h-3 w-3 text-amber-400" />
                                      ) : (
                                        <CheckCircle2 className="h-3 w-3 text-[#BBEF1F]" />
                                      )}
                                    </div>
                                    <div className="mt-0.5 text-[10px] text-[#9EB2C4]">
                                      {step.label}
                                    </div>
                                  </button>
                                  {i < msg.workflowSteps!.length - 1 && (
                                    <ArrowRight className="h-3.5 w-3.5 shrink-0 text-[#7B8D9E]" />
                                  )}
                                </React.Fragment>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* Structured Evaluation Table */}
                        {msg.tableData && (
                          <div className="mt-3 overflow-x-auto rounded-xl border border-white/10 bg-[#0D0303]">
                            <table className="w-full text-left text-xs">
                              <thead>
                                <tr className="border-b border-white/8 text-[#9EB2C4]">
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
                                            ? 'font-semibold text-[#EFF8FF]'
                                            : cIdx === 2
                                            ? 'font-mono-tabular text-[#BBEF1F]'
                                            : 'text-[#B6C7D6]'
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
                          <div className="mt-3 rounded-xl border border-white/12 bg-[#18151B] p-4">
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
                                <span className="font-display text-base font-bold text-[#EFF8FF]">
                                  {msg.recommendation.symbol}
                                </span>
                                <span className="text-xs text-[#9EB2C4]">
                                  Confidence {msg.recommendation.confidence}%
                                </span>
                              </div>
                              <span className="font-mono-tabular text-xs text-[#9EB2C4]">
                                R:R {msg.recommendation.riskReward}
                              </span>
                            </div>

                            <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4 font-mono-tabular text-xs">
                              <div>
                                <div className="text-[11px] text-[#7B8D9E]">Entry</div>
                                <div className="font-semibold text-[#EFF8FF]">
                                  {msg.recommendation.entry}
                                </div>
                              </div>
                              <div>
                                <div className="text-[11px] text-[#7B8D9E]">Stop-Loss</div>
                                <div className="font-semibold text-rose-400">
                                  {msg.recommendation.stopLoss}
                                </div>
                              </div>
                              <div>
                                <div className="text-[11px] text-[#7B8D9E]">Take-Profit</div>
                                <div className="font-semibold text-emerald-400">
                                  {msg.recommendation.takeProfit}
                                </div>
                              </div>
                              <div>
                                <div className="text-[11px] text-[#7B8D9E]">Risk / Size</div>
                                <div className="font-semibold text-[#EFF8FF]">
                                  {msg.recommendation.riskPercent}% · {msg.recommendation.positionSize}
                                </div>
                              </div>
                            </div>

                            <p className="mt-2.5 text-xs leading-relaxed text-[#9EB2C4]">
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
                                      className="flex items-center gap-1 rounded-lg border border-white/10 px-3 py-1.5 text-xs font-medium text-[#B6C7D6] hover:bg-white/5"
                                    >
                                      <XCircle className="h-3.5 w-3.5" />
                                      <span>Decline</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => approveRecommendation(msg.id)}
                                      disabled={safety.emergencyStopped}
                                      className="flex items-center gap-1 rounded-lg bg-[#FF0055] px-3 py-1.5 text-xs font-semibold text-[#EFF8FF] hover:bg-[#BBEF1F] hover:text-[#0D0303] disabled:opacity-40 transition-colors"
                                    >
                                      <CheckCircle2 className="h-3.5 w-3.5" />
                                      <span>Approve Paper Trade</span>
                                    </button>
                                  </div>
                                </>
                              ) : (
                                <div className="text-xs font-medium text-[#B6C7D6]">
                                  Status:{' '}
                                  <span
                                    className={
                                      msg.recommendation.status === 'approved_paper'
                                        ? 'text-emerald-400'
                                        : 'text-[#9EB2C4]'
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
                );
              })
            )}

            {/* Live Typing Indicator while waiting for initial stream chunk */}
            {isWaitingFirstToken && (
              <div className="flex items-center gap-3">
                <RobotAvatar
                  color={activeHeader.color}
                  chassisStyle={activeHeader.chassisStyle}
                  expression="working"
                  size="sm"
                />
                <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-[#18151B] px-3.5 py-2 text-xs text-[#B6C7D6]">
                  <span>{activeHeader.title} is typing</span>
                  <span className="flex gap-1">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#BBEF1F] animate-bounce" />
                    <span className="h-1.5 w-1.5 rounded-full bg-[#BBEF1F] animate-bounce [animation-delay:120ms]" />
                    <span className="h-1.5 w-1.5 rounded-full bg-[#BBEF1F] animate-bounce [animation-delay:240ms]" />
                  </span>
                </div>
              </div>
            )}

            <div ref={streamEndRef} />
          </div>

          {showScrollDown && (
            <button
              type="button"
              onClick={scrollToLatest}
              className="absolute right-6 bottom-4 z-20 flex items-center gap-1.5 rounded-full border border-white/15 bg-[#18151B]/95 px-3 py-1.5 text-[11px] font-medium text-[#EFF8FF] shadow-lg backdrop-blur hover:border-[#BBEF1F]/60 hover:text-[#BBEF1F] transition-colors"
              aria-label="Scroll to latest messages"
            >
              <ArrowDown className="h-3.5 w-3.5" />
              <span>Latest</span>
            </button>
          )}
          </div>

          {/* Exact Same-Size Prompt Bar Pinned at Bottom */}
          <div className="shrink-0 border-t border-white/[0.08] bg-[#121014] px-4 py-4">
            <AgentPromptBar
              value={prompt}
              onChange={setPrompt}
              onSubmit={handleSend}
              targetAgentId={activeAgent.id}
              placeholder={`Message ${activeHeader.title} in real time...`}
            />
          </div>
        </div>
      </div>

      {/* Create New Agent Modal */}
      {createAgentOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          onClick={() => setCreateAgentOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-white/15 bg-[#121014] p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/8 pb-3">
              <h3 className="font-display text-xl font-bold uppercase tracking-wide text-[#EFF8FF]">
                Create New Agent
              </h3>
              <button
                type="button"
                onClick={() => setCreateAgentOpen(false)}
                className="text-[#9EB2C4] hover:text-[#EFF8FF]"
                aria-label="Close modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleCreateAgent} className="mt-4 space-y-4">
              <div>
                <label className="mb-1 block text-xs font-medium text-[#B6C7D6]">Agent Name</label>
                <input
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="e.g. NOVA"
                  className="w-full rounded-lg border border-white/10 bg-[#0D0303] px-3 py-2 text-sm text-[#EFF8FF] outline-none focus:border-[#FF0055]"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#B6C7D6]">Role</label>
                <input
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value)}
                  placeholder="e.g. Crypto Scalper"
                  className="w-full rounded-lg border border-white/10 bg-[#0D0303] px-3 py-2 text-sm text-[#EFF8FF] outline-none focus:border-[#FF0055]"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#B6C7D6]">AI Provider</label>
                <select
                  value={newProviderId}
                  onChange={(e) => setNewProviderId(e.target.value)}
                  className="w-full rounded-lg border border-white/10 bg-[#0D0303] px-3 py-2 text-sm text-[#EFF8FF] outline-none focus:border-[#FF0055]"
                >
                  {providers.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.defaultModel})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#B6C7D6]">Color</label>
                <div className="flex items-center gap-2">
                  {COLOR_PRESETS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setNewColor(c)}
                      className={`h-7 w-7 rounded-lg border-2 ${
                        newColor === c ? 'border-[#EFF8FF] scale-105' : 'border-transparent'
                      }`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCreateAgentOpen(false)}
                  className="rounded-lg border border-white/10 px-4 py-2 text-xs font-medium text-[#B6C7D6] hover:bg-white/5"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-[#FF0055] px-4 py-2 text-xs font-semibold text-[#EFF8FF] hover:bg-[#BBEF1F] hover:text-[#0D0303] transition-colors"
                >
                  Create Agent
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
};

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUp,
  Brain,
  Check,
  ChevronDown,
  Eye,
  RefreshCw,
  Search,
  Sliders,
  Sparkles,
  Wrench,
} from 'lucide-react';
import { useLuma } from '../context/LumaContext';
import { DiscoveredModelMeta } from '../types/luma';

interface AgentPromptBarProps {
  value: string;
  onChange: (val: string) => void;
  onSubmit: (prompt: string) => void;
  targetAgentId?: string;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
}

function formatContextWindow(tokens?: number): string | null {
  if (!tokens || tokens <= 0) return null;
  if (tokens >= 1_000_000) return `${(tokens / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  return `${Math.round(tokens / 1000)}K`;
}

export const AgentPromptBar: React.FC<AgentPromptBarProps> = ({
  value,
  onChange,
  onSubmit,
  targetAgentId = 'luma',
  placeholder = 'Ask Agent LUMA to analyze EUR/USD, scout BTC momentum, or evaluate portfolio risk...',
  disabled = false,
  className = '',
}) => {
  const {
    agents,
    providers,
    updateAgent,
    isOrchestrating,
    isSyncingProviders,
    refreshProvidersFromServer,
    setActivePage,
  } = useLuma();
  const [modelOpen, setModelOpen] = useState(false);
  const [modelSearch, setModelSearch] = useState('');
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const nextHeight = Math.min(240, Math.max(48, el.scrollHeight));
    el.style.height = `${nextHeight}px`;
  }, [value]);

  const activeAgent = agents.find((a) => a.id === targetAgentId) ?? agents[0];

  const providerGroups = useMemo(() => {
    const q = modelSearch.trim().toLowerCase();
    const sorted = [...providers].sort((a, b) => {
      if (a.status === 'connected' && b.status !== 'connected') return -1;
      if (b.status === 'connected' && a.status !== 'connected') return 1;
      return a.name.localeCompare(b.name);
    });

    return sorted
      .map((prov) => {
        const metaList: DiscoveredModelMeta[] =
          prov.discoveredModelsMeta && prov.discoveredModelsMeta.length > 0
            ? prov.discoveredModelsMeta
            : prov.models.map((id) => ({ id, providerId: prov.id } as DiscoveredModelMeta));

        const filteredModels = q
          ? metaList.filter(
              (m) =>
                m.id.toLowerCase().includes(q) ||
                prov.name.toLowerCase().includes(q) ||
                prov.id.toLowerCase().includes(q)
            )
          : metaList;

        return {
          prov,
          models: filteredModels,
        };
      })
      .filter((g) => g.models.length > 0 || (q && g.prov.name.toLowerCase().includes(q)));
  }, [providers, modelSearch]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!value.trim() || isOrchestrating || disabled) return;
    onSubmit(value);
  };

  return (
    <form
      onSubmit={handleSubmit}
      className={`mx-auto w-full max-w-3xl rounded-2xl border border-white/12 bg-black p-3 text-left shadow-[0_12px_40px_rgba(0,0,0,0.55)] focus-within:border-[#FF0055]/65 transition-colors ${className}`}
    >
      <textarea
        ref={textareaRef}
        rows={1}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            handleSubmit(e);
          }
        }}
        placeholder={placeholder}
        className="chat-scroller min-h-[48px] max-h-[240px] w-full resize-none overflow-y-auto bg-transparent px-2 py-1 text-sm leading-relaxed text-[#EFF8FF] placeholder-[#7B8D9E] outline-none transition-[height] duration-150 ease-out"
      />

      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.07] pt-2.5">
        <div className="flex flex-wrap items-center gap-2">
          {/* OpenCode-style Model Selector */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setModelOpen((v) => !v)}
              className="flex items-center gap-2 rounded-lg border border-white/12 bg-[#18151B] px-2.5 py-1.5 text-xs font-medium text-[#EFF8FF] hover:border-[#BBEF1F]/50 transition-colors"
            >
              <Sparkles className="h-3.5 w-3.5 text-[#BBEF1F]" />
              <span className="max-w-[185px] truncate font-mono-tabular">
                {activeAgent?.modelId || 'Select Model'}
              </span>
              <ChevronDown className="h-3.5 w-3.5 text-[#9EB2C4]" />
            </button>

            {modelOpen && (
              <div className="absolute left-0 bottom-full z-40 mb-2 w-96 rounded-xl border border-white/12 bg-[#121014] p-2 shadow-2xl">
                <div className="flex items-center justify-between px-2 py-1.5 border-b border-white/[0.07]">
                  <span className="font-display text-[11px] font-semibold uppercase tracking-wider text-[#BBEF1F]">
                    Switch Model ({activeAgent?.name})
                  </span>
                  <button
                    type="button"
                    onClick={() => void refreshProvidersFromServer()}
                    disabled={isSyncingProviders}
                    className="flex items-center gap-1 rounded-md border border-white/10 bg-[#18151B] px-2 py-0.5 text-[10px] font-medium text-[#B6C7D6] hover:border-[#BBEF1F]/50 hover:text-[#EFF8FF]"
                    title="Refresh discovered model catalogs"
                  >
                    <RefreshCw className={`h-2.5 w-2.5 ${isSyncingProviders ? 'animate-spin' : ''}`} />
                    <span>Refresh</span>
                  </button>
                </div>

                {/* Search Input */}
                <div className="relative my-2">
                  <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-[#7B8D9E]" />
                  <input
                    type="text"
                    value={modelSearch}
                    onChange={(e) => setModelSearch(e.target.value)}
                    placeholder="Search models or providers..."
                    className="w-full rounded-lg border border-white/10 bg-[#18151B] py-1.5 pl-8 pr-2.5 text-xs text-[#EFF8FF] placeholder-[#7B8D9E] outline-none focus:border-[#BBEF1F]/50"
                  />
                </div>

                <div className="max-h-72 overflow-y-auto py-1 space-y-2 pr-1">
                  {providerGroups.length === 0 ? (
                    <div className="px-3 py-4 text-center text-xs text-[#7B8D9E]">
                      No matching models found. Connect a provider in AI Providers to discover models.
                    </div>
                  ) : (
                    providerGroups.map(({ prov, models }) => (
                      <div key={prov.id} className="space-y-0.5">
                        <div className="flex items-center justify-between px-2 pt-1 text-[10px] font-semibold uppercase tracking-wider text-[#7B8D9E]">
                          <span>{prov.name}</span>
                          <span
                            className={
                              prov.status === 'connected'
                                ? 'text-emerald-400'
                                : prov.status === 'error'
                                ? 'text-rose-400'
                                : 'text-amber-400/80'
                            }
                          >
                            {prov.status === 'connected'
                              ? `Connected (${models.length})`
                              : prov.status === 'error'
                              ? 'Auth Error'
                              : 'Not Connected'}
                          </span>
                        </div>
                        {models.map((m) => {
                          const active =
                            activeAgent?.providerId === prov.id && activeAgent?.modelId === m.id;
                          const ctx = formatContextWindow(m.contextWindow);
                          return (
                            <button
                              key={`${prov.id}-${m.id}`}
                              type="button"
                              onClick={() => {
                                if (activeAgent) {
                                  updateAgent(activeAgent.id, {
                                    providerId: prov.id,
                                    modelId: m.id,
                                  });
                                }
                                setModelOpen(false);
                              }}
                              className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors ${
                                active
                                  ? 'bg-[#FF0055]/20 text-[#EFF8FF]'
                                  : 'text-[#B6C7D6] hover:bg-white/5 hover:text-[#EFF8FF]'
                              }`}
                            >
                              <div className="min-w-0 flex-1">
                                <div className="truncate font-mono-tabular text-[11px]">{m.id}</div>
                                <div className="mt-0.5 flex items-center gap-1.5 text-[9px] text-[#7B8D9E]">
                                  {ctx && (
                                    <span className="rounded bg-white/6 px-1 py-0.2 font-mono-tabular text-[#9EB2C4]">
                                      {ctx}
                                    </span>
                                  )}
                                  {m.capabilities?.vision && (
                                    <span className="inline-flex items-center gap-0.5 text-sky-400" title="Vision">
                                      <Eye className="h-2.5 w-2.5" />
                                    </span>
                                  )}
                                  {m.capabilities?.reasoning && (
                                    <span className="inline-flex items-center gap-0.5 text-violet-400" title="Reasoning">
                                      <Brain className="h-2.5 w-2.5" />
                                    </span>
                                  )}
                                  {m.capabilities?.tools && (
                                    <span className="inline-flex items-center gap-0.5 text-emerald-400" title="Tool Calling">
                                      <Wrench className="h-2.5 w-2.5" />
                                    </span>
                                  )}
                                </div>
                              </div>
                              {active && <Check className="h-3.5 w-3.5 shrink-0 text-[#BBEF1F]" />}
                            </button>
                          );
                        })}
                      </div>
                    ))
                  )}
                </div>

                <div className="mt-1 border-t border-white/[0.07] pt-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setModelOpen(false);
                      setActivePage('ai-providers');
                    }}
                    className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-[11px] font-medium text-[#9EB2C4] hover:bg-white/5 hover:text-[#BBEF1F] transition-colors"
                  >
                    <span className="flex items-center gap-1.5">
                      <Sliders className="h-3 w-3" />
                      <span>Manage AI Providers & API Keys</span>
                    </span>
                    <span className="text-[10px] text-[#7B8D9E]">→</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          <span className="hidden sm:inline-flex items-center rounded-md bg-white/[0.05] px-2 py-1 text-[11px] font-medium text-[#9EB2C4]">
            {activeAgent?.name} · {activeAgent?.role}
          </span>
        </div>

        <button
          type="submit"
          disabled={!value.trim() || isOrchestrating || disabled}
          aria-label="Send prompt"
          className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#FF0055] text-[#EFF8FF] shadow-[0_0_20px_rgba(255,0,85,0.45)] hover:bg-[#FF2A70] disabled:opacity-35 disabled:shadow-none transition-all"
        >
          <ArrowUp className={`h-4 w-4 ${isOrchestrating ? 'animate-pulse' : ''}`} />
        </button>
      </div>
    </form>
  );
};

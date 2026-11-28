import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Bot,
  Brain,
  CandlestickChart,
  Cpu,
  LayoutDashboard,
  LineChart,
  OctagonAlert,
  Plug,
  Search,
  ShieldAlert,
  Sparkles,
  Store,
  Wallet,
} from 'lucide-react';
import { useLuma } from '../context/LumaContext';
import type { PageId } from '../types/luma';

const NAV_COMMANDS: { id: PageId; label: string; group: string; icon: React.ReactNode }[] = [
  { id: 'overview', label: 'Agent', group: 'Navigate', icon: <LayoutDashboard className="h-4 w-4" /> },
  { id: 'terminal', label: 'Market', group: 'Navigate', icon: <CandlestickChart className="h-4 w-4" /> },
  { id: 'wallet', label: 'Wallet', group: 'Navigate', icon: <Wallet className="h-4 w-4" /> },
  { id: 'bots', label: 'My Bots', group: 'Navigate', icon: <Bot className="h-4 w-4" /> },
  { id: 'bot-builder', label: 'Bot Builder', group: 'Navigate', icon: <Sparkles className="h-4 w-4" /> },
  { id: 'agent-workspace', label: 'Agent Workspace (3D)', group: 'Navigate', icon: <Cpu className="h-4 w-4" /> },
  { id: 'strategies', label: 'Strategies', group: 'Navigate', icon: <Activity className="h-4 w-4" /> },
  { id: 'signals', label: 'Signals', group: 'Navigate', icon: <Activity className="h-4 w-4" /> },
  { id: 'portfolio', label: 'Portfolio', group: 'Navigate', icon: <LineChart className="h-4 w-4" /> },
  { id: 'positions', label: 'Open Positions', group: 'Navigate', icon: <Activity className="h-4 w-4" /> },
  { id: 'orders', label: 'Orders', group: 'Navigate', icon: <Activity className="h-4 w-4" /> },
  { id: 'backtesting', label: 'Backtesting', group: 'Navigate', icon: <LineChart className="h-4 w-4" /> },
  { id: 'paper-trading', label: 'Paper Trading', group: 'Navigate', icon: <ShieldAlert className="h-4 w-4" /> },
  { id: 'ai-providers', label: 'AI Providers', group: 'Navigate', icon: <Cpu className="h-4 w-4" /> },
  { id: 'integrations', label: 'Integrations', group: 'Navigate', icon: <Plug className="h-4 w-4" /> },
  { id: 'mcp-marketplace', label: 'MCP Marketplace', group: 'Navigate', icon: <Store className="h-4 w-4" /> },
  { id: 'activity-logs', label: 'Agent Memory & Skills', group: 'Navigate', icon: <Brain className="h-4 w-4" /> },
  { id: 'settings', label: 'Settings & Safety', group: 'Navigate', icon: <ShieldAlert className="h-4 w-4" /> },
];

export const CommandPalette: React.FC = () => {
  const {
    commandPaletteOpen,
    setCommandPaletteOpen,
    setActivePage,
    markets,
    setSelectedSymbol,
    bots,
    setSelectedBotId,
    triggerEmergencyStop,
    sendUserPromptToLuma,
  } = useLuma();

  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (commandPaletteOpen) {
      setQuery('');
      setActiveIndex(0);
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [commandPaletteOpen]);

  const items = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list: {
      key: string;
      label: string;
      subtitle: string;
      icon: React.ReactNode;
      action: () => void;
    }[] = [];

    NAV_COMMANDS.forEach((cmd) => {
      if (!q || cmd.label.toLowerCase().includes(q)) {
        list.push({
          key: `nav-${cmd.id}`,
          label: cmd.label,
          subtitle: 'Go to page',
          icon: cmd.icon,
          action: () => setActivePage(cmd.id),
        });
      }
    });

    markets.forEach((m) => {
      if (!q || m.symbol.toLowerCase().includes(q) || m.name.toLowerCase().includes(q)) {
        list.push({
          key: `mkt-${m.symbol}`,
          label: `Open ${m.symbol} in Market`,
          subtitle: `${m.category} · ${m.price.toFixed(m.decimals)} (${m.changePercent >= 0 ? '+' : ''}${m.changePercent}%)`,
          icon: <LineChart className="h-4 w-4 text-[#FF5A1F]" />,
          action: () => {
            setSelectedSymbol(m.symbol);
            setActivePage('terminal');
          },
        });
      }
    });

    bots.forEach((b) => {
      if (!q || b.name.toLowerCase().includes(q)) {
        list.push({
          key: `bot-${b.id}`,
          label: `Inspect Bot: ${b.name}`,
          subtitle: `${b.marketCategory} · ${b.status}`,
          icon: <Bot className="h-4 w-4 text-emerald-400" />,
          action: () => {
            setSelectedBotId(b.id);
            setActivePage('bots');
          },
        });
      }
    });

    if (!q || 'analyze eur/usd'.includes(q) || 'luma'.includes(q)) {
      list.push({
        key: 'cmd-luma-eurusd',
        label: 'Ask LUMA Squad to analyze EUR/USD',
        subtitle: 'Run Scout, Forge, Pulse & Guardian without executing a trade',
        icon: <Sparkles className="h-4 w-4 text-[#FF5A1F]" />,
        action: () => {
          setActivePage('agent-workspace');
          sendUserPromptToLuma(
            'Analyze EUR/USD, ask Scout to research market conditions, Forge to prepare a strategy, Pulse to identify opportunities, and Guardian to evaluate risk. Give me a recommendation without executing a trade.',
            'squad-eurusd'
          );
        },
      });
    }

    if (!q || 'emergency stop'.includes(q) || 'halt'.includes(q)) {
      list.push({
        key: 'cmd-estop',
        label: 'Trigger Global Emergency STOP',
        subtitle: 'Immediately stop all bots and lock order execution',
        icon: <OctagonAlert className="h-4 w-4 text-rose-400" />,
        action: () => triggerEmergencyStop(),
      });
    }

    return list.slice(0, 12);
  }, [query, markets, bots]);

  if (!commandPaletteOpen) return null;

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      setCommandPaletteOpen(false);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((i) => Math.min(i + 1, Math.max(items.length - 1, 0)));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter' && items[activeIndex]) {
      e.preventDefault();
      items[activeIndex].action();
      setCommandPaletteOpen(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/70 px-4 pt-20"
      onClick={() => setCommandPaletteOpen(false)}
      role="dialog"
      aria-modal="true"
      aria-label="LUMA Command Palette"
    >
      <div
        className="w-full max-w-xl overflow-hidden rounded-xl border border-white/15 bg-[#12141A] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        <div className="flex items-center gap-3 border-b border-white/10 px-4 py-3">
          <Search className="h-4 w-4 text-gray-400" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            placeholder="Search pages, markets (EUR/USD, BTC/USD), bots, or commands..."
            className="w-full bg-transparent text-sm text-white placeholder-gray-500 outline-none"
          />
          <kbd className="rounded border border-white/10 bg-white/5 px-1.5 py-0.5 text-[11px] text-gray-400">
            ESC
          </kbd>
        </div>

        <div className="max-h-96 overflow-y-auto p-2">
          {items.length === 0 ? (
            <div className="px-4 py-8 text-center text-sm text-gray-500">
              No matching pages, instruments, or commands.
            </div>
          ) : (
            items.map((item, idx) => (
              <button
                key={item.key}
                type="button"
                onClick={() => {
                  item.action();
                  setCommandPaletteOpen(false);
                }}
                onMouseEnter={() => setActiveIndex(idx)}
                className={`flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-left transition-colors ${
                  idx === activeIndex ? 'bg-[#FF5A1F]/15 text-white' : 'text-gray-300 hover:bg-white/5'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="shrink-0 text-gray-400">{item.icon}</span>
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium">{item.label}</div>
                    <div className="truncate text-xs text-gray-500">{item.subtitle}</div>
                  </div>
                </div>
                <span className="ml-3 shrink-0 text-[11px] text-gray-500">Enter</span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
};

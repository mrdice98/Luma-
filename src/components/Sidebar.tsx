import React from 'react';
import {
  Activity,
  BarChart3,
  Bot,
  Brain,
  Briefcase,
  CandlestickChart,
  ChevronLeft,
  ChevronRight,
  Cpu,
  FlaskConical,
  Hammer,
  Layers,
  LayoutDashboard,
  ListOrdered,
  Monitor,
  Plug,
  Radio,
  ScrollText,
  Send,
  Settings,
  ShieldCheck,
  Sparkles,
  Store,
  Wallet,
  Wrench,
  X,
} from 'lucide-react';
import { useLuma } from '../context/LumaContext';
import type { PageId } from '../types/luma';
import { RobotAvatar } from './RobotAvatar';

interface NavGroup {
  title: string;
  items: { id: PageId; label: string; icon: React.ReactNode; badge?: string }[];
}

interface SidebarProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
}) => {
  const { activePage, setActivePage, setSelectedBotId, bots, orders, agents } = useLuma();

  const runningBotsCount = bots.filter((b) => b.status === 'running').length;
  const pendingApprovalCount = orders.filter((o) => o.status === 'awaiting_approval').length;
  const unreadAgents = agents.reduce((acc, a) => acc + a.unreadCount, 0);

  const groups: NavGroup[] = [
    {
      title: 'Command',
      items: [
        { id: 'overview', label: 'Agent', icon: <LayoutDashboard className="h-5 w-5" /> },
        { id: 'terminal', label: 'Market', icon: <CandlestickChart className="h-5 w-5" /> },
        { id: 'wallet', label: 'Wallet', icon: <Wallet className="h-5 w-5" /> },
      ],
    },
    {
      title: 'Agents & Bots',
      items: [
        {
          id: 'agent-workspace',
          label: '3D Workspace',
          icon: <Cpu className="h-5 w-5" />,
          badge: unreadAgents > 0 ? String(unreadAgents) : undefined,
        },
        {
          id: 'bots',
          label: 'My Bots',
          icon: <Bot className="h-5 w-5" />,
          badge: runningBotsCount > 0 ? String(runningBotsCount) : undefined,
        },
        { id: 'bot-builder', label: 'Bot Builder', icon: <Hammer className="h-5 w-5" /> },
        { id: 'strategies', label: 'Strategies', icon: <Layers className="h-5 w-5" /> },
        { id: 'signals', label: 'Signals', icon: <Radio className="h-5 w-5" /> },
      ],
    },
    {
      title: 'Portfolio & Risk',
      items: [
        { id: 'portfolio', label: 'Portfolio', icon: <BarChart3 className="h-5 w-5" /> },
        { id: 'positions', label: 'Positions', icon: <Briefcase className="h-5 w-5" /> },
        {
          id: 'orders',
          label: 'Orders',
          icon: <ListOrdered className="h-5 w-5" />,
          badge: pendingApprovalCount > 0 ? String(pendingApprovalCount) : undefined,
        },
        { id: 'backtesting', label: 'Backtesting', icon: <FlaskConical className="h-5 w-5" /> },
        { id: 'paper-trading', label: 'Paper Mode', icon: <ShieldCheck className="h-5 w-5" /> },
      ],
    },
    {
      title: 'Infrastructure',
      items: [
        { id: 'ai-providers', label: 'AI Providers', icon: <Activity className="h-5 w-5" /> },
        { id: 'integrations', label: 'Integrations', icon: <Plug className="h-5 w-5" /> },
        { id: 'mcp-marketplace', label: 'MCP Store', icon: <Store className="h-5 w-5" /> },
      ],
    },
    {
      title: 'Autonomous & Desktop',
      items: [
        { id: 'computer-control', label: 'Computer Control', icon: <Monitor className="h-5 w-5" /> },
        { id: 'self-repair', label: 'Self-Repair', icon: <Wrench className="h-5 w-5" /> },
        { id: 'memory-center', label: 'Growing Memory', icon: <Brain className="h-5 w-5" /> },
        { id: 'skill-library', label: 'Skill Library', icon: <Sparkles className="h-5 w-5" /> },
        { id: 'telegram-center', label: 'Telegram Remote', icon: <Send className="h-5 w-5" /> },
      ],
    },
    {
      title: 'System',
      items: [
        { id: 'activity-logs', label: 'Audit & Health', icon: <ScrollText className="h-5 w-5" /> },
        { id: 'settings', label: 'Settings', icon: <Settings className="h-5 w-5" /> },
      ],
    },
  ];

  const handleNav = (id: PageId) => {
    if (id !== 'bots') setSelectedBotId(null);
    setActivePage(id);
    onCloseMobile();
  };

  const navContent = (
    <div className="flex h-full flex-col bg-white/65 backdrop-blur-md border-r border-black/10">
      {/* Brand Row */}
      <div className="flex h-14 items-center justify-between border-b border-black/10 px-3">
        <button
          type="button"
          onClick={() => handleNav('overview')}
          className="flex items-center gap-2.5 text-left focus-visible:outline-none"
        >
          <img
            src="/assets/luma-logo.jpg"
            alt="LUMA Logo"
            className="h-8 w-8 rounded-lg object-cover shadow-sm ring-1 ring-black/10 transition-transform hover:scale-105"
          />
          {!collapsed && (
            <span className="font-display text-xl font-bold uppercase tracking-wider text-[#0D0303] whitespace-nowrap">
              LUMA
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={onToggleCollapse}
          className="hidden lg:flex h-8 w-8 items-center justify-center rounded-lg border border-black/12 bg-white/80 text-[#0D0303] hover:border-[#FF0055]/50 hover:text-[#FF0055] transition-colors"
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
        </button>

        <button
          type="button"
          onClick={onCloseMobile}
          className="lg:hidden flex h-8 w-8 items-center justify-center rounded-lg border border-black/12 text-[#0D0303] hover:bg-black/5"
          aria-label="Close navigation menu"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Scrollable Navigation with Larger Framed Icon Buttons & Architectural Contrast */}
      <nav className="flex-1 overflow-y-auto px-2.5 py-3.5 space-y-4" aria-label="Primary Navigation">
        {groups.map((group) => (
          <div key={group.title}>
            {!collapsed && (
              <div className="mb-1.5 px-2 font-display text-[11px] font-semibold uppercase tracking-[0.14em] text-[#475569]">
                {group.title}
              </div>
            )}
            <div className="space-y-1">
              {group.items.map((item) => {
                const isActive =
                  activePage === item.id || (item.id === 'terminal' && activePage === 'markets');
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNav(item.id)}
                    title={collapsed ? item.label : undefined}
                    className={`group flex w-full items-center justify-between rounded-xl px-2 py-1.5 text-[11.5px] font-medium transition-all whitespace-nowrap ${
                      isActive
                        ? 'bg-[#0D0303] text-[#EFF8FF] shadow-[0_8px_20px_rgba(13,3,3,0.18)]'
                        : 'text-[#1E293B] hover:bg-black/[0.06] hover:text-[#0D0303]'
                    }`}
                  >
                    <span className="flex items-center gap-3 min-w-0">
                      <span
                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border transition-colors ${
                          isActive
                            ? 'border-[#FF0055]/75 bg-[#FF0055]/20 text-[#BBEF1F] shadow-[0_0_14px_rgba(255,0,85,0.28)]'
                            : 'border-black/12 bg-white/80 text-[#0D0303] group-hover:border-[#0D0303]/30 group-hover:bg-white'
                        }`}
                      >
                        {item.icon}
                      </span>
                      {!collapsed && (
                        <span
                          className={`truncate tracking-wide ${
                            isActive ? 'text-[#EFF8FF] font-semibold' : 'font-medium'
                          }`}
                        >
                          {item.label}
                        </span>
                      )}
                    </span>
                    {!collapsed && item.badge && (
                      <span
                        className={`ml-1.5 rounded px-1.5 py-0.5 font-mono-tabular text-[10px] font-semibold ${
                          isActive
                            ? 'bg-[#BBEF1F] text-[#0D0303]'
                            : 'bg-[#FF0055] text-[#EFF8FF]'
                        }`}
                      >
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Bottom Open-Source Notice */}
      {!collapsed && (
        <div className="border-t border-black/10 px-3 py-2.5 text-[11px] text-[#475569]">
          <div className="font-semibold text-[#0D0303]">Paper Sandbox</div>
          <div>Live execution locked</div>
        </div>
      )}
    </div>
  );

  return (
    <>
      {/* Desktop Sidebar */}
      <aside
        className={`hidden lg:block shrink-0 transition-all duration-200 ${
          collapsed ? 'w-[72px]' : 'w-[252px]'
        }`}
      >
        <div className="sticky top-0 h-screen">{navContent}</div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-black/50 backdrop-blur-xs" onClick={onCloseMobile} />
          <div className="relative z-10 w-[268px] h-full bg-white">{navContent}</div>
        </div>
      )}
    </>
  );
};

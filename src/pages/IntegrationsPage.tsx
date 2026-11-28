import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Mail,
  RefreshCw,
  Search,
  ShieldCheck,
  Sliders,
  Unplug,
  Wallet,
  Wrench,
} from 'lucide-react';
import { AppLogo } from '../components/AppLogo';
import { ConnectAppDialog } from '../components/ConnectAppDialog';
import {
  ApprovalsAndActivityPanel,
  MT5BridgePanel,
  TelegramSetupPanel,
  TradingViewSetupPanel,
} from '../components/ConnectSetupPanels';
import { GmailWorkspaceModal } from '../components/GmailWorkspaceModal';
import { useLuma } from '../context/LumaContext';
import type {
  BackendRiskConfig,
  BackendTradeApproval,
  ConnectAppCategory,
  ConnectAppItem,
  ToolExecutionLogItem,
} from '../types/luma';

type MarketplaceTab =
  | 'marketplace'
  | 'connected'
  | 'tradingview'
  | 'telegram'
  | 'mt5'
  | 'approvals';

const CONNECT_CATEGORIES: ('All' | ConnectAppCategory)[] = [
  'All',
  'Trading & Brokers',
  'Crypto Exchanges',
  'Market Data',
  'Messaging',
  'Portfolio & Analytics',
  'Automation',
];

export const IntegrationsPage: React.FC = () => {
  const { setActivePage, addLog, refreshTradingAccountsFromServer } = useLuma();

  const [tab, setTab] = useState<MarketplaceTab>('marketplace');
  const [category, setCategory] = useState<'All' | ConnectAppCategory>('All');
  const [search, setSearch] = useState('');
  const [apps, setApps] = useState<ConnectAppItem[]>([]);
  const [approvals, setApprovals] = useState<BackendTradeApproval[]>([]);
  const [toolLogs, setToolLogs] = useState<ToolExecutionLogItem[]>([]);
  const [riskConfig, setRiskConfig] = useState<BackendRiskConfig | null>(null);
  const [activeAppId, setActiveAppId] = useState<string | null>(null);
  const [gmailOpen, setGmailOpen] = useState(false);
  const [syncing, setSyncing] = useState(false);

  const loadConnectState = useCallback(async () => {
    setSyncing(true);
    try {
      const [catRes, apprRes, actRes, riskRes] = await Promise.all([
        fetch('/api/connect/catalog'),
        fetch('/api/connect/approvals'),
        fetch('/api/connect/activity'),
        fetch('/api/connect/risk-config'),
      ]);
      if (catRes.ok) {
        const d = (await catRes.json()) as { apps?: ConnectAppItem[] };
        if (Array.isArray(d.apps)) setApps(d.apps);
      }
      if (apprRes.ok) {
        const d = (await apprRes.json()) as { approvals?: BackendTradeApproval[] };
        if (Array.isArray(d.approvals)) setApprovals(d.approvals);
      }
      if (actRes.ok) {
        const d = (await actRes.json()) as { toolExecutions?: ToolExecutionLogItem[] };
        if (Array.isArray(d.toolExecutions)) setToolLogs(d.toolExecutions);
      }
      if (riskRes.ok) {
        const d = (await riskRes.json()) as { riskConfig?: BackendRiskConfig };
        if (d.riskConfig) setRiskConfig(d.riskConfig);
      }
      await refreshTradingAccountsFromServer();
    } catch {
      // ignore offline error
    } finally {
      setSyncing(false);
    }
  }, [refreshTradingAccountsFromServer]);

  useEffect(() => {
    void loadConnectState();
  }, [loadConnectState]);

  const activeApp = useMemo(
    () => apps.find((a) => a.id === activeAppId) ?? null,
    [apps, activeAppId]
  );

  const connectedApps = useMemo(
    () => apps.filter((a) => a.status === 'connected'),
    [apps]
  );

  const pendingApprovalsCount = useMemo(
    () => approvals.filter((a) => a.status === 'pending').length,
    [approvals]
  );

  const visibleApps = useMemo(() => {
    const q = search.trim().toLowerCase();
    return apps.filter((app) => {
      if (tab === 'connected' && app.status !== 'connected') return false;
      if (tab === 'marketplace' && category !== 'All' && app.category !== category) return false;
      if (
        q &&
        !app.name.toLowerCase().includes(q) &&
        !app.description.toLowerCase().includes(q) &&
        !app.category.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [apps, tab, category, search]);

  const handleOpenApp = (app: ConnectAppItem) => {
    if (app.id === 'gmail') {
      setGmailOpen(true);
      return;
    }
    setActiveAppId(app.id);
  };

  const handleToggleTool = async (appId: string, toolName: string, enabled: boolean) => {
    await fetch(
      `/api/connect/apps/${encodeURIComponent(appId)}/tools/${encodeURIComponent(toolName)}/toggle`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled }),
      }
    );
    await loadConnectState();
  };

  const handleDisconnect = async (appId: string) => {
    await fetch(`/api/connect/apps/${encodeURIComponent(appId)}/disconnect`, {
      method: 'POST',
    });
    addLog({
      actor: appId.toUpperCase(),
      category: 'mcp',
      severity: 'info',
      message: `Disconnected ${appId} and wiped encrypted server credentials`,
      details: 'Tools disabled automatically in LUMA Tool Registry.',
    });
    await loadConnectState();
  };

  const handleApproveTrade = async (id: string) => {
    await fetch(`/api/connect/approvals/${encodeURIComponent(id)}/approve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ approvedBy: 'Luma Dashboard Operator' }),
    });
    await loadConnectState();
  };

  const handleRejectTrade = async (id: string) => {
    await fetch(`/api/connect/approvals/${encodeURIComponent(id)}/reject`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rejectedBy: 'Luma Dashboard Operator' }),
    });
    await loadConnectState();
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-[#FF0055]">
            LUMA CONNECT · UNIVERSAL TRADING, BROKER & MESSAGING ENGINE
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold uppercase tracking-wide text-[#0D0303]">
            Apps Marketplace
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative w-64">
            <Search className="absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-gray-500" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search MT5, Bybit, TradingView, Telegram..."
              className="w-full rounded-xl border border-black/15 bg-white py-2 pr-3 pl-8 text-xs text-[#0D0303] placeholder-gray-500 outline-none focus:border-[#FF5A1F]"
            />
          </div>
          <button
            type="button"
            onClick={() => void loadConnectState()}
            disabled={syncing}
            className="flex items-center gap-1.5 rounded-xl border border-black/15 bg-[#121014] px-3.5 py-2 text-xs font-semibold text-[#EFF8FF] hover:border-[#BBEF1F] hover:text-[#BBEF1F] transition-colors"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
            <span>Sync Apps</span>
          </button>
          <button
            type="button"
            onClick={() => setGmailOpen(true)}
            className="flex items-center gap-1.5 rounded-xl border border-black/15 bg-white px-3.5 py-2 text-xs font-semibold text-[#0D0303] hover:border-[#FF0055] transition-colors"
          >
            <Mail className="h-3.5 w-3.5 text-[#FF0055]" />
            <span>Gmail Sign-In</span>
          </button>
        </div>
      </div>

      {/* Primary Workspace Sub-Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-black/10 pb-3">
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: 'marketplace', label: `Marketplace (${apps.length})` },
              { id: 'connected', label: `Connected Apps (${connectedApps.length})` },
              { id: 'mt5', label: 'MT5 Bridge Setup' },
              { id: 'tradingview', label: 'TradingView Webhooks' },
              { id: 'telegram', label: 'Telegram Bot' },
              {
                id: 'approvals',
                label:
                  pendingApprovalsCount > 0
                    ? `Approvals & Activity (${pendingApprovalsCount})`
                    : 'Approvals & Activity',
              },
            ] as Array<{ id: MarketplaceTab; label: string }>
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                tab === t.id
                  ? 'bg-[#0D0303] text-[#EFF8FF]'
                  : 'border border-black/10 bg-white text-[#1E293B] hover:border-[#FF5A1F]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => setActivePage('mcp-marketplace')}
          className="text-xs font-semibold text-[#FF0055] hover:underline"
        >
          Manage Remote MCP Servers →
        </button>
      </div>

      {/* Security Policy Strip */}
      <div className="flex items-start gap-3 rounded-xl border border-white/10 bg-[#12141A] p-4 text-xs text-gray-300">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
        <p className="leading-relaxed">
          All credentials are encrypted with <strong className="text-white">AES-256-GCM</strong> on the backend and never exposed to browser storage or AI prompts. Crypto exchanges default to <strong className="text-white">Read-Only</strong> with zero withdrawal scopes, and all executions pass through the backend <strong className="text-white">Guardian Risk Engine</strong>.
        </p>
      </div>

      {/* Dedicated Setup Views */}
      {tab === 'tradingview' && <TradingViewSetupPanel onRefreshAll={loadConnectState} />}
      {tab === 'telegram' && <TelegramSetupPanel onRefreshAll={loadConnectState} />}
      {tab === 'mt5' && <MT5BridgePanel onRefreshAll={loadConnectState} />}
      {tab === 'approvals' && (
        <ApprovalsAndActivityPanel
          approvals={approvals}
          toolLogs={toolLogs}
          riskConfig={riskConfig}
          onApprove={handleApproveTrade}
          onReject={handleRejectTrade}
          onRefresh={loadConnectState}
        />
      )}

      {/* Marketplace & Connected Apps Cards */}
      {(tab === 'marketplace' || tab === 'connected') && (
        <>
          {tab === 'marketplace' && (
            <div className="flex flex-wrap gap-1.5">
              {CONNECT_CATEGORIES.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setCategory(c)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                    category === c
                      ? 'bg-[#FF5A1F] text-white'
                      : 'border border-white/8 bg-[#12141A] text-gray-400 hover:text-white'
                  }`}
                >
                  {c}
                </button>
              ))}
            </div>
          )}

          {visibleApps.length === 0 ? (
            <div className="rounded-xl border border-white/10 bg-[#12141A] p-8 text-center text-xs text-gray-400">
              {tab === 'connected'
                ? 'No apps connected yet. Switch to Marketplace and click Connect on MT5, Bybit, TradingView, Telegram, or any provider.'
                : 'No matching integrations found.'}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {visibleApps.map((app) => {
                const enabledCount = app.tools.filter((t) => t.enabled).length;
                const isConnected = app.status === 'connected';
                return (
                  <div
                    key={app.id}
                    className="flex flex-col justify-between rounded-xl border border-white/10 bg-[#12141A] p-5 space-y-4"
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <AppLogo
                            id={app.id}
                            name={app.name}
                            shortCode={app.shortCode}
                            size="md"
                          />
                          <div className="min-w-0">
                            <h3 className="font-display text-base font-bold text-white truncate">
                              {app.name}
                            </h3>
                            <div className="text-[11px] text-gray-400 truncate">
                              {app.category} · {app.authType.toUpperCase()}
                            </div>
                          </div>
                        </div>

                        <span
                          className={`shrink-0 text-[11px] font-semibold ${
                            isConnected
                              ? 'text-emerald-400'
                              : app.status === 'expired'
                              ? 'text-amber-400'
                              : 'text-gray-500'
                          }`}
                        >
                          {isConnected
                            ? 'Connected'
                            : app.status === 'expired'
                            ? 'Reconnect Needed'
                            : 'Not Connected'}
                        </span>
                      </div>

                      <p className="text-xs leading-relaxed text-gray-300">{app.description}</p>

                      {/* Permissions & Tools Summary (zero-pill clean line) */}
                      <div className="rounded-lg border border-white/8 bg-[#171A21] p-3 text-[11px] text-gray-400 space-y-1.5">
                        <div className="flex items-center justify-between text-gray-200 font-medium">
                          <span>Permissions</span>
                          <span className="font-mono-tabular text-[#BBEF1F]">
                            {enabledCount}/{app.tools.length} tools active
                          </span>
                        </div>
                        <p className="leading-snug">{app.permissionsSummary}</p>
                        {app.accountSummary && (
                          <div className="border-t border-white/6 pt-1.5 font-mono-tabular text-emerald-300">
                            Balance ${Number(app.accountSummary.balance || 0).toLocaleString()} · Equity ${Number(app.accountSummary.equity || 0).toLocaleString()}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 border-t border-white/8 pt-3 text-[11px]">
                      <span className="truncate text-gray-500">
                        {app.connection?.lastSyncedAt
                          ? `Synced ${new Date(app.connection.lastSyncedAt).toLocaleTimeString()}`
                          : app.scopes.slice(0, 2).join(' · ')}
                      </span>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {(app.id === 'tradingview' || app.id === 'telegram' || app.id === 'mt5') && (
                          <button
                            type="button"
                            onClick={() =>
                              setTab(app.id as 'tradingview' | 'telegram' | 'mt5')
                            }
                            className="rounded-lg border border-white/12 px-2.5 py-1.5 text-gray-200 hover:border-[#BBEF1F] hover:text-[#BBEF1F]"
                          >
                            Setup
                          </button>
                        )}
                        {app.accountSummary && (
                          <button
                            type="button"
                            onClick={() => setActivePage('wallet')}
                            className="flex items-center gap-1 rounded-lg border border-[#BBEF1F]/40 bg-[#BBEF1F]/10 px-2 py-1.5 font-semibold text-[#BBEF1F]"
                          >
                            <Wallet className="h-3 w-3" />
                            <span>Wallet</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleOpenApp(app)}
                          className="flex items-center gap-1 rounded-lg bg-[#FF5A1F] px-3 py-1.5 font-semibold text-white hover:bg-[#FF703D]"
                        >
                          {isConnected ? (
                            <>
                              <Wrench className="h-3 w-3" />
                              <span>Manage</span>
                            </>
                          ) : app.status === 'expired' ? (
                            <>
                              <RefreshCw className="h-3 w-3" />
                              <span>Reconnect</span>
                            </>
                          ) : (
                            <>
                              <Sliders className="h-3 w-3" />
                              <span>Connect</span>
                            </>
                          )}
                        </button>
                        {isConnected && (
                          <button
                            type="button"
                            onClick={() => void handleDisconnect(app.id)}
                            className="rounded-lg border border-white/12 p-1.5 text-gray-400 hover:text-rose-400"
                            title="Disconnect"
                          >
                            <Unplug className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Connected Apps Summary Table when viewing Connected Apps tab */}
          {tab === 'connected' && connectedApps.length > 0 && (
            <div className="rounded-xl border border-white/10 bg-[#12141A] p-5 space-y-3">
              <div className="flex items-center gap-2 text-sm font-bold text-white">
                <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                <span>Connected Accounts & Active Tool Registry</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-white/8 text-gray-400">
                      <th className="px-3 py-2">App</th>
                      <th className="px-3 py-2">Account</th>
                      <th className="px-3 py-2">Method</th>
                      <th className="px-3 py-2">Tools</th>
                      <th className="px-3 py-2">Last Connected</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/6">
                    {connectedApps.map((a) => (
                      <tr key={a.id}>
                        <td className="px-3 py-2 font-semibold text-white">{a.name}</td>
                        <td className="px-3 py-2 text-gray-300">{a.connection?.accountLabel}</td>
                        <td className="px-3 py-2 text-gray-400">{a.connection?.authMethod}</td>
                        <td className="px-3 py-2 font-mono-tabular text-[#BBEF1F]">
                          {a.tools.filter((t) => t.enabled).length}/{a.tools.length}
                        </td>
                        <td className="px-3 py-2 font-mono-tabular text-gray-400">
                          {a.connection?.lastConnectedAt
                            ? new Date(a.connection.lastConnectedAt).toLocaleString()
                            : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}

      {/* Grok-style Connection Dialog */}
      <ConnectAppDialog
        app={activeApp}
        onClose={() => setActiveAppId(null)}
        onConnected={loadConnectState}
        onToggleTool={handleToggleTool}
        onDisconnect={handleDisconnect}
      />

      {/* Real Google Workspace Gmail Modal */}
      <GmailWorkspaceModal open={gmailOpen} onClose={() => setGmailOpen(false)} />
    </div>
  );
};

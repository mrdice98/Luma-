import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Link2,
  Mail,
  MessageSquare,
  Play,
  Plus,
  Pencil,
  RefreshCw,
  Search,
  ShieldAlert,
  Sliders,
  Store,
  Terminal,
  Trash2,
  Unplug,
  Wrench,
  X,
} from 'lucide-react';
import { AppLogo } from '../components/AppLogo';
import { GmailWorkspaceModal } from '../components/GmailWorkspaceModal';
import { useLuma } from '../context/LumaContext';
import type { MCPCategory, MCPPlugin, RemoteMcpServer } from '../types/luma';

const MCP_CATEGORIES: ('All' | MCPCategory)[] = [
  'All',
  'Messaging Apps',
  'Apps & Commerce',
  'Brokers & Exchanges',
  'Trading Platforms',
  'Market Data',
  'News & Research',
  'AI Tools',
  'Analytics',
  'Automation',
  'Notifications',
  'Developer Tools',
];

export const MCPMarketplacePage: React.FC = () => {
  const {
    mcpPlugins,
    updateMcpPlugin,
    addMcpPlugin,
    refreshAppsFromServer,
    plugSecretKey,
    unplugSecretKey,
    toggleMcpTool,
    logs,
    addLog,
  } = useLuma();

  const [category, setCategory] = useState<'All' | MCPCategory>('All');
  const [search, setSearch] = useState('');
  const [selectedPluginId, setSelectedPluginId] = useState<string | null>(null);
  const [addServerOpen, setAddServerOpen] = useState(false);
  const [gmailOpen, setGmailOpen] = useState(false);
  const [connectPlugin, setConnectPlugin] = useState<MCPPlugin | null>(null);
  const [connectModeInput, setConnectModeInput] = useState<
    NonNullable<MCPPlugin['connectionType']>
  >('Direct Connect');
  const [connectEndpointInput, setConnectEndpointInput] = useState('');
  const [connectApiKeyInput, setConnectApiKeyInput] = useState('');
  const [showConnectApiKey, setShowConnectApiKey] = useState(false);
  const [savingConnectKey, setSavingConnectKey] = useState(false);
  const [envCheckMsg, setEnvCheckMsg] = useState<string | null>(null);
  const [testFeedback, setTestFeedback] = useState<Record<string, string>>({});
  const [syncingApps, setSyncingApps] = useState(false);

  // Custom MCP / App connector modal state
  const [customName, setCustomName] = useState('');
  const [customTransport, setCustomTransport] = useState<MCPPlugin['transport']>('streamable-http');
  const [customConnectionType, setCustomConnectionType] =
    useState<NonNullable<MCPPlugin['connectionType']>>('Direct Connect');
  const [customEndpoint, setCustomEndpoint] = useState('https://your-mcp-server.example.com/mcp');
  const [customEnvVar, setCustomEnvVar] = useState('');
  const [customApiKey, setCustomApiKey] = useState('');
  const [showCustomApiKey, setShowCustomApiKey] = useState(false);
  const [customCategory, setCustomCategory] = useState<MCPCategory>('Messaging Apps');
  const [customDescription, setCustomDescription] = useState('');

  // Real Backend Remote MCP Servers
  const [remoteServers, setRemoteServers] = useState<RemoteMcpServer[]>([]);
  const [mcpName, setMcpName] = useState('');
  const [mcpUrl, setMcpUrl] = useState('');
  const [mcpTransport, setMcpTransport] = useState<'streamable-http' | 'sse'>('streamable-http');
  const [mcpAuthType, setMcpAuthType] = useState<'none' | 'bearer' | 'api_key'>('none');
  const [mcpToken, setMcpToken] = useState('');
  const [mcpBusy, setMcpBusy] = useState(false);
  const [mcpStatusMsg, setMcpStatusMsg] = useState<string | null>(null);
  const [selectedRemoteId, setSelectedRemoteId] = useState<string | null>(null);
  const [toolResultPreview, setToolResultPreview] = useState<string | null>(null);
  const [editingRemoteId, setEditingRemoteId] = useState<string | null>(null);
  const [remoteMcpLogs, setRemoteMcpLogs] = useState<Array<{
    id: string;
    toolName: string;
    status: string;
    resultSummary: string;
    errorMessage: string | null;
    executedAt: string;
  }>>([]);

  const loadRemoteMcpServers = useCallback(async () => {
    try {
      const resp = await fetch('/api/connect/mcp');
      if (resp.ok) {
        const d = (await resp.json()) as { servers?: RemoteMcpServer[] };
        if (Array.isArray(d.servers)) setRemoteServers(d.servers);
      }
    } catch {
      // ignore offline
    }
  }, []);

  useEffect(() => {
    void loadRemoteMcpServers();
  }, [loadRemoteMcpServers]);

  const selectedPlugin = mcpPlugins.find((p) => p.id === selectedPluginId) ?? null;
  const selectedRemoteServer = remoteServers.find((s) => s.id === selectedRemoteId) ?? null;

  const getPluginEnvVar = (plugin: MCPPlugin) =>
    plugin.envVarName ??
    `${plugin.id.replace(/^mcp-/, '').toUpperCase().replace(/[^A-Z0-9]/g, '_')}_API_KEY`;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return mcpPlugins.filter((p) => {
      if (category !== 'All' && p.category !== category) return false;
      if (
        q &&
        !p.name.toLowerCase().includes(q) &&
        !p.description.toLowerCase().includes(q) &&
        !p.category.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [mcpPlugins, category, search]);

  const handleSyncApps = async () => {
    setSyncingApps(true);
    const activeCount = await refreshAppsFromServer();
    setSyncingApps(false);
    addLog({
      actor: 'MCP & APP SYNC',
      category: 'mcp',
      severity: 'info',
      message: `Checked app credentials (${activeCount} configured key(s) detected)`,
      details: 'Credential presence was checked; no app connection or tool discovery was performed.',
    });
  };

  const openConnectorModal = (plugin: MCPPlugin) => {
    if (plugin.id === 'mcp-gmail-workspace') {
      setGmailOpen(true);
      return;
    }
    setConnectPlugin(plugin);
    setConnectModeInput(plugin.connectionType ?? 'Direct Connect');
    setConnectEndpointInput(plugin.endpoint);
    setConnectApiKeyInput('');
    setShowConnectApiKey(false);
    setEnvCheckMsg(null);
  };

  const handleUnplugPluginKey = async () => {
    if (!connectPlugin) return;
    const envVar = getPluginEnvVar(connectPlugin);
    const res = await unplugSecretKey(envVar);
    setConnectApiKeyInput('');
    setEnvCheckMsg(
      res.hasApiKey
        ? `Session key cleared; ${envVar} remains active in .env/Secrets.`
        : `Unplugged API key for ${connectPlugin.name}.`
    );
  };

  const handleSaveConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!connectPlugin) return;

    const envVar = getPluginEnvVar(connectPlugin);
    const trimmedKey = connectApiKeyInput.trim();
    let statusNote = `${connectModeInput} active`;

    if (trimmedKey) {
      setSavingConnectKey(true);
      const res = await plugSecretKey({ envVarName: envVar, apiKey: trimmedKey });
      setSavingConnectKey(false);
      if (!res.ok) {
        setEnvCheckMsg(res.error ?? 'Invalid API key format.');
        return;
      }
      setConnectApiKeyInput('');
      statusNote = `${connectModeInput} · API key plugged in on server`;
    } else if (connectModeInput === 'API') {
      try {
        const resp = await fetch('/api/apps/check-env', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ envVarName: envVar }),
        });
        if (resp.ok) {
          const data = (await resp.json()) as { hasApiKey?: boolean };
          statusNote = data.hasApiKey
            ? `Server API key (${envVar}) verified`
            : `Configured (${envVar} pending)`;
        }
      } catch {
        // Ignore network errors
      }
    }

    updateMcpPlugin(connectPlugin.id, {
      connectionType: connectModeInput,
      endpoint: connectEndpointInput.trim() || connectPlugin.endpoint,
      envVarName: envVar,
      status: 'available',
    });
    setTestFeedback((prev) => ({
      ...prev,
      [connectPlugin.id]: `Configuration saved (${statusNote}); a live connector test is not available for this catalog item.`,
    }));
    addLog({
      actor: connectPlugin.name,
      category: 'mcp',
      severity: 'info',
      message: `Saved configuration for ${connectPlugin.name} (${connectModeInput})`,
      details: 'Credential presence/configuration only; no live connection was tested.',
    });
    setConnectPlugin(null);
  };

  const handleCheckEnv = async (envVarName?: string) => {
    if (!envVarName) return;
    try {
      const resp = await fetch('/api/apps/check-env', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ envVarName }),
      });
      if (resp.ok) {
        const data = (await resp.json()) as { hasApiKey?: boolean; source?: string };
        setEnvCheckMsg(
          data.hasApiKey
            ? `${envVarName} is active on the server (${data.source === 'env' ? '.env/Secrets' : 'session'}).`
            : `${envVarName} is not set on server yet.`
        );
      }
    } catch {
      setEnvCheckMsg('Could not reach server credential check.');
    }
  };

  const handleTest = (plugin: MCPPlugin) => {
    if (plugin.id === 'mcp-gmail-workspace') {
      setGmailOpen(true);
      return;
    }
    const msg = `No live connection test is implemented for this catalog entry. Use the Universal Remote MCP Client below to connect and discover real tools.`;
    setTestFeedback((prev) => ({ ...prev, [plugin.id]: msg }));
  };

  const handleAddCustom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customName.trim()) return;
    const rawSlug = customName.trim().toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_|_$/g, '');
    const cleanEnv =
      customEnvVar.trim().toUpperCase().replace(/[^A-Z0-9_]/g, '') ||
      `${rawSlug || 'CUSTOM_MCP'}_API_KEY`;

    const trimmedKey = customApiKey.trim();
    if (trimmedKey) {
      await plugSecretKey({ envVarName: cleanEnv, apiKey: trimmedKey });
    }

    addMcpPlugin({
      name: customName.trim(),
      author: 'Custom Operator',
      version: '1.0.0',
      category: customCategory,
      description:
        customDescription.trim() ||
        `Custom ${customCategory} connector bridged via ${customConnectionType}.`,
      transport: customTransport,
      connectionType: customConnectionType,
      envVarName: cleanEnv,
      endpoint: customEndpoint.trim() || 'http://localhost:8150/mcp',
      status: 'available',
      defaultPermission: 'read_only',
      installCount: 'Custom',
      tools: [],
    });
    setCustomName('');
    setCustomEnvVar('');
    setCustomApiKey('');
    setShowCustomApiKey(false);
    setCustomDescription('');
    setAddServerOpen(false);
  };

  const handleAddRemoteMcp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mcpName.trim() || !mcpUrl.trim()) return;
    setMcpBusy(true);
    setMcpStatusMsg(null);
    try {
      const editing = Boolean(editingRemoteId);
      const resp = await fetch(editing ? `/api/connect/mcp/${encodeURIComponent(editingRemoteId!)}` : '/api/connect/mcp', {
        method: editing ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: mcpName.trim(),
          serverUrl: mcpUrl.trim(),
          transport: mcpTransport,
          authType: mcpAuthType,
          authToken: mcpToken.trim() || undefined,
          autoConnect: !editing,
        }),
      });
      const d = (await resp.json()) as { ok?: boolean; error?: string; tools?: unknown[] };
      if (!resp.ok || !d.ok) {
        setMcpStatusMsg(d.error || 'Failed to connect MCP server.');
      } else {
        setMcpName('');
        setMcpUrl('');
        setMcpToken('');
        setEditingRemoteId(null);
        setMcpStatusMsg(editing ? 'Configuration saved. Reconnect to verify the updated server.' : `Connected & discovered ${d.tools?.length ?? 0} tool(s).`);
        await loadRemoteMcpServers();
      }
    } catch {
      setMcpStatusMsg('Network error connecting MCP server.');
    } finally {
      setMcpBusy(false);
    }
  };

  const handleEditRemoteMcp = (server: RemoteMcpServer) => {
    setEditingRemoteId(server.id);
    setMcpName(server.name);
    setMcpUrl(server.serverUrl);
    setMcpTransport(server.transport);
    setMcpAuthType(server.authType === 'oauth2' ? 'bearer' : server.authType);
    setMcpToken('');
    setMcpStatusMsg('Edit endpoint settings. Leave the token blank to keep the encrypted credential.');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleRemoteToolPermission = async (
    serverId: string,
    toolName: string,
    permission: 'read' | 'write' | 'execute'
  ) => {
    const resp = await fetch(
      `/api/connect/mcp/${encodeURIComponent(serverId)}/tools/${encodeURIComponent(toolName)}/permission`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ permission }),
      }
    );
    const data = (await resp.json()) as { ok?: boolean; error?: string };
    if (!resp.ok || !data.ok) {
      setMcpStatusMsg(data.error || 'Could not update MCP tool permission.');
      return;
    }
    await loadRemoteMcpServers();
  };

  const handleSelectRemoteServer = async (serverId: string) => {
    setSelectedRemoteId(serverId);
    setRemoteMcpLogs([]);
    const resp = await fetch(`/api/connect/mcp/${encodeURIComponent(serverId)}/logs`);
    const data = (await resp.json()) as { ok?: boolean; logs?: typeof remoteMcpLogs; error?: string };
    if (!resp.ok || !data.ok) {
      setMcpStatusMsg(data.error || 'Could not load MCP execution logs.');
      return;
    }
    setRemoteMcpLogs(data.logs || []);
  };

  const handleTestRemoteMcp = async (serverId: string) => {
    setMcpStatusMsg(null);
    const resp = await fetch(`/api/connect/mcp/${encodeURIComponent(serverId)}/test`, {
      method: 'POST',
    });
    const d = (await resp.json()) as { ok?: boolean; healthStatus?: string; toolCount?: number; error?: string };
    setMcpStatusMsg(
      d.ok
        ? `Health: ${d.healthStatus} (${d.toolCount} tools discovered)`
        : d.error || 'Health check failed'
    );
    await loadRemoteMcpServers();
  };

  const handleReconnectRemoteMcp = async (serverId: string) => {
    const resp = await fetch(`/api/connect/mcp/${encodeURIComponent(serverId)}/connect`, {
      method: 'POST',
    });
    const d = (await resp.json()) as { ok?: boolean; error?: string; tools?: unknown[] };
    setMcpStatusMsg(
      d.ok ? `Reconnected & synced ${d.tools?.length ?? 0} tool(s).` : d.error || 'Reconnect failed'
    );
    await loadRemoteMcpServers();
  };

  const handleDisconnectRemoteMcp = async (serverId: string) => {
    await fetch(`/api/connect/mcp/${encodeURIComponent(serverId)}/disconnect`, { method: 'POST' });
    await loadRemoteMcpServers();
  };

  const handleDeleteRemoteMcp = async (serverId: string) => {
    if (!window.confirm('Remove this MCP server configuration and its encrypted credential?')) return;
    await fetch(`/api/connect/mcp/${encodeURIComponent(serverId)}`, { method: 'DELETE' });
    if (selectedRemoteId === serverId) setSelectedRemoteId(null);
    await loadRemoteMcpServers();
  };

  const handleToggleRemoteTool = async (serverId: string, toolName: string, enabled: boolean) => {
    await fetch(
      `/api/connect/mcp/${encodeURIComponent(serverId)}/tools/${encodeURIComponent(toolName)}/toggle`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled }),
      }
    );
    await loadRemoteMcpServers();
  };

  const handleInvokeRemoteTool = async (serverId: string, toolName: string) => {
    setToolResultPreview('Executing tool...');
    const resp = await fetch(`/api/connect/mcp/${encodeURIComponent(serverId)}/execute`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ toolName, args: {} }),
    });
    const d = (await resp.json()) as { ok?: boolean; result?: unknown; error?: string };
    setToolResultPreview(
      d.ok ? JSON.stringify(d.result, null, 2) : `Error: ${d.error || 'Execution failed'}`
    );
  };

  const mcpLogs = logs.filter((l) => l.category === 'mcp');

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-[#FF0055]">
            MESSAGING, APPS & EXTENSIBLE MODEL CONTEXT PROTOCOL ECOSYSTEM
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold uppercase tracking-wide text-[#0D0303]">
            MCP Store & Apps
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative w-60">
            <Search className="absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-gray-500" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search WhatsApp, Telegram, Gmail, Shopify..."
              className="w-full rounded-lg border border-white/10 bg-[#12141A] py-2 pr-3 pl-9 text-xs text-white placeholder-gray-500 outline-none focus:border-[#FF5A1F]"
            />
          </div>
          <button
            type="button"
            onClick={handleSyncApps}
            disabled={syncingApps}
            className="flex items-center gap-1.5 rounded-lg border border-black/15 bg-[#121014] px-3 py-2 text-xs font-semibold text-[#EFF8FF] hover:border-[#BBEF1F] hover:text-[#BBEF1F] transition-colors"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncingApps ? 'animate-spin' : ''}`} />
            <span>Sync App Keys</span>
          </button>
          <button
            type="button"
            onClick={() => setAddServerOpen(true)}
            className="flex items-center gap-1.5 rounded-lg bg-[#FF5A1F] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#FF703D]"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Connect App / MCP</span>
          </button>
        </div>
      </div>

      {/* Messaging & Commerce Apps Quick-Launch Strip */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <div className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#121014] p-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#FF0055]/15 text-[#BBEF1F]">
              <MessageSquare className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="font-display text-sm font-bold uppercase tracking-wide text-white">
                Messaging Apps · WhatsApp, Telegram, Discord, Slack
              </div>
              <p className="text-xs text-gray-400 truncate">
                Chat with LUMA & receive trade alerts via API or Direct Connect bridge.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setCategory('Messaging Apps')}
            className="shrink-0 rounded-lg border border-white/15 bg-[#18151B] px-3 py-1.5 text-xs font-semibold text-[#EFF8FF] hover:border-[#BBEF1F] hover:text-[#BBEF1F]"
          >
            Filter Messaging
          </button>
        </div>

        <div className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#121014] p-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#FF5A1F]/15 text-[#FF5A1F]">
              <Store className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="font-display text-sm font-bold uppercase tracking-wide text-white">
                Connected Apps · Gmail, Composio, Whop, Shopify
              </div>
              <p className="text-xs text-gray-400 truncate">
                Google Sign-In for Gmail plus API / Direct Connect commerce & SaaS routers.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setGmailOpen(true)}
            className="shrink-0 flex items-center gap-1.5 rounded-lg bg-[#FF0055] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#BBEF1F] hover:text-[#0D0303] transition-colors"
          >
            <Mail className="h-3.5 w-3.5" />
            <span>Gmail Sign-In</span>
          </button>
        </div>
      </div>

      {/* Universal Remote MCP Connection Engine */}
      <div className="rounded-xl border border-white/10 bg-[#12141A] p-5 space-y-4 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-bold text-white">
              Universal Remote MCP Client (Streamable HTTP & SSE · SSRF-Guarded)
            </h2>
            <p className="text-gray-400">
              Add live Model Context Protocol servers, authenticate with encrypted tokens, test JSON-RPC health, discover schemas, and toggle per-tool permissions.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadRemoteMcpServers()}
            className="flex items-center gap-1 rounded-lg border border-white/12 px-3 py-1.5 text-gray-300 hover:text-white"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Refresh Servers</span>
          </button>
        </div>

        <form onSubmit={handleAddRemoteMcp} className="grid grid-cols-1 gap-2.5 md:grid-cols-12">
          <input
            required
            value={mcpName}
            onChange={(e) => setMcpName(e.target.value)}
            placeholder="Server Name (e.g. Quant Analytics MCP)"
            className="md:col-span-3 rounded-lg border border-white/10 bg-[#0D0F14] px-3 py-2 text-white outline-none focus:border-[#FF5A1F]"
          />
          <input
            required
            value={mcpUrl}
            onChange={(e) => setMcpUrl(e.target.value)}
            placeholder="https://mcp.example.com/mcp"
            className="md:col-span-4 rounded-lg border border-white/10 bg-[#0D0F14] px-3 py-2 font-mono-tabular text-white outline-none focus:border-[#FF5A1F]"
          />
          <select
            value={mcpTransport}
            onChange={(e) => setMcpTransport(e.target.value as 'streamable-http' | 'sse')}
            className="md:col-span-2 rounded-lg border border-white/10 bg-[#0D0F14] px-2.5 py-2 text-white"
          >
            <option value="streamable-http">Streamable HTTP</option>
            <option value="sse">SSE</option>
          </select>
          <select
            value={mcpAuthType}
            onChange={(e) => setMcpAuthType(e.target.value as 'none' | 'bearer' | 'api_key')}
            className="md:col-span-1 rounded-lg border border-white/10 bg-[#0D0F14] px-2 py-2 text-white"
          >
            <option value="none">No Auth</option>
            <option value="bearer">Bearer</option>
            <option value="api_key">API Key</option>
          </select>
          <button
            type="submit"
            disabled={mcpBusy}
            className="md:col-span-2 rounded-lg bg-[#FF5A1F] px-3 py-2 font-semibold text-white hover:bg-[#FF703D] disabled:opacity-60"
          >
            {mcpBusy ? 'Saving...' : editingRemoteId ? 'Save MCP Changes' : 'Add & Connect MCP'}
          </button>
          {editingRemoteId && (
            <button
              type="button"
              onClick={() => {
                setEditingRemoteId(null);
                setMcpName('');
                setMcpUrl('');
                setMcpToken('');
                setMcpStatusMsg(null);
              }}
              className="md:col-span-12 justify-self-start rounded-lg border border-white/15 px-3 py-1.5 text-gray-300 hover:text-white"
            >
              Cancel editing
            </button>
          )}
          {mcpAuthType !== 'none' && (
            <input
              type="password"
              value={mcpToken}
              onChange={(e) => setMcpToken(e.target.value)}
              placeholder="Bearer token or API key (encrypted server-side)"
              className="md:col-span-12 rounded-lg border border-white/10 bg-[#0D0F14] px-3 py-2 font-mono-tabular text-white"
            />
          )}
        </form>

        {mcpStatusMsg && (
          <div className="rounded-lg border border-sky-500/30 bg-sky-500/10 px-3 py-2 text-sky-200">
            {mcpStatusMsg}
          </div>
        )}

        {remoteServers.length > 0 && (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {remoteServers.map((srv) => (
              <div
                key={srv.id}
                className="rounded-xl border border-white/10 bg-[#171A21] p-4 space-y-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-display text-sm font-bold text-white truncate">{srv.name}</div>
                    <div className="truncate font-mono-tabular text-[11px] text-gray-400">
                      {srv.serverUrl} · {srv.transport}
                    </div>
                  </div>
                  <span
                    className={`shrink-0 font-semibold capitalize ${
                      srv.status === 'connected'
                        ? 'text-emerald-400'
                        : srv.status === 'error'
                        ? 'text-rose-400'
                        : 'text-gray-400'
                    }`}
                  >
                    {srv.status} ({srv.healthStatus})
                  </span>
                </div>

                <div className="text-[11px] text-gray-300">
                  {srv.tools.filter((t) => t.enabled).length}/{srv.tools.length} discovered tools enabled
                </div>

                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  <button
                    type="button"
                    onClick={() => void handleSelectRemoteServer(srv.id)}
                    className="flex items-center gap-1 rounded-lg border border-white/15 px-2.5 py-1 font-semibold text-[#FF5A1F]"
                  >
                    <Wrench className="h-3 w-3" />
                    <span>Tools ({srv.tools.length})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleEditRemoteMcp(srv)}
                    className="rounded-lg border border-white/12 p-1.5 text-gray-400 hover:text-white"
                    title="Edit server"
                  >
                    <Pencil className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleTestRemoteMcp(srv.id)}
                    className="rounded-lg border border-white/12 px-2.5 py-1 text-gray-200 hover:border-white/30"
                  >
                    Test Health
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleReconnectRemoteMcp(srv.id)}
                    className="rounded-lg border border-white/12 px-2.5 py-1 text-gray-200 hover:border-[#BBEF1F]"
                  >
                    Discover
                  </button>
                  {srv.status === 'connected' && (
                    <button
                      type="button"
                      onClick={() => void handleDisconnectRemoteMcp(srv.id)}
                      className="rounded-lg border border-white/12 p-1.5 text-gray-400 hover:text-amber-300"
                      title="Disconnect"
                    >
                      <Unplug className="h-3 w-3" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleDeleteRemoteMcp(srv.id)}
                    className="rounded-lg border border-white/12 p-1.5 text-gray-400 hover:text-rose-400"
                    title="Remove server"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Category Filter Bar */}
      <div className="flex flex-wrap gap-1.5">
        {MCP_CATEGORIES.map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => setCategory(c)}
            className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              category === c
                ? 'bg-[#FF5A1F] text-white'
                : 'border border-white/8 bg-[#12141A] text-gray-400 hover:text-white'
            }`}
          >
            {c}
          </button>
        ))}
      </div>

      {/* Plugins Grid */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {filtered.map((plugin) => (
          <div
            key={plugin.id}
            className="flex flex-col justify-between rounded-xl border border-white/8 bg-[#12141A] p-5 space-y-4"
          >
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <AppLogo
                    id={plugin.id}
                    name={plugin.name}
                    shortCode={plugin.name.slice(0, 2).toUpperCase()}
                    size="sm"
                  />
                  <div className="min-w-0">
                    <button
                      type="button"
                      onClick={() => setSelectedPluginId(plugin.id)}
                      className="truncate block text-left font-display text-base font-bold text-white hover:text-[#FF5A1F]"
                    >
                      {plugin.name}
                    </button>
                    <div className="truncate text-[11px] text-gray-500">
                      {plugin.category} · {plugin.connectionType ?? plugin.transport} · {plugin.author}
                    </div>
                  </div>
                </div>
                <span
                  className={`text-[11px] font-semibold capitalize ${
                    plugin.status === 'connected'
                      ? 'text-emerald-400'
                      : plugin.status === 'installed'
                      ? 'text-sky-400'
                      : 'text-gray-400'
                  }`}
                >
                  {plugin.status}
                </span>
              </div>

              <p className="text-xs leading-relaxed text-gray-400">{plugin.description}</p>

              <div className="flex items-center justify-between rounded-lg border border-white/6 bg-[#171A21] px-3 py-2 font-mono-tabular text-[11px] text-gray-300">
                {/^https?:\/\//i.test(plugin.endpoint) ? (
                  <a
                    href={plugin.endpoint}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="truncate text-sky-300 hover:text-[#BBEF1F] hover:underline"
                    title={plugin.endpoint}
                  >
                    {plugin.endpoint}
                  </a>
                ) : (
                  <span className="truncate">{plugin.endpoint}</span>
                )}
                <span className="ml-2 shrink-0 text-[#BBEF1F] uppercase">
                  {plugin.connectionType ?? plugin.transport}
                </span>
              </div>

              {plugin.envVarName && (
                <div className="flex items-center justify-between text-[11px] text-gray-400">
                  <span>Server Secret</span>
                  <code className="rounded bg-[#0D0F14] px-1.5 py-0.5 text-[10px] text-[#BBEF1F]">
                    {plugin.envVarName}
                  </code>
                </div>
              )}

              <div className="text-[11px] text-gray-400">
                {plugin.tools.filter((t) => t.enabled).length}/{plugin.tools.length} tools active ·{' '}
                {plugin.defaultPermission === 'read_only' ? 'Read-Only Default' : 'Approval Gated'}
              </div>

              {testFeedback[plugin.id] && (
                <div className="rounded-lg border border-sky-500/25 bg-sky-500/10 p-2 text-[11px] text-sky-200">
                  {testFeedback[plugin.id]}
                </div>
              )}
            </div>

            <div className="flex items-center justify-between gap-2 border-t border-white/8 pt-3">
              <button
                type="button"
                onClick={() => setSelectedPluginId(plugin.id)}
                className="flex items-center gap-1 text-xs font-semibold text-[#FF5A1F] hover:underline"
              >
                <Wrench className="h-3.5 w-3.5" />
                <span>Tools</span>
              </button>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleTest(plugin)}
                  className="flex items-center gap-1 rounded-lg border border-white/10 px-2.5 py-1.5 text-[11px] text-gray-200 hover:border-white/25"
                >
                  <RefreshCw className="h-3 w-3" />
                  <span>{plugin.id === 'mcp-gmail-workspace' ? 'Open Gmail' : 'Test'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => openConnectorModal(plugin)}
                  className="flex items-center gap-1 rounded-lg bg-[#FF5A1F] px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-[#FF703D]"
                >
                  <Sliders className="h-3 w-3" />
                  <span>{plugin.id === 'mcp-gmail-workspace' ? 'Sign In' : 'Connect'}</span>
                </button>
                {plugin.status === 'connected' && plugin.id !== 'mcp-gmail-workspace' && (
                  <button
                    type="button"
                    onClick={() => updateMcpPlugin(plugin.id, { status: 'installed' })}
                    className="rounded-lg border border-white/12 px-2 py-1.5 text-[11px] font-medium text-gray-300 hover:text-rose-300"
                    title="Disconnect"
                  >
                    Disconnect
                  </button>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* MCP Execution Logs */}
      <div className="rounded-xl border border-white/8 bg-[#12141A] p-5">
        <h2 className="mb-3 font-display text-base font-semibold text-white">
          MCP & App Connection Logs
        </h2>
        <div className="space-y-2 text-xs">
          {mcpLogs.length === 0 ? (
            <p className="text-gray-500">No MCP events recorded yet.</p>
          ) : (
            mcpLogs.slice(0, 6).map((l) => (
              <div
                key={l.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/6 bg-[#171A21] px-3 py-2"
              >
                <div>
                  <span className="font-semibold text-white">{l.actor}:</span>{' '}
                  <span className="text-gray-300">{l.message}</span>
                </div>
                <span className="font-mono-tabular text-[11px] text-gray-500">{l.timestamp}</span>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Configure & API Plug-In Modal for Messaging & App Plugins */}
      {connectPlugin && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          onClick={() => setConnectPlugin(null)}
        >
          <div
            className="w-full max-w-md rounded-xl border border-white/15 bg-[#12141A] p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/8 pb-3">
              <div className="flex items-center gap-2">
                <Link2 className="h-4 w-4 text-[#FF5A1F]" />
                <h3 className="font-display text-lg font-bold text-white">
                  Configure {connectPlugin.name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setConnectPlugin(null)}
                className="text-gray-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveConnect} className="mt-4 space-y-3.5 text-xs">
              <div>
                <label className="mb-1 block text-gray-300">Connection Method</label>
                <div className="grid grid-cols-2 gap-2">
                  {(['Direct Connect', 'API'] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setConnectModeInput(mode)}
                      className={`rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                        connectModeInput === mode
                          ? 'border-[#FF5A1F] bg-[#FF5A1F]/15 text-white'
                          : 'border-white/10 bg-[#0D0F14] text-gray-400 hover:text-white'
                      }`}
                    >
                      {mode}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="mb-1 block text-gray-300">
                  {connectModeInput === 'Direct Connect'
                    ? 'Base URL / Direct Bridge / Webhook'
                    : 'Base URL / API / MCP Endpoint'}
                </label>
                <input
                  value={connectEndpointInput}
                  onChange={(e) => setConnectEndpointInput(e.target.value)}
                  className="w-full rounded-lg border border-white/10 bg-[#0D0F14] px-3 py-2 font-mono-tabular text-white outline-none focus:border-[#FF5A1F]"
                />
              </div>

              {/* API Key / Token Plug-In Space directly below Base URL */}
              <div className="rounded-lg border border-[#FF0055]/30 bg-[#171A21] p-3 text-[11px] text-gray-300 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 font-semibold text-white">
                    <KeyRound className="h-3.5 w-3.5 text-[#BBEF1F]" />
                    <span>API Key / Token Plug-In</span>
                  </span>
                  <div className="flex items-center gap-1.5">
                    <code className="rounded bg-[#0D0F14] px-1.5 py-0.5 text-[10px] text-[#BBEF1F]">
                      {getPluginEnvVar(connectPlugin)}
                    </code>
                    <button
                      type="button"
                      onClick={() => handleCheckEnv(getPluginEnvVar(connectPlugin))}
                      className="rounded border border-white/15 px-2 py-0.5 text-[10px] font-semibold text-[#BBEF1F] hover:border-[#BBEF1F]"
                    >
                      Verify
                    </button>
                    {connectPlugin.status === 'connected' && (
                      <button
                        type="button"
                        onClick={handleUnplugPluginKey}
                        className="flex items-center gap-1 rounded border border-rose-500/35 px-1.5 py-0.5 text-[10px] font-semibold text-rose-300 hover:bg-rose-500/15"
                        title="Unplug session key"
                      >
                        <Trash2 className="h-2.5 w-2.5" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="relative">
                  <input
                    type={showConnectApiKey ? 'text' : 'password'}
                    autoComplete="off"
                    value={connectApiKeyInput}
                    onChange={(e) => setConnectApiKeyInput(e.target.value)}
                    placeholder={`Paste ${connectPlugin.name} API key or token...`}
                    className="w-full rounded-lg border border-white/12 bg-[#0D0F14] py-2 pr-9 pl-3 font-mono-tabular text-xs text-white placeholder-gray-500 outline-none focus:border-[#FF0055]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConnectApiKey((v) => !v)}
                    className="absolute top-1/2 right-2.5 -translate-y-1/2 text-gray-400 hover:text-white"
                    aria-label={showConnectApiKey ? 'Hide key' : 'Show key'}
                  >
                    {showConnectApiKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  </button>
                </div>

                <p className="text-[10px] text-gray-400">
                  Stored strictly in backend server memory (never saved in browser storage).
                </p>
                {envCheckMsg && <p className="text-[#BBEF1F]">{envCheckMsg}</p>}
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setConnectPlugin(null)}
                  className="rounded-lg border border-white/10 px-4 py-2 text-gray-300 hover:bg-white/5"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingConnectKey}
                  className="rounded-lg bg-[#FF5A1F] px-4 py-2 font-semibold text-white hover:bg-[#FF703D] disabled:opacity-60"
                >
                  {savingConnectKey
                    ? 'Connecting...'
                    : connectApiKeyInput.trim()
                    ? 'Plug Key & Activate'
                    : 'Activate Connection'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Plugin Detail & Tool Discovery Modal */}
      {selectedPlugin && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          onClick={() => setSelectedPluginId(null)}
        >
          <div
            className="w-full max-w-xl rounded-xl border border-white/15 bg-[#12141A] p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between border-b border-white/8 pb-3">
              <div>
                <h3 className="font-display text-lg font-bold text-white">{selectedPlugin.name}</h3>
                <p className="text-xs text-gray-400">
                  {selectedPlugin.category} · {selectedPlugin.connectionType ?? selectedPlugin.transport} ·{' '}
                  {selectedPlugin.installCount} installs
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedPluginId(null)}
                className="text-gray-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="text-xs leading-relaxed text-gray-300">{selectedPlugin.description}</p>

            <div className="flex items-start gap-2 rounded-lg border border-amber-500/25 bg-amber-500/10 p-3 text-[11px] text-amber-200">
              <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
              <span>
                Read-only tools are enabled by default. Any tool marked <strong>execute</strong> requires explicit user authorization and backend verification.
              </span>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-semibold text-white">
                Discovered Tools ({selectedPlugin.tools.length})
              </div>
              {selectedPlugin.tools.map((tool) => (
                <div
                  key={tool.name}
                  className="flex items-center justify-between gap-3 rounded-lg border border-white/8 bg-[#171A21] p-3 text-xs"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono-tabular font-semibold text-white">{tool.name}</span>
                      <span
                        className={`text-[10px] font-semibold uppercase ${
                          tool.permission === 'execute'
                            ? 'text-rose-400'
                            : tool.permission === 'write'
                            ? 'text-amber-400'
                            : 'text-emerald-400'
                        }`}
                      >
                        {tool.permission}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-gray-400">{tool.description}</p>
                  </div>

                  <button
                    type="button"
                    onClick={() => toggleMcpTool(selectedPlugin.id, tool.name)}
                    className={`rounded-lg px-3 py-1.5 text-[11px] font-semibold transition-colors ${
                      tool.enabled
                        ? 'bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30'
                        : 'bg-white/8 text-gray-400 hover:text-white'
                    }`}
                  >
                    {tool.enabled ? 'Enabled' : 'Disabled'}
                  </button>
                </div>
              ))}
            </div>

            <div className="flex justify-end gap-2 border-t border-white/8 pt-3">
              <button
                type="button"
                onClick={() => handleTest(selectedPlugin)}
                className="rounded-lg border border-white/12 px-3.5 py-2 text-xs font-medium text-white hover:bg-white/5"
              >
                Test Connection
              </button>
              <button
                type="button"
                onClick={() => setSelectedPluginId(null)}
                className="rounded-lg bg-[#FF5A1F] px-4 py-2 text-xs font-semibold text-white hover:bg-[#FF703D]"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Connect Custom App / MCP Server Modal */}
      {addServerOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          onClick={() => setAddServerOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-xl border border-white/15 bg-[#12141A] p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/8 pb-3">
              <div className="flex items-center gap-2">
                <Terminal className="h-4 w-4 text-[#FF5A1F]" />
                <h3 className="font-display text-lg font-bold text-white">Connect App or MCP Server</h3>
              </div>
              <button
                type="button"
                onClick={() => setAddServerOpen(false)}
                className="text-gray-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleAddCustom} className="mt-4 space-y-3 text-xs">
              <div>
                <label className="mb-1 block text-gray-300">App / Server Name</label>
                <input
                  required
                  value={customName}
                  onChange={(e) => setCustomName(e.target.value)}
                  placeholder="e.g. WhatsApp Direct Bridge or Shopify Ops"
                  className="w-full rounded-lg border border-white/10 bg-[#0D0F14] px-3 py-2 text-white outline-none focus:border-[#FF5A1F]"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-gray-300">Connection Type</label>
                  <select
                    value={customConnectionType}
                    onChange={(e) =>
                      setCustomConnectionType(
                        e.target.value as NonNullable<MCPPlugin['connectionType']>
                      )
                    }
                    className="w-full rounded-lg border border-white/10 bg-[#0D0F14] px-3 py-2 text-white"
                  >
                    <option value="Direct Connect">Direct Connect</option>
                    <option value="API">API</option>
                    <option value="Official OAuth">Official OAuth</option>
                    <option value="MCP Bridge">MCP Bridge</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-gray-300">Category</label>
                  <select
                    value={customCategory}
                    onChange={(e) => setCustomCategory(e.target.value as MCPCategory)}
                    className="w-full rounded-lg border border-white/10 bg-[#0D0F14] px-3 py-2 text-white"
                  >
                    {MCP_CATEGORIES.filter((c) => c !== 'All').map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-gray-300">Transport</label>
                  <select
                    value={customTransport}
                    onChange={(e) => setCustomTransport(e.target.value as MCPPlugin['transport'])}
                    className="w-full rounded-lg border border-white/10 bg-[#0D0F14] px-3 py-2 text-white"
                  >
                    <option value="streamable-http">Streamable HTTP</option>
                    <option value="sse">Remote SSE</option>
                    <option value="stdio">Local stdio</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-gray-300">Server Env Var (Optional)</label>
                  <input
                    value={customEnvVar}
                    onChange={(e) => setCustomEnvVar(e.target.value)}
                    placeholder="e.g. WHATSAPP_ACCESS_TOKEN"
                    className="w-full rounded-lg border border-white/10 bg-[#0D0F14] px-3 py-2 font-mono-tabular uppercase text-white outline-none focus:border-[#FF5A1F]"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-gray-300">Endpoint / Command / Webhook URL</label>
                <input
                  value={customEndpoint}
                  onChange={(e) => setCustomEndpoint(e.target.value)}
                  className="w-full rounded-lg border border-white/10 bg-[#0D0F14] px-3 py-2 font-mono-tabular text-white outline-none focus:border-[#FF5A1F]"
                />
              </div>
              <div>
                <label className="mb-1 block text-gray-300">
                  API Key / Bot Token Plug-In (Optional)
                </label>
                <div className="relative">
                  <input
                    type={showCustomApiKey ? 'text' : 'password'}
                    autoComplete="off"
                    value={customApiKey}
                    onChange={(e) => setCustomApiKey(e.target.value)}
                    placeholder="Paste API key or bot token..."
                    className="w-full rounded-lg border border-white/10 bg-[#0D0F14] py-2 pr-9 pl-3 font-mono-tabular text-white outline-none focus:border-[#FF5A1F]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowCustomApiKey((v) => !v)}
                    className="absolute top-1/2 right-2.5 -translate-y-1/2 text-gray-400 hover:text-white"
                    aria-label={showCustomApiKey ? 'Hide key' : 'Show key'}
                  >
                    {showCustomApiKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  </button>
                </div>
              </div>
              <div>
                <label className="mb-1 block text-gray-300">Description</label>
                <input
                  value={customDescription}
                  onChange={(e) => setCustomDescription(e.target.value)}
                  placeholder="Optional summary of app capabilities"
                  className="w-full rounded-lg border border-white/10 bg-[#0D0F14] px-3 py-2 text-white outline-none focus:border-[#FF5A1F]"
                />
              </div>
              <div className="flex items-center gap-2 text-[11px] text-emerald-300">
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>Default permissions: Read-Only until elevated</span>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAddServerOpen(false)}
                  className="rounded-lg border border-white/10 px-4 py-2 text-gray-300 hover:bg-white/5"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-[#FF5A1F] px-4 py-2 font-semibold text-white hover:bg-[#FF703D]"
                >
                  Connect App
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Remote MCP Server Tool Inspector & Executor Modal */}
      {selectedRemoteServer && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          onClick={() => {
            setSelectedRemoteId(null);
            setToolResultPreview(null);
          }}
        >
          <div
            className="max-h-[85vh] w-full max-w-xl overflow-y-auto rounded-xl border border-white/15 bg-[#12141A] p-5 shadow-2xl space-y-4 text-xs"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between border-b border-white/8 pb-3">
              <div>
                <h3 className="font-display text-lg font-bold text-white">{selectedRemoteServer.name}</h3>
                <p className="font-mono-tabular text-[11px] text-gray-400">
                  {selectedRemoteServer.serverUrl} · Protocol {selectedRemoteServer.protocolVersion ?? 'MCP'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedRemoteId(null);
                  setToolResultPreview(null);
                }}
                className="text-gray-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-2">
              {selectedRemoteServer.tools.length === 0 ? (
                <p className="text-gray-400">No tools discovered yet. Click Discover to query tools/list.</p>
              ) : (
                selectedRemoteServer.tools.map((t) => (
                  <div
                    key={t.toolName}
                    className="flex items-center justify-between gap-3 rounded-lg border border-white/8 bg-[#171A21] p-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono-tabular font-semibold text-white">{t.toolName}</span>
                        <span className="uppercase text-[10px] text-[#BBEF1F]">{t.permission}</span>
                      </div>
                      <p className="text-[11px] text-gray-400 truncate">{t.description}</p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={!t.enabled || t.permission !== 'read' || selectedRemoteServer.status !== 'connected'}
                        onClick={() => void handleInvokeRemoteTool(selectedRemoteServer.id, t.toolName)}
                        className="flex items-center gap-1 rounded border border-white/12 px-2 py-1 text-gray-200 hover:border-[#BBEF1F] disabled:opacity-40"
                      >
                        <Play className="h-3 w-3" />
                        <span>Run</span>
                      </button>
                      <select
                        aria-label={`Permission for ${t.toolName}`}
                        value={t.permission}
                        onChange={(e) => void handleRemoteToolPermission(
                          selectedRemoteServer.id,
                          t.toolName,
                          e.target.value as 'read' | 'write' | 'execute'
                        )}
                        className="rounded border border-white/15 bg-[#0D0F14] px-2 py-1 text-[10px] text-gray-200"
                      >
                        <option value="read">Read</option>
                        <option value="write">Write (blocked)</option>
                        <option value="execute">Execute (blocked)</option>
                      </select>
                      <button
                        type="button"
                        onClick={() =>
                          void handleToggleRemoteTool(selectedRemoteServer.id, t.toolName, !t.enabled)
                        }
                        className={`rounded px-2.5 py-1 font-semibold ${
                          t.enabled ? 'bg-emerald-500/20 text-emerald-300' : 'bg-white/10 text-gray-400'
                        }`}
                      >
                        {t.enabled ? 'Enabled' : 'Disabled'}
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            <details className="rounded-lg border border-white/10 bg-[#171A21] p-3">
              <summary className="cursor-pointer font-semibold text-gray-200">Discovered tool schemas</summary>
              <div className="mt-2 space-y-3">
                {selectedRemoteServer.tools.map((tool) => (
                  <div key={tool.toolName}>
                    <div className="mb-1 font-mono-tabular text-[#BBEF1F]">{tool.toolName}</div>
                    <pre className="max-h-40 overflow-auto whitespace-pre-wrap rounded bg-[#0D0F14] p-2 text-[10px] text-gray-300">
                      {JSON.stringify(tool.inputSchema, null, 2)}
                    </pre>
                  </div>
                ))}
              </div>
            </details>

            <div className="rounded-lg border border-white/10 bg-[#171A21] p-3">
              <h4 className="mb-2 font-semibold text-gray-200">Recent MCP tool executions</h4>
              {remoteMcpLogs.length === 0 ? (
                <p className="text-gray-500">No recorded executions.</p>
              ) : (
                <div className="space-y-2">
                  {remoteMcpLogs.map((log) => (
                    <div key={log.id} className="border-b border-white/5 pb-2 last:border-0">
                      <div className="flex justify-between gap-2">
                        <span className="font-mono-tabular text-white">{log.toolName}</span>
                        <span className={log.status === 'success' ? 'text-emerald-300' : 'text-rose-300'}>{log.status}</span>
                      </div>
                      <p className="text-gray-400">{log.errorMessage || log.resultSummary}</p>
                      <time className="text-[10px] text-gray-500">{new Date(log.executedAt).toLocaleString()}</time>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {toolResultPreview && (
              <pre className="max-h-48 overflow-auto rounded-lg border border-white/10 bg-[#0D0F14] p-3 font-mono-tabular text-[11px] text-[#BBEF1F]">
                {toolResultPreview}
              </pre>
            )}
          </div>
        </div>
      )}

      {/* Real Google Workspace Gmail Modal */}
      <GmailWorkspaceModal open={gmailOpen} onClose={() => setGmailOpen(false)} />
    </div>
  );
};


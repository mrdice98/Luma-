import React, { useEffect, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Copy,
  ExternalLink,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import type {
  BackendRiskConfig,
  BackendTradeApproval,
  TelegramConfigState,
  TelegramDeliveryLogItem,
  ToolExecutionLogItem,
  TradingViewWebhookEvent,
} from '../types/luma';

export const TradingViewSetupPanel: React.FC<{ onRefreshAll: () => Promise<void> }> = ({
  onRefreshAll,
}) => {
  const [webhookUrl, setWebhookUrl] = useState('');
  const [secretConfigured, setSecretConfigured] = useState(false);
  const [secretInput, setSecretInput] = useState('');
  const [events, setEvents] = useState<TradingViewWebhookEvent[]>([]);
  const [testSymbol, setTestSymbol] = useState('EUR/USD');
  const [testSignal, setTestSignal] = useState<'BUY' | 'SELL'>('BUY');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const loadTv = async () => {
    try {
      const resp = await fetch('/api/connect/tradingview');
      if (resp.ok) {
        const d = (await resp.json()) as {
          webhookUrl: string;
          secretConfigured: boolean;
          events: TradingViewWebhookEvent[];
        };
        setWebhookUrl(d.webhookUrl);
        setSecretConfigured(d.secretConfigured);
        setEvents(d.events || []);
      }
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    void loadTv();
  }, []);

  const handleConfigure = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const resp = await fetch('/api/connect/tradingview/configure', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ webhookSecret: secretInput.trim() || undefined }),
      });
      if (resp.ok) {
        setSecretInput('');
        setStatusMsg('TradingView HMAC webhook configured & active.');
        await loadTv();
        await onRefreshAll();
      }
    } finally {
      setBusy(false);
    }
  };

  const handleTestAlert = async () => {
    setBusy(true);
    setStatusMsg(null);
    try {
      const resp = await fetch('/api/connect/tradingview/test-alert', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ symbol: testSymbol, signal: testSignal, timeframe: '1H' }),
      });
      const data = (await resp.json()) as { ok?: boolean; approvalId?: string | null };
      if (resp.ok && data.ok) {
        setStatusMsg(
          `Verified Pine alert parsed for ${testSymbol}. AI analyzed & staged proposal ${data.approvalId ?? ''}.`
        );
        await loadTv();
        await onRefreshAll();
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4 rounded-xl border border-white/10 bg-[#12141A] p-5 text-xs">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold text-white">
            TradingView Integration · Alerts, Webhooks & Chart Links
          </h2>
          <p className="mt-0.5 text-gray-400">
            TradingView does not provide an unrestricted broker OAuth or direct trade API. LUMA receives HMAC-verified TradingView Pine Script webhook alerts, analyzes setups, notifies Telegram, and stages risk-checked trade approvals.
          </p>
        </div>
        <a
          href="https://www.tradingview.com/chart/?symbol=FX:EURUSD"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 px-3 py-1.5 font-semibold text-white hover:border-[#FF5A1F]"
        >
          <ExternalLink className="h-3.5 w-3.5" />
          <span>Open TradingView Chart</span>
        </a>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <form onSubmit={handleConfigure} className="space-y-3 rounded-xl border border-white/8 bg-[#171A21] p-4">
          <div className="font-semibold text-white">1. Webhook Endpoint & HMAC Secret</div>
          <div className="flex items-center gap-2">
            <input
              readOnly
              value={webhookUrl || '/api/webhooks/tradingview'}
              className="w-full rounded-lg border border-white/10 bg-[#0D0F14] px-3 py-2 font-mono-tabular text-[#BBEF1F]"
            />
            <button
              type="button"
              onClick={() => navigator.clipboard?.writeText(webhookUrl)}
              className="shrink-0 rounded-lg border border-white/15 p-2 text-gray-300 hover:text-white"
              title="Copy Webhook URL"
            >
              <Copy className="h-3.5 w-3.5" />
            </button>
          </div>
          <div>
            <label className="mb-1 block text-gray-400">
              Signing Secret ({secretConfigured ? 'Configured on Server' : 'Not Configured Yet'})
            </label>
            <input
              type="password"
              value={secretInput}
              onChange={(e) => setSecretInput(e.target.value)}
              placeholder="Paste custom secret or leave blank to auto-generate"
              className="w-full rounded-lg border border-white/10 bg-[#0D0F14] px-3 py-2 font-mono-tabular text-white"
            />
          </div>
          <button
            type="submit"
            disabled={busy}
            className="rounded-lg bg-[#FF5A1F] px-4 py-2 font-semibold text-white hover:bg-[#FF703D]"
          >
            {secretConfigured ? 'Rotate / Save Webhook Secret' : 'Enable TradingView Webhook'}
          </button>
        </form>

        <div className="space-y-3 rounded-xl border border-white/8 bg-[#171A21] p-4">
          <div className="font-semibold text-white">2. Pine Script JSON Payload & Signal Test</div>
          <pre className="overflow-x-auto rounded-lg bg-[#0D0F14] p-2.5 font-mono-tabular text-[11px] text-gray-300">
{`{"symbol":"{{ticker}}","timeframe":"{{interval}}","signal":"{{strategy.order.action}}","price":{{close}},"indicator":"EMA Cross"}`}
          </pre>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={testSymbol}
              onChange={(e) => setTestSymbol(e.target.value)}
              className="rounded-lg border border-white/10 bg-[#0D0F14] px-3 py-2 text-white"
            >
              <option value="EUR/USD">EUR/USD</option>
              <option value="BTC/USD">BTC/USD</option>
              <option value="XAU/USD">XAU/USD</option>
              <option value="GBP/USD">GBP/USD</option>
            </select>
            <select
              value={testSignal}
              onChange={(e) => setTestSignal(e.target.value as 'BUY' | 'SELL')}
              className="rounded-lg border border-white/10 bg-[#0D0F14] px-3 py-2 text-white"
            >
              <option value="BUY">BUY Alert</option>
              <option value="SELL">SELL Alert</option>
            </select>
            <button
              type="button"
              onClick={handleTestAlert}
              disabled={busy}
              className="rounded-lg border border-[#BBEF1F]/50 bg-[#BBEF1F]/15 px-3.5 py-2 font-semibold text-[#BBEF1F] hover:bg-[#BBEF1F]/25"
            >
              Send Signed Test Alert
            </button>
          </div>
          {statusMsg && <p className="text-emerald-300">{statusMsg}</p>}
        </div>
      </div>

      {/* Received TradingView Alerts */}
      <div className="space-y-2">
        <div className="font-semibold text-white">Recent Verified Webhook Alerts ({events.length})</div>
        {events.length === 0 ? (
          <p className="text-gray-500">No TradingView webhook alerts received yet.</p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-white/8">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-white/8 text-gray-400">
                  <th className="px-3 py-2">Symbol</th>
                  <th className="px-3 py-2">TF</th>
                  <th className="px-3 py-2">Signal</th>
                  <th className="px-3 py-2">Verified</th>
                  <th className="px-3 py-2">AI Analysis Summary</th>
                  <th className="px-3 py-2">Approval</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/6">
                {events.slice(0, 10).map((ev) => (
                  <tr key={ev.id}>
                    <td className="px-3 py-2 font-semibold text-white">{ev.symbol}</td>
                    <td className="px-3 py-2 font-mono-tabular text-gray-300">{ev.timeframe}</td>
                    <td className="px-3 py-2 font-semibold text-[#BBEF1F]">{ev.signalType}</td>
                    <td className="px-3 py-2">{ev.verified ? 'HMAC OK' : 'Rejected'}</td>
                    <td className="px-3 py-2 text-gray-300 max-w-md truncate">{ev.aiSummary ?? ev.status}</td>
                    <td className="px-3 py-2 font-mono-tabular text-amber-300">{ev.approvalId ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

export const TelegramSetupPanel: React.FC<{ onRefreshAll: () => Promise<void> }> = ({
  onRefreshAll,
}) => {
  const [cfg, setCfg] = useState<TelegramConfigState | null>(null);
  const [logs, setLogs] = useState<TelegramDeliveryLogItem[]>([]);
  const [hasToken, setHasToken] = useState(false);
  const [botToken, setBotToken] = useState('');
  const [chatId, setChatId] = useState('');
  const [allowedIds, setAllowedIds] = useState('');
  const [testText, setTestText] = useState('LUMA Telegram connectivity test.');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const loadTg = async () => {
    try {
      const resp = await fetch('/api/connect/telegram');
      if (resp.ok) {
        const d = (await resp.json()) as {
          config: TelegramConfigState;
          hasBotToken: boolean;
          logs: TelegramDeliveryLogItem[];
        };
        setCfg(d.config);
        setHasToken(d.hasBotToken);
        setChatId(d.config.chatId || '');
        setAllowedIds((d.config.allowedUserIds || []).join(', '));
        setLogs(d.logs || []);
      }
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    void loadTg();
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const resp = await fetch('/api/connect/telegram/configure', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          botToken: botToken.trim() || undefined,
          chatId: chatId.trim(),
          allowedUserIds: allowedIds
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
          interactiveApprovals: cfg?.interactiveApprovals ?? true,
          notifications: cfg?.notifications,
        }),
      });
      const d = (await resp.json()) as { ok?: boolean; botUsername?: string; error?: string };
      if (!resp.ok || !d.ok) {
        setFeedback(d.error || 'Telegram verification failed.');
      } else {
        setBotToken('');
        setFeedback(`Verified bot @${d.botUsername} and sent confirmation message.`);
        await loadTg();
        await onRefreshAll();
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSendTest = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      const resp = await fetch('/api/connect/telegram/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          eventType: 'manual_message',
          title: 'LUMA Manual Alert',
          text: testText,
        }),
      });
      const d = (await resp.json()) as { ok?: boolean; error?: string };
      setFeedback(d.ok ? 'Telegram notification delivered.' : d.error || 'Delivery failed.');
      await loadTg();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4 rounded-xl border border-white/10 bg-[#12141A] p-5 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-display text-lg font-bold text-white">
            Telegram Bot Integration · Real Bot API & Interactive Trade Approvals
          </h2>
          <p className="text-gray-400">
            Status: <strong className="text-white">{cfg?.status ?? 'disconnected'}</strong>
            {cfg?.botUsername ? ` · @${cfg.botUsername}` : ''}
            {hasToken ? ' · Encrypted Bot Token Stored' : ''}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <form onSubmit={handleSave} className="space-y-3 rounded-xl border border-white/8 bg-[#171A21] p-4">
          <div className="font-semibold text-white">Bot Setup (@BotFather)</div>
          <div>
            <label className="mb-1 block text-gray-400">Bot Token (encrypted at rest)</label>
            <input
              type="password"
              value={botToken}
              onChange={(e) => setBotToken(e.target.value)}
              placeholder={hasToken ? 'Token stored (paste to replace)' : '123456:ABC-DEF...'}
              className="w-full rounded-lg border border-white/10 bg-[#0D0F14] px-3 py-2 font-mono-tabular text-white"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="mb-1 block text-gray-400">Target Chat / Channel ID</label>
              <input
                required
                value={chatId}
                onChange={(e) => setChatId(e.target.value)}
                placeholder="e.g. 123456789"
                className="w-full rounded-lg border border-white/10 bg-[#0D0F14] px-3 py-2 font-mono-tabular text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-gray-400">Authorized Approver User IDs</label>
              <input
                value={allowedIds}
                onChange={(e) => setAllowedIds(e.target.value)}
                placeholder="e.g. 123456789"
                className="w-full rounded-lg border border-white/10 bg-[#0D0F14] px-3 py-2 font-mono-tabular text-white"
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={busy}
            className="rounded-lg bg-[#FF5A1F] px-4 py-2 font-semibold text-white hover:bg-[#FF703D]"
          >
            {busy ? 'Testing Bot API...' : 'Test & Connect Telegram Bot'}
          </button>
          {feedback && <p className="text-[#BBEF1F]">{feedback}</p>}
        </form>

        <div className="space-y-3 rounded-xl border border-white/8 bg-[#171A21] p-4">
          <div className="font-semibold text-white">Send Test Notification & Delivery Logs</div>
          <div className="flex gap-2">
            <input
              value={testText}
              onChange={(e) => setTestText(e.target.value)}
              className="w-full rounded-lg border border-white/10 bg-[#0D0F14] px-3 py-2 text-white"
            />
            <button
              type="button"
              onClick={handleSendTest}
              disabled={busy}
              className="flex shrink-0 items-center gap-1.5 rounded-lg border border-[#BBEF1F]/50 bg-[#BBEF1F]/15 px-3 py-2 font-semibold text-[#BBEF1F]"
            >
              <Send className="h-3.5 w-3.5" />
              <span>Send</span>
            </button>
          </div>
          <div className="max-h-40 space-y-1.5 overflow-y-auto">
            {logs.length === 0 ? (
              <p className="text-gray-500">No Telegram deliveries recorded yet.</p>
            ) : (
              logs.slice(0, 8).map((l) => (
                <div
                  key={l.id}
                  className="flex items-center justify-between gap-2 rounded border border-white/6 bg-[#0D0F14] px-2.5 py-1.5"
                >
                  <span className="truncate text-gray-300">
                    [{l.event_type}] {l.message_preview}
                  </span>
                  <span
                    className={`shrink-0 font-semibold uppercase ${
                      l.status === 'sent' ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {l.status}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export const MT5BridgePanel: React.FC<{ onRefreshAll: () => Promise<void> }> = ({
  onRefreshAll,
}) => {
  const [account, setAccount] = useState<Record<string, unknown> | null>(null);
  const [bridgeUrl, setBridgeUrl] = useState('');
  const [bridgeToken, setBridgeToken] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [brokerPassword, setBrokerPassword] = useState('');
  const [serverName, setServerName] = useState('');
  const [mode, setMode] = useState<'demo' | 'live'>('demo');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const loadMt5 = async () => {
    try {
      const resp = await fetch('/api/connect/mt5');
      if (resp.ok) {
        const d = (await resp.json()) as { account: Record<string, unknown> | null };
        setAccount(d.account);
      }
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    void loadMt5();
  }, []);

  const handleConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const resp = await fetch('/api/connect/mt5/connect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accountMode: mode,
          bridgeUrl: bridgeUrl.trim() || undefined,
          bridgeToken: bridgeToken.trim() || undefined,
          accountNumber: accountNumber.trim() || undefined,
          serverName: serverName.trim() || undefined,
          password: brokerPassword.trim() || undefined,
        }),
      });
      const d = (await resp.json()) as { ok?: boolean; error?: string; account?: Record<string, unknown> };
      if (!resp.ok || !d.ok) {
        setMsg(d.error || 'Failed to connect MT5 bridge.');
      } else {
        setBridgeToken('');
        setBrokerPassword('');
        setAccount(d.account ?? null);
        setMsg(`MT5 (${mode === 'live' ? 'Real/Live' : 'Demo'}) Bridge synchronized successfully.`);
        await onRefreshAll();
      }
    } finally {
      setBusy(false);
    }
  };

  const handleCloseAllMt5 = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const resp = await fetch('/api/connect/brokers/mt5/close-all', { method: 'POST' });
      const d = (await resp.json()) as { ok?: boolean; message?: string; account?: Record<string, unknown> };
      setMsg(d.message || (d.ok ? 'All MT5 positions closed.' : 'Failed closing positions.'));
      if (d.account) setAccount(d.account);
      await onRefreshAll();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4 rounded-xl border border-white/10 bg-[#12141A] p-5 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-display text-lg font-bold text-white">
            MetaTrader 5 (MT5) · Demo & Real/Live Execution Bridge
          </h2>
          <p className="text-gray-400">
            Enter your MT5 Login/ID, Password, Server, Demo/Real mode, and Bridge HTTP URL. Credentials stay encrypted on the backend and never enter browser storage or AI prompts.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {account && Array.isArray(account.positions) && account.positions.length > 0 && (
            <button
              type="button"
              onClick={() => void handleCloseAllMt5()}
              disabled={busy}
              className="rounded-lg border border-rose-500/40 bg-rose-500/15 px-3 py-1.5 font-semibold text-rose-300 hover:bg-rose-500/25"
            >
              Close All ({account.positions.length})
            </button>
          )}
          <button
            type="button"
            onClick={() => void loadMt5()}
            className="flex items-center gap-1.5 rounded-lg border border-white/15 px-3 py-1.5 text-gray-200 hover:border-white/30"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Sync Telemetry</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <form onSubmit={handleConnect} className="space-y-3 rounded-xl border border-white/8 bg-[#171A21] p-4">
          <div className="grid grid-cols-2 gap-2">
            {(['demo', 'live'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMode(m)}
                className={`rounded-lg border px-3 py-2 font-semibold uppercase ${
                  mode === m
                    ? m === 'live'
                      ? 'border-emerald-500 bg-emerald-500/15 text-emerald-300'
                      : 'border-[#FF5A1F] bg-[#FF5A1F]/15 text-white'
                    : 'border-white/10 bg-[#0D0F14] text-gray-400'
                }`}
              >
                {m === 'live' ? 'Real / Live MT5' : 'Demo MT5 Account'}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <input
              value={accountNumber}
              onChange={(e) => setAccountNumber(e.target.value)}
              placeholder="Login / Account ID (e.g. 50241890)"
              className="w-full rounded-lg border border-white/10 bg-[#0D0F14] px-3 py-2 font-mono-tabular text-white"
            />
            <input
              value={serverName}
              onChange={(e) => setServerName(e.target.value)}
              placeholder="Broker Server (e.g. Exness-MT5Real)"
              className="w-full rounded-lg border border-white/10 bg-[#0D0F14] px-3 py-2 font-mono-tabular text-white"
            />
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <input
              type="password"
              autoComplete="new-password"
              value={brokerPassword}
              onChange={(e) => setBrokerPassword(e.target.value)}
              placeholder="Broker Password (encrypted)"
              className="w-full rounded-lg border border-white/10 bg-[#0D0F14] px-3 py-2 font-mono-tabular text-white"
            />
            <input
              required
              value={bridgeUrl}
              onChange={(e) => setBridgeUrl(e.target.value)}
              placeholder="Bridge HTTP URL (http://127.0.0.1:8765)"
              className="w-full rounded-lg border border-white/10 bg-[#0D0F14] px-3 py-2 font-mono-tabular text-white"
            />
          </div>
          <input
            type="password"
            value={bridgeToken}
            onChange={(e) => setBridgeToken(e.target.value)}
            placeholder="Optional Bridge Bearer Token"
            className="w-full rounded-lg border border-white/10 bg-[#0D0F14] px-3 py-2 font-mono-tabular text-white"
          />
          <button
            type="submit"
            disabled={busy}
            className="rounded-lg bg-[#FF5A1F] px-4 py-2 font-semibold text-white hover:bg-[#FF703D]"
          >
            {busy ? 'Connecting Bridge...' : `Connect & Sync ${mode === 'live' ? 'Real' : 'Demo'} MT5`}
          </button>
          {msg && <p className="text-[#BBEF1F]">{msg}</p>}
        </form>

        <div className="rounded-xl border border-white/8 bg-[#171A21] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-white">Live MT5 Account Telemetry</span>
            <span className="font-mono-tabular text-emerald-400">
              {account ? `Bridge: ${String(account.bridgeHealth)}` : 'Disconnected'}
            </span>
          </div>
          {account ? (
            <div className="grid grid-cols-2 gap-3 font-mono-tabular sm:grid-cols-3">
              <div>
                <div className="text-[11px] text-gray-400">Balance</div>
                <div className="text-sm font-bold text-white">${Number(account.balance).toLocaleString()}</div>
              </div>
              <div>
                <div className="text-[11px] text-gray-400">Equity</div>
                <div className="text-sm font-bold text-[#BBEF1F]">${Number(account.equity).toLocaleString()}</div>
              </div>
              <div>
                <div className="text-[11px] text-gray-400">Free Margin</div>
                <div className="text-sm font-bold text-white">${Number(account.freeMargin).toLocaleString()}</div>
              </div>
              <div>
                <div className="text-[11px] text-gray-400">Open Positions</div>
                <div className="text-sm font-bold text-white">
                  {Array.isArray(account.positions) ? account.positions.length : 0}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-gray-400">Pending Orders</div>
                <div className="text-sm font-bold text-white">
                  {Array.isArray(account.orders) ? account.orders.length : 0}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-gray-400">Last Sync</div>
                <div className="truncate text-[11px] text-gray-300">
                  {new Date(String(account.lastSyncedAt)).toLocaleTimeString()}
                </div>
              </div>
            </div>
          ) : (
            <p className="text-gray-400">Connect MT5 Bridge to inspect balance, equity, margin, and positions.</p>
          )}
        </div>
      </div>
    </div>
  );
};

export const ApprovalsAndActivityPanel: React.FC<{
  approvals: BackendTradeApproval[];
  toolLogs: ToolExecutionLogItem[];
  riskConfig: BackendRiskConfig | null;
  onApprove: (id: string) => Promise<void>;
  onReject: (id: string) => Promise<void>;
  onRefresh: () => Promise<void>;
}> = ({ approvals, toolLogs, riskConfig, onApprove, onReject, onRefresh }) => {
  return (
    <div className="space-y-5 text-xs">
      {/* Risk Guardrails Snapshot */}
      {riskConfig && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#12141A] p-4">
          <div className="flex items-center gap-2.5">
            {riskConfig.killSwitchActive ? (
              <ShieldAlert className="h-4 w-4 text-rose-400" />
            ) : (
              <ShieldCheck className="h-4 w-4 text-emerald-400" />
            )}
            <span className="font-semibold text-white">
              Backend Guardian Risk Gate · {riskConfig.paperModeOnly ? 'Paper Mode Enforced' : 'Live Authorized'}
            </span>
          </div>
          <div className="flex flex-wrap gap-4 font-mono-tabular text-gray-300">
            <span>Max Risk/Trade: {riskConfig.maxRiskPerTradePct}%</span>
            <span>Daily Loss Cap: {riskConfig.maxDailyLossPct}%</span>
            <span>Mandatory SL: {riskConfig.mandatoryStopLoss ? 'ON' : 'OFF'}</span>
            <span>Min R:R: {riskConfig.minRiskReward}</span>
          </div>
        </div>
      )}

      {/* Pending & Historical Trade Approvals */}
      <div className="rounded-xl border border-white/10 bg-[#12141A] p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="font-display text-base font-bold text-white">
            Trade Approval Queue ({approvals.length})
          </h3>
          <button
            type="button"
            onClick={() => void onRefresh()}
            className="flex items-center gap-1 rounded-lg border border-white/12 px-2.5 py-1 text-gray-300 hover:text-white"
          >
            <RefreshCw className="h-3 w-3" />
            <span>Refresh</span>
          </button>
        </div>

        {approvals.length === 0 ? (
          <p className="text-gray-500">No trade proposals staged yet. AI tools or TradingView alerts will appear here for sign-off.</p>
        ) : (
          <div className="space-y-2">
            {approvals.map((a) => (
              <div
                key={a.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/8 bg-[#171A21] p-3.5"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2 font-mono-tabular">
                    <span className={a.direction === 'BUY' ? 'font-bold text-emerald-400' : 'font-bold text-rose-400'}>
                      {a.direction}
                    </span>
                    <span className="font-display text-sm font-bold text-white">{a.symbol}</span>
                    <span className="text-gray-400">· {a.appId.toUpperCase()} · {a.mode.toUpperCase()}</span>
                    <span className="text-[#BBEF1F]">Status: {a.status}</span>
                  </div>
                  <div className="font-mono-tabular text-[11px] text-gray-300">
                    Qty {a.quantity} @ {a.entryPrice} · SL {a.stopLoss} · TP {a.takeProfit} · Risk {a.riskPct}% ({a.riskReward})
                  </div>
                  <p className="text-[11px] text-gray-400 truncate max-w-2xl">{a.rationale}</p>
                </div>

                {a.status === 'pending' ? (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void onReject(a.id)}
                      className="flex items-center gap-1 rounded-lg border border-white/12 px-3 py-1.5 text-gray-300 hover:bg-white/5"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      <span>Reject</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void onApprove(a.id)}
                      className="flex items-center gap-1 rounded-lg bg-[#FF5A1F] px-3 py-1.5 font-semibold text-white hover:bg-[#FF703D]"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>Approve & Execute</span>
                    </button>
                  </div>
                ) : (
                  <div className="text-[11px] text-gray-400">
                    {a.approvedBy ? `By ${a.approvedBy}` : a.status}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Tool Execution Activity Log */}
      <div className="rounded-xl border border-white/10 bg-[#12141A] p-5 space-y-3">
        <div className="flex items-center gap-2">
          <Activity className="h-4 w-4 text-[#FF5A1F]" />
          <h3 className="font-display text-base font-bold text-white">
            Connected App Tool Execution Activity ({toolLogs.length})
          </h3>
        </div>
        {toolLogs.length === 0 ? (
          <p className="text-gray-500">No connected app tool executions logged yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-white/8 text-gray-400">
                  <th className="px-3 py-2">Time</th>
                  <th className="px-3 py-2">App</th>
                  <th className="px-3 py-2">Tool</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2">Summary</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/6">
                {toolLogs.slice(0, 20).map((log) => (
                  <tr key={log.id}>
                    <td className="px-3 py-2 font-mono-tabular text-gray-400">
                      {new Date(log.executedAt).toLocaleTimeString()}
                    </td>
                    <td className="px-3 py-2 font-semibold text-white">{log.appId}</td>
                    <td className="px-3 py-2 font-mono-tabular text-[#BBEF1F]">{log.toolName}</td>
                    <td className={`px-3 py-2 font-semibold uppercase ${log.status === 'success' ? 'text-emerald-400' : 'text-rose-400'}`}>
                      {log.status}
                    </td>
                    <td className="px-3 py-2 text-gray-300">{log.resultSummary}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { ConnectAppItem } from '../types/luma';
import { AppLogo } from './AppLogo';

interface ConnectAppDialogProps {
  app: ConnectAppItem | null;
  onClose: () => void;
  onConnected: () => Promise<void>;
  onToggleTool: (appId: string, toolName: string, enabled: boolean) => Promise<void>;
  onDisconnect: (appId: string) => Promise<void>;
}

export const ConnectAppDialog: React.FC<ConnectAppDialogProps> = ({
  app,
  onClose,
  onConnected,
  onToggleTool,
  onDisconnect,
}) => {
  const [accountMode, setAccountMode] = useState<'demo' | 'live'>('demo');
  const [apiKey, setApiKey] = useState('');
  const [apiSecret, setApiSecret] = useState('');
  const [passphrase, setPassphrase] = useState('');
  const [bridgeUrl, setBridgeUrl] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [brokerPassword, setBrokerPassword] = useState('');
  const [serverName, setServerName] = useState('');
  const [chatId, setChatId] = useState('');
  const [allowedUsers, setAllowedUsers] = useState('');
  const [webhookSecret, setWebhookSecret] = useState('');
  const [executionEnabled, setExecutionEnabled] = useState(false);
  const [showKey, setShowKey] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!app) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    setApiKey('');
    setApiSecret('');
    setPassphrase('');
    setBrokerPassword('');
    setShowPassword(false);
    setExecutionEnabled(false);
  }, [app]);

  useEffect(() => {
    const onMessage = (ev: MessageEvent) => {
      if (ev.data?.type === 'OAUTH_AUTH_SUCCESS' && app && ev.data?.appId === app.id) {
        setBusy(false);
        setSuccessMsg(`${app.name} authorized via Official OAuth 2.0 (PKCE S256). Tools discovered.`);
        void onConnected();
      } else if (ev.data?.type === 'LUMA_OAUTH_ERROR') {
        setBusy(false);
        setErrorMsg(String(ev.data?.error || 'OAuth authorization was declined.'));
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [app, onConnected]);

  if (!app) return null;

  const isCryptoExchange = app.category === 'Crypto Exchanges';
  const isBroker = app.category === 'Trading & Brokers';

  const handleOAuthConnect = async () => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const resp = await fetch('/api/connect/oauth/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ appId: app.id }),
      });
      const data = (await resp.json()) as {
        ok?: boolean;
        authorizeUrl?: string;
        error?: string;
      };
      if (!resp.ok || !data.ok || !data.authorizeUrl) {
        setBusy(false);
        setErrorMsg(data.error || 'Could not initiate OAuth session.');
        return;
      }
      const popup = window.open(
        data.authorizeUrl,
        `luma_oauth_${app.id}`,
        'width=520,height=640,noopener=false'
      );
      if (!popup) {
        setBusy(false);
        setErrorMsg('Popup blocked by browser. Allow popups to authorize with provider.');
      }
    } catch {
      setBusy(false);
      setErrorMsg('Network error starting OAuth flow.');
    }
  };

  const handleDirectConnectSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const resp = await fetch(`/api/connect/apps/${encodeURIComponent(app.id)}/connect`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accountMode,
          apiKey: apiKey.trim() || undefined,
          apiSecret: apiSecret.trim() || undefined,
          passphrase: passphrase.trim() || undefined,
          bridgeUrl: bridgeUrl.trim() || undefined,
          bridgeToken: apiKey.trim() || undefined,
          accountNumber: accountNumber.trim() || undefined,
          serverName: serverName.trim() || undefined,
          password: brokerPassword.trim() || undefined,
          chatId: chatId.trim() || undefined,
          allowedUserIds: allowedUsers
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
          webhookSecret: webhookSecret.trim() || undefined,
          executionEnabled: isCryptoExchange ? executionEnabled : false,
        }),
      });
      const body = (await resp.json()) as { ok?: boolean; error?: string };
      if (!resp.ok || !body.ok) {
        setErrorMsg(body.error || 'Connection failed.');
        return;
      }
      setApiKey('');
      setApiSecret('');
      setPassphrase('');
      setBrokerPassword('');
      setSuccessMsg(`${app.name} connected & tools registered. Encrypted credentials stored server-side.`);
      await onConnected();
    } catch {
      setErrorMsg('Network error connecting application.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      onClick={onClose}
    >
      <div
        className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-white/15 bg-[#12141A] p-5 shadow-2xl space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-3">
          <div className="flex items-center gap-3">
            <AppLogo id={app.id} name={app.name} shortCode={app.shortCode} size="md" />
            <div>
              <h3 className="font-display text-lg font-bold text-white">
                {app.status === 'connected' ? `Manage ${app.name}` : `Connect ${app.name}`}
              </h3>
              <p className="text-xs text-gray-400">
                {app.category} · {app.authType.toUpperCase()} ·{' '}
                {app.status === 'connected' ? 'Connected' : 'Not Connected'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-gray-400 hover:text-white"
            aria-label="Close connect dialog"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Permissions Explanation */}
        <div className="rounded-xl border border-white/10 bg-[#171A21] p-3.5 text-xs space-y-2">
          <div className="flex items-center gap-2 font-semibold text-white">
            <ShieldCheck className="h-4 w-4 text-emerald-400" />
            <span>Permissions & Security Policy</span>
          </div>
          <p className="text-gray-300 leading-relaxed">{app.permissionsSummary}</p>
          <p className="text-[11px] text-gray-400">{app.docsNote}</p>
          <div className="flex flex-wrap gap-3 pt-1 text-[11px] font-mono-tabular text-[#BBEF1F]">
            {app.scopes.map((s) => (
              <span key={s}>{s}</span>
            ))}
          </div>
        </div>

        {isCryptoExchange && (
          <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
            <div>
              <strong>No Withdrawal Permissions:</strong> LUMA defaults all crypto exchanges to Read-Only access. Only enable Spot/Trade permissions if you explicitly opt in below, and never enable Withdrawals.
            </div>
          </div>
        )}

        {/* OAuth Flow Section */}
        {app.authType === 'oauth2' && (
          <div className="rounded-xl border border-white/10 bg-[#171A21] p-4 space-y-3 text-xs">
            <div className="font-semibold text-white">Official OAuth 2.0 Authorization (PKCE S256)</div>
            <p className="text-gray-400">
              Authenticate directly with {app.name} in a secure authorization window. LUMA never asks for or stores your account password.
            </p>
            <button
              type="button"
              onClick={handleOAuthConnect}
              disabled={busy}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#FF5A1F] px-4 py-2.5 font-semibold text-white hover:bg-[#FF703D] disabled:opacity-60"
            >
              <ExternalLink className="h-4 w-4" />
              <span>{busy ? 'Waiting for OAuth Authorization...' : `Authorize with ${app.name} OAuth`}</span>
            </button>
          </div>
        )}

        {/* API Key / Bridge / Webhook Setup Form */}
        <form onSubmit={handleDirectConnectSubmit} className="space-y-3 text-xs">
          {(isBroker || isCryptoExchange) && (
            <div className="grid grid-cols-2 gap-2">
              {(['demo', 'live'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setAccountMode(mode)}
                  className={`rounded-lg border px-3 py-2 font-semibold uppercase ${
                    accountMode === mode
                      ? 'border-[#FF5A1F] bg-[#FF5A1F]/15 text-white'
                      : 'border-white/10 bg-[#0D0F14] text-gray-400 hover:text-white'
                  }`}
                >
                  {mode === 'demo' ? 'Demo / Paper / Testnet' : 'Live Account'}
                </button>
              ))}
            </div>
          )}

          {isBroker && (
            <div className="space-y-2.5 rounded-xl border border-white/10 bg-[#171A21] p-3">
              <div className="text-[11px] font-semibold text-white">
                Broker Login, Password & Server ({accountMode === 'live' ? 'Real / Live' : 'Demo'})
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-gray-300">Login / Account ID</label>
                  <input
                    value={accountNumber}
                    onChange={(e) => setAccountNumber(e.target.value)}
                    placeholder="e.g. 50241890"
                    className="w-full rounded-lg border border-white/10 bg-[#0D0F14] px-3 py-2 font-mono-tabular text-white outline-none focus:border-[#FF5A1F]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-gray-300">Broker Server</label>
                  <input
                    value={serverName}
                    onChange={(e) => setServerName(e.target.value)}
                    placeholder={
                      accountMode === 'live'
                        ? 'e.g. Exness-MT5Real / Deriv-Server'
                        : 'e.g. MetaQuotes-Demo / Deriv-Demo'
                    }
                    className="w-full rounded-lg border border-white/10 bg-[#0D0F14] px-3 py-2 font-mono-tabular text-white outline-none focus:border-[#FF5A1F]"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-gray-300">Broker Password (Encrypted Server-Side)</label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={brokerPassword}
                    onChange={(e) => setBrokerPassword(e.target.value)}
                    placeholder="Enter MT5/MT4/Broker password (used via Bridge)"
                    className="w-full rounded-lg border border-white/10 bg-[#0D0F14] py-2 pr-9 pl-3 font-mono-tabular text-white outline-none focus:border-[#FF5A1F]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute top-1/2 right-2.5 -translate-y-1/2 text-gray-400 hover:text-white"
                    aria-label="Toggle broker password visibility"
                  >
                    {showPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-gray-300">
                  Execution Bridge HTTP URL {app.id === 'mt5' || app.id === 'mt4' ? '(Required)' : '(For MT4/MT5/Bridge Login)'}
                </label>
                <input
                  required={app.id === 'mt5' || app.id === 'mt4'}
                  value={bridgeUrl}
                  onChange={(e) => setBridgeUrl(e.target.value)}
                  placeholder="http://127.0.0.1:8765"
                  className="w-full rounded-lg border border-white/10 bg-[#0D0F14] px-3 py-2 font-mono-tabular text-white outline-none focus:border-[#FF5A1F]"
                />
              </div>
            </div>
          )}

          {app.id === 'telegram' && (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-gray-300">Telegram Chat ID</label>
                <input
                  required
                  value={chatId}
                  onChange={(e) => setChatId(e.target.value)}
                  placeholder="e.g. 123456789 or -100..."
                  className="w-full rounded-lg border border-white/10 bg-[#0D0F14] px-3 py-2 font-mono-tabular text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-gray-300">Authorized User IDs (comma-sep)</label>
                <input
                  value={allowedUsers}
                  onChange={(e) => setAllowedUsers(e.target.value)}
                  placeholder="e.g. 123456789"
                  className="w-full rounded-lg border border-white/10 bg-[#0D0F14] px-3 py-2 font-mono-tabular text-white"
                />
              </div>
            </div>
          )}

          {app.authType === 'webhook' && (
            <div>
              <label className="mb-1 block text-gray-300">Webhook Signing Secret (HMAC SHA-256)</label>
              <input
                type={showKey ? 'text' : 'password'}
                value={webhookSecret}
                onChange={(e) => setWebhookSecret(e.target.value)}
                placeholder="Leave blank to auto-generate a secure 40-char secret"
                className="w-full rounded-lg border border-white/10 bg-[#0D0F14] px-3 py-2 font-mono-tabular text-white"
              />
            </div>
          )}

          {app.authType !== 'oauth2' && app.authType !== 'webhook' && (
            <div className="space-y-2">
              <label className="flex items-center gap-1.5 text-gray-300">
                <KeyRound className="h-3.5 w-3.5 text-[#BBEF1F]" />
                <span>
                  {app.id === 'telegram'
                    ? 'Bot Token (@BotFather)'
                    : isBroker
                    ? 'Bridge Bearer Token / API Token (Optional if using Bridge without token)'
                    : `${app.name} API Key / Token (Encrypted Server-Side)`}
                </span>
              </label>
              <div className="relative">
                <input
                  type={showKey ? 'text' : 'password'}
                  autoComplete="off"
                  required={!isBroker}
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder={app.id === 'telegram' ? '123456:ABC-DEF...' : isBroker ? 'Optional Bearer / API token' : `Paste scoped ${app.name} API key or token`}
                  className="w-full rounded-lg border border-white/10 bg-[#0D0F14] py-2 pr-9 pl-3 font-mono-tabular text-white outline-none focus:border-[#FF5A1F]"
                />
                <button
                  type="button"
                  onClick={() => setShowKey((v) => !v)}
                  className="absolute top-1/2 right-2.5 -translate-y-1/2 text-gray-400 hover:text-white"
                  aria-label="Toggle visibility"
                >
                  {showKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                </button>
              </div>

              {isCryptoExchange && (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <input
                    type="password"
                    autoComplete="off"
                    value={apiSecret}
                    onChange={(e) => setApiSecret(e.target.value)}
                    placeholder="API Secret (Optional)"
                    className="w-full rounded-lg border border-white/10 bg-[#0D0F14] px-3 py-2 font-mono-tabular text-white"
                  />
                  {app.id === 'okx' && (
                    <input
                      type="password"
                      autoComplete="off"
                      value={passphrase}
                      onChange={(e) => setPassphrase(e.target.value)}
                      placeholder="OKX Passphrase"
                      className="w-full rounded-lg border border-white/10 bg-[#0D0F14] px-3 py-2 font-mono-tabular text-white"
                    />
                  )}
                </div>
              )}
            </div>
          )}

          {isCryptoExchange && (
            <label className="flex items-center justify-between rounded-lg border border-white/10 bg-[#171A21] p-2.5 cursor-pointer">
              <span className="text-gray-300">
                Allow gated order execution (off by default — Read-Only recommended)
              </span>
              <input
                type="checkbox"
                checked={executionEnabled}
                onChange={(e) => setExecutionEnabled(e.target.checked)}
                className="accent-[#FF5A1F]"
              />
            </label>
          )}

          {errorMsg && (
            <div className="rounded-lg border border-rose-500/35 bg-rose-500/10 p-2.5 text-rose-200">
              {errorMsg}
            </div>
          )}
          {successMsg && (
            <div className="flex items-center gap-2 rounded-lg border border-emerald-500/35 bg-emerald-500/10 p-2.5 text-emerald-200">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            {app.status === 'connected' ? (
              <button
                type="button"
                onClick={async () => {
                  await onDisconnect(app.id);
                  onClose();
                }}
                className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 font-semibold text-rose-300 hover:bg-rose-500/20"
              >
                Disconnect & Wipe Keys
              </button>
            ) : (
              <span className="text-[11px] text-gray-500">
                AES-256-GCM encrypted at rest
              </span>
            )}

            <div className="flex gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-white/10 px-4 py-2 text-gray-300 hover:bg-white/5"
              >
                Close
              </button>
              <button
                type="submit"
                disabled={busy}
                className="rounded-lg bg-[#FF5A1F] px-4 py-2 font-semibold text-white hover:bg-[#FF703D] disabled:opacity-60"
              >
                {busy
                  ? 'Connecting...'
                  : app.status === 'connected'
                  ? 'Update Connection'
                  : 'Connect & Discover Tools'}
              </button>
            </div>
          </div>
        </form>

        {/* Discovered Tools & Per-Tool Permissions */}
        <div className="border-t border-white/10 pt-3 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-white">
              Available Tools ({app.tools.length})
            </span>
            <span className="text-[11px] text-gray-400">
              Toggle tools exposed to LUMA AI
            </span>
          </div>
          <div className="space-y-1.5">
            {app.tools.map((t) => (
              <div
                key={t.toolName}
                className="flex items-center justify-between gap-3 rounded-lg border border-white/8 bg-[#171A21] px-3 py-2 text-xs"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-mono-tabular font-semibold text-white truncate">
                      {t.toolName}
                    </span>
                    <span
                      className={`text-[10px] font-semibold uppercase ${
                        t.permission === 'execute'
                          ? 'text-rose-400'
                          : t.permission === 'write'
                          ? 'text-amber-400'
                          : 'text-emerald-400'
                      }`}
                    >
                      {t.permission}
                    </span>
                  </div>
                  <p className="text-[11px] text-gray-400 truncate">{t.description}</p>
                </div>
                {app.status === 'connected' ? (
                  <button
                    type="button"
                    onClick={() => onToggleTool(app.id, t.toolName, !t.enabled)}
                    className={`shrink-0 rounded-md px-2.5 py-1 text-[11px] font-semibold ${
                      t.enabled
                        ? 'bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30'
                        : 'bg-white/10 text-gray-400 hover:text-white'
                    }`}
                  >
                    {t.enabled ? 'Enabled' : 'Disabled'}
                  </button>
                ) : (
                  <Lock className="h-3.5 w-3.5 shrink-0 text-gray-500" />
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

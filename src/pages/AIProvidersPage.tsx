import React, { useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Plus,
  RefreshCw,
  Sliders,
  Trash2,
  X,
} from 'lucide-react';
import { RobotAvatar } from '../components/RobotAvatar';
import { useLuma } from '../context/LumaContext';
import type { AIProvider } from '../types/luma';

export const AIProvidersPage: React.FC = () => {
  const {
    providers,
    updateProvider,
    addProvider,
    refreshProvidersFromServer,
    plugSecretKey,
    unplugSecretKey,
    isSyncingProviders,
    testProviderConnection,
    agents,
    updateAgent,
  } = useLuma();

  const [editingProvider, setEditingProvider] = useState<AIProvider | null>(null);
  const [baseUrlInput, setBaseUrlInput] = useState('');
  const [defaultModelInput, setDefaultModelInput] = useState('');
  const [envVarHint, setEnvVarHint] = useState('');
  const [configApiKeyInput, setConfigApiKeyInput] = useState('');
  const [showConfigKey, setShowConfigKey] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);
  const [configError, setConfigError] = useState<string | null>(null);

  const [testResults, setTestResults] = useState<Record<string, string>>({});
  const [testingId, setTestingId] = useState<string | null>(null);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [selectedKeyProviderId, setSelectedKeyProviderId] = useState<string>('openai');
  const [spaceApiKeyInput, setSpaceApiKeyInput] = useState('');
  const [showSpaceKey, setShowSpaceKey] = useState(false);

  // Add Provider modal state
  const [addOpen, setAddOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newShortCode, setNewShortCode] = useState('');
  const [newAuthMethod, setNewAuthMethod] = useState<AIProvider['authMethod']>('API Key (Backend)');
  const [newBaseUrl, setNewBaseUrl] = useState('https://api.example.com/v1');
  const [newEnvVarName, setNewEnvVarName] = useState('');
  const [newApiKeyInput, setNewApiKeyInput] = useState('');
  const [showNewKey, setShowNewKey] = useState(false);
  const [newModelsText, setNewModelsText] = useState('');
  const [newDescription, setNewDescription] = useState('');

  const openConfig = (prov: AIProvider) => {
    setEditingProvider(prov);
    setBaseUrlInput(prov.baseUrl);
    setDefaultModelInput(prov.defaultModel);
    setEnvVarHint(
      prov.envVarName ?? `${prov.id.toUpperCase().replace(/[^A-Z0-9]/g, '_')}_API_KEY`
    );
    setConfigApiKeyInput('');
    setShowConfigKey(false);
    setConfigError(null);
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProvider) return;
    setConfigError(null);

    const trimmedKey = configApiKeyInput.trim();
    const targetEnv =
      envVarHint.trim().toUpperCase().replace(/[^A-Z0-9_]/g, '') ||
      `${editingProvider.id.toUpperCase().replace(/[^A-Z0-9]/g, '_')}_API_KEY`;

    if (trimmedKey) {
      setSavingConfig(true);
      const res = await plugSecretKey({
        envVarName: targetEnv,
        apiKey: trimmedKey,
        providerId: editingProvider.id,
      });
      setSavingConfig(false);
      if (!res.ok) {
        setConfigError(res.error ?? 'Failed to plug in API key on server.');
        return;
      }
      setConfigApiKeyInput('');
      setSyncNotice(
        res.discoveredModels.length > 0
          ? `${editingProvider.name} API key plugged in on server — ${res.discoveredModels.length} live model(s) loaded automatically.`
          : `${editingProvider.name} API key plugged in on server — all ${editingProvider.models.length} models unlocked.`
      );
    }

    updateProvider(editingProvider.id, {
      baseUrl: baseUrlInput.trim() || editingProvider.baseUrl,
      defaultModel: defaultModelInput,
      envVarName: targetEnv,
      status:
        trimmedKey || editingProvider.status === 'connected'
          ? 'connected'
          : 'not_configured',
    });
    setEditingProvider(null);
  };

  const handleUnplugConfigKey = async () => {
    if (!editingProvider) return;
    const targetEnv =
      envVarHint.trim().toUpperCase().replace(/[^A-Z0-9_]/g, '') ||
      editingProvider.envVarName ||
      `${editingProvider.id.toUpperCase().replace(/[^A-Z0-9]/g, '_')}_API_KEY`;
    const res = await unplugSecretKey(targetEnv);
    setConfigApiKeyInput('');
    if (!res.hasApiKey) {
      setSyncNotice(`Unplugged session API key for ${editingProvider.name}.`);
    } else {
      setSyncNotice(
        `Session key cleared; ${targetEnv} remains active from server .env / Secrets.`
      );
    }
    setEditingProvider(null);
  };

  const handleSyncAll = async () => {
    const res = await refreshProvidersFromServer();
    if (res.newlyConnected.length > 0) {
      setSyncNotice(
        `Detected server API keys for ${res.newlyConnected.join(', ')} — models unlocked automatically in the Agent prompt bar.`
      );
    } else if (res.connectedCount > 0) {
      setSyncNotice(
        `${res.connectedCount} provider(s) active via server API keys and synced with latest discovered models.`
      );
    } else {
      setSyncNotice(
        'Sync complete. Add provider API keys in your server Secrets / .env file and click Sync to unlock their models automatically.'
      );
    }
  };

  const handleAddProvider = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    const models = newModelsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const shortCode =
      newShortCode.trim().toUpperCase().slice(0, 3) ||
      newName.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 2) ||
      'AI';
    const rawSlug = newName.trim().toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_|_$/g, '');
    const envVar =
      newEnvVarName.trim().toUpperCase().replace(/[^A-Z0-9_]/g, '') ||
      `${rawSlug || 'CUSTOM'}_API_KEY`;

    const created = addProvider({
      name: newName.trim(),
      shortCode,
      description:
        newDescription.trim() || 'Custom AI provider integrated with server-side secret binding.',
      authMethod: newAuthMethod,
      authNote: `Bound to ${envVar} on server (in-memory plug-in or Secrets/.env).`,
      baseUrl: newBaseUrl.trim() || 'https://api.example.com/v1',
      models: models.length > 0 ? models : ['custom-model-v1'],
      defaultModel: models[0] ?? 'custom-model-v1',
      supportsDynamicDiscovery: true,
      envVarName: envVar,
    });

    const trimmedKey = newApiKeyInput.trim();
    if (trimmedKey) {
      const res = await plugSecretKey({
        envVarName: envVar,
        apiKey: trimmedKey,
        providerId: created.id,
      });
      if (res.ok) {
        setSyncNotice(`${created.name} registered & API key plugged in on server.`);
      }
    }

    setNewName('');
    setNewShortCode('');
    setNewBaseUrl('https://api.example.com/v1');
    setNewEnvVarName('');
    setNewApiKeyInput('');
    setShowNewKey(false);
    setNewModelsText('');
    setNewDescription('');
    setAddOpen(false);
  };

  const handleTest = async (id: string) => {
    setTestingId(id);
    const res = await testProviderConnection(id);
    setTestResults((prev) => ({ ...prev, [id]: res.message }));
    setTestingId(null);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-[#FF0055]">
            AI PROVIDER CONNECTION CENTER · SERVER-SIDE CREDENTIAL ARCHITECTURE
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold uppercase tracking-wide text-[#0D0303]">
            AI Providers
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleSyncAll}
            disabled={isSyncingProviders}
            className="flex items-center gap-1.5 rounded-xl border border-[#0D0303]/15 bg-[#121014] px-3.5 py-2 text-xs font-semibold text-[#EFF8FF] hover:border-[#BBEF1F] hover:text-[#BBEF1F] transition-colors"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isSyncingProviders ? 'animate-spin' : ''}`} />
            <span>{isSyncingProviders ? 'Syncing...' : 'Sync API Keys & Models'}</span>
          </button>
          <button
            type="button"
            onClick={() => setAddOpen(true)}
            className="flex items-center gap-1.5 rounded-xl bg-[#FF0055] px-3.5 py-2 text-xs font-semibold text-[#EFF8FF] hover:bg-[#BBEF1F] hover:text-[#0D0303] transition-colors"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Add Provider</span>
          </button>
        </div>
      </div>

      {syncNotice && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-[#BBEF1F]/40 bg-[#121014] px-4 py-3 text-xs text-[#EFF8FF]">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-[#BBEF1F]" />
            <span>{syncNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setSyncNotice(null)}
            className="text-gray-400 hover:text-white"
            aria-label="Dismiss notice"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Dedicated API Key Plug-In & Activation Space */}
      {(() => {
        const keyProviders = providers;
        const activeProv =
          keyProviders.find((p) => p.id === selectedKeyProviderId) ?? keyProviders[0];
        const envName =
          activeProv?.envVarName ??
          `${(activeProv?.id ?? 'CUSTOM').toUpperCase().replace(/[^A-Z0-9]/g, '_')}_API_KEY`;

        const handlePlugFromSpace = async () => {
          const trimmed = spaceApiKeyInput.trim();
          if (!trimmed) {
            await handleSyncAll();
            return;
          }
          const res = await plugSecretKey({
            envVarName: envName,
            apiKey: trimmed,
            providerId: activeProv?.id,
          });
          setSpaceApiKeyInput('');
          if (res.ok) {
            setSyncNotice(
              res.discoveredModels.length > 0
                ? `${activeProv?.name} API key active on server — ${res.discoveredModels.length} live model(s) loaded in Agent prompt bar.`
                : `${activeProv?.name} API key active on server — models unlocked in Agent prompt bar.`
            );
          } else {
            setSyncNotice(res.error ?? 'Could not plug in API key.');
          }
        };

        return (
          <div className="rounded-xl border border-[#FF0055]/35 bg-[#121014] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#FF0055]/15 text-[#BBEF1F]">
                  <KeyRound className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="font-display text-base font-bold uppercase tracking-wide text-white">
                    API Key Plug-In Space
                  </h2>
                  <p className="text-xs text-gray-400">
                    Select any provider, paste its API key to plug it in on the server (or add <code className="text-white">{envName}</code> to <code className="text-white">.env</code>), and unlock models automatically.
                  </p>
                </div>
              </div>
              {activeProv && (
                <span
                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold ${
                    activeProv.status === 'connected'
                      ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                      : 'border-amber-500/35 bg-amber-500/10 text-amber-300'
                  }`}
                >
                  {activeProv.status === 'connected'
                    ? `Active (${activeProv.models.length} models loaded)`
                    : 'Waiting for API Key'}
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-12 items-end">
              <div className="md:col-span-3">
                <label className="mb-1 block text-[11px] font-medium text-gray-300">
                  Provider
                </label>
                <select
                  value={activeProv?.id ?? ''}
                  onChange={(e) => setSelectedKeyProviderId(e.target.value)}
                  className="w-full rounded-lg border border-white/12 bg-[#0D0303] px-3 py-2 text-xs text-white outline-none focus:border-[#FF0055]"
                >
                  {keyProviders.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.status === 'connected' ? 'Key Active' : p.shortCode})
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-6">
                <div className="relative">
                  <input
                    type={showSpaceKey ? 'text' : 'password'}
                    autoComplete="off"
                    aria-label={`API key for ${activeProv?.name ?? 'provider'}`}
                    value={spaceApiKeyInput}
                    onChange={(e) => setSpaceApiKeyInput(e.target.value)}
                    placeholder={`Paste ${activeProv?.name ?? ''} API key...`}
                    className="w-full rounded-lg border border-white/12 bg-[#0D0303] py-2 pr-9 pl-3 font-mono-tabular text-xs text-white placeholder-gray-500 outline-none focus:border-[#FF0055]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowSpaceKey((v) => !v)}
                    className="absolute top-1/2 right-2.5 -translate-y-1/2 text-gray-400 hover:text-white"
                    aria-label={showSpaceKey ? 'Hide API key' : 'Show API key'}
                  >
                    {showSpaceKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  </button>
                </div>
              </div>

              <div className="md:col-span-3">
                <button
                  type="button"
                  onClick={handlePlugFromSpace}
                  disabled={isSyncingProviders}
                  className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#FF0055] px-3 py-2 text-xs font-semibold text-white hover:bg-[#BBEF1F] hover:text-[#0D0303] transition-colors"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${isSyncingProviders ? 'animate-spin' : ''}`} />
                  <span>{spaceApiKeyInput.trim() ? 'Plug Key & Load Models' : 'Verify & Load Models'}</span>
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Per-Agent Model Assignment Matrix */}
      <div className="rounded-xl border border-white/8 bg-[#12141A] p-5">
        <div className="mb-4">
          <h2 className="font-display text-base font-semibold text-white">
            Agent-to-Model Routing Matrix
          </h2>
          <p className="text-xs text-gray-400">
            Assign distinct AI providers and models to each trading agent role.
          </p>
        </div>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {agents.map((agent) => {
            const prov = providers.find((p) => p.id === agent.providerId) ?? providers[0];
            return (
              <div
                key={agent.id}
                className="flex items-center justify-between gap-3 rounded-lg border border-white/8 bg-[#171A21] p-3"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <RobotAvatar color={agent.color} chassisStyle={agent.chassisStyle} size="sm" />
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-white truncate">{agent.name}</div>
                    <div className="text-[11px] text-gray-400 truncate">{agent.role}</div>
                  </div>
                </div>
                <select
                  value={`${agent.providerId}::${agent.modelId}`}
                  onChange={(e) => {
                    const [providerId, modelId] = e.target.value.split('::');
                    updateAgent(agent.id, { providerId, modelId });
                  }}
                  aria-label={`Model for ${agent.name}`}
                  className="max-w-[165px] rounded-lg border border-white/10 bg-[#0D0F14] px-2 py-1.5 text-[11px] text-white outline-none focus:border-[#FF5A1F]"
                >
                  {providers.map((p) =>
                    p.models.map((m) => (
                      <option key={`${p.id}::${m}`} value={`${p.id}::${m}`}>
                        {p.shortCode} · {m}
                      </option>
                    ))
                  )}
                </select>
                <span className="sr-only">{prov.name}</span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Provider Cards Grid */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {providers.map((prov) => (
          <div
            key={prov.id}
            className="flex flex-col justify-between rounded-xl border border-white/8 bg-[#12141A] p-5 space-y-4"
          >
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-white/12 bg-[#171A21] font-display text-sm font-bold text-[#FF5A1F]">
                    {prov.shortCode}
                  </div>
                  <div>
                    <h3 className="font-display text-base font-bold text-white">{prov.name}</h3>
                    <div className="text-[11px] text-gray-400">{prov.authMethod}</div>
                  </div>
                </div>
                <span
                  className={`text-[11px] font-semibold ${
                    prov.status === 'connected' ? 'text-emerald-400' : 'text-gray-500'
                  }`}
                >
                  {prov.status === 'connected' ? 'Connected (API Key)' : 'Not Configured'}
                </span>
              </div>

              <p className="text-xs leading-relaxed text-gray-400">{prov.description}</p>

              <div className="rounded-lg border border-white/6 bg-[#171A21] p-2.5 text-[11px] text-gray-400">
                <div className="flex items-center justify-between gap-2 font-medium text-gray-200">
                  <span className="flex items-center gap-1.5">
                    <KeyRound className="h-3 w-3 text-[#FF5A1F]" />
                    <span>Auth Requirement</span>
                  </span>
                  {prov.envVarName && (
                    <code className="rounded bg-[#0D0F14] px-1.5 py-0.5 text-[10px] text-[#BBEF1F]">
                      {prov.envVarName}
                    </code>
                  )}
                </div>
                <p className="mt-1 leading-relaxed">{prov.authNote}</p>
              </div>

              <div className="space-y-1.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-gray-500">Default Model</span>
                  <select
                    value={prov.defaultModel}
                    onChange={(e) => updateProvider(prov.id, { defaultModel: e.target.value })}
                    className="max-w-[180px] rounded border border-white/10 bg-[#0D0F14] px-2 py-1 font-mono-tabular text-[11px] text-white outline-none"
                  >
                    {prov.models.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-gray-500">Models ({prov.models.length})</span>
                  <span className="max-w-[190px] truncate font-mono-tabular text-gray-300">
                    {prov.models.join(', ')}
                  </span>
                </div>
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-gray-500">Base URL</span>
                  <span className="max-w-[190px] truncate font-mono-tabular text-gray-400">
                    {prov.baseUrl}
                  </span>
                </div>
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-gray-500">Discovery</span>
                  <span className="text-gray-300">
                    {prov.supportsDynamicDiscovery ? 'Dynamic via Backend' : 'Curated Registry'}
                  </span>
                </div>
              </div>

              {testResults[prov.id] && (
                <div className="rounded-lg border border-sky-500/25 bg-sky-500/10 p-2 text-[11px] text-sky-200">
                  {testResults[prov.id]}
                </div>
              )}
            </div>

            <div className="flex items-center justify-between gap-2 border-t border-white/8 pt-3">
              <span className="truncate text-[11px] text-gray-500">{prov.usageSummary}</span>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => handleTest(prov.id)}
                  disabled={testingId === prov.id}
                  className="flex items-center gap-1 rounded-lg border border-white/10 px-2.5 py-1.5 text-[11px] font-medium text-gray-200 hover:border-white/25"
                >
                  <RefreshCw className={`h-3 w-3 ${testingId === prov.id ? 'animate-spin' : ''}`} />
                  <span>Test</span>
                </button>
                <button
                  type="button"
                  onClick={() => openConfig(prov)}
                  className="flex items-center gap-1 rounded-lg bg-[#FF5A1F] px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-[#FF703D]"
                >
                  <Sliders className="h-3 w-3" />
                  <span>Connect</span>
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Add New Provider Modal */}
      {addOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          onClick={() => setAddOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-xl border border-white/15 bg-[#12141A] p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/8 pb-3">
              <h3 className="font-display text-lg font-bold text-white">Add AI Provider</h3>
              <button
                type="button"
                onClick={() => setAddOpen(false)}
                className="text-gray-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleAddProvider} className="mt-4 space-y-3 text-xs">
              <div className="grid grid-cols-3 gap-2">
                <div className="col-span-2">
                  <label className="mb-1 block text-gray-300">Provider Name</label>
                  <input
                    required
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="e.g. Fireworks AI"
                    className="w-full rounded-lg border border-white/10 bg-[#0D0F14] px-3 py-2 text-white outline-none focus:border-[#FF5A1F]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-gray-300">Code</label>
                  <input
                    value={newShortCode}
                    onChange={(e) => setNewShortCode(e.target.value)}
                    placeholder="FW"
                    maxLength={3}
                    className="w-full rounded-lg border border-white/10 bg-[#0D0F14] px-3 py-2 uppercase text-white outline-none focus:border-[#FF5A1F]"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-gray-300">Auth Method</label>
                <select
                  value={newAuthMethod}
                  onChange={(e) => setNewAuthMethod(e.target.value as AIProvider['authMethod'])}
                  className="w-full rounded-lg border border-white/10 bg-[#0D0F14] px-3 py-2 text-white outline-none focus:border-[#FF5A1F]"
                >
                  <option value="API Key (Backend)">API Key (Backend)</option>
                  <option value="Custom Endpoint">Custom Endpoint</option>
                  <option value="Local Gateway">Local Gateway</option>
                  <option value="Official OAuth">Official OAuth</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block text-gray-300">Base URL</label>
                <input
                  required
                  value={newBaseUrl}
                  onChange={(e) => setNewBaseUrl(e.target.value)}
                  placeholder="https://api.fireworks.ai/inference/v1"
                  className="w-full rounded-lg border border-white/10 bg-[#0D0F14] px-3 py-2 font-mono-tabular text-white outline-none focus:border-[#FF5A1F]"
                />
              </div>

              <div>
                <label className="mb-1 block text-gray-300">
                  Server Secret Env Variable Name
                </label>
                <input
                  value={newEnvVarName}
                  onChange={(e) => setNewEnvVarName(e.target.value)}
                  placeholder="e.g. FIREWORKS_API_KEY"
                  className="w-full rounded-lg border border-white/10 bg-[#0D0F14] px-3 py-2 font-mono-tabular uppercase text-white outline-none focus:border-[#FF5A1F]"
                />
              </div>

              <div>
                <label className="mb-1 block text-gray-300">
                  API Key Plug-In (Optional · Server Memory)
                </label>
                <div className="relative">
                  <input
                    type={showNewKey ? 'text' : 'password'}
                    autoComplete="off"
                    value={newApiKeyInput}
                    onChange={(e) => setNewApiKeyInput(e.target.value)}
                    placeholder="Paste API key to activate immediately..."
                    className="w-full rounded-lg border border-white/10 bg-[#0D0F14] py-2 pr-9 pl-3 font-mono-tabular text-white outline-none focus:border-[#FF5A1F]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewKey((v) => !v)}
                    className="absolute top-1/2 right-2.5 -translate-y-1/2 text-gray-400 hover:text-white"
                    aria-label={showNewKey ? 'Hide API key' : 'Show API key'}
                  >
                    {showNewKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-gray-300">Models (comma-separated)</label>
                <input
                  value={newModelsText}
                  onChange={(e) => setNewModelsText(e.target.value)}
                  placeholder="llama-v3p3-70b-instruct, deepseek-r1"
                  className="w-full rounded-lg border border-white/10 bg-[#0D0F14] px-3 py-2 font-mono-tabular text-white outline-none focus:border-[#FF5A1F]"
                />
              </div>

              <div>
                <label className="mb-1 block text-gray-300">Description</label>
                <input
                  value={newDescription}
                  onChange={(e) => setNewDescription(e.target.value)}
                  placeholder="Optional provider summary"
                  className="w-full rounded-lg border border-white/10 bg-[#0D0F14] px-3 py-2 text-white outline-none focus:border-[#FF5A1F]"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAddOpen(false)}
                  className="rounded-lg border border-white/10 px-4 py-2 text-gray-300 hover:bg-white/5"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-[#FF0055] px-4 py-2 font-semibold text-white hover:bg-[#BBEF1F] hover:text-[#0D0303]"
                >
                  Register Provider
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Configure Modal */}
      {editingProvider && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          onClick={() => setEditingProvider(null)}
        >
          <div
            className="w-full max-w-md rounded-xl border border-white/15 bg-[#12141A] p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/8 pb-3">
              <h3 className="font-display text-lg font-bold text-white">
                Configure {editingProvider.name}
              </h3>
              <button
                type="button"
                onClick={() => setEditingProvider(null)}
                className="text-gray-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveConfig} className="mt-4 space-y-4 text-xs">
              <div>
                <label className="mb-1 block text-gray-300">Base URL / Gateway Endpoint</label>
                <input
                  value={baseUrlInput}
                  onChange={(e) => setBaseUrlInput(e.target.value)}
                  className="w-full rounded-lg border border-white/10 bg-[#0D0F14] px-3 py-2 font-mono-tabular text-white outline-none focus:border-[#FF5A1F]"
                />
              </div>

              {/* API Key Plug-In Space directly below Base URL */}
              <div className="rounded-lg border border-[#FF0055]/30 bg-[#171A21] p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="flex items-center gap-1.5 font-semibold text-white">
                    <KeyRound className="h-3.5 w-3.5 text-[#BBEF1F]" />
                    <span>API Key Plug-In</span>
                  </label>
                  <div className="flex items-center gap-2">
                    <code className="rounded bg-[#0D0F14] px-1.5 py-0.5 text-[10px] text-[#BBEF1F]">
                      {envVarHint}
                    </code>
                    {editingProvider.status === 'connected' && (
                      <button
                        type="button"
                        onClick={handleUnplugConfigKey}
                        className="flex items-center gap-1 rounded border border-rose-500/35 px-1.5 py-0.5 text-[10px] font-semibold text-rose-300 hover:bg-rose-500/15"
                        title="Unplug session key"
                      >
                        <Trash2 className="h-2.5 w-2.5" />
                        <span>Unplug</span>
                      </button>
                    )}
                  </div>
                </div>

                <div className="relative">
                  <input
                    type={showConfigKey ? 'text' : 'password'}
                    autoComplete="off"
                    value={configApiKeyInput}
                    onChange={(e) => setConfigApiKeyInput(e.target.value)}
                    placeholder={
                      editingProvider.status === 'connected'
                        ? 'Key active on server · Paste new key to replace...'
                        : editingProvider.authMethod === 'Local Gateway'
                        ? 'Optional auth token for remote gateway...'
                        : `Paste ${editingProvider.name} API key...`
                    }
                    className="w-full rounded-lg border border-white/12 bg-[#0D0F14] py-2 pr-9 pl-3 font-mono-tabular text-xs text-white placeholder-gray-500 outline-none focus:border-[#FF0055]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfigKey((v) => !v)}
                    className="absolute top-1/2 right-2.5 -translate-y-1/2 text-gray-400 hover:text-white"
                    aria-label={showConfigKey ? 'Hide API key' : 'Show API key'}
                  >
                    {showConfigKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  </button>
                </div>

                <p className="text-[10px] leading-relaxed text-gray-400">
                  Sent directly to the LUMA backend in memory (never saved in browser storage) and unlocks all {editingProvider.name} models automatically.
                </p>
                {configError && (
                  <p className="text-[11px] font-medium text-rose-400">{configError}</p>
                )}
              </div>

              <div>
                <label className="mb-1 block text-gray-300">Default Model</label>
                <select
                  value={defaultModelInput}
                  onChange={(e) => setDefaultModelInput(e.target.value)}
                  className="w-full rounded-lg border border-white/10 bg-[#0D0F14] px-3 py-2 text-white outline-none focus:border-[#FF5A1F]"
                >
                  {editingProvider.models.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingProvider(null)}
                  className="rounded-lg border border-white/10 px-4 py-2 text-gray-300 hover:bg-white/5"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingConfig}
                  className="rounded-lg bg-[#FF5A1F] px-4 py-2 font-semibold text-white hover:bg-[#FF703D] disabled:opacity-60"
                >
                  {savingConfig
                    ? 'Connecting...'
                    : configApiKeyInput.trim()
                    ? 'Plug Key & Save'
                    : 'Save Adapter Config'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};


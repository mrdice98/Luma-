import type { LumaConnectDB } from '../db/database.js';
import type { AiProviderRecord, DiscoveredModelMeta } from '../db/platformStore.js';

export interface BuiltinProviderSpec {
  id: string;
  name: string;
  shortCode: string;
  description: string;
  baseUrl: string;
  modelsUrl?: string;
  authMode: 'bearer' | 'gemini_query' | 'anthropic' | 'local_none' | 'bearer_optional';
  envVars: string[];
  supportsDynamicDiscovery: boolean;
  documentedFallbackModels?: DiscoveredModelMeta[];
  authNote: string;
}

export const BUILTIN_PROVIDERS: BuiltinProviderSpec[] = [
  {
    id: 'openai',
    name: 'OpenAI',
    shortCode: 'OA',
    description: 'GPT & o-series reasoning models for real-time signal extraction, analysis, and tool calling.',
    baseUrl: 'https://api.openai.com/v1',
    modelsUrl: 'https://api.openai.com/v1/models',
    authMode: 'bearer',
    envVars: ['OPENAI_API_KEY'],
    supportsDynamicDiscovery: true,
    authNote: 'Requires OPENAI_API_KEY. ChatGPT Plus/Pro consumer subscriptions do not grant API access.',
  },
  {
    id: 'anthropic',
    name: 'Anthropic Claude',
    shortCode: 'CL',
    description: 'Claude frontier models for orchestration, risk critique, and multi-step tool use.',
    baseUrl: 'https://api.anthropic.com/v1',
    modelsUrl: 'https://api.anthropic.com/v1/models',
    authMode: 'anthropic',
    envVars: ['ANTHROPIC_API_KEY'],
    supportsDynamicDiscovery: true,
    authNote: 'Requires ANTHROPIC_API_KEY. Consumer Claude Pro subscriptions do not include API access.',
  },
  {
    id: 'google',
    name: 'Google Gemini',
    shortCode: 'GM',
    description: 'Gemini multimodal and reasoning models with large context windows and native tool calling.',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    modelsUrl: 'https://generativelanguage.googleapis.com/v1beta/models',
    authMode: 'gemini_query',
    envVars: ['GEMINI_API_KEY', 'GOOGLE_API_KEY'],
    supportsDynamicDiscovery: true,
    authNote: 'Requires GEMINI_API_KEY or GOOGLE_API_KEY from Google AI Studio.',
  },
  {
    id: 'xai',
    name: 'xAI Grok',
    shortCode: 'XG',
    description: 'Grok models for real-time market pulse, deep reasoning, and sentiment analysis.',
    baseUrl: 'https://api.x.ai/v1',
    modelsUrl: 'https://api.x.ai/v1/models',
    authMode: 'bearer',
    envVars: ['XAI_API_KEY'],
    supportsDynamicDiscovery: true,
    authNote: 'Requires XAI_API_KEY from console.x.ai.',
  },
  {
    id: 'deepseek',
    name: 'DeepSeek',
    shortCode: 'DS',
    description: 'Quantitative and reasoning models for strategy formulation and parameter math.',
    baseUrl: 'https://api.deepseek.com/v1',
    modelsUrl: 'https://api.deepseek.com/models',
    authMode: 'bearer',
    envVars: ['DEEPSEEK_API_KEY'],
    supportsDynamicDiscovery: true,
    authNote: 'Requires DEEPSEEK_API_KEY from platform.deepseek.com.',
  },
  {
    id: 'minimax',
    name: 'MiniMax',
    shortCode: 'MM',
    description: 'MiniMax M2/Text models via OpenAI-compatible API.',
    baseUrl: 'https://api.minimax.io/v1',
    modelsUrl: 'https://api.minimax.io/v1/models',
    authMode: 'bearer',
    envVars: ['MINIMAX_API_KEY'],
    supportsDynamicDiscovery: false,
    documentedFallbackModels: [
      { id: 'MiniMax-M2.5', providerId: 'minimax', contextWindow: 200000, capabilities: { reasoning: true, tools: true, streaming: true } },
      { id: 'MiniMax-M1', providerId: 'minimax', contextWindow: 1000000, capabilities: { reasoning: true, tools: true, streaming: true } },
    ],
    authNote: 'Requires MINIMAX_API_KEY. Uses documented fallback catalog if /v1/models is unavailable.',
  },
  {
    id: 'nvidia',
    name: 'NVIDIA NIM',
    shortCode: 'NV',
    description: 'NVIDIA NIM hosted foundation models with OpenAI-compatible inference.',
    baseUrl: 'https://integrate.api.nvidia.com/v1',
    modelsUrl: 'https://integrate.api.nvidia.com/v1/models',
    authMode: 'bearer',
    envVars: ['NVIDIA_API_KEY'],
    supportsDynamicDiscovery: true,
    authNote: 'Requires NVIDIA_API_KEY from build.nvidia.com.',
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    shortCode: 'OR',
    description: 'Unified gateway to 200+ models with live context-window and capability metadata.',
    baseUrl: 'https://openrouter.ai/api/v1',
    modelsUrl: 'https://openrouter.ai/api/v1/models',
    authMode: 'bearer',
    envVars: ['OPENROUTER_API_KEY'],
    supportsDynamicDiscovery: true,
    authNote: 'Requires OPENROUTER_API_KEY from openrouter.ai.',
  },
  {
    id: 'groq',
    name: 'Groq Cloud',
    shortCode: 'GQ',
    description: 'Ultra-low-latency LPU inference for fast multi-agent ticks.',
    baseUrl: 'https://api.groq.com/openai/v1',
    modelsUrl: 'https://api.groq.com/openai/v1/models',
    authMode: 'bearer',
    envVars: ['GROQ_API_KEY'],
    supportsDynamicDiscovery: true,
    authNote: 'Requires GROQ_API_KEY from console.groq.com.',
  },
  {
    id: 'mistral',
    name: 'Mistral AI',
    shortCode: 'MS',
    description: 'Mistral & Codestral models with vision and function-calling support.',
    baseUrl: 'https://api.mistral.ai/v1',
    modelsUrl: 'https://api.mistral.ai/v1/models',
    authMode: 'bearer',
    envVars: ['MISTRAL_API_KEY'],
    supportsDynamicDiscovery: true,
    authNote: 'Requires MISTRAL_API_KEY from console.mistral.ai.',
  },
  {
    id: 'together',
    name: 'Together AI',
    shortCode: 'TG',
    description: 'Open-weight frontier models hosted on Together Inference.',
    baseUrl: 'https://api.together.xyz/v1',
    modelsUrl: 'https://api.together.xyz/v1/models',
    authMode: 'bearer',
    envVars: ['TOGETHER_API_KEY'],
    supportsDynamicDiscovery: true,
    authNote: 'Requires TOGETHER_API_KEY from api.together.xyz.',
  },
  {
    id: 'fireworks',
    name: 'Fireworks AI',
    shortCode: 'FW',
    description: 'High-throughput OpenAI-compatible inference for open models.',
    baseUrl: 'https://api.fireworks.ai/inference/v1',
    modelsUrl: 'https://api.fireworks.ai/inference/v1/models',
    authMode: 'bearer',
    envVars: ['FIREWORKS_API_KEY'],
    supportsDynamicDiscovery: true,
    authNote: 'Requires FIREWORKS_API_KEY from fireworks.ai.',
  },
  {
    id: 'cerebras',
    name: 'Cerebras',
    shortCode: 'CB',
    description: 'Wafer-scale ultra-fast inference for Llama & Qwen models.',
    baseUrl: 'https://api.cerebras.ai/v1',
    modelsUrl: 'https://api.cerebras.ai/v1/models',
    authMode: 'bearer',
    envVars: ['CEREBRAS_API_KEY'],
    supportsDynamicDiscovery: true,
    authNote: 'Requires CEREBRAS_API_KEY from cloud.cerebras.ai.',
  },
  {
    id: 'ollama',
    name: 'Ollama (Local)',
    shortCode: 'OL',
    description: 'Local LLM runtime on http://127.0.0.1:11434 with zero cloud API costs.',
    baseUrl: 'http://127.0.0.1:11434/v1',
    modelsUrl: 'http://127.0.0.1:11434/api/tags',
    authMode: 'local_none',
    envVars: ['OLLAMA_BASE_URL'],
    supportsDynamicDiscovery: true,
    authNote: 'Connects to local Ollama daemon. Start Ollama locally and click Test / Discover.',
  },
  {
    id: 'lmstudio',
    name: 'LM Studio (Local)',
    shortCode: 'LM',
    description: 'Local OpenAI-compatible server on http://127.0.0.1:1234.',
    baseUrl: 'http://127.0.0.1:1234/v1',
    modelsUrl: 'http://127.0.0.1:1234/v1/models',
    authMode: 'local_none',
    envVars: ['LMSTUDIO_BASE_URL'],
    supportsDynamicDiscovery: true,
    authNote: 'Connects to local LM Studio server. Enable Local Server in LM Studio.',
  },
];

function inferCapabilities(providerId: string, modelId: string, raw?: Record<string, unknown>): DiscoveredModelMeta['capabilities'] {
  const lower = modelId.toLowerCase();
  const rawCaps = (raw?.capabilities as Record<string, unknown> | undefined) ?? {};
  const supportedMethods = Array.isArray(raw?.supportedGenerationMethods)
    ? (raw.supportedGenerationMethods as string[])
    : [];
  const supportedParams = Array.isArray(raw?.supported_parameters)
    ? (raw.supported_parameters as string[])
    : [];

  const vision =
    Boolean(rawCaps.vision) ||
    /vision|4o|gpt-5|gemini|claude-3|claude-4|claude-sonnet|claude-opus|claude-haiku|grok-2-vision|grok-4|pixtral|llava|vl/i.test(lower);

  const reasoning =
    /^(o1|o3|o4)|reason|thinking|r1|qwq|grok-4|grok-3-mini|claude-opus|claude-sonnet|gemini-2\.5|gemini-3|gemini-4/i.test(lower);

  const tools =
    supportedParams.includes('tools') ||
    Boolean(rawCaps.function_calling) ||
    supportedMethods.includes('generateContent') ||
    !/embed|tts|whisper|dall-e|moderation|rerank|aqa|imagen|veo/i.test(lower);

  return {
    vision,
    reasoning,
    tools,
    streaming: true,
  };
}

function inferContextWindow(raw: Record<string, unknown>): number | undefined {
  const candidates = [
    raw.context_length,
    raw.context_window,
    raw.max_context_length,
    raw.inputTokenLimit,
    raw.max_tokens,
  ];
  for (const c of candidates) {
    if (typeof c === 'number' && Number.isFinite(c) && c > 0) return c;
  }
  return undefined;
}

export function resolveProviderApiKey(
  db: LumaConnectDB,
  userId: string,
  providerId: string,
  envVarName?: string
): string | null {
  const spec = BUILTIN_PROVIDERS.find((p) => p.id === providerId);
  const possibleKeys = Array.from(
    new Set([...(envVarName ? [envVarName] : []), ...(spec?.envVars ?? []), 'API_KEY'])
  );

  // 1. Encrypted DB secret
  for (const key of possibleKeys) {
    const dbSecret = db.getDecryptedCredential(userId, `provider:${providerId}`, key);
    if (dbSecret && dbSecret.trim().length > 0) return dbSecret.trim();
  }

  // 2. Environment variables
  for (const name of possibleKeys) {
    const val = process.env[name]?.trim();
    if (val && val.length > 4 && !val.startsWith('MY_')) {
      return val;
    }
  }
  return null;
}

export function saveProviderApiKey(
  db: LumaConnectDB,
  userId: string,
  providerId: string,
  envVarName: string,
  apiKey: string
): void {
  db.saveEncryptedCredential(userId, `provider:${providerId}`, envVarName, apiKey.trim());
}

export function deleteProviderApiKey(
  db: LumaConnectDB,
  userId: string,
  providerId: string,
  envVarName: string
): void {
  db.db
    .prepare('DELETE FROM encrypted_credentials WHERE user_id = ? AND connection_id = ? AND credential_key = ?')
    .run(userId, `provider:${providerId}`, envVarName);
}

export async function discoverProviderModels(params: {
  providerId: string;
  baseUrl: string;
  modelsUrl?: string;
  authMode: BuiltinProviderSpec['authMode'] | string;
  apiKey: string | null;
  documentedFallbackModels?: DiscoveredModelMeta[];
}): Promise<{
  ok: boolean;
  models: DiscoveredModelMeta[];
  error?: string;
  usedFallback?: boolean;
}> {
  const { providerId, baseUrl, authMode, apiKey } = params;
  const isLocal = authMode === 'local_none';

  if (!isLocal && !apiKey) {
    return { ok: false, models: [], error: 'API key is not configured.' };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);

  try {
    // Ollama native /api/tags
    if (providerId === 'ollama') {
      const tagsUrl = baseUrl.replace(/\/v1\/?$/, '') + '/api/tags';
      const resp = await fetch(tagsUrl, { signal: controller.signal });
      if (!resp.ok) {
        return { ok: false, models: [], error: `Ollama returned HTTP ${resp.status}. Is Ollama running?` };
      }
      const data = (await resp.json()) as { models?: Array<{ name?: string; details?: Record<string, unknown> }> };
      const models: DiscoveredModelMeta[] = (data.models ?? [])
        .filter((m) => typeof m.name === 'string' && m.name.length > 0)
        .map((m) => ({
          id: m.name!,
          name: m.name!,
          providerId,
          capabilities: inferCapabilities(providerId, m.name!),
        }));
      return { ok: true, models };
    }

    // Google Gemini paginated /v1beta/models
    if (authMode === 'gemini_query') {
      const collected: DiscoveredModelMeta[] = [];
      let pageToken: string | undefined;
      for (let page = 0; page < 4; page++) {
        const url = new URL(params.modelsUrl || `${baseUrl.replace(/\/$/, '')}/models`);
        url.searchParams.set('key', apiKey!);
        url.searchParams.set('pageSize', '100');
        if (pageToken) url.searchParams.set('pageToken', pageToken);

        const resp = await fetch(url.toString(), { signal: controller.signal });
        if (!resp.ok) {
          const text = await resp.text().catch(() => '');
          return { ok: false, models: [], error: `Gemini API HTTP ${resp.status}: ${text.slice(0, 180)}` };
        }
        const data = (await resp.json()) as {
          models?: Array<Record<string, unknown>>;
          nextPageToken?: string;
        };
        for (const m of data.models ?? []) {
          const rawId = String(m.name || m.id || '').replace(/^models\//, '');
          if (!rawId || /embedding|aqa|imagen|veo/i.test(rawId)) continue;
          const methods = Array.isArray(m.supportedGenerationMethods)
            ? (m.supportedGenerationMethods as string[])
            : [];
          if (methods.length > 0 && !methods.includes('generateContent')) continue;
          collected.push({
            id: rawId,
            name: typeof m.displayName === 'string' ? m.displayName : rawId,
            providerId,
            contextWindow: inferContextWindow(m),
            capabilities: inferCapabilities(providerId, rawId, m),
          });
        }
        if (!data.nextPageToken) break;
        pageToken = data.nextPageToken;
      }
      return { ok: true, models: collected };
    }

    // Anthropic paginated /v1/models
    if (authMode === 'anthropic') {
      const collected: DiscoveredModelMeta[] = [];
      let afterId: string | undefined;
      for (let page = 0; page < 4; page++) {
        const url = new URL(params.modelsUrl || `${baseUrl.replace(/\/$/, '')}/models`);
        url.searchParams.set('limit', '100');
        if (afterId) url.searchParams.set('after_id', afterId);
        const resp = await fetch(url.toString(), {
          headers: {
            'x-api-key': apiKey!,
            'anthropic-version': '2023-06-01',
            Accept: 'application/json',
          },
          signal: controller.signal,
        });
        if (!resp.ok) {
          const text = await resp.text().catch(() => '');
          return { ok: false, models: [], error: `Anthropic API HTTP ${resp.status}: ${text.slice(0, 180)}` };
        }
        const data = (await resp.json()) as {
          data?: Array<Record<string, unknown>>;
          has_more?: boolean;
          last_id?: string;
        };
        for (const m of data.data ?? []) {
          const id = String(m.id || '');
          if (!id) continue;
          collected.push({
            id,
            name: typeof m.display_name === 'string' ? m.display_name : id,
            providerId,
            contextWindow: inferContextWindow(m) ?? 200000,
            capabilities: inferCapabilities(providerId, id, m),
          });
        }
        if (!data.has_more || !data.last_id) break;
        afterId = data.last_id;
      }
      return { ok: true, models: collected };
    }

    // Standard OpenAI-compatible /models (OpenAI, xAI, DeepSeek, Groq, Mistral, OpenRouter, Together, Fireworks, Cerebras, NVIDIA, LM Studio, Custom)
    const modelsEndpoint = params.modelsUrl || `${baseUrl.replace(/\/$/, '')}/models`;
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

    const resp = await fetch(modelsEndpoint, { headers, signal: controller.signal });
    if (!resp.ok) {
      // If provider has documented fallback (like MiniMax when /models returns 404), verify auth with a lightweight check or report error
      if (resp.status === 404 && params.documentedFallbackModels && params.documentedFallbackModels.length > 0) {
        return {
          ok: true,
          models: params.documentedFallbackModels,
          usedFallback: true,
        };
      }
      const text = await resp.text().catch(() => '');
      return {
        ok: false,
        models: [],
        error: `Provider returned HTTP ${resp.status}: ${text.slice(0, 180) || resp.statusText}`,
      };
    }

    const body = (await resp.json()) as Record<string, unknown>;
    const rawList: Array<Record<string, unknown>> = Array.isArray(body.data)
      ? (body.data as Array<Record<string, unknown>>)
      : Array.isArray(body)
      ? (body as Array<Record<string, unknown>>)
      : [];

    const models: DiscoveredModelMeta[] = [];
    for (const m of rawList) {
      const id = String(m.id || '');
      if (!id) continue;
      if (/^(dall-e|whisper|tts-|text-embedding|omni-moderation|babbage|davinci)/i.test(id)) continue;
      models.push({
        id,
        name: typeof m.name === 'string' ? m.name : id,
        providerId,
        contextWindow: inferContextWindow(m),
        capabilities: inferCapabilities(providerId, id, m),
      });
    }
    return { ok: true, models };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Network error during model discovery';
    return { ok: false, models: [], error: msg };
  } finally {
    clearTimeout(timeout);
  }
}

export function ensureBuiltinProvidersSeeded(db: LumaConnectDB, userId: string): AiProviderRecord[] {
  const existing = db.platform.listAiProviders(userId);
  const existingMap = new Map(existing.map((p) => [p.id, p]));
  for (const spec of BUILTIN_PROVIDERS) {
    if (!existingMap.has(spec.id)) {
      db.platform.upsertAiProvider({
        id: spec.id,
        userId,
        name: spec.name,
        shortCode: spec.shortCode,
        baseUrl: spec.baseUrl,
        authMode: spec.authMode,
        envVarName: spec.envVars[0],
        defaultModel: '',
        status: 'not_configured',
        supportsDynamicDiscovery: spec.supportsDynamicDiscovery,
        discoveredModels: [],
        lastError: null,
        lastCheckedAt: null,
        isCustom: false,
      });
    }
  }
  return db.platform.listAiProviders(userId);
}

export async function testAndSyncProvider(
  db: LumaConnectDB,
  userId: string,
  providerId: string
): Promise<{ ok: boolean; provider: AiProviderRecord; error?: string; usedFallback?: boolean }> {
  ensureBuiltinProvidersSeeded(db, userId);
  const prov = db.platform.getAiProvider(userId, providerId);
  if (!prov) {
    throw new Error(`Unknown provider: ${providerId}`);
  }
  const spec = BUILTIN_PROVIDERS.find((s) => s.id === providerId);
  const apiKey = resolveProviderApiKey(db, userId, providerId, prov.envVarName);

  const res = await discoverProviderModels({
    providerId: prov.id,
    baseUrl: prov.baseUrl,
    modelsUrl: spec?.modelsUrl,
    authMode: prov.authMode,
    apiKey,
    documentedFallbackModels: spec?.documentedFallbackModels,
  });

  const now = new Date().toISOString();
  const nextDefault =
    prov.defaultModel && res.models.some((m) => m.id === prov.defaultModel)
      ? prov.defaultModel
      : res.models[0]?.id || prov.defaultModel;

  const updated = db.platform.upsertAiProvider({
    ...prov,
    defaultModel: nextDefault,
    status: res.ok ? 'connected' : apiKey || prov.authMode === 'local_none' ? 'error' : 'not_configured',
    discoveredModels: res.ok ? res.models : [],
    lastError: res.ok ? null : res.error || 'Discovery failed',
    lastCheckedAt: now,
  });

  return { ok: res.ok, provider: updated, error: res.error, usedFallback: res.usedFallback };
}

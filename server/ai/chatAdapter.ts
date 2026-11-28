import { GoogleGenAI, Type, type FunctionDeclaration } from '@google/genai';
import type { LumaConnectDB } from '../db/database.js';
import { BUILTIN_PROVIDERS, resolveProviderApiKey } from './providerRegistry.js';

export interface UnifiedChatMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string;
  toolCallId?: string;
  toolName?: string;
  toolCalls?: Array<{ id: string; name: string; arguments: Record<string, unknown> }>;
}

export interface UnifiedToolDef {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export interface UnifiedChatResponse {
  text: string;
  toolCalls: Array<{ id: string; name: string; arguments: Record<string, unknown> }>;
  usage?: { inputTokens?: number; outputTokens?: number; totalTokens?: number };
  model: string;
  providerId: string;
}

function toGeminiSchemaType(t: string): Type {
  switch (t.toLowerCase()) {
    case 'number':
    case 'integer':
      return Type.NUMBER;
    case 'boolean':
      return Type.BOOLEAN;
    case 'array':
      return Type.ARRAY;
    case 'object':
      return Type.OBJECT;
    default:
      return Type.STRING;
  }
}

function parseToolArguments(value: unknown, toolName: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error(`Provider returned invalid arguments for tool "${toolName}".`);
  }
  return value as Record<string, unknown>;
}

function parseOpenAiToolArguments(value: string | undefined, toolName: string): Record<string, unknown> {
  if (!value) throw new Error(`Provider returned empty arguments for tool "${toolName}".`);
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    throw new Error(`Provider returned malformed JSON arguments for tool "${toolName}".`);
  }
  return parseToolArguments(parsed, toolName);
}

function toGeminiDeclarations(tools: UnifiedToolDef[]): FunctionDeclaration[] {
  return tools.slice(0, 32).map((t) => {
    const rawProps = (t.parameters.properties as Record<string, Record<string, unknown>> | undefined) ?? {};
    const properties: Record<string, { type: Type; description?: string; enum?: string[] }> = {};
    for (const [k, v] of Object.entries(rawProps)) {
      if (v && typeof v === 'object') {
        properties[k] = {
          type: toGeminiSchemaType(String(v.type || 'string')),
          ...(typeof v.description === 'string' ? { description: v.description } : {}),
          ...(Array.isArray(v.enum) ? { enum: v.enum.map(String) } : {}),
        };
      }
    }
    const required = Array.isArray(t.parameters.required) ? (t.parameters.required as string[]) : undefined;
    return {
      name: t.name,
      description: t.description.slice(0, 500),
      parameters: {
        type: Type.OBJECT,
        properties,
        ...(required && required.length > 0 ? { required } : {}),
      },
    };
  });
}

export async function callProviderChat(params: {
  db: LumaConnectDB;
  userId: string;
  providerId: string;
  modelId: string;
  messages: UnifiedChatMessage[];
  tools?: UnifiedToolDef[];
  maxOutputTokens?: number;
  onToken?: (chunk: string) => void;
  signal?: AbortSignal;
}): Promise<UnifiedChatResponse> {
  const { db, userId, providerId, modelId, messages, tools = [], maxOutputTokens = 2048, onToken, signal } = params;
  const provRecord = db.platform.getAiProvider(userId, providerId);
  const spec = BUILTIN_PROVIDERS.find((p) => p.id === providerId);
  const baseUrl = provRecord?.baseUrl || spec?.baseUrl || 'https://api.openai.com/v1';
  const authMode = provRecord?.authMode || spec?.authMode || 'bearer';
  const apiKey = resolveProviderApiKey(db, userId, providerId, provRecord?.envVarName);

  if (authMode !== 'local_none' && !apiKey) {
    throw new Error(`Provider "${providerId}" is not configured with a valid API key.`);
  }

  // 1. Google Gemini
  if (providerId === 'google' || authMode === 'gemini_query') {
    const ai = new GoogleGenAI({ apiKey: apiKey! });
    const systemMsg = messages.find((m) => m.role === 'system')?.content;
    const contents = messages
      .filter((m) => m.role !== 'system')
      .map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.role === 'tool' ? `[Tool ${m.toolName || ''} result]: ${m.content}` : m.content }],
      }));

    const config: Record<string, unknown> = {};
    if (systemMsg) config.systemInstruction = systemMsg;
    config.maxOutputTokens = maxOutputTokens;
    if (tools.length > 0) {
      config.tools = [{ functionDeclarations: toGeminiDeclarations(tools) }];
    }

    if (onToken && tools.length === 0) {
      const stream = await ai.models.generateContentStream({
        model: modelId,
        contents,
        config,
      });
      let fullText = '';
      let usage: UnifiedChatResponse['usage'];
      for await (const chunk of stream) {
        if (signal?.aborted) break;
        const delta = chunk.text || '';
        if (delta) {
          fullText += delta;
          onToken(delta);
        }
        if (chunk.usageMetadata) {
          usage = {
            inputTokens: chunk.usageMetadata.promptTokenCount,
            outputTokens: chunk.usageMetadata.candidatesTokenCount,
            totalTokens: chunk.usageMetadata.totalTokenCount,
          };
        }
      }
      return { text: fullText, toolCalls: [], usage, model: modelId, providerId };
    }

    const resp = await ai.models.generateContent({
      model: modelId,
      contents,
      config,
    });
    const text = resp.text || '';
    if (text && onToken) onToken(text);
    const toolCalls = (resp.functionCalls ?? []).map((fc, idx) => ({
      id: `call-${Date.now()}-${idx}`,
      name: fc.name || '',
      arguments: parseToolArguments(fc.args ?? {}, fc.name || 'unknown'),
    }));
    return {
      text,
      toolCalls,
      usage: resp.usageMetadata
        ? {
            inputTokens: resp.usageMetadata.promptTokenCount,
            outputTokens: resp.usageMetadata.candidatesTokenCount,
            totalTokens: resp.usageMetadata.totalTokenCount,
          }
        : undefined,
      model: modelId,
      providerId,
    };
  }

  // 2. Anthropic Claude
  if (providerId === 'anthropic' || authMode === 'anthropic') {
    const systemMsg = messages.find((m) => m.role === 'system')?.content;
    const anthMessages = messages
      .filter((m) => m.role !== 'system')
      .map((m) => ({
        role: m.role === 'assistant' ? 'assistant' : 'user',
        content: m.role === 'tool' ? `[Tool ${m.toolName || ''} result]: ${m.content}` : m.content,
      }));

    const body: Record<string, unknown> = {
      model: modelId,
      max_tokens: maxOutputTokens,
      messages: anthMessages,
      ...(systemMsg ? { system: systemMsg } : {}),
      ...(tools.length > 0
        ? {
            tools: tools.slice(0, 32).map((t) => ({
              name: t.name,
              description: t.description.slice(0, 500),
              input_schema: t.parameters,
            })),
          }
        : {}),
    };

    const resp = await fetch(`${baseUrl.replace(/\/$/, '')}/messages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey!,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify(body),
      signal,
    });

    if (!resp.ok) {
      const errText = await resp.text().catch(() => '');
      throw new Error(`Anthropic API HTTP ${resp.status}: ${errText.slice(0, 220)}`);
    }

    const data = (await resp.json()) as {
      content?: Array<{ type: string; text?: string; id?: string; name?: string; input?: Record<string, unknown> }>;
      usage?: { input_tokens?: number; output_tokens?: number };
    };
    const textParts: string[] = [];
    const toolCalls: UnifiedChatResponse['toolCalls'] = [];
    for (const block of data.content ?? []) {
      if (block.type === 'text' && block.text) {
        textParts.push(block.text);
      } else if (block.type === 'tool_use' && block.name) {
        toolCalls.push({
          id: block.id || `anth-${Date.now()}`,
          name: block.name,
          arguments: block.input || {},
        });
      }
    }
    const text = textParts.join('\n');
    if (text && onToken) onToken(text);
    return {
      text,
      toolCalls,
      usage: data.usage
        ? {
            inputTokens: data.usage.input_tokens,
            outputTokens: data.usage.output_tokens,
            totalTokens: (data.usage.input_tokens || 0) + (data.usage.output_tokens || 0),
          }
        : undefined,
      model: modelId,
      providerId,
    };
  }

  // 3. OpenAI & OpenAI-Compatible Providers
  const endpoint = `${baseUrl.replace(/\/$/, '')}/chat/completions`;
  const oaiMessages = messages.map((m) => {
    if (m.role === 'tool') {
      return {
        role: 'tool',
        tool_call_id: m.toolCallId || 'call_0',
        content: m.content,
      };
    }
    if (m.role === 'assistant' && m.toolCalls && m.toolCalls.length > 0) {
      return {
        role: 'assistant',
        content: m.content || null,
        tool_calls: m.toolCalls.map((tc) => ({
          id: tc.id,
          type: 'function',
          function: { name: tc.name, arguments: JSON.stringify(tc.arguments) },
        })),
      };
    }
    return { role: m.role, content: m.content };
  });

  const payload: Record<string, unknown> = {
    model: modelId,
    messages: oaiMessages,
    max_tokens: maxOutputTokens,
    stream: Boolean(onToken && tools.length === 0),
    ...(tools.length > 0
      ? {
          tools: tools.slice(0, 32).map((t) => ({
            type: 'function',
            function: {
              name: t.name,
              description: t.description.slice(0, 500),
              parameters: t.parameters,
            },
          })),
        }
      : {}),
  };

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

  const resp = await fetch(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
    signal,
  });

  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    throw new Error(`${providerId} API HTTP ${resp.status}: ${errText.slice(0, 220)}`);
  }

  if (payload.stream && resp.body) {
    const reader = resp.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let fullText = '';
    let usage: UnifiedChatResponse['usage'];

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith('data:')) continue;
        const jsonStr = trimmed.slice(5).trim();
        if (!jsonStr || jsonStr === '[DONE]') continue;
        try {
          const parsed = JSON.parse(jsonStr) as {
            choices?: Array<{ delta?: { content?: string } }>;
            usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
          };
          const delta = parsed.choices?.[0]?.delta?.content;
          if (delta) {
            fullText += delta;
            onToken?.(delta);
          }
          if (parsed.usage) {
            usage = {
              inputTokens: parsed.usage.prompt_tokens,
              outputTokens: parsed.usage.completion_tokens,
              totalTokens: parsed.usage.total_tokens,
            };
          }
        } catch {
          // ignore partial chunks
        }
      }
    }
    return { text: fullText, toolCalls: [], usage, model: modelId, providerId };
  }

  const data = (await resp.json()) as {
    choices?: Array<{
      message?: {
        content?: string | null;
        tool_calls?: Array<{ id?: string; function?: { name?: string; arguments?: string } }>;
      };
    }>;
    usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
  };
  const msg = data.choices?.[0]?.message;
  const text = msg?.content || '';
  if (text && onToken) onToken(text);
  const toolCalls = (msg?.tool_calls ?? []).map((tc, idx) => {
    const name = tc.function?.name || '';
    return {
      id: tc.id || `oai-${Date.now()}-${idx}`,
      name,
      arguments: parseOpenAiToolArguments(tc.function?.arguments, name || 'unknown'),
    };
  });

  return {
    text,
    toolCalls,
    usage: data.usage
      ? {
          inputTokens: data.usage.prompt_tokens,
          outputTokens: data.usage.completion_tokens,
          totalTokens: data.usage.total_tokens,
        }
      : undefined,
    model: modelId,
    providerId,
  };
}

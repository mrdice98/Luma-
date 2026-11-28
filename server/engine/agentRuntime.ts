import { GoogleGenAI, Type, type FunctionDeclaration } from '@google/genai';
import type { LumaConnectDB, TradeApprovalRecord } from '../db/database.js';
import type { UniversalMcpClient } from '../mcp/client.js';
import { invokeRegisteredTool, listRegisteredTools, type RegisteredTool } from './toolRegistry.js';

export interface ExecutedToolTrace {
  toolName: string;
  appName: string;
  appId: string;
  status: 'success' | 'error';
  summary: string;
  data?: unknown;
}

export interface AgentRunResult {
  ok: boolean;
  reply: string;
  poweredBy: 'gemini-tools' | 'luma-tool-orchestrator';
  toolTraces: ExecutedToolTrace[];
  stagedApproval?: TradeApprovalRecord | null;
  availableToolCount: number;
}

function jsonSchemaPropToGenAi(prop: Record<string, unknown>): { type: Type; description?: string; enum?: string[] } {
  const t = String(prop.type || 'string').toLowerCase();
  const mappedType =
    t === 'number' || t === 'integer'
      ? Type.NUMBER
      : t === 'boolean'
      ? Type.BOOLEAN
      : Type.STRING;
  const out: { type: Type; description?: string; enum?: string[] } = {
    type: mappedType,
  };
  if (typeof prop.description === 'string') out.description = prop.description;
  if (Array.isArray(prop.enum)) out.enum = prop.enum.map(String);
  return out;
}

function toGeminiFunctionDeclarations(tools: RegisteredTool[]): FunctionDeclaration[] {
  return tools.slice(0, 28).map((t) => {
    const rawProps =
      (t.parametersSchema.properties as Record<string, Record<string, unknown>> | undefined) ?? {};
    const properties: Record<string, { type: Type; description?: string; enum?: string[] }> = {};
    for (const [k, v] of Object.entries(rawProps)) {
      if (v && typeof v === 'object') {
        properties[k] = jsonSchemaPropToGenAi(v);
      }
    }
    const required = Array.isArray(t.parametersSchema.required)
      ? (t.parametersSchema.required as string[])
      : undefined;

    return {
      name: t.fullName.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64),
      description: `${t.description} [${t.appName} · ${t.permission.toUpperCase()}]`,
      parameters: {
        type: Type.OBJECT,
        properties,
        ...(required && required.length > 0 ? { required } : {}),
      },
    };
  });
}

function detectSymbolFromPrompt(prompt: string, fallback = 'EUR/USD'): string {
  const upper = prompt.toUpperCase();
  const candidates = [
    ['EURUSD', 'EUR/USD'],
    ['EUR/USD', 'EUR/USD'],
    ['GBPUSD', 'GBP/USD'],
    ['GBP/USD', 'GBP/USD'],
    ['USDJPY', 'USD/JPY'],
    ['USD/JPY', 'USD/JPY'],
    ['XAUUSD', 'XAU/USD'],
    ['GOLD', 'XAU/USD'],
    ['XAU/USD', 'XAU/USD'],
    ['BTCUSD', 'BTC/USD'],
    ['BTC/USD', 'BTC/USD'],
    ['BITCOIN', 'BTC/USD'],
    ['ETHUSD', 'ETH/USD'],
    ['ETH/USD', 'ETH/USD'],
    ['US500', 'US500'],
    ['NAS100', 'NAS100'],
    ['NVDA', 'NVDA'],
    ['AAPL', 'AAPL'],
  ];
  for (const [needle, canonical] of candidates) {
    if (upper.includes(needle)) return canonical;
  }
  return fallback;
}

async function runDeterministicToolOrchestration(
  db: LumaConnectDB,
  userId: string,
  prompt: string,
  tools: RegisteredTool[],
  mcpClient: UniversalMcpClient,
  selectedSymbol?: string
): Promise<AgentRunResult> {
  const lower = prompt.toLowerCase();
  const symbol = detectSymbolFromPrompt(prompt, selectedSymbol || 'EUR/USD');
  const traces: ExecutedToolTrace[] = [];
  let stagedApproval: TradeApprovalRecord | null = null;
  const summaryParts: string[] = [];

  const hasTool = (name: string) => tools.find((t) => t.fullName === name || t.toolName === name);

  // 1. Check MT5 / Broker Account & Positions if requested
  if (/(mt5|metatrader|account|balance|equity|margin|position|positions|bybit|binance|okx|deriv)/i.test(lower)) {
    const brokerIds = ['mt5', 'bybit', 'binance', 'okx', 'coinbase', 'kraken', 'deriv', 'ibkr', 'oanda', 'alpaca', 'ctrader'];
    const mentionedBroker = brokerIds.find((id) => lower.includes(id));
    const acctTool =
      (mentionedBroker && tools.find((t) => t.appId === mentionedBroker && t.toolName.endsWith('get_account_info'))) ||
      (mentionedBroker && tools.find((t) => t.appId === mentionedBroker && t.toolName.endsWith('get_account'))) ||
      hasTool('mt5_get_account_info') ||
      tools.find((t) => t.toolName.endsWith('get_account_info') || t.toolName.endsWith('get_account'));

    if (acctTool) {
      const res = await invokeRegisteredTool(db, userId, acctTool.fullName, {}, mcpClient);
      traces.push({
        toolName: acctTool.toolName,
        appName: acctTool.appName,
        appId: acctTool.appId,
        status: res.ok ? 'success' : 'error',
        summary: res.summary,
        data: res.data,
      });
      summaryParts.push(res.summary);
    }

    const posTool =
      (mentionedBroker && tools.find((t) => t.appId === mentionedBroker && t.toolName.endsWith('get_positions'))) ||
      hasTool('mt5_get_positions') ||
      tools.find((t) => t.toolName.endsWith('get_positions'));
    if (posTool && /position|open/i.test(lower)) {
      const res = await invokeRegisteredTool(db, userId, posTool.fullName, {}, mcpClient);
      traces.push({
        toolName: posTool.toolName,
        appName: posTool.appName,
        appId: posTool.appId,
        status: res.ok ? 'success' : 'error',
        summary: res.summary,
        data: res.data,
      });
      summaryParts.push(res.summary);
    }
  }

  // 2. TradingView alerts lookup
  if (/(tradingview|alert|webhook|pine)/i.test(lower)) {
    const tvTool = hasTool('tv_list_alerts');
    if (tvTool) {
      const res = await invokeRegisteredTool(db, userId, tvTool.fullName, { limit: 10 }, mcpClient);
      traces.push({
        toolName: tvTool.toolName,
        appName: tvTool.appName,
        appId: tvTool.appId,
        status: res.ok ? 'success' : 'error',
        summary: res.summary,
        data: res.data,
      });
      summaryParts.push(res.summary);
    }
  }

  // 3. Market Analysis / Opportunity Scan
  let latestAnalysisSummary = '';
  if (/(analy|scan|opportunit|chart|setup|price|rsi|ema|buy|sell|trade)/i.test(lower) || traces.length === 0) {
    const marketTool =
      tools.find((t) => t.category === 'Market Data' && (t.toolName.includes('quote') || t.toolName.includes('price') || t.toolName === 'luma_analyze_market')) ??
      hasTool('luma_analyze_market');
    if (marketTool) {
      const res = await invokeRegisteredTool(db, userId, marketTool.fullName, { symbol }, mcpClient);
      traces.push({
        toolName: marketTool.toolName,
        appName: marketTool.appName,
        appId: marketTool.appId,
        status: res.ok ? 'success' : 'error',
        summary: res.summary,
        data: res.data,
      });
      latestAnalysisSummary = res.summary;
      summaryParts.push(res.summary);
    }
  }

  // 4. Propose Trade if explicitly requested or opportunity workflow
  if (/(propose|stage|prepare.*trade|open.*trade)/i.test(lower)) {
    const proposeTool = tools.find((t) => t.toolName.endsWith('_propose_order') && t.enabled);
    if (proposeTool) {
      const dir = /\bsell\b|\bshort\b/i.test(lower) ? 'SELL' : 'BUY';
      const res = await invokeRegisteredTool(
        db,
        userId,
        proposeTool.fullName,
        { symbol, direction: dir, quantity: 0.5, rationale: prompt.slice(0, 140) },
        mcpClient
      );
      traces.push({
        toolName: proposeTool.toolName,
        appName: proposeTool.appName,
        appId: proposeTool.appId,
        status: res.ok ? 'success' : 'error',
        summary: res.summary,
        data: res.data,
      });
      const dataObj = res.data as { approval?: TradeApprovalRecord } | undefined;
      if (dataObj?.approval) stagedApproval = dataObj.approval;
      summaryParts.push(res.summary);
    }
  }

  // 5. Telegram notification if requested and Telegram is connected
  if (/(telegram|notify|send.*message|alert me)/i.test(lower)) {
    const tgTool = hasTool('telegram_send_alert');
    if (tgTool) {
      const msgBody =
        summaryParts.length > 0
          ? summaryParts.join('\n')
          : latestAnalysisSummary || `LUMA briefing for ${symbol}`;
      const res = await invokeRegisteredTool(
        db,
        userId,
        tgTool.fullName,
        {
          title: `LUMA Briefing · ${symbol}`,
          message: msgBody,
          eventType: 'ai_analysis_completed',
        },
        mcpClient
      );
      traces.push({
        toolName: tgTool.toolName,
        appName: tgTool.appName,
        appId: tgTool.appId,
        status: res.ok ? 'success' : 'error',
        summary: res.summary,
        data: res.data,
      });
      summaryParts.push(res.summary);
    } else {
      summaryParts.push('Telegram is not currently connected — connect your bot in Apps Marketplace to enable Telegram delivery.');
    }
  }

  // 6. Invoke matching custom MCP tool if prompt mentions an MCP tool/server name
  for (const t of tools.filter((x) => x.source === 'mcp_server')) {
    if (lower.includes(t.toolName.toLowerCase()) || lower.includes(t.appName.toLowerCase())) {
      const res = await invokeRegisteredTool(db, userId, t.fullName, { symbol, query: prompt }, mcpClient);
      traces.push({
        toolName: t.toolName,
        appName: t.appName,
        appId: t.appId,
        status: res.ok ? 'success' : 'error',
        summary: res.summary,
        data: res.data,
      });
      summaryParts.push(res.summary);
      break;
    }
  }

  const reply =
    summaryParts.length > 0
      ? summaryParts.join(' ')
      : `LUMA scanned ${symbol} across ${tools.length} active tool(s). Connect MT5, TradingView, Crypto Exchanges, or Telegram in Apps Marketplace to automate cross-app workflows.`;

  return {
    ok: true,
    reply,
    poweredBy: 'luma-tool-orchestrator',
    toolTraces: traces,
    stagedApproval,
    availableToolCount: tools.length,
  };
}

export async function executeLumaAgentWithTools(
  db: LumaConnectDB,
  userId: string,
  params: {
    prompt: string;
    agentName?: string;
    selectedSymbol?: string;
    mcpClient: UniversalMcpClient;
    geminiApiKey?: string | null;
  }
): Promise<AgentRunResult> {
  const tools = listRegisteredTools(db, userId);
  const apiKey =
    params.geminiApiKey?.trim() ||
    process.env.GEMINI_API_KEY?.trim() ||
    process.env.GOOGLE_API_KEY?.trim() ||
    '';

  if (!apiKey || apiKey.startsWith('MY_') || apiKey.length < 10) {
    return runDeterministicToolOrchestration(
      db,
      userId,
      params.prompt,
      tools,
      params.mcpClient,
      params.selectedSymbol
    );
  }

  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
    const decls = toGeminiFunctionDeclarations(tools);
    const declMap = new Map<string, RegisteredTool>();
    tools.slice(0, 28).forEach((t) => {
      declMap.set(t.fullName.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64), t);
    });

    const systemInstruction = `You are ${params.agentName || 'LUMA'}, an institutional multi-agent AI trading orchestrator.
You have access ONLY to the user's currently connected and permitted tools.
Safety policies enforced by the backend:
- Never fabricate broker balances, trades, or notifications; always call the real connected tool.
- Never request or output secrets/API keys/tokens.
- Trade execution always defaults to Paper Mode and requires human approval via Risk Engine.
- Active chart symbol context: ${params.selectedSymbol || 'EUR/USD'}.`;

    const contents: Array<Record<string, unknown>> = [
      { role: 'user', parts: [{ text: params.prompt }] },
    ];

    const traces: ExecutedToolTrace[] = [];
    let stagedApproval: TradeApprovalRecord | null = null;
    let finalReply = '';

    for (let step = 0; step < 4; step++) {
      const response = await Promise.race([
        ai.models.generateContent({
          model: 'gemini-2.5-flash',
          contents: contents as unknown as string,
          config: {
            systemInstruction,
            ...(decls.length > 0 ? { tools: [{ functionDeclarations: decls }] } : {}),
          },
        }),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 6500)),
      ]);

      if (!response) break;

      const fnCalls = response.functionCalls;
      if (!fnCalls || fnCalls.length === 0) {
        if (response.text) finalReply = response.text.trim();
        break;
      }

      const modelParts = fnCalls.map((fc) => ({
        functionCall: { name: fc.name, args: fc.args ?? {} },
      }));
      contents.push({ role: 'model', parts: modelParts });

      const responseParts: Array<Record<string, unknown>> = [];
      for (const fc of fnCalls) {
        const reg = fc.name ? declMap.get(fc.name) : undefined;
        const targetName = reg?.fullName ?? fc.name ?? '';
        const inv = await invokeRegisteredTool(
          db,
          userId,
          targetName,
          (fc.args ?? {}) as Record<string, unknown>,
          params.mcpClient
        );
        traces.push({
          toolName: reg?.toolName ?? targetName,
          appName: reg?.appName ?? 'Connected App',
          appId: reg?.appId ?? 'unknown',
          status: inv.ok ? 'success' : 'error',
          summary: inv.summary,
          data: inv.data,
        });
        const maybeAppr = (inv.data as { approval?: TradeApprovalRecord } | undefined)?.approval;
        if (maybeAppr) stagedApproval = maybeAppr;

        responseParts.push({
          functionResponse: {
            name: fc.name,
            response: { ok: inv.ok, summary: inv.summary, data: inv.data ?? null, error: inv.error ?? null },
          },
        });
      }
      contents.push({ role: 'user', parts: responseParts });
    }

    if (!finalReply && traces.length === 0) {
      return runDeterministicToolOrchestration(
        db,
        userId,
        params.prompt,
        tools,
        params.mcpClient,
        params.selectedSymbol
      );
    }

    return {
      ok: true,
      reply:
        finalReply ||
        traces.map((t) => `${t.appName}: ${t.summary}`).join(' '),
      poweredBy: 'gemini-tools',
      toolTraces: traces,
      stagedApproval,
      availableToolCount: tools.length,
    };
  } catch {
    return runDeterministicToolOrchestration(
      db,
      userId,
      params.prompt,
      tools,
      params.mcpClient,
      params.selectedSymbol
    );
  }
}

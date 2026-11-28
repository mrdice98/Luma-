import type { LumaConnectDB, TradeApprovalRecord } from '../db/database.js';
import type { AgentRecord, AgentTaskPlanStep, AgentTaskRecord } from '../db/platformStore.js';
import type { UniversalMcpClient } from '../mcp/client.js';
import { callProviderChat, type UnifiedChatMessage, type UnifiedToolDef } from '../ai/chatAdapter.js';
import { fetchMarketQuote } from '../connectors/marketData.js';
import { invokeRegisteredTool, listRegisteredTools } from './toolRegistry.js';
import { validateToolArguments } from './toolValidation.js';

export interface TaskStreamEvent {
  type: 'task_update' | 'agent_state' | 'token' | 'tool_trace' | 'approval_required' | 'done' | 'error';
  taskId: string;
  agentId?: string;
  status?: string;
  expression?: string;
  data?: unknown;
}

const activeTaskControllers = new Map<string, AbortController>();
const pausedTaskIds = new Set<string>();
const MAX_TOOL_ROUNDS = 5;
const MAX_TOOL_CALLS = 12;
const MAX_DELEGATIONS = 3;
const MAX_TASK_DURATION_MS = 10 * 60 * 1000;
const MAX_TASK_TOKENS = 32_000;
const MAX_TOOL_RESULT_CHARS = 32_000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isToolPermittedForAgent(
  tool: ReturnType<typeof listRegisteredTools>[number],
  agent: AgentRecord | null
): boolean {
  if (!tool.enabled) return false;
  const allowedTools = agent?.allowedTools ?? [];
  if (!(allowedTools.includes('*') || allowedTools.includes(tool.fullName) || allowedTools.includes(tool.appId))) {
    return false;
  }
  const permissions = agent?.permissions ?? { read: true, write: false, execute: false };
  if (tool.permission === 'read') return permissions.read;
  if (tool.permission === 'write') return false;
  return permissions.execute && agent?.executionPermitted === true &&
    tool.source === 'builtin_app' && tool.toolName.endsWith('_propose_order');
}

function isRetryableProviderError(error: unknown): boolean {
  if (error instanceof TypeError) return true;
  const status = typeof error === 'object' && error !== null && 'status' in error
    ? Number((error as { status?: unknown }).status)
    : undefined;
  const message = error instanceof Error ? error.message : String(error);
  return status === 408 || status === 425 || status === 429 || (typeof status === 'number' && status >= 500) ||
    /\bHTTP\s+(408|425|429|5\d\d)\b/i.test(message);
}

function serializeToolResult(result: unknown): string {
  let serialized: string | undefined;
  try {
    serialized = JSON.stringify(result);
  } catch {
    return JSON.stringify({ ok: false, error: 'Tool returned a non-serializable result.' });
  }
  if (typeof serialized !== 'string') {
    return JSON.stringify({ ok: false, error: 'Tool returned an empty result.' });
  }
  if (serialized.length <= MAX_TOOL_RESULT_CHARS) return serialized;
  return JSON.stringify({
    ok: true,
    truncated: true,
    notice: 'Tool result exceeded the maximum context size; only a preview is included.',
    preview: serialized.slice(0, MAX_TOOL_RESULT_CHARS),
  });
}

function waitForRetry(delayMs: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new Error('Task cancelled by user.'));
      return;
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, delayMs);
    const onAbort = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', onAbort);
      reject(new Error('Task cancelled by user.'));
    };
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

export function cancelAutonomousTask(db: LumaConnectDB, userId: string, taskId: string): AgentTaskRecord | null {
  pausedTaskIds.delete(taskId);
  const ctrl = activeTaskControllers.get(taskId);
  if (ctrl) {
    ctrl.abort();
    activeTaskControllers.delete(taskId);
  }
  return db.platform.updateTask(userId, taskId, {
    status: 'cancelled',
    completedAt: new Date().toISOString(),
  });
}

export function pauseAutonomousTask(taskId: string): void {
  pausedTaskIds.add(taskId);
}

export function resumeAutonomousTask(taskId: string): void {
  pausedTaskIds.delete(taskId);
}

function resolveAgentProviderAndModel(
  db: LumaConnectDB,
  userId: string,
  agent?: AgentRecord | null
): { providerId: string; modelId: string } | null {
  const providers = db.platform.listAiProviders(userId);
  const connected = providers.filter((p) => p.status === 'connected');
  if (connected.length === 0) return null;

  if (agent) {
    const match = connected.find((p) => p.id === agent.providerId);
    if (match) {
      const model =
        agent.modelId && match.discoveredModels.some((m) => m.id === agent.modelId)
          ? agent.modelId
          : match.defaultModel || match.discoveredModels[0]?.id;
      if (model) return { providerId: match.id, modelId: model };
    }
  }

  const primary = connected[0];
  const model = primary.defaultModel || primary.discoveredModels[0]?.id;
  if (!model) return null;
  return { providerId: primary.id, modelId: model };
}

export async function runAutonomousTask(params: {
  db: LumaConnectDB;
  userId: string;
  mcpClient: UniversalMcpClient;
  prompt: string;
  channelId: string;
  agentId: string;
  selectedSymbol?: string;
  emit: (ev: TaskStreamEvent) => void;
}): Promise<{
  task: AgentTaskRecord;
  reply: string;
  toolTraces: Array<{
    toolName: string;
    appName: string;
    appId: string;
    status: 'success' | 'error';
    summary: string;
    data?: unknown;
  }>;
  stagedApproval: TradeApprovalRecord | null;
  providerId: string;
  modelId: string;
  usage?: { inputTokens?: number; outputTokens?: number; totalTokens?: number };
}> {
  const { db, userId, mcpClient, prompt, channelId, agentId, selectedSymbol, emit } = params;

  const conv = db.platform.ensureConversation({ userId, channelId, agentId });
  const task = db.platform.createTask({
    userId,
    conversationId: conv.id,
    agentId,
    title: prompt.slice(0, 72),
    prompt,
    maxRetries: 2,
  });

  const controller = new AbortController();
  activeTaskControllers.set(task.id, controller);

  const agent = db.platform.getAgent(userId, agentId);
  const resolved = resolveAgentProviderAndModel(db, userId, agent);

  if (!resolved) {
    const errMsg =
      'No connected AI provider found. Open AI Providers, paste a valid API key (or start Ollama/LM Studio), and verify connection + model discovery first.';
    const failed = db.platform.updateTask(userId, task.id, {
      status: 'failed',
      errorMessage: errMsg,
      completedAt: new Date().toISOString(),
    })!;
    emit({ type: 'error', taskId: task.id, agentId, data: { message: errMsg } });
    activeTaskControllers.delete(task.id);
    throw new Error(errMsg);
  }

  const toolTraces: Array<{
    toolName: string;
    appName: string;
    appId: string;
    status: 'success' | 'error';
    summary: string;
    data?: unknown;
  }> = [];
  let stagedApproval: TradeApprovalRecord | null = null;
  let taskPlan: AgentTaskPlanStep[] = [];
  let timedOut = false;
  let timeoutHandle: ReturnType<typeof setTimeout> | undefined;

  const setAgentVisual = (targetId: string, status: string, expression: string) => {
    const existing = db.platform.getAgent(userId, targetId);
    if (existing) {
      db.platform.upsertAgent({ ...existing, status, expression });
    }
    emit({ type: 'agent_state', taskId: task.id, agentId: targetId, status, expression });
  };

  try {
    timeoutHandle = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, MAX_TASK_DURATION_MS);
    // Step 1: Planning
    taskPlan = [
      { id: 'step-1', title: 'Load context, memory & available tools', agentId, status: 'running' },
      { id: 'step-2', title: 'Execute multi-step AI reasoning & tool calls', agentId, status: 'pending' },
      { id: 'step-3', title: 'Synthesize verified response', agentId, status: 'pending' },
    ];
    db.platform.updateTask(userId, task.id, { status: 'planning', plan: taskPlan, currentStep: 0 });
    emit({ type: 'task_update', taskId: task.id, data: db.platform.getTask(userId, task.id) });
    setAgentVisual(agentId, 'thinking', 'working');

    const memories = db.platform
      .listMemory(userId, agentId)
      .filter((m) => m.status === 'active')
      .slice(0, 12);
    const history = db.platform.listConversationMessages(userId, channelId, 16);
    const registeredTools = listRegisteredTools(db, userId);

    // Filter tools by agent permissions if restricted
    const allowedSet = agent?.allowedTools ?? [];
    const agentPermissions = agent?.permissions ?? { read: true, write: false, execute: false };
    const agentTools = registeredTools.filter((tool) => isToolPermittedForAgent(tool, agent ?? null));

    // Built-in autonomous tools; memory writes remain user-controlled in the dashboard.
    const coreTools: UnifiedToolDef[] = [];
    if (
      agentPermissions.read &&
      (allowedSet.includes('*') || allowedSet.includes('market-data') || allowedSet.includes('luma_get_market_quote'))
    ) {
      coreTools.push({
        name: 'luma_get_market_quote',
        description:
          'Fetch real market quote (price, 24h change, high/low, data source, live/delayed/disconnected status) for a symbol such as EUR/USD, BTC/USD, ETH/USD, XAU/USD, AAPL.',
        parameters: {
          type: 'object',
          properties: {
            symbol: { type: 'string', description: 'Ticker or currency pair, e.g. EUR/USD or BTC/USD' },
          },
          required: ['symbol'],
        },
      });
    }
    if (
      agentPermissions.read &&
      (allowedSet.includes('*') || allowedSet.includes('agents') || allowedSet.includes('luma_delegate_to_agent'))
    ) {
      coreTools.push({
        name: 'luma_delegate_to_agent',
        description:
          'Delegate a specialized subtask to another LUMA squad agent (scout, forge, pulse, guardian, executor) and receive their analysis.',
        parameters: {
          type: 'object',
          properties: {
            targetAgentId: {
              type: 'string',
              enum: ['scout', 'forge', 'pulse', 'guardian', 'executor'],
              description: 'Target specialist agent ID',
            },
            subtaskPrompt: { type: 'string', description: 'Clear instruction for the specialist agent' },
          },
          required: ['targetAgentId', 'subtaskPrompt'],
        },
      });
    }

    const sanitizedToolMap = new Map<string, string>();
    const externalTools: UnifiedToolDef[] = agentTools.map((t) => {
      const baseName = t.fullName.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 52);
      let safeName = baseName;
      let suffix = 1;
      while (sanitizedToolMap.has(safeName)) {
        safeName = `${baseName}_${suffix}`;
        suffix += 1;
      }
      sanitizedToolMap.set(safeName, t.fullName);
      return {
        name: safeName,
        description: `${t.description} [${t.appName} · ${t.permission.toUpperCase()}]`,
        parameters: t.parametersSchema,
      };
    });

    const allTools = [...coreTools, ...externalTools];
    const toolDefinitions = new Map(allTools.map((tool) => [tool.name, tool]));

    taskPlan[0].status = 'completed';
    taskPlan[1].status = 'running';
    db.platform.updateTask(userId, task.id, { status: 'running', plan: taskPlan, currentStep: 1 });
    emit({ type: 'task_update', taskId: task.id, data: db.platform.getTask(userId, task.id) });
    setAgentVisual(agentId, 'working', 'working');

    const memoryBlock =
      memories.length > 0
        ? `\nPersistent User Memory & Rules:\n${memories.map((m) => `- [${m.category}] ${m.title}: ${m.content}`).join('\n')}`
        : '';

    const systemPrompt = [
      `You are ${agent?.name || 'LUMA'} (${agent?.role || 'Autonomous Trading Orchestrator'}).`,
      agent?.systemInstructions || agent?.description || '',
      `Active chart symbol context: ${selectedSymbol || 'EUR/USD'}.`,
      `Rules: Never fabricate market prices, broker balances, or tool outputs. If a market-data or broker connection is disconnected, report that honestly. Financial trade execution always passes through Guardian Risk Engine & manual approval.`,
      memoryBlock,
    ]
      .filter(Boolean)
      .join('\n');

    const chatMessages: UnifiedChatMessage[] = [
      { role: 'system', content: systemPrompt },
      ...history.slice(-10).map((m) => ({
        role: (m.senderId === 'user' ? 'user' : 'assistant') as 'user' | 'assistant',
        content: m.content,
      })),
      { role: 'user', content: prompt },
    ];

    let finalReply = '';
    let finalUsage: { inputTokens?: number; outputTokens?: number; totalTokens?: number } | undefined;
    let totalTokensUsed = 0;
    let totalToolCalls = 0;
    let retriesUsed = 0;
    let delegationsUsed = 0;
    let totalToolResultChars = 0;

    for (let round = 0; round <= MAX_TOOL_ROUNDS; round += 1) {
      if (controller.signal.aborted) {
        throw new Error(timedOut ? 'Task exceeded the 10-minute execution limit.' : 'Task cancelled by user.');
      }
      while (pausedTaskIds.has(task.id)) {
        await new Promise((r) => setTimeout(r, 400));
        if (controller.signal.aborted) {
          throw new Error(timedOut ? 'Task exceeded the 10-minute execution limit.' : 'Task cancelled by user.');
        }
      }

      const toolsAvailable = round < MAX_TOOL_ROUNDS;
      let resp;
      while (true) {
        try {
          resp = await callProviderChat({
            db,
            userId,
            providerId: resolved.providerId,
            modelId: resolved.modelId,
            messages: chatMessages,
            tools: toolsAvailable ? allTools : [],
            maxOutputTokens: 2048,
            onToken: round > 0 || allTools.length === 0
              ? (token: string) => {
                  if (!controller.signal.aborted) emit({ type: 'token', taskId: task.id, data: token });
                }
              : undefined,
            signal: controller.signal,
          });
          if (controller.signal.aborted) {
            throw new Error(timedOut ? 'Task exceeded the 10-minute execution limit.' : 'Task cancelled by user.');
          }
          break;
        } catch (error) {
          if (controller.signal.aborted || retriesUsed >= task.maxRetries || !isRetryableProviderError(error)) {
            throw error;
          }
          retriesUsed += 1;
          db.platform.updateTask(userId, task.id, { retryCount: retriesUsed });
          emit({ type: 'task_update', taskId: task.id, data: db.platform.getTask(userId, task.id) });
          await waitForRetry(500 * 2 ** (retriesUsed - 1), controller.signal);
        }
      }

      finalUsage = resp.usage ?? finalUsage;
      totalTokensUsed += resp.usage?.totalTokens ??
        (resp.usage?.inputTokens ?? 0) + (resp.usage?.outputTokens ?? 0);
      if (totalTokensUsed > MAX_TASK_TOKENS) {
        throw new Error(`Task exceeded the ${MAX_TASK_TOKENS.toLocaleString()} token budget.`);
      }

      if (!resp.toolCalls || resp.toolCalls.length === 0) {
        finalReply = resp.text;
        if (!finalReply.trim()) throw new Error('The model returned no final response; task is not complete.');
        if (round === 0 && allTools.length > 0 && finalReply) {
          emit({ type: 'token', taskId: task.id, data: finalReply });
        }
        if (controller.signal.aborted) {
          throw new Error(timedOut ? 'Task exceeded the 10-minute execution limit.' : 'Task cancelled by user.');
        }
        break;
      }
      if (!toolsAvailable) {
        throw new Error('The model continued requesting tools after the tool-call limit; task is not complete.');
      }
      if (totalToolCalls + resp.toolCalls.length > MAX_TOOL_CALLS) {
        throw new Error(`Task exceeded the ${MAX_TOOL_CALLS}-call tool limit.`);
      }

      chatMessages.push({
        role: 'assistant',
        content: resp.text || '',
        toolCalls: resp.toolCalls,
      });

      for (const tc of resp.toolCalls) {
        totalToolCalls += 1;
        let toolOutputStr = '';
        const definition = toolDefinitions.get(tc.name);
        const argumentError = definition
          ? validateToolArguments(tc.arguments, definition.parameters)
          : `Tool "${tc.name}" was not included in this task's permitted tool registry.`;
        const toolPlanStep: AgentTaskPlanStep = {
          id: `tool-${totalToolCalls}`,
          title: `Execute tool ${tc.name}`,
          agentId,
          status: 'running',
        };
        taskPlan.splice(taskPlan.length - 1, 0, toolPlanStep);
        db.platform.updateTask(userId, task.id, {
          status: 'running',
          plan: taskPlan,
          currentStep: taskPlan.length - 2,
        });
        emit({ type: 'task_update', taskId: task.id, data: db.platform.getTask(userId, task.id) });

        let toolSucceeded = false;
        let toolSummary = '';
        if (argumentError) {
          toolSummary = argumentError;
          toolOutputStr = serializeToolResult({ ok: false, error: argumentError });
          const trace = {
            toolName: tc.name,
            appName: 'Tool Registry',
            appId: 'tools',
            status: 'error' as const,
            summary: argumentError,
          };
          toolTraces.push(trace);
          emit({ type: 'tool_trace', taskId: task.id, data: trace });
        } else if (tc.name === 'luma_get_market_quote') {
          const sym = String(tc.arguments.symbol || selectedSymbol || 'EUR/USD');
          const quote = await fetchMarketQuote(db, userId, sym);
          toolSucceeded = quote.status !== 'disconnected';
          toolSummary = `${quote.symbol}: ${quote.price ?? 'N/A'} (${quote.source} · ${quote.status})`;
          toolOutputStr = serializeToolResult(quote);
          const trace = {
            toolName: 'luma_get_market_quote',
            appName: 'Market Data',
            appId: 'market-data',
            status: toolSucceeded ? ('success' as const) : ('error' as const),
            summary: toolSummary,
            data: quote,
          };
          toolTraces.push(trace);
          emit({ type: 'tool_trace', taskId: task.id, data: trace });
        } else if (tc.name === 'luma_delegate_to_agent') {
          delegationsUsed += 1;
          if (delegationsUsed > MAX_DELEGATIONS) {
            toolSummary = `Task exceeded the ${MAX_DELEGATIONS}-delegation limit.`;
            toolOutputStr = serializeToolResult({ ok: false, error: toolSummary });
            toolPlanStep.status = 'failed';
            toolPlanStep.detail = toolSummary;
            const trace = {
              toolName: tc.name,
              appName: 'Agent Orchestrator',
              appId: 'agents',
              status: 'error' as const,
              summary: toolSummary,
            };
            toolTraces.push(trace);
            emit({ type: 'tool_trace', taskId: task.id, data: trace });
            totalToolResultChars += toolOutputStr.length;
            if (totalToolResultChars > 128_000) {
              throw new Error('Task exceeded the maximum cumulative tool-result size.');
            }
            db.platform.updateTask(userId, task.id, { plan: taskPlan, currentStep: taskPlan.length - 2 });
            emit({ type: 'task_update', taskId: task.id, data: db.platform.getTask(userId, task.id) });
            chatMessages.push({ role: 'tool', toolCallId: tc.id, toolName: tc.name, content: toolOutputStr });
            continue;
          }
          const subId = String(tc.arguments.targetAgentId || 'scout');
          const subPrompt = String(tc.arguments.subtaskPrompt || prompt);
          const subAgent = db.platform.getAgent(userId, subId);
          if (!subAgent || subAgent.isPaused) {
            toolSummary = !subAgent ? `Agent "${subId}" is not configured.` : `Agent "${subId}" is paused.`;
            toolOutputStr = serializeToolResult({ ok: false, error: toolSummary });
            const trace = {
              toolName: `delegate_${subId}`,
              appName: subAgent?.name || subId.toUpperCase(),
              appId: subId,
              status: 'error' as const,
              summary: toolSummary,
            };
            toolTraces.push(trace);
            emit({ type: 'tool_trace', taskId: task.id, data: trace });
          } else {
            const subResolved = resolveAgentProviderAndModel(db, userId, subAgent) ?? resolved;
            setAgentVisual(subId, 'working', subId === 'scout' ? 'exploring' : 'working');
            try {
              const subResp = await callProviderChat({
                db,
                userId,
                providerId: subResolved.providerId,
                modelId: subResolved.modelId,
                messages: [
                  {
                    role: 'system',
                    content: `You are ${subAgent.name} (${subAgent.role}). ${subAgent.systemInstructions || subAgent.description} Be concise, factual, and report uncertainty.`,
                  },
                  { role: 'user', content: `Parent task: ${task.id}\nSubtask: ${subPrompt}` },
                ],
                maxOutputTokens: 1024,
                signal: controller.signal,
              });
              if (controller.signal.aborted) {
                throw new Error(timedOut ? 'Task exceeded the 10-minute execution limit.' : 'Task cancelled by user.');
              }
              if (!subResp.text.trim()) throw new Error('Delegated agent returned no result.');
              toolSucceeded = true;
              toolSummary = `${subAgent.name} completed the subtask using ${subResolved.modelId}.`;
              toolOutputStr = serializeToolResult({
                ok: true,
                agentId: subAgent.id,
                modelId: subResolved.modelId,
                result: subResp.text,
              });
              setAgentVisual(subId, 'completed', 'happy');
              const trace = {
                toolName: `delegate_${subId}`,
                appName: subAgent.name,
                appId: subId,
                status: 'success' as const,
                summary: toolSummary,
              };
              toolTraces.push(trace);
              emit({ type: 'tool_trace', taskId: task.id, data: trace });
            } catch (subErr) {
              if (controller.signal.aborted) throw subErr;
              const message = subErr instanceof Error ? subErr.message : 'Delegation failed.';
              toolSummary = `Delegation failed: ${message}`;
              toolOutputStr = serializeToolResult({ ok: false, error: toolSummary });
              setAgentVisual(subId, 'error', 'error');
              const trace = {
                toolName: `delegate_${subId}`,
                appName: subAgent.name,
                appId: subId,
                status: 'error' as const,
                summary: toolSummary,
              };
              toolTraces.push(trace);
              emit({ type: 'tool_trace', taskId: task.id, data: trace });
            }
          }
        } else {
          const fullName = sanitizedToolMap.get(tc.name);
          if (!fullName) {
            toolSummary = `Tool "${tc.name}" was not registered for this task.`;
            toolOutputStr = serializeToolResult({ ok: false, error: toolSummary });
          } else {
            const currentAgent = db.platform.getAgent(userId, agentId);
            const currentTool = listRegisteredTools(db, userId, { includeDisabled: true })
              .find((candidate) => candidate.fullName === fullName);
            if (!currentTool || !isToolPermittedForAgent(currentTool, currentAgent)) {
              toolSummary = `Tool "${fullName}" is no longer available or permitted.`;
              toolOutputStr = serializeToolResult({ ok: false, error: toolSummary });
              const trace = {
                toolName: fullName,
                appName: currentTool?.appName || 'Tool Registry',
                appId: currentTool?.appId || 'tools',
                status: 'error' as const,
                summary: toolSummary,
              };
              toolTraces.push(trace);
              emit({ type: 'tool_trace', taskId: task.id, data: trace });
            } else {
              const res = await invokeRegisteredTool(db, userId, fullName, tc.arguments, mcpClient);
              if (controller.signal.aborted) {
                throw new Error(timedOut ? 'Task exceeded the 10-minute execution limit.' : 'Task cancelled by user.');
              }
              toolSucceeded = res.ok;
              toolSummary = res.summary;
              toolOutputStr = serializeToolResult({ ok: res.ok, summary: res.summary, data: res.data, error: res.error });
              if (isRecord(res.data) && isRecord(res.data.approval) && typeof res.data.approval.id === 'string') {
                const proposal = res.data as { approval: TradeApprovalRecord };
                if (proposal.approval.status === 'pending') {
                  stagedApproval = proposal.approval;
                  emit({ type: 'approval_required', taskId: task.id, data: stagedApproval });
                }
              }
              const trace = {
                toolName: fullName,
                appName: fullName.split('_')[0] || 'Tool',
                appId: fullName.split('_')[0] || 'tool',
                status: res.ok ? ('success' as const) : ('error' as const),
                summary: res.summary,
                data: res.data,
              };
              toolTraces.push(trace);
              emit({ type: 'tool_trace', taskId: task.id, data: trace });
            }
          }
        }

        totalToolResultChars += toolOutputStr.length;
        if (totalToolResultChars > 128_000) {
          throw new Error('Task exceeded the maximum cumulative tool-result size.');
        }
        toolPlanStep.status = toolSucceeded ? 'completed' : 'failed';
        toolPlanStep.detail = toolSummary.slice(0, 500);
        db.platform.updateTask(userId, task.id, { plan: taskPlan, currentStep: taskPlan.length - 2 });
        emit({ type: 'task_update', taskId: task.id, data: db.platform.getTask(userId, task.id) });
        chatMessages.push({
          role: 'tool',
          toolCallId: tc.id,
          toolName: tc.name,
          content: toolOutputStr,
        });
      }
    }

    if (!finalReply.trim()) throw new Error('Task has no verified final response; it cannot be marked complete.');
    if (controller.signal.aborted) {
      throw new Error(timedOut ? 'Task exceeded the 10-minute execution limit.' : 'Task cancelled by user.');
    }
    const executionStep = taskPlan.find((step) => step.id === 'step-2');
    const synthesisStep = taskPlan.find((step) => step.id === 'step-3');
    if (!executionStep || !synthesisStep) throw new Error('Task plan is missing a required execution step.');
    executionStep.status = 'completed';
    synthesisStep.status = 'completed';
    const finalStatus = stagedApproval && stagedApproval.status === 'pending' ? 'waiting_approval' : 'completed';
    const updatedTask = db.platform.updateTask(userId, task.id, {
      status: finalStatus,
      plan: taskPlan,
      currentStep: taskPlan.length - 1,
      resultSummary: finalReply.slice(0, 500),
      requiresApproval: stagedApproval?.status === 'pending',
      approvalId: stagedApproval?.id ?? null,
      completedAt: finalStatus === 'completed' ? new Date().toISOString() : null,
    })!;

    if (agent) {
      db.platform.upsertAgent({
        ...agent,
        status: 'completed',
        expression: 'happy',
        tasksCompleted: agent.tasksCompleted + 1,
      });
    }
    emit({ type: 'agent_state', taskId: task.id, agentId, status: 'completed', expression: 'happy' });
    emit({ type: 'done', taskId: task.id, data: updatedTask });

    return {
      task: updatedTask,
      reply: finalReply,
      toolTraces,
      stagedApproval,
      providerId: resolved.providerId,
      modelId: resolved.modelId,
      usage: finalUsage,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Autonomous execution failed';
    const isCancelled = controller.signal.aborted && !timedOut;
    for (const step of taskPlan) {
      if (step.status === 'running') {
        step.status = 'failed';
        step.detail = msg.slice(0, 500);
      }
    }
    const updatedTask = db.platform.updateTask(userId, task.id, {
      status: isCancelled ? 'cancelled' : 'failed',
      errorMessage: msg,
      plan: taskPlan,
      completedAt: new Date().toISOString(),
    })!;
    setAgentVisual(agentId, isCancelled ? 'online' : 'error', isCancelled ? 'normal' : 'error');
    emit({ type: 'error', taskId: task.id, agentId, data: { message: msg } });
    throw err;
  } finally {
    if (timeoutHandle) clearTimeout(timeoutHandle);
    activeTaskControllers.delete(task.id);
    pausedTaskIds.delete(task.id);
  }
}

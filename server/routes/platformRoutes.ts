import crypto from 'crypto';
import express, { type Request, type Response } from 'express';
import type { LumaConnectDB } from '../db/database.js';
import type { UniversalMcpClient } from '../mcp/client.js';
import {
  BUILTIN_PROVIDERS,
  deleteProviderApiKey,
  ensureBuiltinProvidersSeeded,
  saveProviderApiKey,
  testAndSyncProvider,
} from '../ai/providerRegistry.js';
import {
  cancelAutonomousTask,
  pauseAutonomousTask,
  resumeAutonomousTask,
  runAutonomousTask,
} from '../engine/autonomousEngine.js';
import { runBotCycle } from '../engine/botRunner.js';
import { fetchMarketCandles, fetchMarketQuote } from '../connectors/marketData.js';
import { testNotificationChannel } from '../connectors/notifications.js';
import { evaluateTradeRisk } from '../engine/riskEngine.js';
import { computerEngine } from '../engine/computerEngine.js';
import { selfRepairEngine } from '../engine/selfRepairEngine.js';
import { memoryEngine } from '../engine/memoryEngine.js';
import { skillEngine } from '../engine/skillEngine.js';
import { telegramService } from '../connectors/telegramService.js';

function getUserId(req: Request): string {
  const headerUser = req.header('x-luma-user-id')?.trim();
  if (headerUser && /^[a-zA-Z0-9_-]{2,64}$/.test(headerUser)) return headerUser;
  return 'default-user';
}

function getLocalPythonServiceUrl(): URL | null {
  const raw = process.env.LUMA_AGENT_SERVICE_URL?.trim() || 'http://127.0.0.1:8765';
  try {
    const url = new URL(raw);
    if (
      url.protocol !== 'http:' ||
      !['127.0.0.1', 'localhost', '::1', '[::1]'].includes(url.hostname) ||
      url.username ||
      url.password ||
      url.pathname !== '/' ||
      url.search ||
      url.hash
    ) return null;
    return url;
  } catch {
    return null;
  }
}

export function createPlatformRouter(db: LumaConnectDB, mcpClient: UniversalMcpClient) {
  const router = express.Router();

  // =========================================================================
  // 1. AI Providers & Automatic Model Discovery
  // =========================================================================

  router.get('/api/platform/providers', (req: Request, res: Response) => {
    const userId = getUserId(req);
    const providers = ensureBuiltinProvidersSeeded(db, userId);
    res.json({
      providers: providers.map((p) => {
        const spec = BUILTIN_PROVIDERS.find((s) => s.id === p.id);
        return {
          ...p,
          description: spec?.description || 'Custom OpenAI-compatible provider',
          authNote: spec?.authNote || 'Uses OpenAI-compatible Bearer authentication.',
        };
      }),
    });
  });

  router.post('/api/platform/providers/custom', (req: Request, res: Response) => {
    const userId = getUserId(req);
    const name = String(req.body?.name || '').trim();
    const baseUrl = String(req.body?.baseUrl || '').trim();
    const envVarName = String(req.body?.envVarName || 'CUSTOM_API_KEY')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_]/g, '');
    const apiKey = typeof req.body?.apiKey === 'string' ? req.body.apiKey.trim() : '';

    if (!name || !baseUrl) {
      res.status(400).json({ error: 'Provider name and baseUrl are required.' });
      return;
    }

    const id =
      String(req.body?.id || '')
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9-_]/g, '') || `custom-${crypto.randomUUID().slice(0, 8)}`;

    if (apiKey) {
      saveProviderApiKey(db, userId, id, envVarName || 'API_KEY', apiKey);
    }

    const provider = db.platform.upsertAiProvider({
      id,
      userId,
      name,
      shortCode: String(req.body?.shortCode || name.slice(0, 2)).toUpperCase(),
      baseUrl,
      authMode: req.body?.authMode === 'local_none' ? 'local_none' : 'bearer',
      envVarName: envVarName || 'API_KEY',
      defaultModel: String(req.body?.defaultModel || ''),
      status: 'not_configured',
      supportsDynamicDiscovery: true,
      discoveredModels: [],
      lastError: null,
      lastCheckedAt: null,
      isCustom: true,
    });

    res.json({ ok: true, provider });
  });

  router.post('/api/platform/providers/:id/key', async (req: Request, res: Response) => {
    const userId = getUserId(req);
    const providerId = String(req.params.id);
    const apiKey = typeof req.body?.apiKey === 'string' ? req.body.apiKey.trim() : '';
    const prov = ensureBuiltinProvidersSeeded(db, userId).find((p) => p.id === providerId);
    if (!prov) {
      res.status(404).json({ error: 'Provider not found.' });
      return;
    }
    if (apiKey) {
      saveProviderApiKey(db, userId, providerId, prov.envVarName, apiKey);
    }
    const result = await testAndSyncProvider(db, userId, providerId);
    res.json({
      ok: result.ok,
      provider: result.provider,
      error: result.error,
      usedFallback: result.usedFallback,
    });
  });

  router.delete('/api/platform/providers/:id/key', (req: Request, res: Response) => {
    const userId = getUserId(req);
    const providerId = String(req.params.id);
    const prov = db.platform.getAiProvider(userId, providerId);
    if (!prov) {
      res.status(404).json({ error: 'Provider not found.' });
      return;
    }
    deleteProviderApiKey(db, userId, providerId, prov.envVarName);
    const updated = db.platform.upsertAiProvider({
      ...prov,
      status: 'not_configured',
      discoveredModels: [],
      lastError: null,
    });
    res.json({ ok: true, provider: updated });
  });

  router.post('/api/platform/providers/:id/test', async (req: Request, res: Response) => {
    const userId = getUserId(req);
    const providerId = String(req.params.id);
    try {
      const result = await testAndSyncProvider(db, userId, providerId);
      res.json({
        ok: result.ok,
        provider: result.provider,
        error: result.error,
        usedFallback: result.usedFallback,
      });
    } catch (err) {
      res.status(404).json({ ok: false, error: err instanceof Error ? err.message : 'Provider test failed' });
    }
  });

  router.post('/api/platform/providers/sync-all', async (req: Request, res: Response) => {
    const userId = getUserId(req);
    const all = ensureBuiltinProvidersSeeded(db, userId);
    const results = await Promise.all(
      all.map(async (p) => {
        try {
          return await testAndSyncProvider(db, userId, p.id);
        } catch {
          return { ok: false, provider: p };
        }
      })
    );
    res.json({
      ok: true,
      providers: results.map((r) => r.provider),
      connectedCount: results.filter((r) => r.provider.status === 'connected').length,
    });
  });

  router.patch('/api/platform/providers/:id', (req: Request, res: Response) => {
    const userId = getUserId(req);
    const prov = db.platform.getAiProvider(userId, String(req.params.id));
    if (!prov) {
      res.status(404).json({ error: 'Provider not found.' });
      return;
    }
    const updated = db.platform.upsertAiProvider({
      ...prov,
      name: typeof req.body?.name === 'string' ? req.body.name : prov.name,
      baseUrl: typeof req.body?.baseUrl === 'string' ? req.body.baseUrl : prov.baseUrl,
      defaultModel: typeof req.body?.defaultModel === 'string' ? req.body.defaultModel : prov.defaultModel,
    });
    res.json({ ok: true, provider: updated });
  });

  router.delete('/api/platform/providers/:id', (req: Request, res: Response) => {
    const userId = getUserId(req);
    const ok = db.platform.deleteAiProvider(userId, String(req.params.id));
    res.json({ ok });
  });

  // =========================================================================
  // 2. Persistent Multi-Agent System
  // =========================================================================

  router.get('/api/platform/agents', (req: Request, res: Response) => {
    const userId = getUserId(req);
    res.json({ agents: db.platform.listAgents(userId) });
  });

  router.post('/api/platform/agents', (req: Request, res: Response) => {
    const userId = getUserId(req);
    const body = req.body || {};
    const id =
      typeof body.id === 'string' && body.id.trim()
        ? body.id.trim()
        : `agent-${crypto.randomUUID().slice(0, 8)}`;
    const agent = db.platform.upsertAgent({
      id,
      userId,
      name: String(body.name || 'AGENT').toUpperCase(),
      role: String(body.role || 'Specialist'),
      description: String(body.description || ''),
      color: String(body.color || '#38BDF8'),
      accentColor: String(body.accentColor || body.color || '#7DD3FC'),
      chassisStyle: String(body.chassisStyle || 'scout'),
      status: String(body.status || 'online'),
      expression: String(body.expression || 'normal'),
      providerId: String(body.providerId || 'google'),
      modelId: String(body.modelId || ''),
      systemInstructions: String(body.systemInstructions || ''),
      allowedTools: Array.isArray(body.allowedTools) ? body.allowedTools : ['*'],
      permissions: body.permissions || { read: true, write: false, execute: false },
      executionPermitted: Boolean(body.executionPermitted),
      isPaused: Boolean(body.isPaused),
      responsibilities: Array.isArray(body.responsibilities) ? body.responsibilities : [],
      tasksCompleted: Number(body.tasksCompleted || 0),
    });
    res.json({ ok: true, agent });
  });

  router.patch('/api/platform/agents/:id', (req: Request, res: Response) => {
    const userId = getUserId(req);
    const existing = db.platform.getAgent(userId, String(req.params.id));
    if (!existing) {
      res.status(404).json({ error: 'Agent not found.' });
      return;
    }
    const b = req.body || {};
    const updated = db.platform.upsertAgent({
      ...existing,
      name: b.name ?? existing.name,
      role: b.role ?? existing.role,
      description: b.description ?? existing.description,
      color: b.color ?? existing.color,
      accentColor: b.accentColor ?? existing.accentColor,
      chassisStyle: b.chassisStyle ?? existing.chassisStyle,
      status: b.status ?? existing.status,
      expression: b.expression ?? existing.expression,
      providerId: b.providerId ?? existing.providerId,
      modelId: b.modelId ?? existing.modelId,
      systemInstructions: b.systemInstructions ?? existing.systemInstructions,
      allowedTools: b.allowedTools ?? existing.allowedTools,
      permissions: b.permissions ?? existing.permissions,
      executionPermitted: b.executionPermitted ?? existing.executionPermitted,
      isPaused: b.isPaused ?? existing.isPaused,
      responsibilities: b.responsibilities ?? existing.responsibilities,
      tasksCompleted: b.tasksCompleted ?? existing.tasksCompleted,
    });
    res.json({ ok: true, agent: updated });
  });

  router.delete('/api/platform/agents/:id', (req: Request, res: Response) => {
    const userId = getUserId(req);
    const ok = db.platform.deleteAgent(userId, String(req.params.id));
    res.json({ ok });
  });

  // =========================================================================
  // 3. Conversations, Streaming AI Chat & Autonomous Task Engine
  // =========================================================================

  router.get('/api/platform/conversations', (req: Request, res: Response) => {
    const userId = getUserId(req);
    const channelId = typeof req.query.channelId === 'string' ? req.query.channelId : undefined;
    res.json({
      conversations: db.platform.listConversations(userId),
      messages: db.platform.listConversationMessages(userId, channelId),
    });
  });

  router.delete('/api/platform/conversations/:channelId', (req: Request, res: Response) => {
    const userId = getUserId(req);
    db.platform.deleteConversationByChannel(userId, String(req.params.channelId));
    res.json({ ok: true });
  });

  router.patch('/api/platform/messages/:id', (req: Request, res: Response) => {
    const userId = getUserId(req);
    const content = String(req.body?.content || '');
    const ok = db.platform.updateConversationMessage(userId, String(req.params.id), content);
    res.json({ ok });
  });

  router.post('/api/platform/chat/stream', async (req: Request, res: Response) => {
    const userId = getUserId(req);
    const prompt = String(req.body?.prompt || '').trim();
    const channelId = String(req.body?.channelId || 'squad-eurusd');
    const agentId = String(req.body?.agentId || 'luma');
    const selectedSymbol = typeof req.body?.selectedSymbol === 'string' ? req.body.selectedSymbol : 'EUR/USD';

    if (!prompt) {
      res.status(400).json({ error: 'Prompt is required.' });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const sendEvent = (event: string, data: unknown) => {
      try {
        res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
      } catch {
        // client disconnected
      }
    };

    const conv = db.platform.ensureConversation({ userId, channelId, agentId });
    const userMsg = db.platform.addConversationMessage({
      conversationId: conv.id,
      userId,
      senderId: 'user',
      senderName: 'You',
      senderRole: 'Commander',
      senderColor: '#E5E7EB',
      content: prompt,
      providerId: null,
      modelId: null,
      tokenUsage: null,
      toolTraces: null,
      workflowSteps: null,
      recommendation: null,
    });
    sendEvent('user_message', userMsg);

    try {
      const result = await runAutonomousTask({
        db,
        userId,
        mcpClient,
        prompt,
        channelId,
        agentId,
        selectedSymbol,
        emit: (ev) => sendEvent(ev.type, ev),
      });

      const agent = db.platform.getAgent(userId, agentId);
      const assistantMsg = db.platform.addConversationMessage({
        conversationId: conv.id,
        userId,
        senderId: agentId,
        senderName: agent?.name || agentId.toUpperCase(),
        senderRole: agent?.role || 'Agent',
        senderColor: agent?.color || '#FF5A1F',
        content: result.reply,
        providerId: result.providerId,
        modelId: result.modelId,
        tokenUsage: result.usage ?? null,
        toolTraces: result.toolTraces.length > 0 ? result.toolTraces : null,
        workflowSteps: null,
        recommendation: result.stagedApproval
          ? {
              id: `rec-${result.stagedApproval.id}`,
              backendApprovalId: result.stagedApproval.id,
              symbol: result.stagedApproval.symbol,
              direction: result.stagedApproval.direction,
              entry: result.stagedApproval.entryPrice,
              stopLoss: result.stagedApproval.stopLoss,
              takeProfit: result.stagedApproval.takeProfit,
              positionSize: `${result.stagedApproval.quantity} Units`,
              riskPercent: result.stagedApproval.riskPct,
              riskReward: result.stagedApproval.riskReward,
              confidence: 82,
              rationale: result.stagedApproval.rationale,
              status: result.stagedApproval.status === 'blocked' ? 'execution_locked' : 'pending_approval',
            }
          : null,
      });

      sendEvent('assistant_message', assistantMsg);
      res.end();
    } catch (err) {
      sendEvent('error', { message: err instanceof Error ? err.message : 'Chat execution failed' });
      res.end();
    }
  });

  // =========================================================================
  // 4. Task Manager Controls
  // =========================================================================

  router.get('/api/platform/tasks', (req: Request, res: Response) => {
    const userId = getUserId(req);
    res.json({ tasks: db.platform.listTasks(userId) });
  });

  router.post('/api/platform/tasks/:id/cancel', (req: Request, res: Response) => {
    const userId = getUserId(req);
    const task = cancelAutonomousTask(db, userId, String(req.params.id));
    res.json({ ok: Boolean(task), task });
  });

  router.post('/api/platform/tasks/:id/pause', (req: Request, res: Response) => {
    pauseAutonomousTask(String(req.params.id));
    res.json({ ok: true });
  });

  router.post('/api/platform/tasks/:id/resume', (req: Request, res: Response) => {
    resumeAutonomousTask(String(req.params.id));
    res.json({ ok: true });
  });

  router.get('/api/platform/python-service', async (_req: Request, res: Response) => {
    const baseUrl = getLocalPythonServiceUrl();
    if (!baseUrl) {
      res.status(503).json({ ok: false, status: 'unavailable', error: 'Python service URL must be loopback HTTP.' });
      return;
    }
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3000);
    try {
      const response = await fetch(new URL('/health', baseUrl), { signal: controller.signal });
      const data = await response.json().catch(() => ({}));
      res.status(response.ok ? 200 : 503).json({ ok: response.ok, status: response.ok ? 'online' : 'degraded', service: data });
    } catch {
      res.status(503).json({ ok: false, status: 'offline', error: 'Python worker service is not reachable on loopback.' });
    } finally {
      clearTimeout(timeout);
    }
  });

  router.post('/api/platform/python-service/jobs', async (req: Request, res: Response) => {
    const token = process.env.LUMA_AGENT_SERVICE_TOKEN?.trim();
    const baseUrl = getLocalPythonServiceUrl();
    if (!token || !baseUrl) {
      res.status(503).json({ ok: false, error: 'Python worker token or loopback service URL is not configured.' });
      return;
    }
    if (req.body?.approved !== true) {
      res.status(403).json({ ok: false, error: 'Explicit approval is required for Python and terminal execution.' });
      return;
    }
    const kind = req.body?.kind;
    if (kind !== 'python' && kind !== 'terminal') {
      res.status(400).json({ ok: false, error: 'Job kind must be python or terminal.' });
      return;
    }
    const payload = {
      user_id: getUserId(req),
      parent_task_id: typeof req.body.parentTaskId === 'string' ? req.body.parentTaskId : null,
      idempotency_key: typeof req.body.idempotencyKey === 'string' ? req.body.idempotencyKey : crypto.randomUUID(),
      approved: true,
      kind,
      code: typeof req.body.code === 'string' ? req.body.code : undefined,
      command: typeof req.body.command === 'string' ? req.body.command : undefined,
      cwd: typeof req.body.cwd === 'string' ? req.body.cwd : undefined,
      timeout_seconds: Number.isInteger(req.body.timeoutSeconds) ? req.body.timeoutSeconds : 30,
    };
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10_000);
    try {
      const response = await fetch(new URL('/jobs', baseUrl), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Luma-Service-Token': token },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      const data = await response.json().catch(() => ({}));
      res.status(response.status).json(data);
    } catch {
      res.status(503).json({ ok: false, error: 'Python worker service is unavailable.' });
    } finally {
      clearTimeout(timeout);
    }
  });

  router.get('/api/platform/python-service/jobs/:id', async (req: Request, res: Response) => {
    const token = process.env.LUMA_AGENT_SERVICE_TOKEN?.trim();
    const baseUrl = getLocalPythonServiceUrl();
    if (!token || !baseUrl) {
      res.status(503).json({ ok: false, error: 'Python worker token or loopback service URL is not configured.' });
      return;
    }
    const url = new URL(`/jobs/${encodeURIComponent(String(req.params.id))}`, baseUrl);
    url.searchParams.set('user_id', getUserId(req));
    try {
      const response = await fetch(url, { headers: { 'X-Luma-Service-Token': token }, signal: AbortSignal.timeout(5000) });
      const data = await response.json().catch(() => ({}));
      res.status(response.status).json(data);
    } catch {
      res.status(503).json({ ok: false, error: 'Python worker service is unavailable.' });
    }
  });

  router.post('/api/platform/python-service/jobs/:id/cancel', async (req: Request, res: Response) => {
    const token = process.env.LUMA_AGENT_SERVICE_TOKEN?.trim();
    const baseUrl = getLocalPythonServiceUrl();
    if (!token || !baseUrl) {
      res.status(503).json({ ok: false, error: 'Python worker token or loopback service URL is not configured.' });
      return;
    }
    const url = new URL(`/jobs/${encodeURIComponent(String(req.params.id))}/cancel`, baseUrl);
    url.searchParams.set('user_id', getUserId(req));
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'X-Luma-Service-Token': token },
        signal: AbortSignal.timeout(5000),
      });
      const data = await response.json().catch(() => ({}));
      res.status(response.status).json(data);
    } catch {
      res.status(503).json({ ok: false, error: 'Python worker service is unavailable.' });
    }
  });

  // =========================================================================
  // 5. Persistent Agent Memory
  // =========================================================================

  router.get('/api/platform/memory', (req: Request, res: Response) => {
    const userId = getUserId(req);
    const agentId = typeof req.query.agentId === 'string' ? req.query.agentId : undefined;
    res.json({ memories: db.platform.listMemory(userId, agentId) });
  });

  router.post('/api/platform/memory', (req: Request, res: Response) => {
    const userId = getUserId(req);
    const body = req.body || {};
    const memory = db.platform.upsertMemory({
      id: typeof body.id === 'string' ? body.id : undefined,
      userId,
      agentId: String(body.agentId || 'all'),
      category: String(body.category || 'Preference'),
      title: String(body.title || 'Untitled Rule'),
      content: String(body.content || ''),
      confidence: Number(body.confidence ?? 95),
      status: body.status === 'archived' ? 'archived' : 'active',
      source: String(body.source || 'User'),
    });
    res.json({ ok: true, memory });
  });

  router.delete('/api/platform/memory/:id', (req: Request, res: Response) => {
    const userId = getUserId(req);
    res.json({ ok: db.platform.deleteMemory(userId, String(req.params.id)) });
  });

  // =========================================================================
  // 6. Autonomous Trading Bots
  // =========================================================================

  router.get('/api/platform/bots', (req: Request, res: Response) => {
    const userId = getUserId(req);
    res.json({ bots: db.platform.listBots(userId) });
  });

  router.post('/api/platform/bots', (req: Request, res: Response) => {
    const userId = getUserId(req);
    const b = req.body || {};
    const bot = db.platform.upsertBot({
      id: typeof b.id === 'string' ? b.id : undefined,
      userId,
      name: String(b.name || 'LUMA Bot'),
      description: String(b.description || ''),
      avatarColor: String(b.avatarColor || '#FF5A1F'),
      chassisStyle: String(b.chassisStyle || 'orchestrator'),
      status: b.status || 'paused',
      marketCategory: String(b.marketCategory || 'Forex'),
      instruments: Array.isArray(b.instruments) ? b.instruments : ['EUR/USD'],
      strategyId: String(b.strategyId || 'custom'),
      strategyName: String(b.strategyName || 'Trend Following'),
      timeframe: String(b.timeframe || '15m'),
      indicators: Array.isArray(b.indicators) ? b.indicators : ['EMA 20/50', 'RSI 14'],
      providerId: String(b.providerId || 'google'),
      modelId: String(b.modelId || ''),
      assignedAgentIds: Array.isArray(b.assignedAgentIds) ? b.assignedAgentIds : ['luma', 'scout', 'forge', 'guardian'],
      brokerId: String(b.brokerId || 'paper'),
      tradingMode: b.tradingMode === 'live' ? 'live' : 'paper',
      riskPerTradePct: Number(b.riskPerTradePct ?? 0.5),
      maxDailyLossPct: Number(b.maxDailyLossPct ?? 2.0),
      stopLossRequired: b.stopLossRequired !== false,
      notificationsEnabled: b.notificationsEnabled !== false,
      schedule: String(b.schedule || '24/7'),
      demoPnl: Number(b.demoPnl ?? 0),
      winRate: Number(b.winRate ?? 0),
      totalTrades: Number(b.totalTrades ?? 0),
      lastSignalAt: b.lastSignalAt ?? null,
      lastRunAt: b.lastRunAt ?? null,
      lastError: b.lastError ?? null,
    });
    res.json({ ok: true, bot });
  });

  router.patch('/api/platform/bots/:id', (req: Request, res: Response) => {
    const userId = getUserId(req);
    const existing = db.platform.getBot(userId, String(req.params.id));
    if (!existing) {
      res.status(404).json({ error: 'Bot not found.' });
      return;
    }
    const b = req.body || {};
    const updated = db.platform.upsertBot({
      ...existing,
      ...b,
      id: existing.id,
      userId,
    });
    res.json({ ok: true, bot: updated });
  });

  router.delete('/api/platform/bots/:id', (req: Request, res: Response) => {
    const userId = getUserId(req);
    res.json({ ok: db.platform.deleteBot(userId, String(req.params.id)) });
  });

  router.post('/api/platform/bots/:id/run-now', async (req: Request, res: Response) => {
    const userId = getUserId(req);
    const existing = db.platform.getBot(userId, String(req.params.id));
    if (!existing) {
      res.status(404).json({ error: 'Bot not found.' });
      return;
    }
    const result = await runBotCycle(db, existing);
    res.json(result);
  });

  // =========================================================================
  // 7. Real Market Data & Candles (Never Fabricated)
  // =========================================================================

  router.get('/api/platform/market/quote', async (req: Request, res: Response) => {
    const userId = getUserId(req);
    const symbol = String(req.query.symbol || 'BTC/USD');
    const quote = await fetchMarketQuote(db, userId, symbol);
    res.json(quote);
  });

  router.get('/api/platform/market/candles', async (req: Request, res: Response) => {
    const userId = getUserId(req);
    const symbol = String(req.query.symbol || 'BTC/USD');
    const timeframe = String(req.query.timeframe || '1H');
    const limit = Math.min(300, Math.max(20, Number(req.query.limit || 120)));
    const data = await fetchMarketCandles(db, userId, symbol, timeframe, limit);
    res.json(data);
  });

  router.post('/api/platform/market/watchlist', async (req: Request, res: Response) => {
    const userId = getUserId(req);
    const symbols: string[] = Array.isArray(req.body?.symbols) ? req.body.symbols.slice(0, 20).map(String) : [];
    const quotes = await Promise.all(symbols.map((s) => fetchMarketQuote(db, userId, s)));
    res.json({ quotes });
  });

  // =========================================================================
  // 8. Persistent Paper Trading Ledger (Risk-Validated)
  // =========================================================================

  router.get('/api/platform/paper', (req: Request, res: Response) => {
    const userId = getUserId(req);
    res.json({
      account: db.platform.getPaperAccount(userId),
      positions: db.platform.listPaperPositions(userId),
      orders: db.platform.listPaperOrders(userId),
    });
  });

  router.post('/api/platform/paper/order', (req: Request, res: Response) => {
    const userId = getUserId(req);
    const b = req.body || {};
    const symbol = String(b.symbol || '');
    const side = b.side === 'SELL' ? 'SELL' : 'BUY';
    const orderType = b.orderType === 'LIMIT' || b.orderType === 'STOP' ? b.orderType : 'MARKET';
    const quantity = Number(b.quantity || 0);
    const price = Number(b.price || 0);
    const stopLoss = Number(b.stopLoss || 0);
    const takeProfit = Number(b.takeProfit || 0);

    const risk = evaluateTradeRisk(db, userId, {
      appId: 'paper',
      symbol,
      direction: side,
      orderType,
      quantity,
      entryPrice: price,
      stopLoss,
      takeProfit,
      requestedMode: 'paper',
      rationale: 'Manual Paper Terminal order',
    });

    if (!risk.passed) {
      res.status(400).json({ ok: false, message: risk.reasons.join(' ') });
      return;
    }

    const now = new Date().toISOString();
    const orderId = `ord-${crypto.randomUUID().slice(0, 8)}`;
    const status = orderType === 'MARKET' ? 'filled' : 'open';
    db.platform.upsertPaperOrder({
      id: orderId,
      userId,
      symbol,
      side,
      orderType,
      quantity,
      price,
      stopLoss,
      takeProfit,
      status,
      mode: 'paper',
      pnl: null,
      createdAt: now,
      filledAt: orderType === 'MARKET' ? now : null,
    });

    if (orderType === 'MARKET') {
      db.platform.upsertPaperPosition({
        id: `pos-${crypto.randomUUID().slice(0, 8)}`,
        userId,
        symbol,
        side,
        size: quantity,
        entryPrice: price,
        currentPrice: price,
        stopLoss,
        takeProfit,
        marginUsed: Number(((quantity * price) / 10).toFixed(2)),
        unrealizedPnl: 0,
        openedAt: now,
      });
    }

    res.json({
      ok: true,
      orderId,
      status,
      account: db.platform.getPaperAccount(userId),
      positions: db.platform.listPaperPositions(userId),
      orders: db.platform.listPaperOrders(userId),
    });
  });

  router.post('/api/platform/paper/positions/:id/close', (req: Request, res: Response) => {
    const userId = getUserId(req);
    const posId = String(req.params.id);
    const pos = db.platform.listPaperPositions(userId).find((p) => p.id === posId);
    if (!pos) {
      res.status(404).json({ ok: false, message: 'Position not found.' });
      return;
    }
    const closePrice = Number(req.body?.closePrice || pos.currentPrice || pos.entryPrice);
    const diff = pos.side === 'BUY' ? closePrice - pos.entryPrice : pos.entryPrice - closePrice;
    const pnl = Number((diff * pos.size).toFixed(2));
    const acct = db.platform.getPaperAccount(userId);
    db.platform.updatePaperAccount(userId, acct.balance + pnl, acct.realizedPnl + pnl);
    db.platform.deletePaperPosition(userId, posId);

    const now = new Date().toISOString();
    db.platform.upsertPaperOrder({
      id: `ord-${crypto.randomUUID().slice(0, 8)}`,
      userId,
      symbol: pos.symbol,
      side: pos.side === 'BUY' ? 'SELL' : 'BUY',
      orderType: 'MARKET',
      quantity: pos.size,
      price: closePrice,
      stopLoss: 0,
      takeProfit: 0,
      status: 'filled',
      mode: 'paper',
      pnl,
      createdAt: now,
      filledAt: now,
    });

    res.json({
      ok: true,
      realizedPnl: pnl,
      account: db.platform.getPaperAccount(userId),
      positions: db.platform.listPaperPositions(userId),
      orders: db.platform.listPaperOrders(userId),
    });
  });

  // =========================================================================
  // 9. Notification Channels
  // =========================================================================

  router.get('/api/platform/notifications/channels', (req: Request, res: Response) => {
    const userId = getUserId(req);
    res.json({ channels: db.platform.listNotificationChannels(userId) });
  });

  router.post('/api/platform/notifications/channels/:id', (req: Request, res: Response) => {
    const userId = getUserId(req);
    const id = String(req.params.id);
    const ch = db.platform.upsertNotificationChannel({
      id,
      userId,
      channelType: (req.body?.channelType || id) as 'telegram' | 'discord' | 'email' | 'in_app',
      enabled: Boolean(req.body?.enabled),
      config: req.body?.config || {},
      status: 'disconnected',
      lastTestedAt: null,
      lastError: null,
    });
    res.json({ ok: true, channel: ch });
  });

  router.post('/api/platform/notifications/channels/:id/test', async (req: Request, res: Response) => {
    const userId = getUserId(req);
    const result = await testNotificationChannel(db, userId, String(req.params.id));
    res.json(result);
  });

  // =========================================================================
  // 10. Computer Use Engine Endpoints
  // =========================================================================

  router.get('/api/platform/computer/state', async (_req: Request, res: Response) => {
    try {
      const state = computerEngine.getState();
      const activeWin = await computerEngine.getActiveWindow();
      res.json({
        ...state,
        currentApp: activeWin.app,
        currentTitle: activeWin.title,
        inspectionError: activeWin.error,
      });
    } catch (err) {
      res.status(503).json({ error: err instanceof Error ? err.message : 'Computer inspection unavailable.' });
    }
  });

  router.post('/api/platform/computer/permissions', (req: Request, res: Response) => {
    computerEngine.updatePermissions(req.body || {});
    res.json({ ok: true, state: computerEngine.getState() });
  });

  router.post('/api/platform/computer/emergency-stop', (_req: Request, res: Response) => {
    computerEngine.triggerEmergencyStop();
    res.json({ ok: true, state: computerEngine.getState() });
  });

  router.post('/api/platform/computer/resume', (_req: Request, res: Response) => {
    computerEngine.resumeOperations();
    res.json({ ok: true, state: computerEngine.getState() });
  });

  router.post('/api/platform/computer/screenshot', async (_req: Request, res: Response) => {
    try {
      const screenshotUrl = await computerEngine.takeScreenshot();
      res.json({ ok: true, screenshotUrl });
    } catch (err) {
      res.status(503).json({ ok: false, error: err instanceof Error ? err.message : 'Screenshot failed.' });
    }
  });

  router.get('/api/platform/computer/screenshot/:filename', (req: Request, res: Response) => {
    const screenshotPath = computerEngine.getScreenshotFile(String(req.params.filename));
    if (!screenshotPath) {
      res.status(404).json({ error: 'Screenshot not found.' });
      return;
    }
    res.sendFile(screenshotPath, (err) => {
      if (err && !res.headersSent) res.status(500).end();
    });
  });

  router.post('/api/platform/computer/powershell', async (req: Request, res: Response) => {
    const { command } = req.body || {};
    if (!command) return res.status(400).json({ error: 'Command is required' });
    try {
      const result = await computerEngine.executePowerShell(command);
      res.json(result);
    } catch (err: any) {
      res.status(403).json({ error: err.message });
    }
  });

  // =========================================================================
  // 11. Self-Repair Engine Endpoints
  // =========================================================================

  router.get('/api/platform/repair/status', (_req: Request, res: Response) => {
    res.json({
      activeRepair: selfRepairEngine.getActiveRepair(),
      history: selfRepairEngine.getHistory(),
    });
  });

  router.post('/api/platform/repair/diagnose', async (req: Request, res: Response) => {
    const userId = getUserId(req);
    const diag = await selfRepairEngine.runProjectDiagnosis();
    const providers = db.platform.listAiProviders(userId).map((provider) => ({
      id: provider.id,
      name: provider.name,
      status: provider.status,
      modelCount: provider.discoveredModels.length,
      lastCheckedAt: provider.lastCheckedAt,
    }));
    const mcpServers = db.listMcpServers(userId).map((server) => ({
      id: server.id,
      name: server.name,
      status: server.status,
      healthStatus: server.healthStatus,
      lastHealthCheckAt: server.lastHealthCheckAt,
      toolCount: db.listMcpTools(userId, server.id).length,
    }));
    let pythonWorker: Record<string, unknown> = {
      status: 'offline',
      error: 'Python worker service is not reachable on loopback.',
    };
    const serviceUrl = getLocalPythonServiceUrl();
    if (serviceUrl) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 2500);
      try {
        const response = await fetch(new URL('/health', serviceUrl), { signal: controller.signal });
        const result = await response.json().catch(() => ({}));
        pythonWorker = response.ok
          ? { status: 'online', ...(typeof result === 'object' && result !== null ? result : {}) }
          : { status: 'degraded' };
      } catch {
        // Keep the explicit offline state.
      } finally {
        clearTimeout(timeout);
      }
    } else {
      pythonWorker = { status: 'unavailable', error: 'Python worker URL is not loopback HTTP.' };
    }

    let computerInspection: { currentApp?: string; error?: string };
    try {
      const activeWindow = await computerEngine.getActiveWindow();
      computerInspection = { currentApp: activeWindow.app, error: activeWindow.error };
    } catch (error) {
      computerInspection = { error: error instanceof Error ? error.message : 'Computer inspection failed.' };
    }

    const suggestedActions = [
      ...(diag.typeErrors.length ? ['Review the TypeScript compiler errors before changing source files.'] : []),
      ...(diag.testErrors.length ? ['Review failing tests and approve any proposed patch before applying it.'] : []),
      ...(providers.some((provider) => provider.status !== 'connected') ? ['Configure and verify at least one AI provider.'] : []),
      ...(mcpServers.some((server) => server.status !== 'connected') ? ['Reconnect MCP servers whose stored connection state is not connected.'] : []),
      ...(pythonWorker.status !== 'online' ? ['Start the Python worker service with its configured loopback token.'] : []),
      'No source files or user configuration were modified by this diagnosis.',
    ];
    res.json({
      ...diag,
      checks: {
        backend: { status: 'online', source: 'This Express route responded.' },
        providers,
        mcpServers,
        computer: {
          status: computerInspection.error ? 'unavailable' : 'inspected',
          emergencyStopped: computerEngine.getState().emergencyStopped,
          permissions: computerEngine.getState().permissions,
          ...computerInspection,
        },
        pythonWorker,
        browserAutomation: {
          status: 'not_configured',
          message: 'No managed browser automation runtime is registered.',
        },
      },
      repair: { mode: 'diagnosis_only', changesApplied: false, suggestedActions },
    });
  });

  router.post('/api/platform/repair/checkpoint', async (req: Request, res: Response) => {
    const tag = await selfRepairEngine.createGitCheckpoint(req.body?.label || 'manual');
    if (!tag) {
      res.status(409).json({ ok: false, error: 'No checkpoint was created. Git is unavailable or the workspace has uncommitted changes.' });
      return;
    }
    res.json({ ok: true, tag });
  });

  router.post('/api/platform/repair/rollback', async (req: Request, res: Response) => {
    const success = await selfRepairEngine.rollback(req.body?.tag || '');
    res.status(409).json({ ok: success, error: 'Safe file-level rollback is not implemented; no files were changed.' });
  });

  // =========================================================================
  // 12. Growing Memory & Vector Search Endpoints
  // =========================================================================

  router.get('/api/platform/memory', (req: Request, res: Response) => {
    const q = req.query.q ? String(req.query.q) : undefined;
    const cat = req.query.category ? (String(req.query.category) as any) : undefined;
    const memories = memoryEngine.search(q, cat);
    res.json({ memories });
  });

  router.post('/api/platform/memory', (req: Request, res: Response) => {
    const saved = memoryEngine.saveMemory(req.body);
    res.json({ ok: true, memory: saved });
  });

  router.post('/api/platform/memory/:id/pin', (req: Request, res: Response) => {
    const ok = memoryEngine.togglePin(req.params.id);
    res.json({ ok });
  });

  router.delete('/api/platform/memory/:id', (req: Request, res: Response) => {
    const ok = memoryEngine.deleteMemory(req.params.id);
    res.json({ ok });
  });

  // =========================================================================
  // 13. Self-Improving Skill Library Endpoints
  // =========================================================================

  router.get('/api/platform/skills', (_req: Request, res: Response) => {
    res.json({ skills: skillEngine.listSkills() });
  });

  router.post('/api/platform/skills', (req: Request, res: Response) => {
    const saved = skillEngine.saveSkill(req.body);
    res.json({ ok: true, skill: saved });
  });

  router.post('/api/platform/skills/:id/toggle', (req: Request, res: Response) => {
    const ok = skillEngine.toggleSkill(req.params.id);
    res.json({ ok });
  });

  router.delete('/api/platform/skills/:id', (req: Request, res: Response) => {
    const ok = skillEngine.deleteSkill(req.params.id);
    res.json({ ok });
  });

  // =========================================================================
  // 14. Telegram Assistant Endpoints
  // =========================================================================

  router.get('/api/platform/telegram/status', (_req: Request, res: Response) => {
    res.json({
      config: telegramService.getConfig(),
      messages: telegramService.getMessages(),
    });
  });

  router.post('/api/platform/telegram/config', (req: Request, res: Response) => {
    const updated = telegramService.updateConfig(req.body || {});
    res.json({ ok: true, config: updated });
  });

  router.post('/api/platform/telegram/send', async (req: Request, res: Response) => {
    const { text, chatId } = req.body || {};
    if (!text) return res.status(400).json({ error: 'Text is required' });
    const success = await telegramService.sendMessage(text, chatId);
    res.json({ ok: success });
  });

  return router;
}

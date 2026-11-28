import assert from 'node:assert/strict';
import test from 'node:test';
import { LumaConnectDB } from '../server/db/database.js';
import { BUILTIN_PROVIDERS, discoverProviderModels, ensureBuiltinProvidersSeeded, resolveProviderApiKey, saveProviderApiKey } from '../server/ai/providerRegistry.js';
import { UniversalMcpClient } from '../server/mcp/client.js';
import { runAutonomousTask } from '../server/engine/autonomousEngine.js';
import { validateToolArguments } from '../server/engine/toolValidation.js';
import { computerEngine } from '../server/engine/computerEngine.js';
import { fetchMarketCandles, fetchMarketQuote } from '../server/connectors/marketData.js';
import { evaluateTradeRisk, stageTradeApproval } from '../server/engine/riskEngine.js';
import { runBotCycle } from '../server/engine/botRunner.js';

test('1. Database Platform Store & Schema Migrations v2', () => {
  const db = new LumaConnectDB(':memory:');
  const userId = 'test-user-1';

  // Seed providers
  const seeded = ensureBuiltinProvidersSeeded(db, userId);
  assert.ok(seeded.length >= 14, 'Should seed at least 14 AI providers');

  // Upsert Agent
  const agent = db.platform.upsertAgent({
    id: 'scout',
    userId,
    name: 'SCOUT',
    role: 'Market Research',
    description: 'Macro analyst',
    color: '#38BDF8',
    accentColor: '#7DD3FC',
    chassisStyle: 'scout',
    status: 'online',
    expression: 'normal',
    providerId: 'google',
    modelId: 'gemini-2.5-pro',
    systemInstructions: 'Act as macro scout',
    allowedTools: ['*'],
    permissions: { read: true, write: false, execute: false },
    executionPermitted: false,
    isPaused: false,
    responsibilities: ['Macro analysis'],
    tasksCompleted: 0,
  });
  assert.equal(agent.name, 'SCOUT');
  const fetchedAgent = db.platform.getAgent(userId, 'scout');
  assert.ok(fetchedAgent);
  assert.equal(fetchedAgent?.role, 'Market Research');

  // Upsert Memory
  const mem = db.platform.upsertMemory({
    userId,
    agentId: 'scout',
    category: 'Risk Rule',
    title: 'Max Risk 1%',
    content: 'Never risk more than 1% on gold trades',
    confidence: 99,
    status: 'active',
    source: 'User',
  });
  assert.ok(mem.id);
  const mems = db.platform.listMemory(userId, 'scout');
  assert.equal(mems.length, 1);
  assert.equal(mems[0].title, 'Max Risk 1%');

  // Upsert Bot
  const bot = db.platform.upsertBot({
    id: 'bot-1',
    userId,
    name: 'EUR/USD Momentum',
    description: 'Trend following bot',
    avatarColor: '#FF5A1F',
    chassisStyle: 'orchestrator',
    status: 'paused',
    marketCategory: 'Forex',
    instruments: ['EUR/USD'],
    strategyId: 'trend-pullback',
    strategyName: 'EMA 20/50 Pullback',
    timeframe: '15m',
    indicators: ['EMA 20/50', 'RSI 14'],
    providerId: 'google',
    modelId: 'gemini-2.5-pro',
    assignedAgentIds: ['luma', 'scout'],
    brokerId: 'paper',
    tradingMode: 'paper',
    riskPerTradePct: 0.5,
    maxDailyLossPct: 2.0,
    stopLossRequired: true,
    notificationsEnabled: false,
    schedule: '24/7',
    demoPnl: 0,
    winRate: 0,
    totalTrades: 0,
    lastSignalAt: null,
    lastRunAt: null,
    lastError: null,
  });
  assert.equal(bot.name, 'EUR/USD Momentum');
  assert.equal(bot.tradingMode, 'paper');
  const bots = db.platform.listBots(userId);
  assert.equal(bots.length, 1);

  // Paper trading balance & positions
  const paper = db.platform.getPaperAccount(userId);
  assert.equal(paper.balance, 50000);
});

test('2. AI Provider Credential Encryption & Dynamic Model Discovery Logic', async () => {
  const db = new LumaConnectDB(':memory:');
  const userId = 'test-user-providers';
  ensureBuiltinProvidersSeeded(db, userId);

  // Save encrypted API key
  saveProviderApiKey(db, userId, 'openai', 'OPENAI_API_KEY', 'sk-test-mock-key-12345');
  const resolved = resolveProviderApiKey(db, userId, 'openai');
  assert.equal(resolved, 'sk-test-mock-key-12345');

  // Verify documented fallback model listing (e.g. MiniMax fallback behavior)
  const miniMaxSpec = BUILTIN_PROVIDERS.find((p) => p.id === 'minimax')!;
  assert.ok(miniMaxSpec.documentedFallbackModels);
  assert.ok(miniMaxSpec.documentedFallbackModels.length >= 2);
  assert.equal(miniMaxSpec.documentedFallbackModels[0].providerId, 'minimax');
});

test('3. Real Market Data Provider Integrity (Never Fabricate Prices)', async () => {
  const db = new LumaConnectDB(':memory:');
  const userId = 'test-user-market';

  // Request quote when no real API key is configured
  const quote = await fetchMarketQuote(db, userId, 'EUR/USD');
  assert.equal(quote.symbol, 'EUR/USD');
  // Disconnected status must be clearly labeled rather than inventing numbers
  assert.ok(quote.status === 'disconnected' || quote.status === 'live');
  if (quote.status === 'disconnected') {
    assert.equal(quote.price, null, 'Must not fabricate prices when disconnected');
    assert.ok(quote.error && quote.error.includes('No connected market-data provider'));
  }

  // Request crypto candles (uses public Binance spot endpoint where accessible)
  const candleRes = await fetchMarketCandles(db, userId, 'BTC/USD', '1H', 10);
  assert.equal(candleRes.symbol, 'BTC/USD');
  assert.ok(Array.isArray(candleRes.candles));
});

test('4. Guardian Risk Engine & Live Trading Safeguards', async () => {
  const db = new LumaConnectDB(':memory:');
  const userId = 'test-user-risk';

  // 1. Mandatory Stop Loss Check
  const tradeWithoutSL = evaluateTradeRisk(db, userId, {
    appId: 'paper',
    symbol: 'EUR/USD',
    direction: 'BUY',
    quantity: 10000,
    entryPrice: 1.0850,
    stopLoss: 0,
    takeProfit: 1.0950,
    requestedMode: 'paper',
    rationale: 'Test risk rule',
  });
  assert.equal(tradeWithoutSL.passed, false, 'Must fail when stop loss is missing');
  assert.ok(tradeWithoutSL.reasons.some((r) => r.includes('Stop-Loss')));

  // 2. Inverted Stop Loss Check (BUY with SL >= Entry)
  const tradeWithInvertedSL = evaluateTradeRisk(db, userId, {
    appId: 'paper',
    symbol: 'EUR/USD',
    direction: 'BUY',
    quantity: 10000,
    entryPrice: 1.0850,
    stopLoss: 1.0900,
    takeProfit: 1.1000,
    requestedMode: 'paper',
    rationale: 'Test risk rule',
  });
  assert.equal(tradeWithInvertedSL.passed, false, 'BUY with SL above entry must fail');

  // 3. Valid Risk Trade
  const validTrade = evaluateTradeRisk(db, userId, {
    appId: 'paper',
    symbol: 'EUR/USD',
    direction: 'BUY',
    quantity: 10000,
    entryPrice: 1.0850,
    stopLoss: 1.0800,
    takeProfit: 1.0970,
    requestedMode: 'paper',
    rationale: 'Valid setup with 1:2.4 RR',
  });
  assert.equal(validTrade.passed, true);
  assert.ok(validTrade.computedRiskReward >= 1.2);

  // 4. Live trading authorization lock
  const liveTradeLocked = evaluateTradeRisk(db, userId, {
    appId: 'mt5',
    symbol: 'EUR/USD',
    direction: 'BUY',
    quantity: 10000,
    entryPrice: 1.0850,
    stopLoss: 1.0800,
    takeProfit: 1.0970,
    requestedMode: 'live',
    rationale: 'Attempt live trade while paper mode enforced',
  });
  assert.equal(liveTradeLocked.passed, false);
  assert.ok(liveTradeLocked.reasons.some((r) => r.includes('Paper Mode Only')));

  // 5. Stage Trade Approval
  const staged = await stageTradeApproval(db, userId, {
    appId: 'paper',
    symbol: 'EUR/USD',
    direction: 'BUY',
    quantity: 10000,
    entryPrice: 1.0850,
    stopLoss: 1.0800,
    takeProfit: 1.0970,
    requestedMode: 'paper',
    rationale: 'Test staged approval',
  });
  assert.ok(staged.approval.id);
  assert.equal(staged.approval.status, 'pending');
});

test('5. Autonomous Bot Runner Cycle', async () => {
  const db = new LumaConnectDB(':memory:');
  const userId = 'test-user-bot-runner';

  const bot = db.platform.upsertBot({
    id: 'bot-scan-test',
    userId,
    name: 'Scanner Bot',
    description: 'Autonomous cycle test',
    avatarColor: '#10B981',
    chassisStyle: 'forge',
    status: 'running',
    marketCategory: 'Forex',
    instruments: ['EUR/USD'],
    strategyId: 'ema-cross',
    strategyName: 'EMA Trend',
    timeframe: '15m',
    indicators: ['EMA 20/50'],
    providerId: 'google',
    modelId: 'gemini-2.5-pro',
    assignedAgentIds: ['forge'],
    brokerId: 'paper',
    tradingMode: 'paper',
    riskPerTradePct: 0.5,
    maxDailyLossPct: 2.0,
    stopLossRequired: true,
    notificationsEnabled: false,
    schedule: '24/7',
    demoPnl: 0,
    winRate: 0,
    totalTrades: 0,
    lastSignalAt: null,
    lastRunAt: null,
    lastError: null,
  });

  const res = await runBotCycle(db, bot);
  assert.ok(res.bot);
  assert.ok(res.bot.lastRunAt);
});

test('6. Tool arguments are checked against required types and schema constraints', () => {
  const schema = {
    type: 'object',
    properties: {
      symbol: { type: 'string', minLength: 1 },
      direction: { type: 'string', enum: ['BUY', 'SELL'] },
    },
    required: ['symbol', 'direction'],
    additionalProperties: false,
  };

  assert.equal(validateToolArguments({ symbol: 'EUR/USD', direction: 'BUY' }, schema), null);
  assert.equal(validateToolArguments({ symbol: 12, direction: 'BUY' }, schema), 'arguments.symbol must be string.');
  assert.equal(validateToolArguments({ symbol: 'EUR/USD' }, schema), 'arguments.direction is required.');
  assert.equal(
    validateToolArguments({ symbol: 'EUR/USD', direction: 'BUY', ignored: true }, schema),
    'arguments.ignored is not allowed.'
  );
});

test('7. Autonomous tool loop rejects unadvertised tools, validates arguments, and requires a final response', async () => {
  const db = new LumaConnectDB(':memory:');
  const userId = 'test-user-agent-loop';
  ensureBuiltinProvidersSeeded(db, userId);
  const provider = db.platform.getAiProvider(userId, 'openai');
  assert.ok(provider);
  db.platform.upsertAiProvider({
    ...provider!,
    baseUrl: 'http://mock-provider.invalid/v1',
    defaultModel: 'test-model',
    status: 'connected',
    discoveredModels: [{ id: 'test-model', providerId: 'openai' }],
  });
  saveProviderApiKey(db, userId, 'openai', 'OPENAI_API_KEY', 'test-key');
  db.platform.upsertAgent({
    id: 'luma',
    userId,
    name: 'LUMA',
    role: 'Orchestrator',
    description: 'Test agent',
    color: '#ffffff',
    accentColor: '#ffffff',
    chassisStyle: 'orchestrator',
    status: 'online',
    expression: 'normal',
    providerId: 'openai',
    modelId: 'test-model',
    systemInstructions: '',
    allowedTools: ['luma_get_market_quote'],
    permissions: { read: true, write: false, execute: false },
    executionPermitted: false,
    isPaused: false,
    responsibilities: [],
    tasksCompleted: 0,
  });

  const originalFetch = globalThis.fetch;
  let requestCount = 0;
  globalThis.fetch = async (_input, init) => {
    requestCount += 1;
    const requestBody = JSON.parse(String(init?.body)) as {
      messages: Array<{ role: string; content?: string }>;
      tools?: Array<{ function: { name: string } }>;
    };
    if (requestCount === 1) {
      assert.deepEqual(requestBody.tools?.map((tool) => tool.function.name), ['luma_get_market_quote']);
      return new Response(JSON.stringify({
        choices: [{
          message: {
            tool_calls: [
              {
                id: 'call-unadvertised',
                function: {
                  name: 'mt5_propose_order',
                  arguments: '{"symbol":"EUR/USD","direction":"BUY","quantity":1}',
                },
              },
              {
                id: 'call-invalid-arguments',
                function: { name: 'luma_get_market_quote', arguments: '{}' },
              },
            ],
          },
        }],
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }

    const toolResults = requestBody.messages.filter((message) => message.role === 'tool');
    assert.equal(toolResults.length, 2);
    assert.ok(toolResults.some((message) => message.content?.includes('not included')));
    assert.ok(toolResults.some((message) => message.content?.includes('arguments.symbol is required')));
    return new Response(JSON.stringify({
      choices: [{ message: { content: 'No trade proposal was executed; the requested tool was unavailable.' } }],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };

  try {
    const result = await runAutonomousTask({
      db,
      userId,
      mcpClient: new UniversalMcpClient(),
      prompt: 'Prepare a trade proposal.',
      channelId: 'agent-loop-test',
      agentId: 'luma',
      emit: () => undefined,
    });
    assert.equal(requestCount, 2);
    assert.equal(result.task.status, 'completed');
    assert.match(result.reply, /No trade proposal was executed/);
    assert.equal(result.toolTraces.length, 2);
    assert.equal(result.toolTraces[0].status, 'error');
    assert.match(result.toolTraces[0].summary, /not included/);
    assert.equal(result.toolTraces[1].status, 'error');
    assert.match(result.toolTraces[1].summary, /arguments.symbol is required/);
    assert.ok(result.task.plan.every((step) => step.status === 'completed' || step.status === 'failed'));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('8. MCP execution validates schemas, blocks non-read permissions, and preserves grants on disconnect', async () => {
  const db = new LumaConnectDB(':memory:');
  const userId = 'test-user-mcp-safety';
  const server = db.createOrUpdateMcpServer({
    userId,
    name: 'Local test MCP',
    serverUrl: 'https://mcp.invalid/mcp',
    transport: 'streamable-http',
    authType: 'none',
    status: 'connected',
    healthStatus: 'healthy',
  });
  db.replaceMcpTools(userId, server.id, [{
    toolName: 'lookup',
    description: 'Read-only test',
    inputSchema: {
      type: 'object',
      properties: { query: { type: 'string' } },
      required: ['query'],
    },
  }]);

  const client = new UniversalMcpClient();
  const invalidArgs = await client.executeTool(db, userId, server.id, 'lookup', {});
  assert.equal(invalidArgs.ok, false);
  assert.match(invalidArgs.error || '', /arguments.query is required/);

  assert.equal(db.setMcpToolPermission(userId, server.id, 'lookup', 'write'), true);
  const writeAttempt = await client.executeTool(db, userId, server.id, 'lookup', { query: 'safe' });
  assert.equal(writeAttempt.ok, false);
  assert.match(writeAttempt.error || '', /blocked until an explicit approval workflow/);

  db.updateMcpServerStatus(userId, server.id, { status: 'disconnected' });
  const savedTool = db.listMcpTools(userId, server.id)[0];
  assert.equal(savedTool.enabled, true);
  assert.equal(savedTool.permission, 'write');

  const logs = db.listToolExecutionLogs(userId);
  assert.equal(logs.length, 2);
  assert.ok(logs.every((log) => log.status === 'blocked'));
  client.close();
});

test('9. Restart recovery terminalizes interrupted tasks without replaying in-flight work', () => {
  const db = new LumaConnectDB(':memory:');
  const userId = 'test-user-task-recovery';
  const conversation = db.platform.ensureConversation({ userId, channelId: 'recovery-test', agentId: 'luma' });
  const task = db.platform.createTask({
    userId,
    conversationId: conversation.id,
    agentId: 'luma',
    title: 'Interrupted operation',
    prompt: 'Run one action',
  });
  db.platform.updateTask(userId, task.id, {
    status: 'running',
    plan: [{ id: 'tool-1', title: 'Run non-idempotent tool', agentId: 'luma', status: 'running' }],
  });

  const recovered = db.platform.recoverInterruptedTasks();
  assert.equal(recovered.length, 1);
  assert.equal(recovered[0].status, 'failed');
  assert.match(recovered[0].errorMessage || '', /did not replay/);
  assert.equal(recovered[0].plan[0].status, 'failed');
  assert.match(recovered[0].plan[0].detail || '', /completion is unknown/);
  assert.equal(db.platform.recoverInterruptedTasks().length, 0);
});

test('10. Computer-control API refuses unrestricted host PowerShell', async () => {
  await assert.rejects(
    computerEngine.executePowerShell('Get-Process'),
    /Host PowerShell is disabled/
  );
});

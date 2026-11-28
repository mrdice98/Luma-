import type { LumaConnectDB } from '../db/database.js';
import { getBrokerConnector } from '../connectors/brokerFramework.js';
import { fetchMarketQuote } from '../connectors/marketData.js';
import { sendTelegramNotification } from '../connectors/telegram.js';
import { UniversalMcpClient } from '../mcp/client.js';
import { proposeTradeWithRiskGate } from './riskEngine.js';

export interface RegisteredTool {
  fullName: string;
  toolName: string;
  appId: string;
  appName: string;
  connectionId: string;
  category: string;
  permission: 'read' | 'write' | 'execute';
  enabled: boolean;
  description: string;
  parametersSchema: Record<string, unknown>;
  source: 'builtin_app' | 'mcp_server';
}

const TOOL_SCHEMAS: Record<string, Record<string, unknown>> = {
  // Brokers & Exchanges
  mt5_get_account_info: { type: 'object', properties: {} },
  mt5_get_positions: { type: 'object', properties: {} },
  mt5_get_orders: { type: 'object', properties: {} },
  mt5_get_symbol_info: {
    type: 'object',
    properties: { symbol: { type: 'string', description: 'Trading symbol e.g. EUR/USD, XAU/USD' } },
    required: ['symbol'],
  },
  mt5_propose_order: {
    type: 'object',
    properties: {
      symbol: { type: 'string' },
      direction: { type: 'string', enum: ['BUY', 'SELL'] },
      quantity: { type: 'number' },
      stopLoss: { type: 'number' },
      takeProfit: { type: 'number' },
      rationale: { type: 'string' },
    },
    required: ['symbol', 'direction', 'quantity', 'stopLoss', 'takeProfit'],
  },
  // Market Data
  finnhub_get_quote: {
    type: 'object',
    properties: { symbol: { type: 'string' } },
    required: ['symbol'],
  },
  polygon_get_aggregates: {
    type: 'object',
    properties: { symbol: { type: 'string' } },
    required: ['symbol'],
  },
  alphavantage_get_quote: {
    type: 'object',
    properties: { symbol: { type: 'string' } },
    required: ['symbol'],
  },
  twelvedata_get_price: {
    type: 'object',
    properties: { symbol: { type: 'string' } },
    required: ['symbol'],
  },
  // TradingView
  tv_list_alerts: {
    type: 'object',
    properties: { limit: { type: 'number' } },
  },
  tv_parse_signal: {
    type: 'object',
    properties: { symbol: { type: 'string' } },
  },
  // Telegram
  telegram_send_alert: {
    type: 'object',
    properties: {
      title: { type: 'string' },
      message: { type: 'string' },
      eventType: { type: 'string' },
    },
    required: ['title', 'message'],
  },
  telegram_send_trade_proposal: {
    type: 'object',
    properties: {
      approvalId: { type: 'string' },
    },
    required: ['approvalId'],
  },
  telegram_get_delivery_logs: {
    type: 'object',
    properties: { limit: { type: 'number' } },
  },
  // Portfolio & Risk
  portfolio_get_consolidated: { type: 'object', properties: {} },
  journal_get_performance: { type: 'object', properties: {} },
  risk_evaluate_trade: {
    type: 'object',
    properties: {
      symbol: { type: 'string' },
      direction: { type: 'string', enum: ['BUY', 'SELL'] },
      quantity: { type: 'number' },
      entryPrice: { type: 'number' },
      stopLoss: { type: 'number' },
      takeProfit: { type: 'number' },
    },
    required: ['symbol', 'direction', 'quantity', 'entryPrice', 'stopLoss', 'takeProfit'],
  },
};

export function listRegisteredTools(
  db: LumaConnectDB,
  userId: string,
  options?: { includeDisabled?: boolean }
): RegisteredTool[] {
  const catalogMap = new Map(db.listCatalog().map((a) => [a.id, a]));
  const connections = db.listConnections(userId);
  const activeConnMap = new Map(
    connections.filter((c) => c.status === 'connected').map((c) => [c.appId, c])
  );

  const tools: RegisteredTool[] = [];

  // 1. Connected App Tools
  const perms = db.listToolPermissions(userId);
  for (const tp of perms) {
    const conn = activeConnMap.get(tp.appId);
    if (!conn) continue; // Disconnected/expired apps automatically excluded
    if (!options?.includeDisabled && !tp.enabled) continue;
    const app = catalogMap.get(tp.appId);
    tools.push({
      fullName: tp.toolName,
      toolName: tp.toolName,
      appId: tp.appId,
      appName: app?.name ?? tp.appId,
      connectionId: conn.id,
      category: app?.category ?? 'Automation',
      permission: tp.permission,
      enabled: tp.enabled,
      description: tp.description,
      parametersSchema: TOOL_SCHEMAS[tp.toolName] ?? { type: 'object', properties: {} },
      source: 'builtin_app',
    });
  }

  // 2. Always-available baseline Luma Risk + Portfolio tools if not explicitly disabled
  const hasMarketDataTool = tools.some((t) => t.category === 'Market Data');
  if (!hasMarketDataTool) {
    tools.push({
      fullName: 'luma_analyze_market',
      toolName: 'luma_analyze_market',
      appId: 'market-feed',
      appName: 'LUMA Market Feed',
      connectionId: 'builtin-market',
      category: 'Market Data',
      permission: 'read',
      enabled: true,
      description: 'Analyze live symbol quote, RSI(14), EMA20/50, support/resistance, and technical bias.',
      parametersSchema: {
        type: 'object',
        properties: { symbol: { type: 'string', description: 'Market symbol e.g. EUR/USD, BTC/USD' } },
        required: ['symbol'],
      },
      source: 'builtin_app',
    });
  }

  // 3. Connected Remote MCP Server Tools
  const mcpServers = db.listMcpServers(userId);
  const connectedServers = new Map(
    mcpServers.filter((s) => s.status === 'connected').map((s) => [s.id, s])
  );
  for (const mt of db.listMcpTools(userId)) {
    const srv = connectedServers.get(mt.serverId);
    if (!srv) continue;
    if (!options?.includeDisabled && !mt.enabled) continue;
    const slug = srv.id.replace(/[^a-zA-Z0-9_]/g, '_').slice(0, 14);
    tools.push({
      fullName: `mcp__${slug}__${mt.toolName}`,
      toolName: mt.toolName,
      appId: srv.id,
      appName: srv.name,
      connectionId: srv.id,
      category: 'MCP Server',
      permission: mt.permission,
      enabled: mt.enabled,
      description: `[MCP: ${srv.name}] ${mt.description}`,
      parametersSchema: mt.inputSchema,
      source: 'mcp_server',
    });
  }

  return tools;
}

export async function invokeRegisteredTool(
  db: LumaConnectDB,
  userId: string,
  toolNameOrFull: string,
  args: Record<string, unknown>,
  mcpClient: UniversalMcpClient
): Promise<{ ok: boolean; data?: unknown; summary: string; error?: string }> {
  const start = Date.now();
  const allTools = listRegisteredTools(db, userId, { includeDisabled: true });
  const tool = allTools.find(
    (t) => t.fullName === toolNameOrFull || t.toolName === toolNameOrFull
  );

  if (!tool) {
    return {
      ok: false,
      summary: `Tool "${toolNameOrFull}" is not available or its app is disconnected.`,
      error: `Tool "${toolNameOrFull}" not registered for connected apps.`,
    };
  }

  if (!tool.enabled) {
    db.recordToolExecution({
      userId,
      appId: tool.appId,
      connectionId: tool.connectionId,
      toolName: tool.toolName,
      argsRedacted: args,
      status: 'blocked',
      durationMs: Date.now() - start,
      resultSummary: `Blocked disabled tool "${tool.toolName}"`,
      errorMessage: 'Tool is disabled in user permissions.',
    });
    return {
      ok: false,
      summary: `Tool "${tool.toolName}" is disabled by user permission.`,
      error: `Tool "${tool.toolName}" is disabled.`,
    };
  }

  try {
    let resultData: unknown = null;
    let summary = '';
    let executionOk = true;
    let executionError: string | undefined;

    if (tool.source === 'mcp_server') {
      const mcpRes = await mcpClient.executeTool(db, userId, tool.connectionId, tool.toolName, args);
      if (!mcpRes.ok) {
        throw new Error(mcpRes.error || 'MCP tool call failed');
      }
      resultData = mcpRes.result;
      summary = `Executed MCP tool ${tool.toolName} on ${tool.appName}`;
    } else if (tool.toolName === 'luma_analyze_market' || tool.toolName.endsWith('_get_quote') || tool.toolName.endsWith('_get_price') || tool.toolName.endsWith('_get_aggregates')) {
      const symbol = String(args.symbol || 'EUR/USD');
      const quote = await fetchMarketQuote(db, userId, symbol, tool.appId === 'market-feed' ? undefined : tool.appId);
      resultData = quote;
      summary = `${quote.symbol} @ ${quote.price} (${quote.bias}, RSI ${quote.rsi14}, src ${quote.source})`;
    } else if (tool.toolName.endsWith('_get_account_info') || tool.toolName.endsWith('_get_account')) {
      const connector = getBrokerConnector(tool.appId);
      if (!connector) throw new Error(`Connector missing for ${tool.appId}`);
      const acct = await connector.getAccountInfo(db, userId);
      if (!acct) throw new Error(`${tool.appName} is not connected.`);
      resultData = {
        brokerName: acct.brokerName,
        accountMode: acct.accountMode,
        currency: acct.currency,
        balance: acct.balance,
        equity: acct.equity,
        usedMargin: acct.usedMargin,
        freeMargin: acct.freeMargin,
        marginLevelPct: acct.marginLevelPct,
        unrealizedPnl: acct.unrealizedPnl,
        bridgeHealth: acct.bridgeHealth,
        openPositionsCount: acct.positions.length,
        lastSyncedAt: acct.lastSyncedAt,
      };
      summary = `${acct.brokerName} (${acct.accountMode}): Balance ${acct.currency} ${acct.balance}, Equity ${acct.equity}, Free Margin ${acct.freeMargin}, ${acct.positions.length} open position(s).`;
    } else if (tool.toolName.endsWith('_get_positions')) {
      const connector = getBrokerConnector(tool.appId);
      if (!connector) throw new Error(`Connector missing for ${tool.appId}`);
      const positions = await connector.getPositions(db, userId);
      resultData = { broker: tool.appName, positions };
      summary = `${tool.appName}: ${positions.length} open position(s).`;
    } else if (tool.toolName.endsWith('_get_orders')) {
      const connector = getBrokerConnector(tool.appId);
      if (!connector) throw new Error(`Connector missing for ${tool.appId}`);
      const orders = await connector.getOrders(db, userId);
      const history = await connector.getTradeHistory(db, userId);
      resultData = { broker: tool.appName, pendingOrders: orders, recentHistory: history };
      summary = `${tool.appName}: ${orders.length} pending order(s), ${history.length} historical deal(s).`;
    } else if (tool.toolName === 'mt5_get_symbol_info') {
      const connector = getBrokerConnector('mt5')!;
      const quote = await connector.getMarketData(String(args.symbol || 'EUR/USD'));
      resultData = quote;
      summary = `MT5 ${quote.symbol}: Bid ${quote.bid} / Ask ${quote.ask} (Spread ${quote.spread})`;
    } else if (tool.toolName.endsWith('_propose_order')) {
      const symbol = String(args.symbol || 'EUR/USD');
      const direction = String(args.direction || 'BUY').toUpperCase() === 'SELL' ? 'SELL' : 'BUY';
      const quote = await fetchMarketQuote(db, userId, symbol);
      const entry = Number(args.entryPrice || quote.price);
      const dec = entry > 100 ? 2 : 5;
      const dist = entry * (entry > 100 ? 0.01 : 0.0025);
      const sl = Number(
        args.stopLoss || (direction === 'BUY' ? entry - dist : entry + dist).toFixed(dec)
      );
      const tp = Number(
        args.takeProfit || (direction === 'BUY' ? entry + dist * 2.2 : entry - dist * 2.2).toFixed(dec)
      );
      const prop = await proposeTradeWithRiskGate(db, userId, {
        appId: tool.appId,
        symbol,
        direction,
        quantity: Number(args.quantity || (entry < 50 ? 0.5 : 1)),
        entryPrice: entry,
        stopLoss: sl,
        takeProfit: tp,
        riskPct: Number(args.riskPct || 0.5),
        rationale: String(args.rationale || `AI staged trade proposal on ${tool.appName}`),
      });
      resultData = prop;
      if (!prop.ok) {
        executionOk = false;
        executionError = prop.riskValidation.reasons.join(' ');
        summary = `Risk engine blocked ${direction} ${symbol} proposal (${prop.approval.id}): ${executionError}`;
      } else {
        summary = `Staged ${direction} ${symbol} proposal (${prop.approval.id}) — status: ${prop.approval.status}`;
      }
    } else if (tool.toolName === 'telegram_send_alert') {
      const res = await sendTelegramNotification(db, userId, {
        eventType: String(args.eventType || 'ai_analysis_completed'),
        title: String(args.title || 'LUMA Signal Briefing'),
        text: String(args.message || 'LUMA market update.'),
      });
      if (!res.ok) throw new Error(res.error || 'Telegram notification failed');
      resultData = res;
      summary = `Telegram alert sent (message ID ${res.messageId || 'ok'}).`;
    } else if (tool.toolName === 'telegram_send_trade_proposal') {
      const appr = db.getTradeApproval(userId, String(args.approvalId || ''));
      if (!appr) throw new Error('Trade approval ID not found.');
      const res = await sendTelegramNotification(db, userId, {
        eventType: 'trade_proposed',
        title: `Approval Required · ${appr.symbol}`,
        text: `${appr.direction} ${appr.quantity} ${appr.symbol} @ ${appr.entryPrice} (SL ${appr.stopLoss}, TP ${appr.takeProfit})`,
        approval: appr,
      });
      resultData = res;
      summary = `Sent interactive trade approval ${appr.id} to Telegram.`;
    } else if (tool.toolName === 'telegram_get_delivery_logs') {
      const logs = db.listTelegramDeliveryLogs(userId, Number(args.limit || 15));
      resultData = { logs };
      summary = `Fetched ${logs.length} Telegram delivery log(s).`;
    } else if (tool.toolName === 'tv_list_alerts' || tool.toolName === 'tv_parse_signal') {
      const events = db.listWebhookEvents(userId, 'tradingview', Number(args.limit || 20));
      resultData = { alerts: events };
      summary = `Retrieved ${events.length} verified TradingView alert(s).`;
    } else if (tool.toolName === 'portfolio_get_consolidated') {
      const brokers = db.listBrokerAccounts(userId);
      const exchanges = db.listExchangeAccounts(userId);
      const totalBalance =
        brokers.reduce((s, b) => s + Number(b.balance || 0), 0) +
        exchanges.reduce((s, e) => s + Number(e.balance || 0), 0);
      const totalEquity =
        brokers.reduce((s, b) => s + Number(b.equity || 0), 0) +
        exchanges.reduce((s, e) => s + Number(e.equity || 0), 0);
      resultData = {
        brokersCount: brokers.length,
        exchangesCount: exchanges.length,
        totalBalance: Number(totalBalance.toFixed(2)),
        totalEquity: Number(totalEquity.toFixed(2)),
        brokers,
        exchanges,
      };
      summary = `Consolidated portfolio: ${brokers.length} broker(s), ${exchanges.length} exchange(s), Equity $${totalEquity.toFixed(2)}.`;
    } else if (tool.toolName === 'journal_get_performance') {
      const approvals = db.listTradeApprovals(userId, 50);
      const executed = approvals.filter((a) => a.status === 'executed');
      resultData = { totalProposals: approvals.length, executedCount: executed.length, recent: approvals.slice(0, 10) };
      summary = `Journal: ${executed.length} executed out of ${approvals.length} proposals.`;
    } else {
      throw new Error(`No execution handler is implemented for tool "${tool.toolName}".`);
    }

    if (tool.appId !== 'market-feed') {
      db.touchConnectionExecuted(userId, tool.appId);
    }

    db.recordToolExecution({
      userId,
      appId: tool.appId,
      connectionId: tool.connectionId,
      toolName: tool.toolName,
      argsRedacted: args,
      status: executionOk ? 'success' : 'blocked',
      durationMs: Date.now() - start,
      resultSummary: summary,
      errorMessage: executionError ?? null,
    });

    return { ok: executionOk, data: resultData, summary, error: executionError };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : 'Tool execution failed';
    db.recordToolExecution({
      userId,
      appId: tool.appId,
      connectionId: tool.connectionId,
      toolName: tool.toolName,
      argsRedacted: args,
      status: 'error',
      durationMs: Date.now() - start,
      resultSummary: `Failed: ${tool.toolName}`,
      errorMessage: errMsg,
    });
    return { ok: false, summary: errMsg, error: errMsg };
  }
}

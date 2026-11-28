import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import express from 'express';
import { getBrokerConnector } from '../server/connectors/brokerFramework.js';
import { LumaConnectDB } from '../server/db/database.js';
import { createLumaConnectRouter } from '../server/routes/connectRoutes.js';
import {
  computeCodeChallengeS256,
  computeWebhookHmac,
  decryptSecret,
  encryptSecret,
  generateCodeVerifier,
  redactSecrets,
  signOAuthState,
  verifyOAuthState,
} from '../server/security/crypto.js';

interface RunningServer {
  baseUrl: string;
  close: () => Promise<void>;
}

function listenServer(handler: http.RequestListener): Promise<RunningServer> {
  return new Promise((resolve) => {
    const server = http.createServer(handler);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (!addr || typeof addr === 'string') {
        throw new Error('Unexpected address');
      }
      resolve({
        baseUrl: `http://127.0.0.1:${addr.port}`,
        close: () => new Promise<void>((resClose) => server.close(() => resClose())),
      });
    });
  });
}

async function readBody(req: http.IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(Buffer.from(c));
  return Buffer.concat(chunks).toString('utf8');
}

test('1. AES-256-GCM encryption, redaction, and signed OAuth state PKCE helpers', () => {
  const secret = 'bybit_live_api_key_998877665544';
  const encrypted = encryptSecret(secret);
  assert.notEqual(encrypted.ciphertext, secret);
  assert.ok(!encrypted.ciphertext.includes(secret));
  assert.equal(decryptSecret(encrypted), secret);

  const redacted = String(redactSecrets(`Authorization: Bearer ${secret} token=abc123456`));
  assert.ok(!redacted.includes(secret));
  assert.ok(redacted.includes('[REDACTED]'));

  const verifier = generateCodeVerifier();
  const challenge = computeCodeChallengeS256(verifier);
  assert.ok(challenge.length > 20);

  const state = signOAuthState({
    nonce: 'n-123',
    userId: 'user-a',
    appId: 'coinbase',
    exp: Date.now() + 60_000,
  });
  const verified = verifyOAuthState(state);
  assert.ok(verified);
  assert.equal(verified?.userId, 'user-a');
  assert.equal(verifyOAuthState(`${state}tampered`), null);
});

test('2. Full LUMA CONNECT backend integration, security, MCP, MT5, TradingView, Telegram & Risk Engine', async (t) => {
  const db = new LumaConnectDB(':memory:');

  // A) Start real local JSON-RPC 2.0 MCP Server
  const mcpCalls: string[] = [];
  const mcpSrv = await listenServer(async (req, res) => {
    const raw = await readBody(req);
    const body = raw ? (JSON.parse(raw) as { id?: number | string; method?: string; params?: Record<string, unknown> }) : {};
    mcpCalls.push(String(body.method || 'unknown'));
    res.setHeader('Content-Type', 'application/json');

    if (body.method === 'initialize') {
      res.end(
        JSON.stringify({
          jsonrpc: '2.0',
          id: body.id,
          result: {
            protocolVersion: '2024-11-05',
            serverInfo: { name: 'QuantResearch-MCP', version: '1.2.0' },
          },
        })
      );
      return;
    }
    if (body.method === 'notifications/initialized') {
      res.end(JSON.stringify({ jsonrpc: '2.0', result: {} }));
      return;
    }
    if (body.method === 'tools/list') {
      res.end(
        JSON.stringify({
          jsonrpc: '2.0',
          id: body.id,
          result: {
            tools: [
              {
                name: 'quant_volatility_scan',
                description: 'Compute realized volatility regime from remote MCP server.',
                inputSchema: {
                  type: 'object',
                  properties: { symbol: { type: 'string' } },
                },
              },
            ],
          },
        })
      );
      return;
    }
    if (body.method === 'tools/call') {
      const p = (body.params || {}) as { name?: string; arguments?: Record<string, unknown> };
      res.end(
        JSON.stringify({
          jsonrpc: '2.0',
          id: body.id,
          result: {
            content: [
              {
                type: 'text',
                text: `Remote MCP tool ${p.name} analyzed ${String(p.arguments?.symbol || 'EUR/USD')}: Low-vol expansion regime.`,
              },
            ],
          },
        })
      );
      return;
    }
    res.end(JSON.stringify({ jsonrpc: '2.0', id: body.id, error: { code: -32601, message: 'Method not found' } }));
  });

  // B) Start local Telegram Bot API mock endpoint
  const sentTelegramMessages: Array<{ chat_id: string; text: string; reply_markup?: unknown }> = [];
  const tgSrv = await listenServer(async (req, res) => {
    const url = req.url || '';
    res.setHeader('Content-Type', 'application/json');
    if (url.endsWith('/getMe')) {
      res.end(JSON.stringify({ ok: true, result: { id: 9001, is_bot: true, username: 'luma_trading_bot' } }));
      return;
    }
    if (url.endsWith('/sendMessage')) {
      const body = JSON.parse(await readBody(req)) as { chat_id: string; text: string; reply_markup?: unknown };
      sentTelegramMessages.push(body);
      res.end(JSON.stringify({ ok: true, result: { message_id: 4200 + sentTelegramMessages.length } }));
      return;
    }
    res.statusCode = 404;
    res.end(JSON.stringify({ ok: false, description: 'Not found' }));
  });

  // C) Start local MT5/Forex Bridge HTTP server
  const bridgeLoginPayloads: Array<Record<string, unknown>> = [];
  const bridgeClosedIds: string[] = [];
  let bridgeClosedAll = false;
  let bridgePositions = [
    {
      id: 'mt5-live-bridge-1',
      symbol: 'EUR/USD',
      side: 'BUY',
      size: 1.0,
      entryPrice: 1.081,
      markPrice: 1.0844,
      stopLoss: 1.078,
      takeProfit: 1.09,
      unrealizedPnl: 340.0,
    },
    {
      id: 'mt5-live-bridge-2',
      symbol: 'XAU/USD',
      side: 'SELL',
      size: 0.5,
      entryPrice: 2650.0,
      markPrice: 2642.0,
      stopLoss: 2665.0,
      takeProfit: 2625.0,
      unrealizedPnl: 400.0,
    },
  ];
  let bridgeBalance = 75250.5;

  const mt5BridgeSrv = await listenServer(async (req, res) => {
    res.setHeader('Content-Type', 'application/json');
    if (req.url === '/login' && req.method === 'POST') {
      const body = JSON.parse(await readBody(req)) as Record<string, unknown>;
      bridgeLoginPayloads.push(body);
      res.end(JSON.stringify({ ok: true }));
      return;
    }
    if (req.url === '/close' && req.method === 'POST') {
      const body = JSON.parse(await readBody(req)) as { positionId?: string };
      const idx = bridgePositions.findIndex((p) => p.id === body.positionId);
      let realized = 0;
      if (idx >= 0) {
        realized = bridgePositions[idx].unrealizedPnl;
        bridgeBalance += realized;
        bridgeClosedIds.push(bridgePositions[idx].id);
        bridgePositions.splice(idx, 1);
      }
      res.end(JSON.stringify({ ok: true, realizedPnl: realized }));
      return;
    }
    if (req.url === '/close-all' && req.method === 'POST') {
      const realized = bridgePositions.reduce((s, p) => s + p.unrealizedPnl, 0);
      const count = bridgePositions.length;
      bridgeBalance += realized;
      bridgePositions = [];
      bridgeClosedAll = true;
      res.end(JSON.stringify({ ok: true, closedCount: count, realizedPnl: realized }));
      return;
    }
    if (req.url === '/account') {
      const openPnl = bridgePositions.reduce((s, p) => s + p.unrealizedPnl, 0);
      res.end(
        JSON.stringify({
          balance: bridgeBalance,
          equity: bridgeBalance + openPnl,
          margin: bridgePositions.length * 710.0,
          positions: bridgePositions,
          orders: [],
          history: [],
        })
      );
      return;
    }
    res.statusCode = 404;
    res.end(JSON.stringify({ error: 'Not found' }));
  });

  // D) Start local Bybit v5 API test server (proves live API verification without hardcoded backend mocks)
  const bybitSrv = await listenServer(async (req, res) => {
    res.setHeader('Content-Type', 'application/json');
    if ((req.url ?? '').startsWith('/v5/account/wallet-balance')) {
      res.end(
        JSON.stringify({
          retCode: 0,
          retMsg: 'OK',
          result: {
            list: [
              {
                totalEquity: '12450.75',
                totalWalletBalance: '12450.75',
                coin: [
                  {
                    coin: 'USDT',
                    walletBalance: '12450.75',
                    availableToWithdraw: '12450.75',
                    usdValue: '12450.75',
                  },
                ],
              },
            ],
          },
        })
      );
      return;
    }
    res.end(JSON.stringify({ retCode: 0, retMsg: 'OK', result: { list: [] } }));
  });

  const prevTgBase = process.env.TELEGRAM_API_BASE;
  const prevBybitBase = process.env.BYBIT_API_BASE;
  process.env.TELEGRAM_API_BASE = tgSrv.baseUrl;
  process.env.BYBIT_API_BASE = bybitSrv.baseUrl;

  // Two Express apps: one strict SSRF (production) and one with allowLocalhostMcpForTests
  const prodApp = express();
  prodApp.use(express.json());
  prodApp.use(createLumaConnectRouter(db, { allowLocalhostMcpForTests: false }));
  const prodSrv = await listenServer(prodApp);

  const testApp = express();
  testApp.use(express.text({ type: 'text/plain' }));
  testApp.use(express.json());
  testApp.use(createLumaConnectRouter(db, { allowLocalhostMcpForTests: true }));
  const apiSrv = await listenServer(testApp);

  t.after(async () => {
    if (prevTgBase === undefined) {
      delete process.env.TELEGRAM_API_BASE;
    } else {
      process.env.TELEGRAM_API_BASE = prevTgBase;
    }
    if (prevBybitBase === undefined) {
      delete process.env.BYBIT_API_BASE;
    } else {
      process.env.BYBIT_API_BASE = prevBybitBase;
    }
    await Promise.all([
      mcpSrv.close(),
      tgSrv.close(),
      mt5BridgeSrv.close(),
      bybitSrv.close(),
      prodSrv.close(),
      apiSrv.close(),
    ]);
    db.close();
  });

  // --- Test SSRF blocking in production mode ---
  const ssrfResp = await fetch(`${prodSrv.baseUrl}/api/connect/mcp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-luma-user-id': 'user-a' },
    body: JSON.stringify({
      name: 'MetadataAttack',
      serverUrl: 'http://169.254.169.254/latest/meta-data',
      transport: 'streamable-http',
    }),
  });
  assert.equal(ssrfResp.status, 400);
  const ssrfBody = (await ssrfResp.json()) as { ok: boolean; error: string };
  assert.equal(ssrfBody.ok, false);
  assert.match(ssrfBody.error, /blocked|private|loopback/i);

  // --- Test raw password rejection ---
  const pwResp = await fetch(`${apiSrv.baseUrl}/api/connect/apps/mt5/connect`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-luma-user-id': 'user-a' },
    body: JSON.stringify({ password: 'MySecretBrokerPassword123' }),
  });
  assert.equal(pwResp.status, 400);

  // --- Test OAuth 2.0 PKCE start -> callback -> encrypted storage -> refresh -> revoke ---
  const oauthStartResp = await fetch(`${apiSrv.baseUrl}/api/connect/oauth/start`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-luma-user-id': 'user-a' },
    body: JSON.stringify({ appId: 'coinbase' }),
  });
  assert.equal(oauthStartResp.status, 200);
  const oauthStart = (await oauthStartResp.json()) as {
    ok: boolean;
    state: string;
    codeChallengeMethod: string;
  };
  assert.equal(oauthStart.ok, true);
  assert.equal(oauthStart.codeChallengeMethod, 'S256');

  const cbResp = await fetch(
    `${apiSrv.baseUrl}/api/connect/oauth/callback?code=auth_code_xyz&state=${encodeURIComponent(oauthStart.state)}`,
    { headers: { Accept: 'application/json' } }
  );
  assert.equal(cbResp.status, 200);
  const cbData = (await cbResp.json()) as { ok: boolean; appId: string; connection: { id: string } };
  assert.equal(cbData.ok, true);
  assert.equal(cbData.appId, 'coinbase');

  // Replay of same state must fail
  const replayResp = await fetch(
    `${apiSrv.baseUrl}/api/connect/oauth/callback?code=auth_code_xyz&state=${encodeURIComponent(oauthStart.state)}`,
    { headers: { Accept: 'application/json' } }
  );
  assert.equal(replayResp.status, 400);

  // Refresh OAuth token
  const refreshResp = await fetch(`${apiSrv.baseUrl}/api/connect/oauth/coinbase/refresh`, {
    method: 'POST',
    headers: { 'x-luma-user-id': 'user-a' },
  });
  assert.equal(refreshResp.status, 200);

  // --- Test Real Universal MCP Server lifecycle & Cross-user isolation ---
  const mcpCreateResp = await fetch(`${apiSrv.baseUrl}/api/connect/mcp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-luma-user-id': 'user-a' },
    body: JSON.stringify({
      name: 'QuantResearch',
      serverUrl: mcpSrv.baseUrl,
      transport: 'streamable-http',
      authType: 'bearer',
      authToken: 'mcp_secret_tok_999',
    }),
  });
  assert.equal(mcpCreateResp.status, 200);
  const mcpCreate = (await mcpCreateResp.json()) as {
    ok: boolean;
    server: { id: string; status: string; healthStatus: string };
    tools: Array<{ toolName: string; enabled: boolean }>;
  };
  assert.equal(mcpCreate.ok, true);
  assert.equal(mcpCreate.server.status, 'connected');
  assert.equal(mcpCreate.tools.length, 1);
  assert.equal(mcpCreate.tools[0].toolName, 'quant_volatility_scan');
  assert.ok(mcpCalls.includes('initialize'));
  assert.ok(mcpCalls.includes('tools/list'));

  // User B must NOT see User A's MCP server
  const userBMcpResp = await fetch(`${apiSrv.baseUrl}/api/connect/mcp`, {
    headers: { 'x-luma-user-id': 'user-b' },
  });
  const userBMcp = (await userBMcpResp.json()) as { servers: unknown[] };
  assert.equal(userBMcp.servers.length, 0);

  // Disable MCP tool -> execution must be blocked
  const toggleOffResp = await fetch(
    `${apiSrv.baseUrl}/api/connect/mcp/${mcpCreate.server.id}/tools/quant_volatility_scan/toggle`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-luma-user-id': 'user-a' },
      body: JSON.stringify({ enabled: false }),
    }
  );
  assert.equal(toggleOffResp.status, 200);

  const execDisabledResp = await fetch(
    `${apiSrv.baseUrl}/api/connect/mcp/${mcpCreate.server.id}/execute`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-luma-user-id': 'user-a' },
      body: JSON.stringify({ toolName: 'quant_volatility_scan', args: { symbol: 'EUR/USD' } }),
    }
  );
  assert.equal(execDisabledResp.status, 400);

  // Re-enable MCP tool -> execution succeeds via real JSON-RPC call
  await fetch(
    `${apiSrv.baseUrl}/api/connect/mcp/${mcpCreate.server.id}/tools/quant_volatility_scan/toggle`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-luma-user-id': 'user-a' },
      body: JSON.stringify({ enabled: true }),
    }
  );

  const execEnabledResp = await fetch(
    `${apiSrv.baseUrl}/api/connect/mcp/${mcpCreate.server.id}/execute`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-luma-user-id': 'user-a' },
      body: JSON.stringify({ toolName: 'quant_volatility_scan', args: { symbol: 'EUR/USD' } }),
    }
  );
  assert.equal(execEnabledResp.status, 200);
  const execEnabled = (await execEnabledResp.json()) as { ok: boolean; result: unknown };
  assert.equal(execEnabled.ok, true);
  assert.match(JSON.stringify(execEnabled.result), /EUR\/USD/);

  // --- Test MT5 & Forex Broker Bridge (Login/Password/Server, Demo/Live) + Close All ---
  const mt5ConnResp = await fetch(`${apiSrv.baseUrl}/api/connect/mt5/connect`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-luma-user-id': 'user-a' },
    body: JSON.stringify({
      accountMode: 'demo',
      bridgeUrl: mt5BridgeSrv.baseUrl,
      bridgeToken: 'bridge_secret_token_123',
      accountNumber: 'MT5-777888',
      serverName: 'Local-MT5-Bridge',
      password: 'Mt5BridgePass!888',
    }),
  });
  assert.equal(mt5ConnResp.status, 200);
  const mt5Conn = (await mt5ConnResp.json()) as {
    ok: boolean;
    account: { balance: number; equity: number; positions: Array<{ id: string }> };
  };
  assert.equal(mt5Conn.ok, true);
  assert.equal(mt5Conn.account.balance, 75250.5);
  assert.equal(mt5Conn.account.positions.length, 2);
  assert.ok(
    bridgeLoginPayloads.some(
      (p) => p.login === 'MT5-777888' && p.server === 'Local-MT5-Bridge' && p.password === 'Mt5BridgePass!888'
    )
  );

  // Connect Forex Broker (Exness) in Live mode with Login ID, Server, Password & Bridge URL
  const exnessConnResp = await fetch(`${apiSrv.baseUrl}/api/connect/apps/exness/connect`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-luma-user-id': 'user-a' },
    body: JSON.stringify({
      accountMode: 'live',
      bridgeUrl: mt5BridgeSrv.baseUrl,
      accountNumber: 'EX-991122',
      serverName: 'Exness-MT5Real7',
      password: 'LiveExnessPass!999',
    }),
  });
  assert.equal(exnessConnResp.status, 200);
  const exnessConn = (await exnessConnResp.json()) as {
    ok: boolean;
    connection: { appId: string };
  };
  assert.equal(exnessConn.ok, true);
  assert.equal(exnessConn.connection.appId, 'exness');

  // Close a single position via MT5BridgeConnector, then Close All remaining positions via route
  const mt5Connector = getBrokerConnector('mt5')!;
  const closeSingle = await mt5Connector.closePosition!(db, 'user-a', 'mt5-live-bridge-1');
  assert.equal(closeSingle.ok, true);
  assert.equal(closeSingle.realizedPnl, 340);
  assert.ok(bridgeClosedIds.includes('mt5-live-bridge-1'));

  const closeAllResp = await fetch(`${apiSrv.baseUrl}/api/connect/brokers/mt5/close-all`, {
    method: 'POST',
    headers: { 'x-luma-user-id': 'user-a' },
  });
  assert.equal(closeAllResp.status, 200);
  const closeAllData = (await closeAllResp.json()) as {
    ok: boolean;
    closedCount: number;
    realizedPnl: number;
    account: { positions: unknown[] };
  };
  assert.equal(closeAllData.ok, true);
  assert.equal(bridgeClosedAll, true);
  assert.equal(closeAllData.closedCount, 1);
  assert.equal(closeAllData.realizedPnl, 400);
  assert.equal(closeAllData.account.positions.length, 0);

  // Reject MT5 connect without a real HTTP bridge URL (no fake/sandbox accounts allowed)
  const badMt5Resp = await fetch(`${apiSrv.baseUrl}/api/connect/mt5/connect`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-luma-user-id': 'user-a' },
    body: JSON.stringify({
      accountMode: 'demo',
      accountNumber: 'MT5-FAKE-999',
    }),
  });
  assert.equal(badMt5Resp.status, 400);

  // Reject Bybit connect without API credentials
  const badBybitResp = await fetch(`${apiSrv.baseUrl}/api/connect/apps/bybit/connect`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-luma-user-id': 'user-a' },
    body: JSON.stringify({ accountMode: 'demo' }),
  });
  assert.equal(badBybitResp.status, 400);

  const bybitResp = await fetch(`${apiSrv.baseUrl}/api/connect/apps/bybit/connect`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-luma-user-id': 'user-a' },
    body: JSON.stringify({
      accountMode: 'demo',
      apiKey: 'bybit_ro_key_123456',
      apiSecret: 'bybit_ro_sec_123456',
      executionEnabled: false,
    }),
  });
  assert.equal(bybitResp.status, 200);
  const bybitData = (await bybitResp.json()) as {
    ok: boolean;
    account?: { balance: number; bridgeMode: string };
  };
  assert.equal(bybitData.ok, true);
  assert.equal(bybitData.account?.balance, 12450.75);
  assert.equal(bybitData.account?.bridgeMode, 'live_api');
  const bybitConnector = getBrokerConnector('bybit')!;
  const blockedLiveOrder = await bybitConnector.submitOrder(db, 'user-a', {
    symbol: 'BTC/USD',
    side: 'BUY',
    type: 'MARKET',
    quantity: 0.1,
    price: 91200,
    stopLoss: 90000,
    takeProfit: 94000,
    mode: 'live',
  });
  assert.equal(blockedLiveOrder.ok, false);
  assert.match(blockedLiveOrder.message, /Read-Only/i);

  // --- Test Telegram Bot Configuration & Identity-Verified Webhook Approvals ---
  const tgConfResp = await fetch(`${apiSrv.baseUrl}/api/connect/telegram/configure`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-luma-user-id': 'user-a' },
    body: JSON.stringify({
      botToken: '123456:TEST_BOT_TOKEN_XYZ',
      chatId: '-100555999',
      allowedUserIds: ['777001'],
      sendTestMessage: true,
    }),
  });
  assert.equal(tgConfResp.status, 200);
  assert.ok(sentTelegramMessages.length >= 1);

  // --- Test TradingView HMAC Webhook Verification + Trade Proposal Staging ---
  const tvSecret = 'tv_hmac_secret_abcdef_12345';
  await fetch(`${apiSrv.baseUrl}/api/connect/tradingview/configure`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-luma-user-id': 'user-a' },
    body: JSON.stringify({ webhookSecret: tvSecret }),
  });

  const tvPayload = JSON.stringify({
    symbol: 'EUR/USD',
    timeframe: '1H',
    signal: 'BUY',
    indicator: 'EMA 20/50 Cross',
    price: 1.085,
  });

  // Bad signature rejected
  const badTvResp = await fetch(`${apiSrv.baseUrl}/api/webhooks/tradingview`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-luma-user-id': 'user-a',
      'x-luma-signature': 'sha256=deadbeef',
    },
    body: tvPayload,
  });
  assert.equal(badTvResp.status, 401);

  // Valid signature processed & staged trade proposal sent to Telegram
  const validSig = computeWebhookHmac(tvPayload, tvSecret);
  const goodTvResp = await fetch(`${apiSrv.baseUrl}/api/webhooks/tradingview`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-luma-user-id': 'user-a',
      'x-luma-signature': `sha256=${validSig}`,
    },
    body: tvPayload,
  });
  assert.equal(goodTvResp.status, 200);
  const goodTv = (await goodTvResp.json()) as {
    verified: boolean;
    approvalId: string;
  };
  assert.equal(goodTv.verified, true);
  assert.ok(goodTv.approvalId.startsWith('appr-'));
  assert.ok(sentTelegramMessages.some((m) => m.text.includes('EUR/USD')));

  // Unauthorized Telegram user ID MUST be rejected (403)
  const unauthTgResp = await fetch(`${apiSrv.baseUrl}/api/connect/telegram/webhook`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-luma-user-id': 'user-a' },
    body: JSON.stringify({
      message: {
        from: { id: 999999, username: 'attacker' },
        chat: { id: '-100555999' },
        text: `/approve_${goodTv.approvalId}`,
      },
    }),
  });
  assert.equal(unauthTgResp.status, 403);

  // Authorized Telegram user ID executes staged paper trade
  const authTgResp = await fetch(`${apiSrv.baseUrl}/api/connect/telegram/webhook`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-luma-user-id': 'user-a' },
    body: JSON.stringify({
      message: {
        from: { id: 777001, username: 'commander' },
        chat: { id: '-100555999' },
        text: `/approve_${goodTv.approvalId}`,
      },
    }),
  });
  assert.equal(authTgResp.status, 200);
  const authTg = (await authTgResp.json()) as { ok: boolean; approval: { status: string } };
  assert.equal(authTg.ok, true);
  assert.equal(authTg.approval.status, 'executed');

  // --- Test Backend Risk Engine Rules & Kill Switch ---
  // 1. Missing stop-loss blocked
  const noSlResp = await fetch(`${apiSrv.baseUrl}/api/connect/approvals/propose`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-luma-user-id': 'user-a' },
    body: JSON.stringify({
      appId: 'mt5',
      symbol: 'EUR/USD',
      direction: 'BUY',
      quantity: 1,
      entryPrice: 1.085,
      stopLoss: 0,
      takeProfit: 1.095,
    }),
  });
  assert.equal(noSlResp.status, 400);

  // 2. Idempotency deduplication
  const idemKey = 'idem-test-001';
  const prop1 = await fetch(`${apiSrv.baseUrl}/api/connect/approvals/propose`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-luma-user-id': 'user-a' },
    body: JSON.stringify({
      appId: 'mt5',
      symbol: 'EUR/USD',
      direction: 'BUY',
      quantity: 0.5,
      entryPrice: 1.085,
      stopLoss: 1.082,
      takeProfit: 1.092,
      riskPct: 0.5,
      idempotencyKey: idemKey,
    }),
  });
  const prop2 = await fetch(`${apiSrv.baseUrl}/api/connect/approvals/propose`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-luma-user-id': 'user-a' },
    body: JSON.stringify({
      appId: 'mt5',
      symbol: 'EUR/USD',
      direction: 'BUY',
      quantity: 0.5,
      entryPrice: 1.085,
      stopLoss: 1.082,
      takeProfit: 1.092,
      riskPct: 0.5,
      idempotencyKey: idemKey,
    }),
  });
  const p1 = (await prop1.json()) as { approval: { id: string } };
  const p2 = (await prop2.json()) as { approval: { id: string } };
  assert.equal(p1.approval.id, p2.approval.id);

  // 3. Kill switch blocks proposals
  await fetch(`${apiSrv.baseUrl}/api/connect/risk-config`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', 'x-luma-user-id': 'user-a' },
    body: JSON.stringify({ killSwitchActive: true }),
  });
  const killedResp = await fetch(`${apiSrv.baseUrl}/api/connect/approvals/propose`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-luma-user-id': 'user-a' },
    body: JSON.stringify({
      appId: 'mt5',
      symbol: 'EUR/USD',
      direction: 'BUY',
      quantity: 0.5,
      entryPrice: 1.085,
      stopLoss: 1.082,
      takeProfit: 1.092,
      riskPct: 0.5,
    }),
  });
  assert.equal(killedResp.status, 400);
  await fetch(`${apiSrv.baseUrl}/api/connect/risk-config`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', 'x-luma-user-id': 'user-a' },
    body: JSON.stringify({ killSwitchActive: false }),
  });

  // --- Test Multi-App AI Agent Workflow (MT5 + Telegram + MCP) ---
  const agentResp = await fetch(`${apiSrv.baseUrl}/api/connect/agent/execute`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-luma-user-id': 'user-a' },
    body: JSON.stringify({
      prompt: 'Check my MT5 account and open positions, run quant_volatility_scan, and send me a summary on Telegram',
      selectedSymbol: 'EUR/USD',
    }),
  });
  assert.equal(agentResp.status, 200);
  const agentData = (await agentResp.json()) as {
    ok: boolean;
    reply: string;
    toolTraces: Array<{ appId: string; toolName: string; status: string }>;
  };
  assert.equal(agentData.ok, true);
  assert.ok(agentData.toolTraces.length >= 3);
  assert.ok(agentData.toolTraces.some((tr) => tr.appId === 'mt5'));
  assert.ok(agentData.toolTraces.some((tr) => tr.appId === 'telegram'));
  assert.ok(agentData.toolTraces.some((tr) => tr.toolName === 'quant_volatility_scan'));

  // Confirm secrets were never stored plaintext in encrypted_credentials
  const credRows = db.db
    .prepare('SELECT ciphertext FROM encrypted_credentials WHERE user_id = ?')
    .all('user-a') as Array<{ ciphertext: string }>;
  assert.ok(credRows.length > 0);
  for (const r of credRows) {
    assert.ok(!r.ciphertext.includes('TEST_BOT_TOKEN_XYZ'));
    assert.ok(!r.ciphertext.includes('mcp_secret_tok_999'));
    assert.ok(!r.ciphertext.includes(tvSecret));
    assert.ok(!r.ciphertext.includes('Mt5BridgePass!888'));
    assert.ok(!r.ciphertext.includes('LiveExnessPass!999'));
  }
});

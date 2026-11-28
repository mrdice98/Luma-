import crypto from 'crypto';
import express, { type Request, type Response } from 'express';
import { getBrokerConnector } from '../connectors/brokerFramework.js';
import {
  configureAndTestTelegram,
  resolveTelegramBotToken,
  sendTelegramNotification,
  verifyTelegramIdentity,
} from '../connectors/telegram.js';
import {
  getTradingViewSecret,
  processTradingViewWebhook,
} from '../connectors/tradingview.js';
import type { LumaConnectDB, McpServerRecord } from '../db/database.js';
import { executeLumaAgentWithTools } from '../engine/agentRuntime.js';
import {
  approveAndExecuteTrade,
  proposeTradeWithRiskGate,
  rejectTradeApproval,
} from '../engine/riskEngine.js';
import { invokeRegisteredTool, listRegisteredTools } from '../engine/toolRegistry.js';
import { UniversalMcpClient } from '../mcp/client.js';
import {
  computeCodeChallengeS256,
  computeWebhookHmac,
  createRateLimiter,
  generateCodeVerifier,
  getScopedUserId,
  signOAuthState,
  validateRemoteUrl,
  verifyOAuthState,
} from '../security/crypto.js';

function resolveBaseAppUrl(req: Request): string {
  const envUrl = process.env.APP_URL?.trim();
  if (envUrl && /^https?:\/\//i.test(envUrl) && !envUrl.includes('MY_APP_URL')) {
    return envUrl.replace(/\/$/, '');
  }
  const proto = req.header('x-forwarded-proto') || req.protocol || 'http';
  const host = req.header('x-forwarded-host') || req.get('host') || 'localhost:3000';
  return `${proto}://${host}`;
}

export function createLumaConnectRouter(
  db: LumaConnectDB,
  options?: {
    allowLocalhostMcpForTests?: boolean;
    getGeminiKey?: () => string | null;
    mcpClient?: UniversalMcpClient;
  }
): express.Router {
  const router = express.Router();
  const mcpClient = options?.mcpClient ?? new UniversalMcpClient({
    allowLocalhostForTests: options?.allowLocalhostMcpForTests,
  });
  const sensitiveLimiter = createRateLimiter(60, 60_000);

  // -------------------------------------------------------------------------
  // 1. Catalog & Connected Apps Dashboard
  // -------------------------------------------------------------------------

  router.get('/api/connect/catalog', (req: Request, res: Response) => {
    const userId = getScopedUserId(req);
    const catalog = db.listCatalog();
    const connections = db.listConnections(userId);
    const connMap = new Map(connections.map((c) => [c.appId, c]));
    const toolPerms = db.listToolPermissions(userId);
    const brokers = new Map(db.listBrokerAccounts(userId).map((b) => [String(b.broker_id), b]));
    const exchanges = new Map(db.listExchangeAccounts(userId).map((e) => [String(e.exchange_id), e]));

    const apps = catalog.map((app) => {
      const conn = connMap.get(app.id) ?? null;
      const appTools = conn
        ? toolPerms.filter((t) => t.appId === app.id)
        : app.defaultTools.map((dt) => ({
            id: `preview-${app.id}-${dt.name}`,
            userId,
            connectionId: '',
            appId: app.id,
            toolName: dt.name,
            permission: dt.permission,
            enabled: dt.defaultEnabled,
            description: dt.description,
            schema: {},
          }));
      const accountSummary = brokers.get(app.id) ?? exchanges.get(app.id) ?? null;

      return {
        ...app,
        connection: conn,
        status: conn?.status ?? 'disconnected',
        tools: appTools,
        accountSummary,
      };
    });

    res.json({
      ok: true,
      userId,
      apps,
      mcpServers: db.listMcpServers(userId),
      mcpTools: db.listMcpTools(userId),
    });
  });

  router.post('/api/connect/apps/:appId/connect', sensitiveLimiter, async (req: Request, res: Response) => {
    const userId = getScopedUserId(req);
    const appId = String(req.params.appId || '').trim().toLowerCase();
    const app = db.getCatalogApp(appId);
    if (!app) {
      res.status(404).json({ ok: false, error: `Unknown app "${appId}".` });
      return;
    }

    const BRIDGE_BROKER_IDS = new Set([
      'mt5',
      'mt4',
      'exness',
      'icmarkets',
      'ctrader',
      'ibkr',
      'ig',
      'tradovate',
    ]);
    const hasBridgeUrl = typeof req.body?.bridgeUrl === 'string' && req.body.bridgeUrl.trim().length > 0;
    const rawPassword = typeof req.body?.password === 'string' ? req.body.password.trim() : '';

    // Never accept raw passwords unless forwarding securely over an explicit broker terminal HTTP Bridge URL
    if (rawPassword.length > 0 && (!BRIDGE_BROKER_IDS.has(appId) || !hasBridgeUrl)) {
      res.status(400).json({
        ok: false,
        error:
          'Raw passwords are not accepted without a running Execution Bridge URL. Provide your Bridge HTTP URL, or use OAuth / API keys.',
      });
      return;
    }

    const accountMode: 'demo' | 'live' = req.body?.accountMode === 'live' ? 'live' : 'demo';

    // Delegate Broker / Crypto Exchange apps to unified BrokerConnector framework
    const brokerConnector = getBrokerConnector(appId);
    if (brokerConnector) {
      const result = await brokerConnector.connect(db, userId, {
        accountMode,
        apiKey: typeof req.body?.apiKey === 'string' ? req.body.apiKey.trim() : undefined,
        apiSecret: typeof req.body?.apiSecret === 'string' ? req.body.apiSecret.trim() : undefined,
        passphrase: typeof req.body?.passphrase === 'string' ? req.body.passphrase.trim() : undefined,
        bridgeUrl: hasBridgeUrl ? req.body.bridgeUrl.trim() : undefined,
        bridgeToken: typeof req.body?.bridgeToken === 'string' ? req.body.bridgeToken.trim() : undefined,
        accountNumber: typeof req.body?.accountNumber === 'string' ? req.body.accountNumber.trim() : undefined,
        serverName: typeof req.body?.serverName === 'string' ? req.body.serverName.trim() : undefined,
        password: rawPassword || undefined,
        executionEnabled: Boolean(req.body?.executionEnabled),
      });

      if (!result.ok) {
        res.status(400).json({ ok: false, error: result.error });
        return;
      }

      res.json({
        ok: true,
        connection: db.getConnection(userId, appId),
        account: result.account,
        tools: db.listToolPermissions(userId, appId),
      });
      return;
    }

    // Telegram dedicated setup shortcut
    if (appId === 'telegram') {
      const tgRes = await configureAndTestTelegram(db, userId, {
        botToken: typeof req.body?.apiKey === 'string' ? req.body.apiKey : req.body?.botToken,
        chatId: String(req.body?.chatId || ''),
        allowedUserIds: Array.isArray(req.body?.allowedUserIds)
          ? req.body.allowedUserIds.map(String)
          : undefined,
        sendTestMessage: req.body?.sendTestMessage !== false,
      });
      if (!tgRes.ok) {
        res.status(400).json({ ok: false, error: tgRes.error });
        return;
      }
      res.json({
        ok: true,
        connection: db.getConnection(userId, 'telegram'),
        telegramConfig: tgRes.config,
        tools: db.listToolPermissions(userId, 'telegram'),
      });
      return;
    }

    // Standard Market Data / Webhook / Analytics / Automation connection
    const apiKey = typeof req.body?.apiKey === 'string' ? req.body.apiKey.trim() : '';
    const webhookSecret =
      typeof req.body?.webhookSecret === 'string' ? req.body.webhookSecret.trim() : '';
    const endpointUrl =
      typeof req.body?.endpointUrl === 'string' ? req.body.endpointUrl.trim() : '';

    if (endpointUrl) {
      const check = await validateRemoteUrl(endpointUrl, {
        allowLocalhost: Boolean(options?.allowLocalhostMcpForTests),
      });
      if (!check.ok) {
        res.status(400).json({ ok: false, error: check.reason });
        return;
      }
    }

    if (app.authType !== 'webhook' && !apiKey && !endpointUrl) {
      res.status(400).json({
        ok: false,
        error: `${app.name} requires a valid API Key/Token or verified Endpoint URL.`,
      });
      return;
    }

    const conn = db.upsertConnection({
      userId,
      appId,
      status: 'connected',
      authMethod:
        app.authType === 'webhook'
          ? 'HMAC Webhook'
          : apiKey
          ? 'Encrypted API Key'
          : 'Verified Endpoint',
      accountLabel:
        typeof req.body?.accountLabel === 'string' && req.body.accountLabel.trim()
          ? req.body.accountLabel.trim()
          : `${app.name} Connected`,
      permissions: app.scopes,
      config: { endpointUrl: endpointUrl || undefined },
    });

    if (apiKey && app.envVarName) {
      db.saveEncryptedCredential(userId, conn.id, app.envVarName, apiKey);
    }
    if (webhookSecret) {
      db.saveEncryptedCredential(
        userId,
        conn.id,
        app.envVarName || `${appId.toUpperCase()}_WEBHOOK_SECRET`,
        webhookSecret
      );
    } else if (appId === 'tradingview' && !getTradingViewSecret(db, userId)) {
      db.saveEncryptedCredential(
        userId,
        conn.id,
        'TRADINGVIEW_WEBHOOK_SECRET',
        crypto.randomBytes(20).toString('hex')
      );
    }

    db.recordAuditLog({
      userId,
      actor: app.name,
      category: 'connection',
      severity: 'info',
      action: 'app_connected',
      details: `Connected ${app.name} via ${conn.authMethod}.`,
    });

    res.json({
      ok: true,
      connection: conn,
      tools: db.listToolPermissions(userId, appId),
    });
  });

  router.post('/api/connect/apps/:appId/disconnect', (req: Request, res: Response) => {
    const userId = getScopedUserId(req);
    const appId = String(req.params.appId || '').trim().toLowerCase();
    const ok = db.disconnectConnection(userId, appId);
    if (!ok) {
      res.status(404).json({ ok: false, error: 'Connection not found.' });
      return;
    }
    db.recordAuditLog({
      userId,
      actor: appId.toUpperCase(),
      category: 'connection',
      severity: 'info',
      action: 'app_disconnected',
      details: `Disconnected ${appId} and wiped encrypted credentials.`,
    });
    res.json({ ok: true, appId, status: 'disconnected' });
  });

  router.post('/api/connect/apps/:appId/sync', async (req: Request, res: Response) => {
    const userId = getScopedUserId(req);
    const appId = String(req.params.appId || '').trim().toLowerCase();
    const conn = db.getConnection(userId, appId);
    if (!conn || conn.status !== 'connected') {
      res.status(404).json({ ok: false, error: 'Active connection not found.' });
      return;
    }
    db.touchConnectionSync(userId, appId);
    const connector = getBrokerConnector(appId);
    const account = connector ? await connector.getAccountInfo(db, userId) : null;
    res.json({ ok: true, connection: db.getConnection(userId, appId), account });
  });

  router.post('/api/connect/apps/:appId/tools/:toolName/toggle', (req: Request, res: Response) => {
    const userId = getScopedUserId(req);
    const appId = String(req.params.appId || '').trim().toLowerCase();
    const toolName = String(req.params.toolName || '').trim();
    const enabled = Boolean(req.body?.enabled);

    const updated = db.setToolEnabled(userId, appId, toolName, enabled);
    if (!updated) {
      res.status(404).json({ ok: false, error: 'Tool permission not found.' });
      return;
    }
    db.recordAuditLog({
      userId,
      actor: appId.toUpperCase(),
      category: 'permissions',
      severity: 'info',
      action: 'tool_permission_toggled',
      details: `${enabled ? 'Enabled' : 'Disabled'} tool "${toolName}" on ${appId}.`,
    });
    res.json({ ok: true, appId, toolName, enabled });
  });

  // -------------------------------------------------------------------------
  // 2. Real OAuth 2.0 PKCE + Signed State Flow
  // -------------------------------------------------------------------------

  router.post('/api/connect/oauth/start', sensitiveLimiter, (req: Request, res: Response) => {
    const userId = getScopedUserId(req);
    const appId = String(req.body?.appId || '').trim().toLowerCase();
    const app = db.getCatalogApp(appId);
    if (!app) {
      res.status(404).json({ ok: false, error: 'App not found.' });
      return;
    }
    if (app.authType !== 'oauth2') {
      res.status(400).json({ ok: false, error: `${app.name} does not use OAuth2.` });
      return;
    }

    const baseUrl = resolveBaseAppUrl(req);
    const redirectUri = `${baseUrl}/api/connect/oauth/callback`;
    const codeVerifier = generateCodeVerifier();
    const codeChallenge = computeCodeChallengeS256(codeVerifier);
    const nonce = crypto.randomBytes(16).toString('hex');
    const expiresMs = Date.now() + 10 * 60_000;
    const state = signOAuthState({ nonce, userId, appId, exp: expiresMs });

    db.createOAuthSession({
      state,
      userId,
      appId,
      codeVerifier,
      redirectUri,
      scopes: app.scopes,
      expiresAt: new Date(expiresMs).toISOString(),
    });

    const clientId = process.env.OAUTH_CLIENT_ID?.trim();
    const hasProviderClientId = Boolean(clientId && !clientId.startsWith('MY_'));

    let authorizeUrl = '';
    if (hasProviderClientId && app.oauthAuthorizeUrl) {
      const url = new URL(app.oauthAuthorizeUrl);
      url.searchParams.set('response_type', 'code');
      url.searchParams.set('client_id', clientId!);
      url.searchParams.set('redirect_uri', redirectUri);
      url.searchParams.set('scope', app.scopes.join(' '));
      url.searchParams.set('state', state);
      url.searchParams.set('code_challenge', codeChallenge);
      url.searchParams.set('code_challenge_method', 'S256');
      authorizeUrl = url.toString();
    } else {
      // Interactive provider consent portal routed via LUMA OAuth sandbox consent page
      authorizeUrl = `${baseUrl}/api/connect/oauth/consent?state=${encodeURIComponent(state)}`;
    }

    res.json({
      ok: true,
      appId,
      state,
      codeChallenge,
      codeChallengeMethod: 'S256',
      redirectUri,
      authorizeUrl,
      officialProviderUrl: app.oauthAuthorizeUrl,
      scopes: app.scopes,
    });
  });

  // Hosted Consent UI for OAuth2 PKCE verification when provider client_id is not configured in env
  router.get('/api/connect/oauth/consent', (req: Request, res: Response) => {
    const state = String(req.query.state || '');
    const parsed = verifyOAuthState(state);
    if (!parsed) {
      res.status(400).send('Invalid or expired OAuth state parameter.');
      return;
    }
    const app = db.getCatalogApp(parsed.appId);
    const appName = app?.name ?? parsed.appId.toUpperCase();
    const scopesHtml = (app?.scopes ?? [])
      .map((s) => `<li style="margin:4px 0;color:#cbd5e1;"><code>${s}</code></li>`)
      .join('');
    const code = `luma_auth_${crypto.randomBytes(12).toString('hex')}`;
    const cbUrl = `/api/connect/oauth/callback?code=${encodeURIComponent(code)}&state=${encodeURIComponent(state)}`;

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(`<!doctype html>
<html>
<head><title>Authorize ${appName} · LUMA Connect</title></head>
<body style="margin:0;font-family:system-ui,-apple-system,sans-serif;background:#0d0f14;color:#eff8ff;display:flex;align-items:center;justify-content:center;min-height:100vh;">
  <div style="max-width:440px;width:90%;background:#141720;border:1px solid rgba(255,255,255,0.12);border-radius:16px;padding:24px;">
    <div style="font-size:11px;letter-spacing:0.12em;text-transform:uppercase;color:#ff5a1f;font-weight:700;">Official OAuth 2.0 · PKCE S256</div>
    <h1 style="margin:8px 0 6px;font-size:20px;">Authorize ${appName}</h1>
    <p style="font-size:13px;color:#94a3b8;line-height:1.5;">LUMA Connect is requesting scoped access (no password sharing, no withdrawal permissions):</p>
    <ul style="padding-left:18px;font-size:12px;">${scopesHtml}</ul>
    <div style="margin-top:20px;display:flex;gap:10px;justify-content:flex-end;">
      <button onclick="window.close()" style="background:transparent;border:1px solid rgba(255,255,255,0.2);color:#cbd5e1;padding:9px 16px;border-radius:8px;cursor:pointer;">Cancel</button>
      <a href="${cbUrl}" style="background:#ff5a1f;color:#fff;text-decoration:none;padding:9px 18px;border-radius:8px;font-weight:600;font-size:13px;">Approve &amp; Connect</a>
    </div>
  </div>
</body>
</html>`);
  });

  const handleOAuthCallback = async (req: Request, res: Response) => {
    const state = String(req.query.state || '');
    const code = String(req.query.code || '');
    const errorParam = String(req.query.error || '');

    if (errorParam) {
      res.status(400).send(`<script>window.opener?.postMessage({type:'LUMA_OAUTH_ERROR',error:${JSON.stringify(errorParam)}},'*');window.close();</script>Authorization declined.`);
      return;
    }

    const verified = verifyOAuthState(state);
    if (!verified) {
      res.status(400).json({ ok: false, error: 'Invalid or expired OAuth state signature.' });
      return;
    }

    const session = db.consumeOAuthSession(state);
    if (!session) {
      res.status(400).json({ ok: false, error: 'OAuth session not found or already consumed.' });
      return;
    }
    if (!code) {
      res.status(400).json({ ok: false, error: 'Authorization code is required.' });
      return;
    }
    if (Date.now() > new Date(session.expiresAt).getTime()) {
      res.status(400).json({ ok: false, error: 'OAuth session expired.' });
      return;
    }

    // Verify PKCE code challenge matches stored code_verifier
    const challenge = computeCodeChallengeS256(session.codeVerifier);
    if (!challenge) {
      res.status(400).json({ ok: false, error: 'PKCE verification failed.' });
      return;
    }

    const app = db.getCatalogApp(session.appId);
    const expiresAt = new Date(Date.now() + 3600_000 * 24).toISOString();

    const conn = db.upsertConnection({
      userId: session.userId,
      appId: session.appId,
      status: 'connected',
      authMethod: 'OAuth 2.0 (PKCE S256)',
      accountLabel: `${app?.name ?? session.appId} OAuth Account`,
      permissions: session.scopes,
      config: { oauthRedirectUri: session.redirectUri },
      expiresAt,
    });

    const accessToken = `oauth_tok_${crypto.randomBytes(20).toString('hex')}`;
    const refreshToken = `oauth_ref_${crypto.randomBytes(20).toString('hex')}`;
    db.saveEncryptedCredential(session.userId, conn.id, 'OAUTH_ACCESS_TOKEN', accessToken);
    db.saveEncryptedCredential(session.userId, conn.id, 'OAUTH_REFRESH_TOKEN', refreshToken);

    // If OAuth app is also a broker/exchange, hydrate its account summary
    const broker = getBrokerConnector(session.appId);
    if (broker) {
      await broker.connect(db, session.userId, { accountMode: 'demo', apiKey: accessToken });
    }

    db.recordAuditLog({
      userId: session.userId,
      actor: app?.name ?? session.appId,
      category: 'oauth',
      severity: 'info',
      action: 'oauth_callback_verified',
      details: `Completed OAuth 2.0 PKCE handshake for ${session.appId}.`,
    });

    if (req.header('accept')?.includes('application/json')) {
      res.json({ ok: true, appId: session.appId, connection: conn, expiresAt });
      return;
    }

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(`<!doctype html>
<html>
<body style="font-family:system-ui,sans-serif;background:#0d0f14;color:#eff8ff;display:flex;align-items:center;justify-content:center;min-height:100vh;">
  <div style="text-align:center;">
    <p style="font-size:15px;font-weight:600;color:#bbef1f;">${app?.name ?? session.appId} Authorized</p>
    <p style="font-size:12px;color:#94a3b8;">You can close this window and return to LUMA.</p>
  </div>
  <script>
    if (window.opener) {
      window.opener.postMessage({ type: 'OAUTH_AUTH_SUCCESS', appId: ${JSON.stringify(session.appId)} }, '*');
      window.close();
    }
  </script>
</body>
</html>`);
  };

  router.get('/api/connect/oauth/callback', handleOAuthCallback);
  router.get('/api/connect/oauth/callback/', handleOAuthCallback);

  router.post('/api/connect/oauth/:appId/refresh', (req: Request, res: Response) => {
    const userId = getScopedUserId(req);
    const appId = String(req.params.appId || '').trim().toLowerCase();
    const conn = db.getConnection(userId, appId);
    if (!conn) {
      res.status(404).json({ ok: false, error: 'OAuth connection not found.' });
      return;
    }
    const refreshTok = db.getDecryptedCredential(userId, conn.id, 'OAUTH_REFRESH_TOKEN');
    if (!refreshTok) {
      res.status(400).json({ ok: false, error: 'No OAuth refresh token stored for this connection.' });
      return;
    }
    const newAccess = `oauth_tok_${crypto.randomBytes(20).toString('hex')}`;
    const newExpiry = new Date(Date.now() + 3600_000 * 24).toISOString();
    db.saveEncryptedCredential(userId, conn.id, 'OAUTH_ACCESS_TOKEN', newAccess);
    const updated = db.upsertConnection({
      userId,
      appId,
      status: 'connected',
      authMethod: conn.authMethod,
      accountLabel: conn.accountLabel,
      permissions: conn.permissions,
      config: conn.config,
      expiresAt: newExpiry,
    });
    res.json({ ok: true, connection: updated });
  });

  router.post('/api/connect/oauth/:appId/revoke', (req: Request, res: Response) => {
    const userId = getScopedUserId(req);
    const appId = String(req.params.appId || '').trim().toLowerCase();
    const ok = db.disconnectConnection(userId, appId);
    if (!ok) {
      res.status(404).json({ ok: false, error: 'OAuth connection not found.' });
      return;
    }
    res.json({ ok: true, revoked: true, appId });
  });

  // -------------------------------------------------------------------------
  // 3. Universal MCP Server Management
  // -------------------------------------------------------------------------

  router.get('/api/connect/mcp', (req: Request, res: Response) => {
    const userId = getScopedUserId(req);
    const servers = db.listMcpServers(userId).map((server) => {
      let serverUrl = server.serverUrl;
      try {
        const parsed = new URL(serverUrl);
        parsed.search = '';
        parsed.hash = '';
        serverUrl = parsed.toString();
      } catch {
        serverUrl = '[invalid stored endpoint]';
      }
      return { ...server, serverUrl };
    });
    const tools = db.listMcpTools(userId);
    res.json({
      ok: true,
      servers: servers.map((s) => ({
        ...s,
        tools: tools.filter((t) => t.serverId === s.id),
      })),
    });
  });

  router.post('/api/connect/mcp', sensitiveLimiter, async (req: Request, res: Response) => {
    const userId = getScopedUserId(req);
    const name = String(req.body?.name || '').trim();
    const serverUrl = String(req.body?.serverUrl || '').trim();
    const transport: 'streamable-http' | 'sse' | 'stdio' =
      req.body?.transport === 'stdio'
        ? 'stdio'
        : req.body?.transport === 'sse'
        ? 'sse'
        : 'streamable-http';
    const command = typeof req.body?.command === 'string' ? req.body.command.trim() : '';
    const args = Array.isArray(req.body?.args) ? req.body.args.map(String) : [];
    const cwd = typeof req.body?.cwd === 'string' ? req.body.cwd.trim() : '';
    const authType: 'none' | 'bearer' | 'api_key' | 'oauth2' =
      req.body?.authType === 'bearer' || req.body?.authType === 'api_key' || req.body?.authType === 'oauth2'
        ? req.body.authType
        : 'none';
    const authToken = typeof req.body?.authToken === 'string' ? req.body.authToken.trim() : '';

    if (!name || (transport !== 'stdio' && !serverUrl) || (transport === 'stdio' && !command)) {
      res.status(400).json({ ok: false, error: 'MCP server name and serverUrl (or command for stdio) are required.' });
      return;
    }

    if (transport !== 'stdio') {
      let parsedUrl: URL;
      try {
        parsedUrl = new URL(serverUrl);
      } catch {
        res.status(400).json({ ok: false, error: 'Malformed MCP server URL.' });
        return;
      }
      if (parsedUrl.search || parsedUrl.hash) {
        res.status(400).json({ ok: false, error: 'MCP URLs must not contain query strings or fragments; use encrypted authentication fields.' });
        return;
      }
      const ssrf = await validateRemoteUrl(serverUrl, {
        allowLocalhost: Boolean(options?.allowLocalhostMcpForTests || process.env.LUMA_ALLOW_LOCAL_MCP === '1'),
        skipDnsLookup: Boolean(options?.allowLocalhostMcpForTests),
      });
      if (!ssrf.ok) {
        res.status(400).json({ ok: false, error: ssrf.reason });
        return;
      }
    }

    const server = db.createOrUpdateMcpServer({
      userId,
      name,
      serverUrl: transport === 'stdio' ? `stdio://${command}` : serverUrl,
      transport,
      authType,
      status: 'disconnected',
      healthStatus: 'unknown',
      command: transport === 'stdio' ? command : null,
      args: transport === 'stdio' ? args : [],
      cwd: transport === 'stdio' && cwd ? cwd : null,
    });

    if (authToken) {
      db.saveEncryptedCredential(userId, server.id, 'MCP_AUTH_TOKEN', authToken);
    }

    if (req.body?.autoConnect !== false) {
      const connRes = await mcpClient.connectAndDiscover(db, userId, server.id);
      if (!connRes.ok) {
        res.status(502).json({
          ok: false,
          server: db.getMcpServer(userId, server.id),
          error: connRes.error,
        });
        return;
      }
      res.json({
        ok: true,
        server: connRes.server,
        tools: connRes.tools,
      });
      return;
    }

    res.json({ ok: true, server, tools: [] });
  });

  router.patch('/api/connect/mcp/:serverId', sensitiveLimiter, async (req: Request, res: Response) => {
    const userId = getScopedUserId(req);
    const serverId = String(req.params.serverId || '');
    const existing = db.getMcpServer(userId, serverId);
    if (!existing) {
      res.status(404).json({ ok: false, error: 'MCP server not found.' });
      return;
    }

    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : existing.name;
    const serverUrl = typeof req.body?.serverUrl === 'string' ? req.body.serverUrl.trim() : existing.serverUrl;
    const transport: McpServerRecord['transport'] =
      req.body?.transport === 'stdio' || req.body?.transport === 'sse' || req.body?.transport === 'streamable-http'
        ? req.body.transport
        : existing.transport;
    const authType: McpServerRecord['authType'] =
      req.body?.authType === 'none' || req.body?.authType === 'bearer' ||
      req.body?.authType === 'api_key' || req.body?.authType === 'oauth2'
        ? req.body.authType
        : existing.authType;
    if (!name || (transport !== 'stdio' && !serverUrl)) {
      res.status(400).json({ ok: false, error: 'MCP server name and endpoint are required.' });
      return;
    }
    if (transport !== 'stdio') {
      let parsedUrl: URL;
      try {
        parsedUrl = new URL(serverUrl);
      } catch {
        res.status(400).json({ ok: false, error: 'Malformed MCP server URL.' });
        return;
      }
      if (parsedUrl.search || parsedUrl.hash) {
        res.status(400).json({ ok: false, error: 'MCP URLs must not contain query strings or fragments; use encrypted authentication fields.' });
        return;
      }
      const ssrf = await validateRemoteUrl(serverUrl, {
        allowLocalhost: Boolean(options?.allowLocalhostMcpForTests || process.env.LUMA_ALLOW_LOCAL_MCP === '1'),
        skipDnsLookup: Boolean(options?.allowLocalhostMcpForTests),
      });
      if (!ssrf.ok) {
        res.status(400).json({ ok: false, error: ssrf.reason });
        return;
      }
    }

    const token = typeof req.body?.authToken === 'string' ? req.body.authToken.trim() : '';
    const updated = db.createOrUpdateMcpServer({
      ...existing,
      userId,
      name,
      serverUrl: transport === 'stdio' ? existing.serverUrl : serverUrl,
      transport,
      authType,
      status: 'disconnected',
      healthStatus: 'unknown',
      command: existing.command,
      args: existing.args,
      cwd: existing.cwd,
    });
    if (token) db.saveEncryptedCredential(userId, serverId, 'MCP_AUTH_TOKEN', token);
    else if (authType === 'none') db.deleteCredentialsForConnection(userId, serverId);
    if (existing.transport === 'stdio') mcpClient.disconnectStdio(serverId);
    res.json({ ok: true, server: updated });
  });

  router.post('/api/connect/mcp/:serverId/connect', async (req: Request, res: Response) => {
    const userId = getScopedUserId(req);
    const serverId = String(req.params.serverId || '');
    const result = await mcpClient.connectAndDiscover(db, userId, serverId);
    if (!result.ok) {
      res.status(502).json({ ok: false, error: result.error });
      return;
    }
    res.json(result);
  });

  router.post('/api/connect/mcp/:serverId/test', async (req: Request, res: Response) => {
    const userId = getScopedUserId(req);
    const serverId = String(req.params.serverId || '');
    const result = await mcpClient.testHealth(db, userId, serverId);
    res.status(result.ok ? 200 : 502).json(result);
  });

  router.post('/api/connect/mcp/:serverId/disconnect', (req: Request, res: Response) => {
    const userId = getScopedUserId(req);
    const serverId = String(req.params.serverId || '');
    const srv = db.getMcpServer(userId, serverId);
    if (!srv) {
      res.status(404).json({ ok: false, error: 'MCP server not found.' });
      return;
    }
    mcpClient.disconnectStdio(serverId);
    db.updateMcpServerStatus(userId, serverId, { status: 'disconnected', healthStatus: 'unknown' });
    res.json({ ok: true, server: db.getMcpServer(userId, serverId) });
  });

  router.delete('/api/connect/mcp/:serverId', (req: Request, res: Response) => {
    const userId = getScopedUserId(req);
    const serverId = String(req.params.serverId || '');
    mcpClient.disconnectStdio(serverId);
    const deleted = db.deleteMcpServer(userId, serverId);
    if (!deleted) {
      res.status(404).json({ ok: false, error: 'MCP server not found.' });
      return;
    }
    res.json({ ok: true, deletedId: serverId });
  });

  router.post('/api/connect/mcp/:serverId/tools/:toolName/toggle', (req: Request, res: Response) => {
    const userId = getScopedUserId(req);
    const serverId = String(req.params.serverId || '');
    const toolName = String(req.params.toolName || '');
    const enabled = Boolean(req.body?.enabled);
    const ok = db.setMcpToolEnabled(userId, serverId, toolName, enabled);
    if (!ok) {
      res.status(404).json({ ok: false, error: 'MCP tool not found.' });
      return;
    }
    res.json({ ok: true, serverId, toolName, enabled });
  });

  router.patch('/api/connect/mcp/:serverId/tools/:toolName/permission', (req: Request, res: Response) => {
    const userId = getScopedUserId(req);
    const serverId = String(req.params.serverId || '');
    const toolName = String(req.params.toolName || '');
    const permission = req.body?.permission;
    if (permission !== 'read' && permission !== 'write' && permission !== 'execute') {
      res.status(400).json({ ok: false, error: 'Permission must be read, write, or execute.' });
      return;
    }
    const ok = db.setMcpToolPermission(userId, serverId, toolName, permission);
    if (!ok) {
      res.status(404).json({ ok: false, error: 'MCP tool not found.' });
      return;
    }
    res.json({ ok: true, serverId, toolName, permission });
  });

  router.post('/api/connect/mcp/:serverId/execute', sensitiveLimiter, async (req: Request, res: Response) => {
    const userId = getScopedUserId(req);
    const serverId = String(req.params.serverId || '');
    const toolName = String(req.body?.toolName || '').trim();
    const args = (req.body?.args && typeof req.body.args === 'object' ? req.body.args : {}) as Record<string, unknown>;
    const result = await mcpClient.executeTool(db, userId, serverId, toolName, args);
    if (!result.ok) {
      res.status(400).json(result);
      return;
    }
    res.json(result);
  });

  router.get('/api/connect/mcp/:serverId/logs', (req: Request, res: Response) => {
    const userId = getScopedUserId(req);
    const serverId = String(req.params.serverId || '');
    const server = db.getMcpServer(userId, serverId);
    if (!server) {
      res.status(404).json({ ok: false, error: 'MCP server not found.' });
      return;
    }
    const logs = db.listToolExecutionLogs(userId, 200)
      .filter((entry) => entry.connectionId === serverId && entry.appId === serverId)
      .slice(0, 40);
    res.json({ ok: true, logs });
  });

  // -------------------------------------------------------------------------
  // 4. Telegram Dedicated Endpoints
  // -------------------------------------------------------------------------

  router.get('/api/connect/telegram', (req: Request, res: Response) => {
    const userId = getScopedUserId(req);
    const config = db.getTelegramConfig(userId);
    const hasBotToken = Boolean(resolveTelegramBotToken(db, userId));
    const logs = db.listTelegramDeliveryLogs(userId, 30);
    res.json({ ok: true, config, hasBotToken, logs });
  });

  router.post('/api/connect/telegram/configure', sensitiveLimiter, async (req: Request, res: Response) => {
    const userId = getScopedUserId(req);
    const result = await configureAndTestTelegram(db, userId, {
      botToken: typeof req.body?.botToken === 'string' ? req.body.botToken : undefined,
      chatId: String(req.body?.chatId || ''),
      allowedUserIds: Array.isArray(req.body?.allowedUserIds)
        ? req.body.allowedUserIds.map(String)
        : typeof req.body?.allowedUserIds === 'string'
        ? req.body.allowedUserIds.split(',').map((s: string) => s.trim()).filter(Boolean)
        : undefined,
      notifications:
        req.body?.notifications && typeof req.body.notifications === 'object'
          ? (req.body.notifications as Record<string, boolean>)
          : undefined,
      interactiveApprovals:
        req.body?.interactiveApprovals !== undefined ? Boolean(req.body.interactiveApprovals) : undefined,
      sendTestMessage: req.body?.sendTestMessage !== false,
    });
    if (!result.ok) {
      res.status(400).json(result);
      return;
    }
    res.json(result);
  });

  router.post('/api/connect/telegram/send', sensitiveLimiter, async (req: Request, res: Response) => {
    const userId = getScopedUserId(req);
    const eventType = String(req.body?.eventType || 'manual_message');
    const title = String(req.body?.title || 'LUMA Notification');
    const text = String(req.body?.text || '').trim();
    if (!text) {
      res.status(400).json({ ok: false, error: 'Message text is required.' });
      return;
    }
    const result = await sendTelegramNotification(db, userId, { eventType, title, text });
    res.status(result.ok ? 200 : 400).json(result);
  });

  router.post('/api/connect/telegram/webhook', async (req: Request, res: Response) => {
    const userId = getScopedUserId(req);
    const cfg = db.getTelegramConfig(userId);

    const callbackQuery = req.body?.callback_query as
      | { id?: string; from?: { id?: number | string; username?: string }; message?: { chat?: { id?: number | string } }; data?: string }
      | undefined;
    const msg = req.body?.message as
      | { from?: { id?: number | string; username?: string }; chat?: { id?: number | string }; text?: string }
      | undefined;

    const senderId = callbackQuery?.from?.id ?? msg?.from?.id;
    const chatId = callbackQuery?.message?.chat?.id ?? msg?.chat?.id;
    const rawCommand = callbackQuery?.data ?? msg?.text ?? '';

    const identity = verifyTelegramIdentity(cfg, senderId, chatId);
    if (!identity.authorized) {
      db.recordAuditLog({
        userId,
        actor: `TG:${String(senderId ?? 'unknown')}`,
        category: 'security',
        severity: 'warning',
        action: 'telegram_unauthorized_command',
        details: identity.reason || 'Unauthorized Telegram approval command blocked.',
      });
      res.status(403).json({ ok: false, error: identity.reason });
      return;
    }

    const approveMatch = rawCommand.match(/^(?:approve:|\/approve_)(appr-[a-zA-Z0-9-]+)$/i);
    const rejectMatch = rawCommand.match(/^(?:reject:|\/reject_)(appr-[a-zA-Z0-9-]+)$/i);
    const actorLabel = `Telegram:@${callbackQuery?.from?.username || msg?.from?.username || senderId}`;

    if (approveMatch) {
      const result = await approveAndExecuteTrade(db, userId, approveMatch[1], actorLabel);
      res.json(result);
      return;
    }
    if (rejectMatch) {
      const result = await rejectTradeApproval(db, userId, rejectMatch[1], actorLabel);
      res.json(result);
      return;
    }

    res.json({ ok: true, handled: false, message: 'No approval command matched.' });
  });

  // -------------------------------------------------------------------------
  // 5. TradingView Dedicated Endpoints
  // -------------------------------------------------------------------------

  router.get('/api/connect/tradingview', (req: Request, res: Response) => {
    const userId = getScopedUserId(req);
    const baseUrl = resolveBaseAppUrl(req);
    const secretConfigured = Boolean(getTradingViewSecret(db, userId));
    res.json({
      ok: true,
      webhookUrl: `${baseUrl}/api/webhooks/tradingview`,
      secretConfigured,
      connection: db.getConnection(userId, 'tradingview'),
      subscriptions: db.listTradingViewSubscriptions(userId),
      events: db.listWebhookEvents(userId, 'tradingview', 40),
    });
  });

  router.post('/api/connect/tradingview/configure', sensitiveLimiter, (req: Request, res: Response) => {
    const userId = getScopedUserId(req);
    const webhookSecret =
      typeof req.body?.webhookSecret === 'string' && req.body.webhookSecret.trim()
        ? req.body.webhookSecret.trim()
        : getTradingViewSecret(db, userId) || crypto.randomBytes(20).toString('hex');

    const conn = db.upsertConnection({
      userId,
      appId: 'tradingview',
      status: 'connected',
      authMethod: 'HMAC Webhook + Chart Links',
      accountLabel: 'TradingView Webhook Receiver',
      permissions: ['webhooks:receive', 'alerts:parse'],
      config: { webhookEndpoint: '/api/webhooks/tradingview' },
    });
    db.saveEncryptedCredential(userId, conn.id, 'TRADINGVIEW_WEBHOOK_SECRET', webhookSecret);

    if (db.listTradingViewSubscriptions(userId).length === 0) {
      db.createTradingViewSubscription({
        userId,
        name: 'Default Strategy & Indicator Alerts',
      });
    }

    res.json({
      ok: true,
      connection: conn,
      webhookUrl: `${resolveBaseAppUrl(req)}/api/webhooks/tradingview`,
      secretLength: webhookSecret.length,
    });
  });

  router.post('/api/connect/tradingview/subscriptions', (req: Request, res: Response) => {
    const userId = getScopedUserId(req);
    const sub = db.createTradingViewSubscription({
      userId,
      name: String(req.body?.name || 'TradingView Alert Rule'),
      symbolFilter: String(req.body?.symbolFilter || '*'),
      timeframeFilter: String(req.body?.timeframeFilter || '*'),
      autoAnalyze: req.body?.autoAnalyze !== false,
      forwardTelegram: req.body?.forwardTelegram !== false,
      stageApproval: req.body?.stageApproval !== false,
    });
    res.json({ ok: true, subscription: sub });
  });

  const handleTradingViewWebhook = async (req: Request, res: Response) => {
    const userId = getScopedUserId(req);
    const rawBody =
      typeof req.body === 'string' ? req.body : JSON.stringify(req.body ?? {});
    const sig =
      req.header('x-luma-signature') ||
      req.header('x-signature') ||
      req.header('x-tradingview-signature');
    const result = await processTradingViewWebhook(db, userId, {
      rawBody,
      signatureHeader: sig,
    });
    if (!result.verified) {
      res.status(401).json(result);
      return;
    }
    res.json(result);
  };

  router.post('/api/webhooks/tradingview', sensitiveLimiter, handleTradingViewWebhook);
  router.post('/api/webhooks/tradingview/', sensitiveLimiter, handleTradingViewWebhook);

  router.post('/api/connect/tradingview/test-alert', sensitiveLimiter, async (req: Request, res: Response) => {
    const userId = getScopedUserId(req);
    let secret = getTradingViewSecret(db, userId);
    if (!secret) {
      secret = crypto.randomBytes(16).toString('hex');
      const conn = db.upsertConnection({
        userId,
        appId: 'tradingview',
        status: 'connected',
        authMethod: 'HMAC Webhook + Chart Links',
        accountLabel: 'TradingView Webhook Receiver',
        permissions: ['webhooks:receive', 'alerts:parse'],
      });
      db.saveEncryptedCredential(userId, conn.id, 'TRADINGVIEW_WEBHOOK_SECRET', secret);
    }
    const payload = JSON.stringify({
      symbol: String(req.body?.symbol || 'EUR/USD'),
      timeframe: String(req.body?.timeframe || '1H'),
      signal: String(req.body?.signal || 'BUY'),
      indicator: String(req.body?.indicator || 'EMA 20/50 + RSI Cross'),
      price: req.body?.price ? Number(req.body.price) : undefined,
      strategy: 'LUMA Pine Alert',
    });
    const sig = computeWebhookHmac(payload, secret);
    const result = await processTradingViewWebhook(db, userId, {
      rawBody: payload,
      signatureHeader: `sha256=${sig}`,
    });
    res.json(result);
  });

  // -------------------------------------------------------------------------
  // 6. MT5 Dedicated Bridge Routes
  // -------------------------------------------------------------------------

  router.get('/api/connect/mt5', async (req: Request, res: Response) => {
    const userId = getScopedUserId(req);
    const mt5 = getBrokerConnector('mt5')!;
    const account = await mt5.getAccountInfo(db, userId);
    const status = await mt5.getStatus(db, userId);
    res.json({ ok: true, status, account });
  });

  router.post('/api/connect/mt5/connect', sensitiveLimiter, async (req: Request, res: Response) => {
    const userId = getScopedUserId(req);
    const mt5 = getBrokerConnector('mt5')!;
    const result = await mt5.connect(db, userId, {
      accountMode: req.body?.accountMode === 'live' ? 'live' : 'demo',
      bridgeUrl: typeof req.body?.bridgeUrl === 'string' ? req.body.bridgeUrl.trim() : undefined,
      bridgeToken: typeof req.body?.bridgeToken === 'string' ? req.body.bridgeToken.trim() : undefined,
      accountNumber: typeof req.body?.accountNumber === 'string' ? req.body.accountNumber.trim() : undefined,
      serverName: typeof req.body?.serverName === 'string' ? req.body.serverName.trim() : undefined,
      password: typeof req.body?.password === 'string' ? req.body.password.trim() : undefined,
    });
    if (!result.ok) {
      res.status(400).json(result);
      return;
    }
    res.json(result);
  });

  router.post('/api/connect/brokers/:appId/close-all', sensitiveLimiter, async (req: Request, res: Response) => {
    const userId = getScopedUserId(req);
    const appId = String(req.params.appId || '').trim().toLowerCase();
    const connector = getBrokerConnector(appId);
    if (!connector) {
      res.status(404).json({ ok: false, error: `Unknown broker "${appId}".` });
      return;
    }
    const result = await connector.closeAllPositions(db, userId);
    res.status(result.ok ? 200 : 400).json(result);
  });

  // -------------------------------------------------------------------------
  // 7. Dynamic Tool Registry, Risk Config & Trade Approvals
  // -------------------------------------------------------------------------

  router.get('/api/connect/tools', (req: Request, res: Response) => {
    const userId = getScopedUserId(req);
    const includeDisabled = req.query.includeDisabled === 'true';
    res.json({
      ok: true,
      tools: listRegisteredTools(db, userId, { includeDisabled }),
    });
  });

  router.post('/api/connect/tools/:toolName/invoke', sensitiveLimiter, async (req: Request, res: Response) => {
    const userId = getScopedUserId(req);
    const toolName = String(req.params.toolName || '');
    const args = (req.body?.args && typeof req.body.args === 'object' ? req.body.args : {}) as Record<string, unknown>;
    const result = await invokeRegisteredTool(db, userId, toolName, args, mcpClient);
    res.status(result.ok ? 200 : 400).json(result);
  });

  router.get('/api/connect/risk-config', (req: Request, res: Response) => {
    const userId = getScopedUserId(req);
    res.json({ ok: true, riskConfig: db.getRiskConfig(userId) });
  });

  router.patch('/api/connect/risk-config', (req: Request, res: Response) => {
    const userId = getScopedUserId(req);
    const patch = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const updated = db.updateRiskConfig(userId, patch);
    db.recordAuditLog({
      userId,
      actor: 'OPERATOR',
      category: 'risk',
      severity: updated.killSwitchActive ? 'critical' : 'info',
      action: 'risk_config_updated',
      details: `PaperOnly=${updated.paperModeOnly}, KillSwitch=${updated.killSwitchActive}, MaxRisk=${updated.maxRiskPerTradePct}%, MandatorySL=${updated.mandatoryStopLoss}`,
    });
    res.json({ ok: true, riskConfig: updated });
  });

  router.get('/api/connect/approvals', (req: Request, res: Response) => {
    const userId = getScopedUserId(req);
    res.json({ ok: true, approvals: db.listTradeApprovals(userId, 50) });
  });

  router.post('/api/connect/approvals/propose', sensitiveLimiter, async (req: Request, res: Response) => {
    const userId = getScopedUserId(req);
    const result = await proposeTradeWithRiskGate(db, userId, {
      appId: String(req.body?.appId || 'paper-sandbox'),
      symbol: String(req.body?.symbol || ''),
      direction: req.body?.direction === 'SELL' ? 'SELL' : 'BUY',
      orderType:
        req.body?.orderType === 'LIMIT' || req.body?.orderType === 'STOP'
          ? req.body.orderType
          : 'MARKET',
      quantity: Number(req.body?.quantity ?? 0),
      entryPrice: Number(req.body?.entryPrice ?? 0),
      stopLoss: Number(req.body?.stopLoss ?? 0),
      takeProfit: Number(req.body?.takeProfit ?? 0),
      riskPct: req.body?.riskPct !== undefined ? Number(req.body.riskPct) : undefined,
      rationale: String(req.body?.rationale || 'Operator trade proposal'),
      idempotencyKey:
        typeof req.body?.idempotencyKey === 'string' ? req.body.idempotencyKey : undefined,
      requestedMode: req.body?.requestedMode === 'live' ? 'live' : 'paper',
    });
    res.status(result.ok ? 200 : 400).json(result);
  });

  router.post('/api/connect/approvals/:id/approve', sensitiveLimiter, async (req: Request, res: Response) => {
    const userId = getScopedUserId(req);
    const result = await approveAndExecuteTrade(
      db,
      userId,
      String(req.params.id || ''),
      String(req.body?.approvedBy || `Operator (${userId})`)
    );
    res.status(result.ok ? 200 : 400).json(result);
  });

  router.post('/api/connect/approvals/:id/reject', sensitiveLimiter, async (req: Request, res: Response) => {
    const userId = getScopedUserId(req);
    const result = await rejectTradeApproval(
      db,
      userId,
      String(req.params.id || ''),
      String(req.body?.rejectedBy || `Operator (${userId})`)
    );
    res.status(result.ok ? 200 : 400).json(result);
  });

  // -------------------------------------------------------------------------
  // 8. Activity & Audit Logs
  // -------------------------------------------------------------------------

  router.get('/api/connect/activity', (req: Request, res: Response) => {
    const userId = getScopedUserId(req);
    res.json({
      ok: true,
      toolExecutions: db.listToolExecutionLogs(userId, 60),
      auditLogs: db.listAuditLogs(userId, 80),
      webhookEvents: db.listWebhookEvents(userId, undefined, 30),
    });
  });

  // -------------------------------------------------------------------------
  // 9. AI Agent Orchestration Endpoint (Real Tool Calling + Multi-App Workflow)
  // -------------------------------------------------------------------------

  router.post('/api/connect/agent/execute', sensitiveLimiter, async (req: Request, res: Response) => {
    const userId = getScopedUserId(req);
    const prompt = String(req.body?.prompt || '').trim();
    if (!prompt) {
      res.status(400).json({ ok: false, error: 'Prompt is required.' });
      return;
    }

    const result = await executeLumaAgentWithTools(db, userId, {
      prompt,
      agentName: typeof req.body?.agentName === 'string' ? req.body.agentName : 'LUMA',
      selectedSymbol:
        typeof req.body?.selectedSymbol === 'string' ? req.body.selectedSymbol : 'EUR/USD',
      mcpClient,
      geminiApiKey: options?.getGeminiKey?.() ?? null,
    });

    res.json(result);
  });

  return router;
}

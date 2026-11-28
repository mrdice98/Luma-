import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { DatabaseSync } from 'node:sqlite';
import { decryptSecret, encryptSecret, redactSecrets } from '../security/crypto.js';
import { runMigrations } from './migrations.js';
import { PlatformStore } from './platformStore.js';

export interface CatalogAppRecord {
  id: string;
  name: string;
  shortCode: string;
  category:
    | 'Trading & Brokers'
    | 'Crypto Exchanges'
    | 'Market Data'
    | 'Messaging'
    | 'Portfolio & Analytics'
    | 'Automation';
  authType: 'oauth2' | 'api_key' | 'bridge' | 'webhook' | 'mcp';
  description: string;
  permissionsSummary: string;
  scopes: string[];
  defaultTools: Array<{
    name: string;
    description: string;
    permission: 'read' | 'write' | 'execute';
    defaultEnabled: boolean;
  }>;
  envVarName: string | null;
  oauthAuthorizeUrl: string | null;
  docsNote: string;
  isPopular: boolean;
}

export interface UserConnectionRecord {
  id: string;
  userId: string;
  appId: string;
  status: 'connected' | 'disconnected' | 'expired' | 'error';
  authMethod: string;
  accountLabel: string;
  permissions: string[];
  config: Record<string, unknown>;
  lastConnectedAt: string;
  lastSyncedAt: string | null;
  lastExecutedAt: string | null;
  expiresAt: string | null;
}

export interface ToolPermissionRecord {
  id: string;
  userId: string;
  connectionId: string;
  appId: string;
  toolName: string;
  permission: 'read' | 'write' | 'execute';
  enabled: boolean;
  description: string;
  schema: Record<string, unknown>;
}

export interface McpServerRecord {
  id: string;
  userId: string;
  name: string;
  serverUrl: string;
  transport: 'streamable-http' | 'sse' | 'stdio';
  authType: 'none' | 'bearer' | 'api_key' | 'oauth2';
  status: 'connected' | 'disconnected' | 'error';
  healthStatus: 'healthy' | 'degraded' | 'unreachable' | 'unknown';
  lastHealthCheckAt: string | null;
  protocolVersion: string | null;
  serverInfo: Record<string, unknown>;
  command?: string | null;
  args?: string[];
  cwd?: string | null;
  createdAt: string;
}

export interface McpDiscoveredToolRecord {
  id: string;
  serverId: string;
  userId: string;
  toolName: string;
  description: string;
  inputSchema: Record<string, unknown>;
  permission: 'read' | 'write' | 'execute';
  enabled: boolean;
  discoveredAt: string;
}

export interface RiskConfigRecord {
  userId: string;
  paperModeOnly: boolean;
  liveExecutionAuthorized: boolean;
  manualApprovalRequired: boolean;
  readOnlyDefault: boolean;
  noWithdrawalEnforced: boolean;
  killSwitchActive: boolean;
  maxRiskPerTradePct: number;
  maxDailyLossPct: number;
  maxDrawdownPct: number;
  maxOpenPositions: number;
  maxPositionSizeUsd: number;
  maxLeverage: number;
  minRiskReward: number;
  mandatoryStopLoss: boolean;
  tradingHoursWindow: string;
  dailyRealizedLossUsd: number;
  accountDrawdownPct: number;
  updatedAt: string;
}

export interface TradeApprovalRecord {
  id: string;
  userId: string;
  connectionId: string;
  appId: string;
  symbol: string;
  direction: 'BUY' | 'SELL';
  orderType: 'MARKET' | 'LIMIT' | 'STOP';
  quantity: number;
  entryPrice: number;
  stopLoss: number;
  takeProfit: number;
  riskPct: number;
  riskReward: string;
  mode: 'paper' | 'live';
  rationale: string;
  idempotencyKey: string;
  status: 'pending' | 'approved' | 'rejected' | 'executed' | 'blocked';
  riskCheck: Record<string, unknown>;
  approvedBy: string | null;
  executionResult: Record<string, unknown> | null;
  createdAt: string;
  resolvedAt: string | null;
}

export interface TelegramConfigRecord {
  userId: string;
  botUsername: string;
  chatId: string;
  allowedUserIds: string[];
  notifications: Record<string, boolean>;
  interactiveApprovals: boolean;
  status: 'connected' | 'disconnected' | 'error';
  lastTestedAt: string | null;
  webhookSecret: string;
}

export interface WebhookEventRecord {
  id: string;
  userId: string;
  source: string;
  verified: boolean;
  symbol: string;
  timeframe: string;
  signalType: string;
  indicator: string;
  price: number | null;
  payload: Record<string, unknown>;
  aiSummary: string | null;
  approvalId: string | null;
  status: string;
  receivedAt: string;
}

export interface ToolExecutionLogRecord {
  id: string;
  userId: string;
  appId: string;
  connectionId: string;
  toolName: string;
  argsRedacted: unknown;
  status: 'success' | 'blocked' | 'error';
  durationMs: number;
  resultSummary: string;
  errorMessage: string | null;
  executedAt: string;
}

export class LumaConnectDB {
  public readonly db: DatabaseSync;
  public readonly platform: PlatformStore;

  constructor(dbPath?: string) {
    const resolvedPath =
      dbPath ??
      process.env.LUMA_DB_PATH ??
      (process.env.LUMA_DATA_DIR
        ? path.join(process.env.LUMA_DATA_DIR, 'luma_connect.db')
        : path.resolve(process.cwd(), '.luma-data', 'luma_connect.db'));
    if (resolvedPath !== ':memory:') {
      const dir = path.dirname(resolvedPath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      }
    }
    this.db = new DatabaseSync(resolvedPath);
    if (resolvedPath !== ':memory:') {
      this.db.exec('PRAGMA journal_mode = WAL;');
    }
    runMigrations(this.db);
    this.platform = new PlatformStore(this.db);
  }

  close(): void {
    this.db.close();
  }

  // -------------------------------------------------------------------------
  // Catalog
  // -------------------------------------------------------------------------

  listCatalog(): CatalogAppRecord[] {
    const rows = this.db
      .prepare('SELECT * FROM app_catalog ORDER BY is_popular DESC, name ASC')
      .all() as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      name: String(r.name),
      shortCode: String(r.short_code),
      category: r.category as CatalogAppRecord['category'],
      authType: r.auth_type as CatalogAppRecord['authType'],
      description: String(r.description),
      permissionsSummary: String(r.permissions_summary),
      scopes: JSON.parse(String(r.scopes_json || '[]')),
      defaultTools: JSON.parse(String(r.default_tools_json || '[]')),
      envVarName: r.env_var_name ? String(r.env_var_name) : null,
      oauthAuthorizeUrl: r.oauth_authorize_url ? String(r.oauth_authorize_url) : null,
      docsNote: String(r.docs_note),
      isPopular: Number(r.is_popular) === 1,
    }));
  }

  getCatalogApp(appId: string): CatalogAppRecord | null {
    const row = this.db
      .prepare('SELECT * FROM app_catalog WHERE id = ?')
      .get(appId) as Record<string, unknown> | undefined;
    if (!row) return null;
    return {
      id: String(row.id),
      name: String(row.name),
      shortCode: String(row.short_code),
      category: row.category as CatalogAppRecord['category'],
      authType: row.auth_type as CatalogAppRecord['authType'],
      description: String(row.description),
      permissionsSummary: String(row.permissions_summary),
      scopes: JSON.parse(String(row.scopes_json || '[]')),
      defaultTools: JSON.parse(String(row.default_tools_json || '[]')),
      envVarName: row.env_var_name ? String(row.env_var_name) : null,
      oauthAuthorizeUrl: row.oauth_authorize_url ? String(row.oauth_authorize_url) : null,
      docsNote: String(row.docs_note),
      isPopular: Number(row.is_popular) === 1,
    };
  }

  // -------------------------------------------------------------------------
  // Encrypted Credentials (AES-256-GCM)
  // -------------------------------------------------------------------------

  saveEncryptedCredential(
    userId: string,
    connectionId: string,
    credentialKey: string,
    plaintext: string
  ): void {
    const blob = encryptSecret(plaintext);
    const now = new Date().toISOString();
    const id = `cred-${crypto.randomUUID()}`;
    this.db
      .prepare(`
        INSERT INTO encrypted_credentials (
          id, user_id, connection_id, credential_key, ciphertext, iv, auth_tag, key_version, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(user_id, connection_id, credential_key) DO UPDATE SET
          ciphertext = excluded.ciphertext,
          iv = excluded.iv,
          auth_tag = excluded.auth_tag,
          key_version = excluded.key_version,
          updated_at = excluded.updated_at
      `)
      .run(
        id,
        userId,
        connectionId,
        credentialKey,
        blob.ciphertext,
        blob.iv,
        blob.authTag,
        blob.keyVersion,
        now,
        now
      );
  }

  getDecryptedCredential(
    userId: string,
    connectionId: string,
    credentialKey: string
  ): string | null {
    const row = this.db
      .prepare(
        'SELECT ciphertext, iv, auth_tag FROM encrypted_credentials WHERE user_id = ? AND connection_id = ? AND credential_key = ?'
      )
      .get(userId, connectionId, credentialKey) as
      | { ciphertext: string; iv: string; auth_tag: string }
      | undefined;
    if (!row) return null;
    try {
      return decryptSecret({
        ciphertext: row.ciphertext,
        iv: row.iv,
        authTag: row.auth_tag,
      });
    } catch {
      return null;
    }
  }

  hasEncryptedCredential(userId: string, connectionId: string, credentialKey: string): boolean {
    const row = this.db
      .prepare(
        'SELECT id FROM encrypted_credentials WHERE user_id = ? AND connection_id = ? AND credential_key = ?'
      )
      .get(userId, connectionId, credentialKey);
    return Boolean(row);
  }

  deleteCredentialsForConnection(userId: string, connectionId: string): void {
    this.db
      .prepare('DELETE FROM encrypted_credentials WHERE user_id = ? AND connection_id = ?')
      .run(userId, connectionId);
  }

  // -------------------------------------------------------------------------
  // User Connections & Tool Permissions
  // -------------------------------------------------------------------------

  private mapConnection(r: Record<string, unknown>): UserConnectionRecord {
    return {
      id: String(r.id),
      userId: String(r.user_id),
      appId: String(r.app_id),
      status: r.status as UserConnectionRecord['status'],
      authMethod: String(r.auth_method),
      accountLabel: String(r.account_label),
      permissions: JSON.parse(String(r.permissions_json || '[]')),
      config: JSON.parse(String(r.config_json || '{}')),
      lastConnectedAt: String(r.last_connected_at),
      lastSyncedAt: r.last_synced_at ? String(r.last_synced_at) : null,
      lastExecutedAt: r.last_executed_at ? String(r.last_executed_at) : null,
      expiresAt: r.expires_at ? String(r.expires_at) : null,
    };
  }

  listConnections(userId: string): UserConnectionRecord[] {
    const rows = this.db
      .prepare('SELECT * FROM user_connections WHERE user_id = ? ORDER BY last_connected_at DESC')
      .all(userId) as Array<Record<string, unknown>>;
    return rows.map((r) => this.mapConnection(r));
  }

  getConnection(userId: string, appId: string): UserConnectionRecord | null {
    const row = this.db
      .prepare('SELECT * FROM user_connections WHERE user_id = ? AND app_id = ?')
      .get(userId, appId) as Record<string, unknown> | undefined;
    return row ? this.mapConnection(row) : null;
  }

  upsertConnection(params: {
    userId: string;
    appId: string;
    status: UserConnectionRecord['status'];
    authMethod: string;
    accountLabel: string;
    permissions: string[];
    config?: Record<string, unknown>;
    expiresAt?: string | null;
  }): UserConnectionRecord {
    const now = new Date().toISOString();
    const existing = this.getConnection(params.userId, params.appId);
    const id = existing?.id ?? `conn-${crypto.randomUUID()}`;
    this.db
      .prepare(`
        INSERT INTO user_connections (
          id, user_id, app_id, status, auth_method, account_label, permissions_json, config_json,
          last_connected_at, last_synced_at, expires_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(user_id, app_id) DO UPDATE SET
          status = excluded.status,
          auth_method = excluded.auth_method,
          account_label = excluded.account_label,
          permissions_json = excluded.permissions_json,
          config_json = excluded.config_json,
          last_connected_at = excluded.last_connected_at,
          last_synced_at = excluded.last_synced_at,
          expires_at = excluded.expires_at
      `)
      .run(
        id,
        params.userId,
        params.appId,
        params.status,
        params.authMethod,
        params.accountLabel,
        JSON.stringify(params.permissions),
        JSON.stringify(params.config ?? existing?.config ?? {}),
        now,
        now,
        params.expiresAt ?? null
      );

    // Ensure catalog default tools exist for this connection
    const app = this.getCatalogApp(params.appId);
    if (app) {
      const insertTool = this.db.prepare(`
        INSERT INTO tool_permissions (
          id, user_id, connection_id, app_id, tool_name, permission, enabled, description, schema_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(user_id, app_id, tool_name) DO UPDATE SET
          connection_id = excluded.connection_id,
          description = excluded.description
      `);
      for (const tool of app.defaultTools) {
        insertTool.run(
          `tp-${crypto.randomUUID()}`,
          params.userId,
          id,
          params.appId,
          tool.name,
          tool.permission,
          tool.defaultEnabled ? 1 : 0,
          tool.description,
          JSON.stringify({ type: 'object', properties: {} })
        );
      }
    }

    return this.getConnection(params.userId, params.appId)!;
  }

  disconnectConnection(userId: string, appId: string): boolean {
    const existing = this.getConnection(userId, appId);
    if (!existing) return false;
    this.db
      .prepare("UPDATE user_connections SET status = 'disconnected' WHERE user_id = ? AND app_id = ?")
      .run(userId, appId);
    this.db
      .prepare('UPDATE tool_permissions SET enabled = 0 WHERE user_id = ? AND app_id = ?')
      .run(userId, appId);
    this.deleteCredentialsForConnection(userId, existing.id);
    if (appId === 'telegram') {
      this.db
        .prepare("UPDATE telegram_config SET status = 'disconnected' WHERE user_id = ?")
        .run(userId);
    }
    return true;
  }

  touchConnectionSync(userId: string, appId: string): void {
    this.db
      .prepare('UPDATE user_connections SET last_synced_at = ? WHERE user_id = ? AND app_id = ?')
      .run(new Date().toISOString(), userId, appId);
  }

  touchConnectionExecuted(userId: string, appId: string): void {
    this.db
      .prepare('UPDATE user_connections SET last_executed_at = ? WHERE user_id = ? AND app_id = ?')
      .run(new Date().toISOString(), userId, appId);
  }

  listToolPermissions(userId: string, appId?: string): ToolPermissionRecord[] {
    const rows = appId
      ? (this.db
          .prepare('SELECT * FROM tool_permissions WHERE user_id = ? AND app_id = ? ORDER BY tool_name ASC')
          .all(userId, appId) as Array<Record<string, unknown>>)
      : (this.db
          .prepare('SELECT * FROM tool_permissions WHERE user_id = ? ORDER BY app_id ASC, tool_name ASC')
          .all(userId) as Array<Record<string, unknown>>);

    return rows.map((r) => ({
      id: String(r.id),
      userId: String(r.user_id),
      connectionId: String(r.connection_id),
      appId: String(r.app_id),
      toolName: String(r.tool_name),
      permission: r.permission as ToolPermissionRecord['permission'],
      enabled: Number(r.enabled) === 1,
      description: String(r.description),
      schema: JSON.parse(String(r.schema_json || '{}')),
    }));
  }

  setToolEnabled(userId: string, appId: string, toolName: string, enabled: boolean): boolean {
    const res = this.db
      .prepare(
        'UPDATE tool_permissions SET enabled = ? WHERE user_id = ? AND app_id = ? AND tool_name = ?'
      )
      .run(enabled ? 1 : 0, userId, appId, toolName);
    return Number(res.changes) > 0;
  }

  // -------------------------------------------------------------------------
  // OAuth Sessions
  // -------------------------------------------------------------------------

  createOAuthSession(params: {
    state: string;
    userId: string;
    appId: string;
    codeVerifier: string;
    redirectUri: string;
    scopes: string[];
    expiresAt: string;
  }): void {
    this.db
      .prepare(`
        INSERT INTO oauth_sessions (state, user_id, app_id, code_verifier, redirect_uri, scopes_json, status, created_at, expires_at)
        VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, ?)
      `)
      .run(
        params.state,
        params.userId,
        params.appId,
        params.codeVerifier,
        params.redirectUri,
        JSON.stringify(params.scopes),
        new Date().toISOString(),
        params.expiresAt
      );
  }

  consumeOAuthSession(state: string): {
    state: string;
    userId: string;
    appId: string;
    codeVerifier: string;
    redirectUri: string;
    scopes: string[];
    expiresAt: string;
  } | null {
    const row = this.db
      .prepare("SELECT * FROM oauth_sessions WHERE state = ? AND status = 'pending'")
      .get(state) as Record<string, unknown> | undefined;
    if (!row) return null;
    this.db.prepare("UPDATE oauth_sessions SET status = 'used' WHERE state = ?").run(state);
    return {
      state: String(row.state),
      userId: String(row.user_id),
      appId: String(row.app_id),
      codeVerifier: String(row.code_verifier),
      redirectUri: String(row.redirect_uri),
      scopes: JSON.parse(String(row.scopes_json || '[]')),
      expiresAt: String(row.expires_at),
    };
  }

  // -------------------------------------------------------------------------
  // Broker & Exchange Accounts
  // -------------------------------------------------------------------------

  upsertBrokerAccount(params: {
    connectionId: string;
    userId: string;
    brokerId: string;
    accountMode: 'demo' | 'live';
    accountNumber: string;
    serverName: string;
    currency: string;
    leverage: string;
    balance: number;
    equity: number;
    usedMargin: number;
    freeMargin: number;
    marginLevelPct: number;
    unrealizedPnl: number;
    bridgeHealth: string;
    bridgeMode: string;
    positions: unknown[];
    orders: unknown[];
    history: unknown[];
    metadata?: Record<string, unknown>;
  }): void {
    const id = `brk-${params.brokerId}`;
    const now = new Date().toISOString();
    this.db
      .prepare(`
        INSERT INTO broker_accounts (
          id, connection_id, user_id, broker_id, account_mode, account_number, server_name, currency, leverage,
          balance, equity, used_margin, free_margin, margin_level_pct, unrealized_pnl,
          bridge_health, bridge_mode, positions_json, orders_json, history_json, metadata_json, last_sync_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(user_id, broker_id) DO UPDATE SET
          connection_id = excluded.connection_id,
          account_mode = excluded.account_mode,
          account_number = excluded.account_number,
          server_name = excluded.server_name,
          currency = excluded.currency,
          leverage = excluded.leverage,
          balance = excluded.balance,
          equity = excluded.equity,
          used_margin = excluded.used_margin,
          free_margin = excluded.free_margin,
          margin_level_pct = excluded.margin_level_pct,
          unrealized_pnl = excluded.unrealized_pnl,
          bridge_health = excluded.bridge_health,
          bridge_mode = excluded.bridge_mode,
          positions_json = excluded.positions_json,
          orders_json = excluded.orders_json,
          history_json = excluded.history_json,
          metadata_json = excluded.metadata_json,
          last_sync_at = excluded.last_sync_at
      `)
      .run(
        id,
        params.connectionId,
        params.userId,
        params.brokerId,
        params.accountMode,
        params.accountNumber,
        params.serverName,
        params.currency,
        params.leverage,
        params.balance,
        params.equity,
        params.usedMargin,
        params.freeMargin,
        params.marginLevelPct,
        params.unrealizedPnl,
        params.bridgeHealth,
        params.bridgeMode,
        JSON.stringify(params.positions),
        JSON.stringify(params.orders),
        JSON.stringify(params.history),
        JSON.stringify(params.metadata ?? {}),
        now
      );
  }

  getBrokerAccount(userId: string, brokerId: string): Record<string, unknown> | null {
    const r = this.db
      .prepare('SELECT * FROM broker_accounts WHERE user_id = ? AND broker_id = ?')
      .get(userId, brokerId) as Record<string, unknown> | undefined;
    if (!r) return null;
    return {
      ...r,
      positions: JSON.parse(String(r.positions_json || '[]')),
      orders: JSON.parse(String(r.orders_json || '[]')),
      history: JSON.parse(String(r.history_json || '[]')),
      metadata: JSON.parse(String(r.metadata_json || '{}')),
    };
  }

  listBrokerAccounts(userId: string): Array<Record<string, unknown>> {
    const rows = this.db
      .prepare('SELECT * FROM broker_accounts WHERE user_id = ? ORDER BY last_sync_at DESC')
      .all(userId) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      ...r,
      positions: JSON.parse(String(r.positions_json || '[]')),
      orders: JSON.parse(String(r.orders_json || '[]')),
      history: JSON.parse(String(r.history_json || '[]')),
      metadata: JSON.parse(String(r.metadata_json || '{}')),
    }));
  }

  upsertExchangeAccount(params: {
    connectionId: string;
    userId: string;
    exchangeId: string;
    accountMode: 'demo' | 'live';
    readOnly: boolean;
    executionEnabled: boolean;
    noWithdrawalVerified: boolean;
    currency: string;
    balance: number;
    equity: number;
    holdings: unknown[];
    positions: unknown[];
    orders: unknown[];
    history: unknown[];
  }): void {
    const id = `ex-${params.exchangeId}`;
    const now = new Date().toISOString();
    this.db
      .prepare(`
        INSERT INTO exchange_accounts (
          id, connection_id, user_id, exchange_id, account_mode, read_only, execution_enabled,
          no_withdrawal_verified, currency, balance, equity, holdings_json, positions_json, orders_json, history_json, last_sync_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(user_id, exchange_id) DO UPDATE SET
          connection_id = excluded.connection_id,
          account_mode = excluded.account_mode,
          read_only = excluded.read_only,
          execution_enabled = excluded.execution_enabled,
          no_withdrawal_verified = excluded.no_withdrawal_verified,
          currency = excluded.currency,
          balance = excluded.balance,
          equity = excluded.equity,
          holdings_json = excluded.holdings_json,
          positions_json = excluded.positions_json,
          orders_json = excluded.orders_json,
          history_json = excluded.history_json,
          last_sync_at = excluded.last_sync_at
      `)
      .run(
        id,
        params.connectionId,
        params.userId,
        params.exchangeId,
        params.accountMode,
        params.readOnly ? 1 : 0,
        params.executionEnabled ? 1 : 0,
        params.noWithdrawalVerified ? 1 : 0,
        params.currency,
        params.balance,
        params.equity,
        JSON.stringify(params.holdings),
        JSON.stringify(params.positions),
        JSON.stringify(params.orders),
        JSON.stringify(params.history),
        now
      );
  }

  getExchangeAccount(userId: string, exchangeId: string): Record<string, unknown> | null {
    const r = this.db
      .prepare('SELECT * FROM exchange_accounts WHERE user_id = ? AND exchange_id = ?')
      .get(userId, exchangeId) as Record<string, unknown> | undefined;
    if (!r) return null;
    return {
      ...r,
      readOnly: Number(r.read_only) === 1,
      executionEnabled: Number(r.execution_enabled) === 1,
      noWithdrawalVerified: Number(r.no_withdrawal_verified) === 1,
      holdings: JSON.parse(String(r.holdings_json || '[]')),
      positions: JSON.parse(String(r.positions_json || '[]')),
      orders: JSON.parse(String(r.orders_json || '[]')),
      history: JSON.parse(String(r.history_json || '[]')),
    };
  }

  listExchangeAccounts(userId: string): Array<Record<string, unknown>> {
    const rows = this.db
      .prepare('SELECT * FROM exchange_accounts WHERE user_id = ? ORDER BY last_sync_at DESC')
      .all(userId) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      ...r,
      readOnly: Number(r.read_only) === 1,
      executionEnabled: Number(r.execution_enabled) === 1,
      noWithdrawalVerified: Number(r.no_withdrawal_verified) === 1,
      holdings: JSON.parse(String(r.holdings_json || '[]')),
      positions: JSON.parse(String(r.positions_json || '[]')),
      orders: JSON.parse(String(r.orders_json || '[]')),
      history: JSON.parse(String(r.history_json || '[]')),
    }));
  }

  upsertTradingSymbolMetadata(params: {
    userId: string;
    connectionId: string;
    symbol: string;
    contractSize: number;
    minLot: number;
    lotStep: number;
    digits: number;
    spread: number;
  }): void {
    this.db
      .prepare(`
        INSERT INTO trading_account_metadata (
          id, user_id, connection_id, symbol, contract_size, min_lot, lot_step, digits, spread, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(connection_id, symbol) DO UPDATE SET
          contract_size = excluded.contract_size,
          min_lot = excluded.min_lot,
          lot_step = excluded.lot_step,
          digits = excluded.digits,
          spread = excluded.spread,
          updated_at = excluded.updated_at
      `)
      .run(
        `sym-${crypto.randomUUID()}`,
        params.userId,
        params.connectionId,
        params.symbol,
        params.contractSize,
        params.minLot,
        params.lotStep,
        params.digits,
        params.spread,
        new Date().toISOString()
      );
  }

  // -------------------------------------------------------------------------
  // MCP Servers & Discovered Tools
  // -------------------------------------------------------------------------

  private mapMcpServer(r: Record<string, unknown>): McpServerRecord {
    return {
      id: String(r.id),
      userId: String(r.user_id),
      name: String(r.name),
      serverUrl: String(r.server_url),
      transport: r.transport as McpServerRecord['transport'],
      authType: r.auth_type as McpServerRecord['authType'],
      status: r.status as McpServerRecord['status'],
      healthStatus: r.health_status as McpServerRecord['healthStatus'],
      lastHealthCheckAt: r.last_health_check_at ? String(r.last_health_check_at) : null,
      protocolVersion: r.protocol_version ? String(r.protocol_version) : null,
      serverInfo: JSON.parse(String(r.server_info_json || '{}')),
      command: r.command ? String(r.command) : null,
      args: r.args_json ? JSON.parse(String(r.args_json)) : [],
      cwd: r.cwd ? String(r.cwd) : null,
      createdAt: String(r.created_at),
    };
  }

  createOrUpdateMcpServer(params: {
    id?: string;
    userId: string;
    name: string;
    serverUrl: string;
    transport: 'streamable-http' | 'sse' | 'stdio';
    authType: 'none' | 'bearer' | 'api_key' | 'oauth2';
    status?: McpServerRecord['status'];
    healthStatus?: McpServerRecord['healthStatus'];
    protocolVersion?: string | null;
    serverInfo?: Record<string, unknown>;
    command?: string | null;
    args?: string[];
    cwd?: string | null;
  }): McpServerRecord {
    const id = params.id ?? `mcp-${crypto.randomUUID()}`;
    const now = new Date().toISOString();
    this.db
      .prepare(`
        INSERT INTO mcp_servers (
          id, user_id, name, server_url, transport, auth_type, status, health_status,
          last_health_check_at, protocol_version, server_info_json, command, args_json, cwd, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          name = excluded.name,
          server_url = excluded.server_url,
          transport = excluded.transport,
          auth_type = excluded.auth_type,
          status = excluded.status,
          health_status = excluded.health_status,
          last_health_check_at = excluded.last_health_check_at,
          protocol_version = excluded.protocol_version,
          server_info_json = excluded.server_info_json,
          command = excluded.command,
          args_json = excluded.args_json,
          cwd = excluded.cwd
      `)
      .run(
        id,
        params.userId,
        params.name,
        params.serverUrl,
        params.transport,
        params.authType,
        params.status ?? 'disconnected',
        params.healthStatus ?? 'unknown',
        now,
        params.protocolVersion ?? null,
        JSON.stringify(params.serverInfo ?? {}),
        params.command ?? null,
        JSON.stringify(params.args ?? []),
        params.cwd ?? null,
        now
      );
    return this.getMcpServer(params.userId, id)!;
  }

  getMcpServer(userId: string, serverId: string): McpServerRecord | null {
    const r = this.db
      .prepare('SELECT * FROM mcp_servers WHERE user_id = ? AND id = ?')
      .get(userId, serverId) as Record<string, unknown> | undefined;
    return r ? this.mapMcpServer(r) : null;
  }

  listMcpServers(userId: string): McpServerRecord[] {
    const rows = this.db
      .prepare('SELECT * FROM mcp_servers WHERE user_id = ? ORDER BY created_at DESC')
      .all(userId) as Array<Record<string, unknown>>;
    return rows.map((r) => this.mapMcpServer(r));
  }

  updateMcpServerStatus(
    userId: string,
    serverId: string,
    patch: {
      status?: McpServerRecord['status'];
      healthStatus?: McpServerRecord['healthStatus'];
      protocolVersion?: string | null;
      serverInfo?: Record<string, unknown>;
    }
  ): void {
    const cur = this.getMcpServer(userId, serverId);
    if (!cur) return;
    this.db
      .prepare(`
        UPDATE mcp_servers SET
          status = ?, health_status = ?, last_health_check_at = ?, protocol_version = ?, server_info_json = ?
        WHERE user_id = ? AND id = ?
      `)
      .run(
        patch.status ?? cur.status,
        patch.healthStatus ?? cur.healthStatus,
        new Date().toISOString(),
        patch.protocolVersion !== undefined ? patch.protocolVersion : cur.protocolVersion,
        JSON.stringify(patch.serverInfo ?? cur.serverInfo),
        userId,
        serverId
      );
  }

  deleteMcpServer(userId: string, serverId: string): boolean {
    const existing = this.getMcpServer(userId, serverId);
    if (!existing) return false;
    this.db
      .prepare('DELETE FROM mcp_discovered_tools WHERE user_id = ? AND server_id = ?')
      .run(userId, serverId);
    this.deleteCredentialsForConnection(userId, serverId);
    this.db.prepare('DELETE FROM mcp_servers WHERE user_id = ? AND id = ?').run(userId, serverId);
    return true;
  }

  replaceMcpTools(
    userId: string,
    serverId: string,
    tools: Array<{
      toolName: string;
      description: string;
      inputSchema: Record<string, unknown>;
      permission?: 'read' | 'write' | 'execute';
    }>
  ): McpDiscoveredToolRecord[] {
    const existing = new Map(
      this.listMcpTools(userId, serverId).map((t) => [t.toolName, t.enabled])
    );
    this.db
      .prepare('DELETE FROM mcp_discovered_tools WHERE user_id = ? AND server_id = ?')
      .run(userId, serverId);
    const now = new Date().toISOString();
    const stmt = this.db.prepare(`
      INSERT INTO mcp_discovered_tools (
        id, server_id, user_id, tool_name, description, input_schema_json, permission, enabled, discovered_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const tool of tools) {
      const inferPerm: 'read' | 'write' | 'execute' =
        tool.permission ??
        (/(order|trade|execute|place|buy|sell|close_position)/i.test(tool.toolName)
          ? 'execute'
          : /(send|post|create|update|notify|write|alert)/i.test(tool.toolName)
          ? 'write'
          : 'read');
      const prevEnabled = existing.get(tool.toolName);
      const enabled = prevEnabled !== undefined ? prevEnabled : inferPerm !== 'execute';
      stmt.run(
        `mcpt-${crypto.randomUUID()}`,
        serverId,
        userId,
        tool.toolName,
        tool.description || '',
        JSON.stringify(tool.inputSchema || {}),
        inferPerm,
        enabled ? 1 : 0,
        now
      );
    }
    return this.listMcpTools(userId, serverId);
  }

  listMcpTools(userId: string, serverId?: string): McpDiscoveredToolRecord[] {
    const rows = serverId
      ? (this.db
          .prepare('SELECT * FROM mcp_discovered_tools WHERE user_id = ? AND server_id = ? ORDER BY tool_name ASC')
          .all(userId, serverId) as Array<Record<string, unknown>>)
      : (this.db
          .prepare('SELECT * FROM mcp_discovered_tools WHERE user_id = ? ORDER BY server_id ASC, tool_name ASC')
          .all(userId) as Array<Record<string, unknown>>);

    return rows.map((r) => ({
      id: String(r.id),
      serverId: String(r.server_id),
      userId: String(r.user_id),
      toolName: String(r.tool_name),
      description: String(r.description),
      inputSchema: JSON.parse(String(r.input_schema_json || '{}')),
      permission: r.permission as McpDiscoveredToolRecord['permission'],
      enabled: Number(r.enabled) === 1,
      discoveredAt: String(r.discovered_at),
    }));
  }

  setMcpToolEnabled(
    userId: string,
    serverId: string,
    toolName: string,
    enabled: boolean
  ): boolean {
    const res = this.db
      .prepare(
        'UPDATE mcp_discovered_tools SET enabled = ? WHERE user_id = ? AND server_id = ? AND tool_name = ?'
      )
      .run(enabled ? 1 : 0, userId, serverId, toolName);
    return Number(res.changes) > 0;
  }

  setMcpToolPermission(
    userId: string,
    serverId: string,
    toolName: string,
    permission: McpDiscoveredToolRecord['permission']
  ): boolean {
    const res = this.db
      .prepare(
        'UPDATE mcp_discovered_tools SET permission = ? WHERE user_id = ? AND server_id = ? AND tool_name = ?'
      )
      .run(permission, userId, serverId, toolName);
    return Number(res.changes) > 0;
  }

  // -------------------------------------------------------------------------
  // Telegram Config & Delivery Logs
  // -------------------------------------------------------------------------

  getTelegramConfig(userId: string): TelegramConfigRecord {
    const row = this.db
      .prepare('SELECT * FROM telegram_config WHERE user_id = ?')
      .get(userId) as Record<string, unknown> | undefined;
    if (!row) {
      const defaults: TelegramConfigRecord = {
        userId,
        botUsername: '',
        chatId: process.env.TELEGRAM_CHAT_ID?.trim() || '',
        allowedUserIds: (process.env.TELEGRAM_ALLOWED_USER_IDS || '')
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        notifications: {
          opportunity_detected: true,
          ai_analysis_completed: true,
          trade_proposed: true,
          trade_approved: true,
          trade_rejected: true,
          trade_executed: true,
          position_closed: true,
          stop_loss_hit: true,
          take_profit_hit: true,
          risk_limit_reached: true,
          system_error: true,
          daily_summary: true,
        },
        interactiveApprovals: true,
        status: 'disconnected',
        lastTestedAt: null,
        webhookSecret: crypto.randomBytes(16).toString('hex'),
      };
      this.saveTelegramConfig(defaults);
      return defaults;
    }
    return {
      userId: String(row.user_id),
      botUsername: String(row.bot_username || ''),
      chatId: String(row.chat_id || ''),
      allowedUserIds: JSON.parse(String(row.allowed_user_ids_json || '[]')),
      notifications: JSON.parse(String(row.notifications_json || '{}')),
      interactiveApprovals: Number(row.interactive_approvals) === 1,
      status: row.status as TelegramConfigRecord['status'],
      lastTestedAt: row.last_tested_at ? String(row.last_tested_at) : null,
      webhookSecret: String(row.webhook_secret || ''),
    };
  }

  saveTelegramConfig(cfg: TelegramConfigRecord): void {
    this.db
      .prepare(`
        INSERT INTO telegram_config (
          user_id, bot_username, chat_id, allowed_user_ids_json, notifications_json,
          interactive_approvals, status, last_tested_at, webhook_secret
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(user_id) DO UPDATE SET
          bot_username = excluded.bot_username,
          chat_id = excluded.chat_id,
          allowed_user_ids_json = excluded.allowed_user_ids_json,
          notifications_json = excluded.notifications_json,
          interactive_approvals = excluded.interactive_approvals,
          status = excluded.status,
          last_tested_at = excluded.last_tested_at,
          webhook_secret = excluded.webhook_secret
      `)
      .run(
        cfg.userId,
        cfg.botUsername,
        cfg.chatId,
        JSON.stringify(cfg.allowedUserIds),
        JSON.stringify(cfg.notifications),
        cfg.interactiveApprovals ? 1 : 0,
        cfg.status,
        cfg.lastTestedAt,
        cfg.webhookSecret
      );
  }

  logTelegramDelivery(params: {
    userId: string;
    eventType: string;
    chatId: string;
    messagePreview: string;
    status: 'sent' | 'failed' | 'skipped';
    telegramMessageId?: string | null;
    errorMessage?: string | null;
  }): void {
    this.db
      .prepare(`
        INSERT INTO telegram_delivery_logs (
          id, user_id, event_type, chat_id, message_preview, status, telegram_message_id, error_message, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        `tg-${crypto.randomUUID()}`,
        params.userId,
        params.eventType,
        params.chatId,
        String(redactSecrets(params.messagePreview)).slice(0, 400),
        params.status,
        params.telegramMessageId ?? null,
        params.errorMessage ? String(redactSecrets(params.errorMessage)) : null,
        new Date().toISOString()
      );
  }

  listTelegramDeliveryLogs(userId: string, limit = 50): Array<Record<string, unknown>> {
    return this.db
      .prepare(
        'SELECT * FROM telegram_delivery_logs WHERE user_id = ? ORDER BY created_at DESC LIMIT ?'
      )
      .all(userId, limit) as Array<Record<string, unknown>>;
  }

  // -------------------------------------------------------------------------
  // TradingView Subscriptions & Webhook Events
  // -------------------------------------------------------------------------

  listTradingViewSubscriptions(userId: string): Array<Record<string, unknown>> {
    const rows = this.db
      .prepare('SELECT * FROM tradingview_subscriptions WHERE user_id = ? ORDER BY created_at DESC')
      .all(userId) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      userId: String(r.user_id),
      name: String(r.name),
      symbolFilter: String(r.symbol_filter),
      timeframeFilter: String(r.timeframe_filter),
      autoAnalyze: Number(r.auto_analyze) === 1,
      forwardTelegram: Number(r.forward_telegram) === 1,
      stageApproval: Number(r.stage_approval) === 1,
      active: Number(r.active) === 1,
      createdAt: String(r.created_at),
    }));
  }

  createTradingViewSubscription(params: {
    userId: string;
    name: string;
    symbolFilter?: string;
    timeframeFilter?: string;
    autoAnalyze?: boolean;
    forwardTelegram?: boolean;
    stageApproval?: boolean;
  }): Record<string, unknown> {
    const id = `tvsub-${crypto.randomUUID()}`;
    const now = new Date().toISOString();
    this.db
      .prepare(`
        INSERT INTO tradingview_subscriptions (
          id, user_id, name, symbol_filter, timeframe_filter, auto_analyze, forward_telegram, stage_approval, active, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
      `)
      .run(
        id,
        params.userId,
        params.name,
        params.symbolFilter || '*',
        params.timeframeFilter || '*',
        params.autoAnalyze === false ? 0 : 1,
        params.forwardTelegram === false ? 0 : 1,
        params.stageApproval === false ? 0 : 1,
        now
      );
    return {
      id,
      userId: params.userId,
      name: params.name,
      symbolFilter: params.symbolFilter || '*',
      timeframeFilter: params.timeframeFilter || '*',
      autoAnalyze: params.autoAnalyze !== false,
      forwardTelegram: params.forwardTelegram !== false,
      stageApproval: params.stageApproval !== false,
      active: true,
      createdAt: now,
    };
  }

  recordWebhookEvent(event: Omit<WebhookEventRecord, 'id' | 'receivedAt'>): WebhookEventRecord {
    const id = `wh-${crypto.randomUUID()}`;
    const receivedAt = new Date().toISOString();
    const safePayload = redactSecrets(event.payload) as Record<string, unknown>;
    this.db
      .prepare(`
        INSERT INTO webhook_events (
          id, user_id, source, verified, symbol, timeframe, signal_type, indicator, price,
          payload_json, ai_summary, approval_id, status, received_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        id,
        event.userId,
        event.source,
        event.verified ? 1 : 0,
        event.symbol,
        event.timeframe,
        event.signalType,
        event.indicator,
        event.price,
        JSON.stringify(safePayload),
        event.aiSummary,
        event.approvalId,
        event.status,
        receivedAt
      );
    return { ...event, payload: safePayload, id, receivedAt };
  }

  listWebhookEvents(userId: string, source?: string, limit = 50): WebhookEventRecord[] {
    const rows = source
      ? (this.db
          .prepare(
            'SELECT * FROM webhook_events WHERE user_id = ? AND source = ? ORDER BY received_at DESC LIMIT ?'
          )
          .all(userId, source, limit) as Array<Record<string, unknown>>)
      : (this.db
          .prepare('SELECT * FROM webhook_events WHERE user_id = ? ORDER BY received_at DESC LIMIT ?')
          .all(userId, limit) as Array<Record<string, unknown>>);

    return rows.map((r) => ({
      id: String(r.id),
      userId: String(r.user_id),
      source: String(r.source),
      verified: Number(r.verified) === 1,
      symbol: String(r.symbol),
      timeframe: String(r.timeframe),
      signalType: String(r.signal_type),
      indicator: String(r.indicator),
      price: r.price !== null && r.price !== undefined ? Number(r.price) : null,
      payload: JSON.parse(String(r.payload_json || '{}')),
      aiSummary: r.ai_summary ? String(r.ai_summary) : null,
      approvalId: r.approval_id ? String(r.approval_id) : null,
      status: String(r.status),
      receivedAt: String(r.received_at),
    }));
  }

  // -------------------------------------------------------------------------
  // Risk Config & Trade Approvals
  // -------------------------------------------------------------------------

  getRiskConfig(userId: string): RiskConfigRecord {
    const row = this.db
      .prepare('SELECT * FROM risk_configs WHERE user_id = ?')
      .get(userId) as Record<string, unknown> | undefined;
    if (!row) {
      const now = new Date().toISOString();
      this.db
        .prepare('INSERT INTO risk_configs (user_id, updated_at) VALUES (?, ?)')
        .run(userId, now);
      return this.getRiskConfig(userId);
    }
    return {
      userId: String(row.user_id),
      paperModeOnly: Number(row.paper_mode_only) === 1,
      liveExecutionAuthorized: Number(row.live_execution_authorized) === 1,
      manualApprovalRequired: Number(row.manual_approval_required) === 1,
      readOnlyDefault: Number(row.read_only_default) === 1,
      noWithdrawalEnforced: Number(row.no_withdrawal_enforced) === 1,
      killSwitchActive: Number(row.kill_switch_active) === 1,
      maxRiskPerTradePct: Number(row.max_risk_per_trade_pct),
      maxDailyLossPct: Number(row.max_daily_loss_pct),
      maxDrawdownPct: Number(row.max_drawdown_pct),
      maxOpenPositions: Number(row.max_open_positions),
      maxPositionSizeUsd: Number(row.max_position_size_usd),
      maxLeverage: Number(row.max_leverage),
      minRiskReward: Number(row.min_risk_reward),
      mandatoryStopLoss: Number(row.mandatory_stop_loss) === 1,
      tradingHoursWindow: String(row.trading_hours_window),
      dailyRealizedLossUsd: Number(row.daily_realized_loss_usd),
      accountDrawdownPct: Number(row.account_drawdown_pct),
      updatedAt: String(row.updated_at),
    };
  }

  updateRiskConfig(userId: string, patch: Partial<RiskConfigRecord>): RiskConfigRecord {
    const cur = this.getRiskConfig(userId);
    const next: RiskConfigRecord = {
      ...cur,
      ...patch,
      userId,
      // Always enforce no-withdrawal invariant
      noWithdrawalEnforced: true,
      updatedAt: new Date().toISOString(),
    };
    this.db
      .prepare(`
        UPDATE risk_configs SET
          paper_mode_only = ?,
          live_execution_authorized = ?,
          manual_approval_required = ?,
          read_only_default = ?,
          no_withdrawal_enforced = ?,
          kill_switch_active = ?,
          max_risk_per_trade_pct = ?,
          max_daily_loss_pct = ?,
          max_drawdown_pct = ?,
          max_open_positions = ?,
          max_position_size_usd = ?,
          max_leverage = ?,
          min_risk_reward = ?,
          mandatory_stop_loss = ?,
          trading_hours_window = ?,
          daily_realized_loss_usd = ?,
          account_drawdown_pct = ?,
          updated_at = ?
        WHERE user_id = ?
      `)
      .run(
        next.paperModeOnly ? 1 : 0,
        next.liveExecutionAuthorized ? 1 : 0,
        next.manualApprovalRequired ? 1 : 0,
        next.readOnlyDefault ? 1 : 0,
        1,
        next.killSwitchActive ? 1 : 0,
        next.maxRiskPerTradePct,
        next.maxDailyLossPct,
        next.maxDrawdownPct,
        next.maxOpenPositions,
        next.maxPositionSizeUsd,
        next.maxLeverage,
        next.minRiskReward,
        next.mandatoryStopLoss ? 1 : 0,
        next.tradingHoursWindow,
        next.dailyRealizedLossUsd,
        next.accountDrawdownPct,
        next.updatedAt,
        userId
      );
    return next;
  }

  private mapApproval(r: Record<string, unknown>): TradeApprovalRecord {
    return {
      id: String(r.id),
      userId: String(r.user_id),
      connectionId: String(r.connection_id),
      appId: String(r.app_id),
      symbol: String(r.symbol),
      direction: r.direction as 'BUY' | 'SELL',
      orderType: r.order_type as 'MARKET' | 'LIMIT' | 'STOP',
      quantity: Number(r.quantity),
      entryPrice: Number(r.entry_price),
      stopLoss: Number(r.stop_loss),
      takeProfit: Number(r.take_profit),
      riskPct: Number(r.risk_pct),
      riskReward: String(r.risk_reward),
      mode: r.mode as 'paper' | 'live',
      rationale: String(r.rationale),
      idempotencyKey: String(r.idempotency_key),
      status: r.status as TradeApprovalRecord['status'],
      riskCheck: JSON.parse(String(r.risk_check_json || '{}')),
      approvedBy: r.approved_by ? String(r.approved_by) : null,
      executionResult: r.execution_result_json
        ? JSON.parse(String(r.execution_result_json))
        : null,
      createdAt: String(r.created_at),
      resolvedAt: r.resolved_at ? String(r.resolved_at) : null,
    };
  }

  createTradeApproval(
    params: Omit<TradeApprovalRecord, 'id' | 'createdAt' | 'resolvedAt' | 'approvedBy' | 'executionResult'>
  ): TradeApprovalRecord {
    const id = `appr-${crypto.randomUUID().slice(0, 12)}`;
    const now = new Date().toISOString();
    this.db
      .prepare(`
        INSERT INTO trade_approvals (
          id, user_id, connection_id, app_id, symbol, direction, order_type, quantity,
          entry_price, stop_loss, take_profit, risk_pct, risk_reward, mode, rationale,
          idempotency_key, status, risk_check_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        id,
        params.userId,
        params.connectionId,
        params.appId,
        params.symbol,
        params.direction,
        params.orderType,
        params.quantity,
        params.entryPrice,
        params.stopLoss,
        params.takeProfit,
        params.riskPct,
        params.riskReward,
        params.mode,
        params.rationale,
        params.idempotencyKey,
        params.status,
        JSON.stringify(params.riskCheck),
        now
      );
    return this.getTradeApproval(params.userId, id)!;
  }

  getTradeApproval(userId: string, approvalId: string): TradeApprovalRecord | null {
    const row = this.db
      .prepare('SELECT * FROM trade_approvals WHERE user_id = ? AND id = ?')
      .get(userId, approvalId) as Record<string, unknown> | undefined;
    return row ? this.mapApproval(row) : null;
  }

  findApprovalByIdempotencyKey(userId: string, idempotencyKey: string): TradeApprovalRecord | null {
    const row = this.db
      .prepare('SELECT * FROM trade_approvals WHERE user_id = ? AND idempotency_key = ?')
      .get(userId, idempotencyKey) as Record<string, unknown> | undefined;
    return row ? this.mapApproval(row) : null;
  }

  listTradeApprovals(userId: string, limit = 50): TradeApprovalRecord[] {
    const rows = this.db
      .prepare('SELECT * FROM trade_approvals WHERE user_id = ? ORDER BY created_at DESC LIMIT ?')
      .all(userId, limit) as Array<Record<string, unknown>>;
    return rows.map((r) => this.mapApproval(r));
  }

  resolveTradeApproval(
    userId: string,
    approvalId: string,
    patch: {
      status: TradeApprovalRecord['status'];
      approvedBy?: string | null;
      executionResult?: Record<string, unknown> | null;
    }
  ): TradeApprovalRecord | null {
    const now = new Date().toISOString();
    this.db
      .prepare(`
        UPDATE trade_approvals SET
          status = ?,
          approved_by = COALESCE(?, approved_by),
          execution_result_json = COALESCE(?, execution_result_json),
          resolved_at = ?
        WHERE user_id = ? AND id = ?
      `)
      .run(
        patch.status,
        patch.approvedBy ?? null,
        patch.executionResult ? JSON.stringify(patch.executionResult) : null,
        now,
        userId,
        approvalId
      );
    return this.getTradeApproval(userId, approvalId);
  }

  // -------------------------------------------------------------------------
  // Tool Execution Logs & Audit Logs
  // -------------------------------------------------------------------------

  recordToolExecution(entry: Omit<ToolExecutionLogRecord, 'id' | 'executedAt'>): ToolExecutionLogRecord {
    const id = `tex-${crypto.randomUUID()}`;
    const executedAt = new Date().toISOString();
    const redactedArgs = redactSecrets(entry.argsRedacted);
    this.db
      .prepare(`
        INSERT INTO tool_execution_logs (
          id, user_id, app_id, connection_id, tool_name, args_redacted_json,
          status, duration_ms, result_summary, error_message, executed_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        id,
        entry.userId,
        entry.appId,
        entry.connectionId,
        entry.toolName,
        JSON.stringify(redactedArgs ?? {}),
        entry.status,
        entry.durationMs,
        String(redactSecrets(entry.resultSummary)).slice(0, 600),
        entry.errorMessage ? String(redactSecrets(entry.errorMessage)).slice(0, 400) : null,
        executedAt
      );
    return { ...entry, argsRedacted: redactedArgs, id, executedAt };
  }

  listToolExecutionLogs(userId: string, limit = 60): ToolExecutionLogRecord[] {
    const rows = this.db
      .prepare('SELECT * FROM tool_execution_logs WHERE user_id = ? ORDER BY executed_at DESC LIMIT ?')
      .all(userId, limit) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      userId: String(r.user_id),
      appId: String(r.app_id),
      connectionId: String(r.connection_id),
      toolName: String(r.tool_name),
      argsRedacted: JSON.parse(String(r.args_redacted_json || '{}')),
      status: r.status as ToolExecutionLogRecord['status'],
      durationMs: Number(r.duration_ms),
      resultSummary: String(r.result_summary),
      errorMessage: r.error_message ? String(r.error_message) : null,
      executedAt: String(r.executed_at),
    }));
  }

  recordAuditLog(params: {
    userId: string;
    actor: string;
    category: string;
    severity: 'info' | 'warning' | 'critical';
    action: string;
    details: string;
  }): void {
    this.db
      .prepare(`
        INSERT INTO audit_logs (id, user_id, actor, category, severity, action, details, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        `aud-${crypto.randomUUID()}`,
        params.userId,
        params.actor,
        params.category,
        params.severity,
        params.action,
        String(redactSecrets(params.details)).slice(0, 800),
        new Date().toISOString()
      );
  }

  listAuditLogs(userId: string, limit = 100): Array<Record<string, unknown>> {
    return this.db
      .prepare('SELECT * FROM audit_logs WHERE user_id = ? ORDER BY created_at DESC LIMIT ?')
      .all(userId, limit) as Array<Record<string, unknown>>;
  }
}

let singletonDb: LumaConnectDB | null = null;

export function getConnectDB(): LumaConnectDB {
  if (!singletonDb) {
    singletonDb = new LumaConnectDB();
  }
  return singletonDb;
}

export function getDatabase(): DatabaseSync {
  return getConnectDB().db;
}

export function auditLog(params: {
  eventType?: string;
  action?: string;
  severity?: 'info' | 'warn' | 'warning' | 'critical';
  details?: Record<string, unknown> | string;
  userId?: string;
  actor?: string;
  category?: string;
}): void {
  try {
    const db = getConnectDB();
    const mappedSeverity = params.severity === 'warn' ? 'warning' : (params.severity || 'info');
    db.recordAuditLog({
      userId: params.userId || 'system',
      actor: params.actor || 'luma_agent',
      category: params.category || 'system',
      severity: mappedSeverity,
      action: params.action || params.eventType || 'ACTION',
      details: typeof params.details === 'string' ? params.details : JSON.stringify(params.details || {}),
    });
  } catch {
    // Ignore audit logging errors during shutdown
  }
}

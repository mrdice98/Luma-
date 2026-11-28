import crypto from 'crypto';
import type { DatabaseSync } from 'node:sqlite';

export interface DiscoveredModelMeta {
  id: string;
  name?: string;
  providerId: string;
  contextWindow?: number;
  capabilities?: {
    vision?: boolean;
    reasoning?: boolean;
    tools?: boolean;
    streaming?: boolean;
  };
  pricingNote?: string;
}

export interface AiProviderRecord {
  id: string;
  userId: string;
  name: string;
  shortCode: string;
  baseUrl: string;
  authMode: string;
  envVarName: string;
  defaultModel: string;
  status: 'connected' | 'not_configured' | 'error';
  supportsDynamicDiscovery: boolean;
  discoveredModels: DiscoveredModelMeta[];
  lastError: string | null;
  lastCheckedAt: string | null;
  isCustom: boolean;
  updatedAt: string;
}

export interface AgentRecord {
  id: string;
  userId: string;
  name: string;
  role: string;
  description: string;
  color: string;
  accentColor: string;
  chassisStyle: string;
  status: string;
  expression: string;
  providerId: string;
  modelId: string;
  systemInstructions: string;
  allowedTools: string[];
  permissions: { read: boolean; write: boolean; execute: boolean };
  executionPermitted: boolean;
  isPaused: boolean;
  responsibilities: string[];
  tasksCompleted: number;
  updatedAt: string;
}

export interface ConversationRecord {
  id: string;
  userId: string;
  title: string;
  channelId: string;
  agentId: string;
  createdAt: string;
  updatedAt: string;
}

export interface ConversationMessageRecord {
  id: string;
  conversationId: string;
  userId: string;
  senderId: string;
  senderName: string;
  senderRole: string;
  senderColor: string;
  content: string;
  providerId: string | null;
  modelId: string | null;
  tokenUsage: { inputTokens?: number; outputTokens?: number; totalTokens?: number } | null;
  toolTraces: unknown[] | null;
  workflowSteps: unknown[] | null;
  recommendation: Record<string, unknown> | null;
  createdAt: string;
}

export interface AgentMemoryRecord {
  id: string;
  userId: string;
  agentId: string;
  category: string;
  title: string;
  content: string;
  confidence: number;
  status: 'active' | 'archived';
  source: string;
  createdAt: string;
  updatedAt: string;
}

export type AgentTaskStatus =
  | 'queued'
  | 'planning'
  | 'running'
  | 'waiting_approval'
  | 'completed'
  | 'failed'
  | 'cancelled';

export interface AgentTaskPlanStep {
  id: string;
  title: string;
  agentId: string;
  status: 'pending' | 'running' | 'completed' | 'failed' | 'skipped';
  detail?: string;
}

export interface AgentTaskRecord {
  id: string;
  userId: string;
  conversationId: string | null;
  agentId: string;
  title: string;
  prompt: string;
  status: AgentTaskStatus;
  plan: AgentTaskPlanStep[];
  currentStep: number;
  resultSummary: string | null;
  errorMessage: string | null;
  retryCount: number;
  maxRetries: number;
  requiresApproval: boolean;
  approvalId: string | null;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
}

export interface TradingBotRecord {
  id: string;
  userId: string;
  name: string;
  description: string;
  avatarColor: string;
  chassisStyle: string;
  status: 'running' | 'paused' | 'stopped' | 'error';
  marketCategory: string;
  instruments: string[];
  strategyId: string;
  strategyName: string;
  timeframe: string;
  indicators: string[];
  providerId: string;
  modelId: string;
  assignedAgentIds: string[];
  brokerId: string;
  tradingMode: 'paper' | 'live';
  riskPerTradePct: number;
  maxDailyLossPct: number;
  stopLossRequired: boolean;
  notificationsEnabled: boolean;
  schedule: string;
  demoPnl: number;
  winRate: number;
  totalTrades: number;
  lastSignalAt: string | null;
  lastRunAt: string | null;
  lastError: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PaperAccountRecord {
  userId: string;
  balance: number;
  initialBalance: number;
  realizedPnl: number;
  updatedAt: string;
}

export interface PaperPositionRecord {
  id: string;
  userId: string;
  symbol: string;
  side: 'BUY' | 'SELL';
  size: number;
  entryPrice: number;
  currentPrice: number;
  stopLoss: number;
  takeProfit: number;
  marginUsed: number;
  unrealizedPnl: number;
  openedAt: string;
}

export interface PaperOrderRecord {
  id: string;
  userId: string;
  symbol: string;
  side: 'BUY' | 'SELL';
  orderType: 'MARKET' | 'LIMIT' | 'STOP';
  quantity: number;
  price: number;
  stopLoss: number;
  takeProfit: number;
  status: string;
  mode: 'paper' | 'live';
  pnl: number | null;
  createdAt: string;
  filledAt: string | null;
}

export interface NotificationChannelRecord {
  id: string;
  userId: string;
  channelType: 'telegram' | 'discord' | 'email' | 'in_app';
  enabled: boolean;
  config: Record<string, unknown>;
  status: 'connected' | 'disconnected' | 'error';
  lastTestedAt: string | null;
  lastError: string | null;
  updatedAt: string;
}

export class PlatformStore {
  constructor(private readonly db: DatabaseSync) {}

  // ---- AI Providers ----
  listAiProviders(userId: string): AiProviderRecord[] {
    const rows = this.db
      .prepare('SELECT * FROM ai_providers WHERE user_id = ? ORDER BY is_custom ASC, name ASC')
      .all(userId) as Array<Record<string, unknown>>;
    return rows.map((r) => this.mapProvider(r));
  }

  getAiProvider(userId: string, id: string): AiProviderRecord | null {
    const row = this.db
      .prepare('SELECT * FROM ai_providers WHERE user_id = ? AND id = ?')
      .get(userId, id) as Record<string, unknown> | undefined;
    return row ? this.mapProvider(row) : null;
  }

  upsertAiProvider(p: Omit<AiProviderRecord, 'updatedAt'>): AiProviderRecord {
    const updatedAt = new Date().toISOString();
    this.db
      .prepare(`
        INSERT INTO ai_providers (
          id, user_id, name, short_code, base_url, auth_mode, env_var_name,
          default_model, status, supports_dynamic_discovery, discovered_models_json,
          last_error, last_checked_at, is_custom, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(user_id, id) DO UPDATE SET
          name = excluded.name,
          short_code = excluded.short_code,
          base_url = excluded.base_url,
          auth_mode = excluded.auth_mode,
          env_var_name = excluded.env_var_name,
          default_model = CASE WHEN excluded.default_model != '' THEN excluded.default_model ELSE ai_providers.default_model END,
          status = excluded.status,
          supports_dynamic_discovery = excluded.supports_dynamic_discovery,
          discovered_models_json = excluded.discovered_models_json,
          last_error = excluded.last_error,
          last_checked_at = excluded.last_checked_at,
          is_custom = excluded.is_custom,
          updated_at = excluded.updated_at
      `)
      .run(
        p.id,
        p.userId,
        p.name,
        p.shortCode,
        p.baseUrl,
        p.authMode,
        p.envVarName,
        p.defaultModel,
        p.status,
        p.supportsDynamicDiscovery ? 1 : 0,
        JSON.stringify(p.discoveredModels || []),
        p.lastError ?? null,
        p.lastCheckedAt ?? null,
        p.isCustom ? 1 : 0,
        updatedAt
      );
    return { ...p, updatedAt };
  }

  deleteAiProvider(userId: string, id: string): boolean {
    const res = this.db
      .prepare('DELETE FROM ai_providers WHERE user_id = ? AND id = ?')
      .run(userId, id);
    return Number(res.changes) > 0;
  }

  private mapProvider(r: Record<string, unknown>): AiProviderRecord {
    return {
      id: String(r.id),
      userId: String(r.user_id),
      name: String(r.name),
      shortCode: String(r.short_code),
      baseUrl: String(r.base_url),
      authMode: String(r.auth_mode),
      envVarName: String(r.env_var_name),
      defaultModel: String(r.default_model || ''),
      status: (r.status as AiProviderRecord['status']) || 'not_configured',
      supportsDynamicDiscovery: Number(r.supports_dynamic_discovery) === 1,
      discoveredModels: JSON.parse(String(r.discovered_models_json || '[]')),
      lastError: r.last_error ? String(r.last_error) : null,
      lastCheckedAt: r.last_checked_at ? String(r.last_checked_at) : null,
      isCustom: Number(r.is_custom) === 1,
      updatedAt: String(r.updated_at),
    };
  }

  // ---- Agents ----
  listAgents(userId: string): AgentRecord[] {
    const rows = this.db
      .prepare('SELECT * FROM agents WHERE user_id = ?')
      .all(userId) as Array<Record<string, unknown>>;
    return rows.map((r) => this.mapAgent(r));
  }

  getAgent(userId: string, id: string): AgentRecord | null {
    const row = this.db
      .prepare('SELECT * FROM agents WHERE user_id = ? AND id = ?')
      .get(userId, id) as Record<string, unknown> | undefined;
    return row ? this.mapAgent(row) : null;
  }

  upsertAgent(a: Omit<AgentRecord, 'updatedAt'>): AgentRecord {
    const updatedAt = new Date().toISOString();
    this.db
      .prepare(`
        INSERT INTO agents (
          id, user_id, name, role, description, color, accent_color, chassis_style,
          status, expression, provider_id, model_id, system_instructions,
          allowed_tools_json, permissions_json, execution_permitted, is_paused,
          responsibilities_json, tasks_completed, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(user_id, id) DO UPDATE SET
          name = excluded.name,
          role = excluded.role,
          description = excluded.description,
          color = excluded.color,
          accent_color = excluded.accent_color,
          chassis_style = excluded.chassis_style,
          status = excluded.status,
          expression = excluded.expression,
          provider_id = excluded.provider_id,
          model_id = excluded.model_id,
          system_instructions = excluded.system_instructions,
          allowed_tools_json = excluded.allowed_tools_json,
          permissions_json = excluded.permissions_json,
          execution_permitted = excluded.execution_permitted,
          is_paused = excluded.is_paused,
          responsibilities_json = excluded.responsibilities_json,
          tasks_completed = excluded.tasks_completed,
          updated_at = excluded.updated_at
      `)
      .run(
        a.id,
        a.userId,
        a.name,
        a.role,
        a.description,
        a.color,
        a.accentColor,
        a.chassisStyle,
        a.status,
        a.expression,
        a.providerId,
        a.modelId,
        a.systemInstructions,
        JSON.stringify(a.allowedTools || ['*']),
        JSON.stringify(a.permissions || { read: true, write: false, execute: false }),
        a.executionPermitted ? 1 : 0,
        a.isPaused ? 1 : 0,
        JSON.stringify(a.responsibilities || []),
        a.tasksCompleted,
        updatedAt
      );
    return { ...a, updatedAt };
  }

  deleteAgent(userId: string, id: string): boolean {
    const res = this.db
      .prepare('DELETE FROM agents WHERE user_id = ? AND id = ?')
      .run(userId, id);
    return Number(res.changes) > 0;
  }

  private mapAgent(r: Record<string, unknown>): AgentRecord {
    return {
      id: String(r.id),
      userId: String(r.user_id),
      name: String(r.name),
      role: String(r.role),
      description: String(r.description),
      color: String(r.color),
      accentColor: String(r.accent_color),
      chassisStyle: String(r.chassis_style),
      status: String(r.status),
      expression: String(r.expression),
      providerId: String(r.provider_id),
      modelId: String(r.model_id),
      systemInstructions: String(r.system_instructions || ''),
      allowedTools: JSON.parse(String(r.allowed_tools_json || '["*"]')),
      permissions: JSON.parse(String(r.permissions_json || '{"read":true,"write":false,"execute":false}')),
      executionPermitted: Number(r.execution_permitted) === 1,
      isPaused: Number(r.is_paused) === 1,
      responsibilities: JSON.parse(String(r.responsibilities_json || '[]')),
      tasksCompleted: Number(r.tasks_completed || 0),
      updatedAt: String(r.updated_at),
    };
  }

  // ---- Conversations & Messages ----
  listConversations(userId: string): ConversationRecord[] {
    const rows = this.db
      .prepare('SELECT * FROM conversations WHERE user_id = ? ORDER BY updated_at DESC')
      .all(userId) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      userId: String(r.user_id),
      title: String(r.title),
      channelId: String(r.channel_id),
      agentId: String(r.agent_id),
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    }));
  }

  ensureConversation(params: {
    userId: string;
    channelId: string;
    title?: string;
    agentId?: string;
  }): ConversationRecord {
    const existing = this.db
      .prepare('SELECT * FROM conversations WHERE user_id = ? AND channel_id = ?')
      .get(params.userId, params.channelId) as Record<string, unknown> | undefined;
    if (existing) {
      return {
        id: String(existing.id),
        userId: String(existing.user_id),
        title: String(existing.title),
        channelId: String(existing.channel_id),
        agentId: String(existing.agent_id),
        createdAt: String(existing.created_at),
        updatedAt: String(existing.updated_at),
      };
    }
    const id = `conv-${crypto.randomUUID()}`;
    const now = new Date().toISOString();
    const title = params.title || params.channelId;
    const agentId = params.agentId || 'luma';
    this.db
      .prepare(
        'INSERT INTO conversations (id, user_id, title, channel_id, agent_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
      )
      .run(id, params.userId, title, params.channelId, agentId, now, now);
    return {
      id,
      userId: params.userId,
      title,
      channelId: params.channelId,
      agentId,
      createdAt: now,
      updatedAt: now,
    };
  }

  deleteConversationByChannel(userId: string, channelId: string): void {
    const conv = this.db
      .prepare('SELECT id FROM conversations WHERE user_id = ? AND channel_id = ?')
      .get(userId, channelId) as { id: string } | undefined;
    if (conv) {
      this.db.prepare('DELETE FROM conversation_messages WHERE conversation_id = ?').run(conv.id);
      this.db.prepare('DELETE FROM conversations WHERE id = ?').run(conv.id);
    }
  }

  addConversationMessage(
    msg: Omit<ConversationMessageRecord, 'id' | 'createdAt'> & { id?: string }
  ): ConversationMessageRecord {
    const id = msg.id || `msg-${crypto.randomUUID()}`;
    const createdAt = new Date().toISOString();
    this.db
      .prepare(`
        INSERT INTO conversation_messages (
          id, conversation_id, user_id, sender_id, sender_name, sender_role,
          sender_color, content, provider_id, model_id, token_usage_json,
          tool_traces_json, workflow_steps_json, recommendation_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        id,
        msg.conversationId,
        msg.userId,
        msg.senderId,
        msg.senderName,
        msg.senderRole,
        msg.senderColor,
        msg.content,
        msg.providerId ?? null,
        msg.modelId ?? null,
        msg.tokenUsage ? JSON.stringify(msg.tokenUsage) : null,
        msg.toolTraces ? JSON.stringify(msg.toolTraces) : null,
        msg.workflowSteps ? JSON.stringify(msg.workflowSteps) : null,
        msg.recommendation ? JSON.stringify(msg.recommendation) : null,
        createdAt
      );
    this.db
      .prepare('UPDATE conversations SET updated_at = ? WHERE id = ?')
      .run(createdAt, msg.conversationId);
    return { ...msg, id, createdAt };
  }

  updateConversationMessage(userId: string, messageId: string, content: string): boolean {
    const res = this.db
      .prepare('UPDATE conversation_messages SET content = ? WHERE user_id = ? AND id = ?')
      .run(content, userId, messageId);
    return Number(res.changes) > 0;
  }

  listConversationMessages(userId: string, channelId?: string, limit = 120): ConversationMessageRecord[] {
    let rows: Array<Record<string, unknown>>;
    if (channelId) {
      rows = this.db
        .prepare(`
          SELECT m.* FROM conversation_messages m
          JOIN conversations c ON c.id = m.conversation_id
          WHERE m.user_id = ? AND c.channel_id = ?
          ORDER BY m.created_at ASC LIMIT ?
        `)
        .all(userId, channelId, limit) as Array<Record<string, unknown>>;
    } else {
      rows = this.db
        .prepare('SELECT * FROM conversation_messages WHERE user_id = ? ORDER BY created_at ASC LIMIT ?')
        .all(userId, limit) as Array<Record<string, unknown>>;
    }
    return rows.map((r) => ({
      id: String(r.id),
      conversationId: String(r.conversation_id),
      userId: String(r.user_id),
      senderId: String(r.sender_id),
      senderName: String(r.sender_name),
      senderRole: String(r.sender_role),
      senderColor: String(r.sender_color),
      content: String(r.content),
      providerId: r.provider_id ? String(r.provider_id) : null,
      modelId: r.model_id ? String(r.model_id) : null,
      tokenUsage: r.token_usage_json ? JSON.parse(String(r.token_usage_json)) : null,
      toolTraces: r.tool_traces_json ? JSON.parse(String(r.tool_traces_json)) : null,
      workflowSteps: r.workflow_steps_json ? JSON.parse(String(r.workflow_steps_json)) : null,
      recommendation: r.recommendation_json ? JSON.parse(String(r.recommendation_json)) : null,
      createdAt: String(r.created_at),
    }));
  }

  // ---- Agent Memory ----
  listMemory(userId: string, agentId?: string): AgentMemoryRecord[] {
    const rows = agentId
      ? (this.db
          .prepare('SELECT * FROM agent_memory WHERE user_id = ? AND (agent_id = ? OR agent_id = ?) ORDER BY updated_at DESC')
          .all(userId, agentId, 'all') as Array<Record<string, unknown>>)
      : (this.db
          .prepare('SELECT * FROM agent_memory WHERE user_id = ? ORDER BY updated_at DESC')
          .all(userId) as Array<Record<string, unknown>>);
    return rows.map((r) => ({
      id: String(r.id),
      userId: String(r.user_id),
      agentId: String(r.agent_id),
      category: String(r.category),
      title: String(r.title),
      content: String(r.content),
      confidence: Number(r.confidence),
      status: (r.status as 'active' | 'archived') || 'active',
      source: String(r.source),
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    }));
  }

  upsertMemory(m: Omit<AgentMemoryRecord, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }): AgentMemoryRecord {
    const id = m.id || `mem-${crypto.randomUUID()}`;
    const now = new Date().toISOString();
    this.db
      .prepare(`
        INSERT INTO agent_memory (
          id, user_id, agent_id, category, title, content, confidence, status, source, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          title = excluded.title,
          content = excluded.content,
          confidence = excluded.confidence,
          status = excluded.status,
          updated_at = excluded.updated_at
      `)
      .run(id, m.userId, m.agentId, m.category, m.title, m.content, m.confidence, m.status, m.source, now, now);
    return { ...m, id, createdAt: now, updatedAt: now };
  }

  deleteMemory(userId: string, id: string): boolean {
    const res = this.db.prepare('DELETE FROM agent_memory WHERE user_id = ? AND id = ?').run(userId, id);
    return Number(res.changes) > 0;
  }

  // ---- Agent Tasks ----
  createTask(t: {
    userId: string;
    conversationId?: string | null;
    agentId: string;
    title: string;
    prompt: string;
    maxRetries?: number;
  }): AgentTaskRecord {
    const id = `task-${crypto.randomUUID()}`;
    const now = new Date().toISOString();
    this.db
      .prepare(`
        INSERT INTO agent_tasks (
          id, user_id, conversation_id, agent_id, title, prompt, status,
          plan_json, current_step, retry_count, max_retries, requires_approval,
          created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, 'queued', '[]', 0, 0, ?, 0, ?, ?)
      `)
      .run(id, t.userId, t.conversationId ?? null, t.agentId, t.title, t.prompt, t.maxRetries ?? 2, now, now);
    return this.getTask(t.userId, id)!;
  }

  getTask(userId: string, id: string): AgentTaskRecord | null {
    const row = this.db
      .prepare('SELECT * FROM agent_tasks WHERE user_id = ? AND id = ?')
      .get(userId, id) as Record<string, unknown> | undefined;
    return row ? this.mapTask(row) : null;
  }

  listTasks(userId: string, limit = 50): AgentTaskRecord[] {
    const rows = this.db
      .prepare('SELECT * FROM agent_tasks WHERE user_id = ? ORDER BY created_at DESC LIMIT ?')
      .all(userId, limit) as Array<Record<string, unknown>>;
    return rows.map((r) => this.mapTask(r));
  }

  recoverInterruptedTasks(): AgentTaskRecord[] {
    const rows = this.db
      .prepare("SELECT user_id, id FROM agent_tasks WHERE status IN ('queued', 'planning', 'running')")
      .all() as Array<{ user_id: string; id: string }>;
    const recovered: AgentTaskRecord[] = [];
    for (const row of rows) {
      const current = this.getTask(String(row.user_id), String(row.id));
      if (!current) continue;
      const errorMessage =
        'Execution was interrupted by a backend restart. LUMA did not replay the task because an in-flight tool may have completed; review its saved progress before retrying.';
      const plan = current.plan.map((step) =>
        step.status === 'running'
          ? { ...step, status: 'failed' as const, detail: 'Interrupted during backend restart; completion is unknown and the action was not replayed.' }
          : step
      );
      const updated = this.updateTask(String(row.user_id), String(row.id), {
        status: 'failed',
        plan,
        errorMessage,
        completedAt: new Date().toISOString(),
      });
      if (updated) recovered.push(updated);
    }
    return recovered;
  }

  updateTask(
    userId: string,
    id: string,
    patch: Partial<
      Pick<
        AgentTaskRecord,
        | 'status'
        | 'plan'
        | 'currentStep'
        | 'resultSummary'
        | 'errorMessage'
        | 'retryCount'
        | 'requiresApproval'
        | 'approvalId'
        | 'completedAt'
      >
    >
  ): AgentTaskRecord | null {
    const cur = this.getTask(userId, id);
    if (!cur) return null;
    const now = new Date().toISOString();
    this.db
      .prepare(`
        UPDATE agent_tasks SET
          status = ?,
          plan_json = ?,
          current_step = ?,
          result_summary = ?,
          error_message = ?,
          retry_count = ?,
          requires_approval = ?,
          approval_id = ?,
          completed_at = ?,
          updated_at = ?
        WHERE user_id = ? AND id = ?
      `)
      .run(
        patch.status ?? cur.status,
        JSON.stringify(patch.plan ?? cur.plan),
        patch.currentStep ?? cur.currentStep,
        patch.resultSummary !== undefined ? patch.resultSummary : cur.resultSummary,
        patch.errorMessage !== undefined ? patch.errorMessage : cur.errorMessage,
        patch.retryCount ?? cur.retryCount,
        patch.requiresApproval !== undefined ? (patch.requiresApproval ? 1 : 0) : cur.requiresApproval ? 1 : 0,
        patch.approvalId !== undefined ? patch.approvalId : cur.approvalId,
        patch.completedAt !== undefined ? patch.completedAt : cur.completedAt,
        now,
        userId,
        id
      );
    return this.getTask(userId, id);
  }

  private mapTask(r: Record<string, unknown>): AgentTaskRecord {
    return {
      id: String(r.id),
      userId: String(r.user_id),
      conversationId: r.conversation_id ? String(r.conversation_id) : null,
      agentId: String(r.agent_id),
      title: String(r.title),
      prompt: String(r.prompt),
      status: r.status as AgentTaskStatus,
      plan: JSON.parse(String(r.plan_json || '[]')),
      currentStep: Number(r.current_step || 0),
      resultSummary: r.result_summary ? String(r.result_summary) : null,
      errorMessage: r.error_message ? String(r.error_message) : null,
      retryCount: Number(r.retry_count || 0),
      maxRetries: Number(r.max_retries || 2),
      requiresApproval: Number(r.requires_approval) === 1,
      approvalId: r.approval_id ? String(r.approval_id) : null,
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
      completedAt: r.completed_at ? String(r.completed_at) : null,
    };
  }

  // ---- Trading Bots ----
  listBots(userId: string): TradingBotRecord[] {
    const rows = this.db
      .prepare('SELECT * FROM trading_bots WHERE user_id = ? ORDER BY created_at DESC')
      .all(userId) as Array<Record<string, unknown>>;
    return rows.map((r) => this.mapBot(r));
  }

  listAllRunningBots(): TradingBotRecord[] {
    const rows = this.db
      .prepare("SELECT * FROM trading_bots WHERE status = 'running'")
      .all() as Array<Record<string, unknown>>;
    return rows.map((r) => this.mapBot(r));
  }

  getBot(userId: string, id: string): TradingBotRecord | null {
    const row = this.db
      .prepare('SELECT * FROM trading_bots WHERE user_id = ? AND id = ?')
      .get(userId, id) as Record<string, unknown> | undefined;
    return row ? this.mapBot(row) : null;
  }

  upsertBot(
    b: Omit<TradingBotRecord, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
  ): TradingBotRecord {
    const id = b.id || `bot-${crypto.randomUUID()}`;
    const existing = this.getBot(b.userId, id);
    const now = new Date().toISOString();
    const createdAt = existing?.createdAt ?? now;
    this.db
      .prepare(`
        INSERT INTO trading_bots (
          id, user_id, name, description, avatar_color, chassis_style, status,
          market_category, instruments_json, strategy_id, strategy_name, timeframe,
          indicators_json, provider_id, model_id, assigned_agent_ids_json, broker_id,
          trading_mode, risk_per_trade_pct, max_daily_loss_pct, stop_loss_required,
          notifications_enabled, schedule, demo_pnl, win_rate, total_trades,
          last_signal_at, last_run_at, last_error, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          name = excluded.name,
          description = excluded.description,
          avatar_color = excluded.avatar_color,
          chassis_style = excluded.chassis_style,
          status = excluded.status,
          market_category = excluded.market_category,
          instruments_json = excluded.instruments_json,
          strategy_id = excluded.strategy_id,
          strategy_name = excluded.strategy_name,
          timeframe = excluded.timeframe,
          indicators_json = excluded.indicators_json,
          provider_id = excluded.provider_id,
          model_id = excluded.model_id,
          assigned_agent_ids_json = excluded.assigned_agent_ids_json,
          broker_id = excluded.broker_id,
          trading_mode = excluded.trading_mode,
          risk_per_trade_pct = excluded.risk_per_trade_pct,
          max_daily_loss_pct = excluded.max_daily_loss_pct,
          stop_loss_required = excluded.stop_loss_required,
          notifications_enabled = excluded.notifications_enabled,
          schedule = excluded.schedule,
          demo_pnl = excluded.demo_pnl,
          win_rate = excluded.win_rate,
          total_trades = excluded.total_trades,
          last_signal_at = excluded.last_signal_at,
          last_run_at = excluded.last_run_at,
          last_error = excluded.last_error,
          updated_at = excluded.updated_at
      `)
      .run(
        id,
        b.userId,
        b.name,
        b.description,
        b.avatarColor,
        b.chassisStyle,
        b.status,
        b.marketCategory,
        JSON.stringify(b.instruments || []),
        b.strategyId,
        b.strategyName,
        b.timeframe,
        JSON.stringify(b.indicators || []),
        b.providerId,
        b.modelId,
        JSON.stringify(b.assignedAgentIds || []),
        b.brokerId,
        b.tradingMode,
        b.riskPerTradePct,
        b.maxDailyLossPct,
        b.stopLossRequired ? 1 : 0,
        b.notificationsEnabled ? 1 : 0,
        b.schedule,
        b.demoPnl,
        b.winRate,
        b.totalTrades,
        b.lastSignalAt ?? null,
        b.lastRunAt ?? null,
        b.lastError ?? null,
        createdAt,
        now
      );
    return this.getBot(b.userId, id)!;
  }

  deleteBot(userId: string, id: string): boolean {
    const res = this.db.prepare('DELETE FROM trading_bots WHERE user_id = ? AND id = ?').run(userId, id);
    return Number(res.changes) > 0;
  }

  private mapBot(r: Record<string, unknown>): TradingBotRecord {
    return {
      id: String(r.id),
      userId: String(r.user_id),
      name: String(r.name),
      description: String(r.description || ''),
      avatarColor: String(r.avatar_color || '#FF5A1F'),
      chassisStyle: String(r.chassis_style || 'orchestrator'),
      status: r.status as TradingBotRecord['status'],
      marketCategory: String(r.market_category || 'Forex'),
      instruments: JSON.parse(String(r.instruments_json || '[]')),
      strategyId: String(r.strategy_id || 'custom'),
      strategyName: String(r.strategy_name || 'Trend Following'),
      timeframe: String(r.timeframe || '15m'),
      indicators: JSON.parse(String(r.indicators_json || '[]')),
      providerId: String(r.provider_id || 'google'),
      modelId: String(r.model_id || ''),
      assignedAgentIds: JSON.parse(String(r.assigned_agent_ids_json || '[]')),
      brokerId: String(r.broker_id || 'paper'),
      tradingMode: (r.trading_mode as 'paper' | 'live') || 'paper',
      riskPerTradePct: Number(r.risk_per_trade_pct ?? 0.5),
      maxDailyLossPct: Number(r.max_daily_loss_pct ?? 2.0),
      stopLossRequired: Number(r.stop_loss_required) === 1,
      notificationsEnabled: Number(r.notifications_enabled) === 1,
      schedule: String(r.schedule || '24/7'),
      demoPnl: Number(r.demo_pnl || 0),
      winRate: Number(r.win_rate || 0),
      totalTrades: Number(r.total_trades || 0),
      lastSignalAt: r.last_signal_at ? String(r.last_signal_at) : null,
      lastRunAt: r.last_run_at ? String(r.last_run_at) : null,
      lastError: r.last_error ? String(r.last_error) : null,
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    };
  }

  // ---- Paper Trading Ledger ----
  getPaperAccount(userId: string): PaperAccountRecord {
    const row = this.db
      .prepare('SELECT * FROM paper_accounts WHERE user_id = ?')
      .get(userId) as Record<string, unknown> | undefined;
    if (row) {
      return {
        userId: String(row.user_id),
        balance: Number(row.balance),
        initialBalance: Number(row.initial_balance),
        realizedPnl: Number(row.realized_pnl),
        updatedAt: String(row.updated_at),
      };
    }
    const now = new Date().toISOString();
    this.db
      .prepare(
        'INSERT INTO paper_accounts (user_id, balance, initial_balance, realized_pnl, updated_at) VALUES (?, 50000, 50000, 0, ?)'
      )
      .run(userId, now);
    return { userId, balance: 50000, initialBalance: 50000, realizedPnl: 0, updatedAt: now };
  }

  updatePaperAccount(userId: string, balance: number, realizedPnl: number): PaperAccountRecord {
    const now = new Date().toISOString();
    this.getPaperAccount(userId);
    this.db
      .prepare('UPDATE paper_accounts SET balance = ?, realized_pnl = ?, updated_at = ? WHERE user_id = ?')
      .run(balance, realizedPnl, now, userId);
    return this.getPaperAccount(userId);
  }

  listPaperPositions(userId: string): PaperPositionRecord[] {
    const rows = this.db
      .prepare('SELECT * FROM paper_positions WHERE user_id = ? ORDER BY opened_at DESC')
      .all(userId) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      userId: String(r.user_id),
      symbol: String(r.symbol),
      side: r.side as 'BUY' | 'SELL',
      size: Number(r.size),
      entryPrice: Number(r.entry_price),
      currentPrice: Number(r.current_price),
      stopLoss: Number(r.stop_loss),
      takeProfit: Number(r.take_profit),
      marginUsed: Number(r.margin_used),
      unrealizedPnl: Number(r.unrealized_pnl),
      openedAt: String(r.opened_at),
    }));
  }

  upsertPaperPosition(pos: PaperPositionRecord): void {
    this.db
      .prepare(`
        INSERT INTO paper_positions (
          id, user_id, symbol, side, size, entry_price, current_price,
          stop_loss, take_profit, margin_used, unrealized_pnl, opened_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          current_price = excluded.current_price,
          stop_loss = excluded.stop_loss,
          take_profit = excluded.take_profit,
          unrealized_pnl = excluded.unrealized_pnl
      `)
      .run(
        pos.id,
        pos.userId,
        pos.symbol,
        pos.side,
        pos.size,
        pos.entryPrice,
        pos.currentPrice,
        pos.stopLoss,
        pos.takeProfit,
        pos.marginUsed,
        pos.unrealizedPnl,
        pos.openedAt
      );
  }

  deletePaperPosition(userId: string, id: string): boolean {
    const res = this.db.prepare('DELETE FROM paper_positions WHERE user_id = ? AND id = ?').run(userId, id);
    return Number(res.changes) > 0;
  }

  listPaperOrders(userId: string, limit = 100): PaperOrderRecord[] {
    const rows = this.db
      .prepare('SELECT * FROM paper_orders WHERE user_id = ? ORDER BY created_at DESC LIMIT ?')
      .all(userId, limit) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      userId: String(r.user_id),
      symbol: String(r.symbol),
      side: r.side as 'BUY' | 'SELL',
      orderType: r.order_type as 'MARKET' | 'LIMIT' | 'STOP',
      quantity: Number(r.quantity),
      price: Number(r.price),
      stopLoss: Number(r.stop_loss),
      takeProfit: Number(r.take_profit),
      status: String(r.status),
      mode: (r.mode as 'paper' | 'live') || 'paper',
      pnl: r.pnl !== null && r.pnl !== undefined ? Number(r.pnl) : null,
      createdAt: String(r.created_at),
      filledAt: r.filled_at ? String(r.filled_at) : null,
    }));
  }

  upsertPaperOrder(o: PaperOrderRecord): void {
    this.db
      .prepare(`
        INSERT INTO paper_orders (
          id, user_id, symbol, side, order_type, quantity, price,
          stop_loss, take_profit, status, mode, pnl, created_at, filled_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          status = excluded.status,
          pnl = excluded.pnl,
          filled_at = excluded.filled_at
      `)
      .run(
        o.id,
        o.userId,
        o.symbol,
        o.side,
        o.orderType,
        o.quantity,
        o.price,
        o.stopLoss,
        o.takeProfit,
        o.status,
        o.mode,
        o.pnl ?? null,
        o.createdAt,
        o.filledAt ?? null
      );
  }

  // ---- Notification Channels ----
  listNotificationChannels(userId: string): NotificationChannelRecord[] {
    const rows = this.db
      .prepare('SELECT * FROM notification_channels WHERE user_id = ?')
      .all(userId) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      userId: String(r.user_id),
      channelType: r.channel_type as NotificationChannelRecord['channelType'],
      enabled: Number(r.enabled) === 1,
      config: JSON.parse(String(r.config_json || '{}')),
      status: r.status as NotificationChannelRecord['status'],
      lastTestedAt: r.last_tested_at ? String(r.last_tested_at) : null,
      lastError: r.last_error ? String(r.last_error) : null,
      updatedAt: String(r.updated_at),
    }));
  }

  upsertNotificationChannel(c: Omit<NotificationChannelRecord, 'updatedAt'>): NotificationChannelRecord {
    const updatedAt = new Date().toISOString();
    this.db
      .prepare(`
        INSERT INTO notification_channels (
          id, user_id, channel_type, enabled, config_json, status, last_tested_at, last_error, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(user_id, id) DO UPDATE SET
          enabled = excluded.enabled,
          config_json = excluded.config_json,
          status = excluded.status,
          last_tested_at = excluded.last_tested_at,
          last_error = excluded.last_error,
          updated_at = excluded.updated_at
      `)
      .run(
        c.id,
        c.userId,
        c.channelType,
        c.enabled ? 1 : 0,
        JSON.stringify(c.config || {}),
        c.status,
        c.lastTestedAt ?? null,
        c.lastError ?? null,
        updatedAt
      );
    return { ...c, updatedAt };
  }
}

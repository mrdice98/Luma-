import crypto from 'crypto';
import { spawn, type ChildProcessWithoutNullStreams } from 'child_process';
import type { LumaConnectDB, McpDiscoveredToolRecord, McpServerRecord } from '../db/database.js';
import { validateRemoteUrl, redactSecrets } from '../security/crypto.js';
import { validateToolArguments } from '../engine/toolValidation.js';

export interface McpJsonRpcResponse {
  jsonrpc?: string;
  id?: string | number | null;
  result?: Record<string, unknown>;
  error?: { code: number; message: string; data?: unknown };
}

export interface McpToolSchema {
  name: string;
  description?: string;
  inputSchema?: Record<string, unknown>;
}

function parseSseJsonRpc(text: string): McpJsonRpcResponse | null {
  const lines = text.split(/\r?\n/);
  const dataLines: string[] = [];
  for (const line of lines) {
    if (line.startsWith('data:')) {
      dataLines.push(line.slice(5).trim());
    }
  }
  for (let i = dataLines.length - 1; i >= 0; i--) {
    const chunk = dataLines[i];
    if (!chunk || chunk === '[DONE]') continue;
    try {
      return JSON.parse(chunk) as McpJsonRpcResponse;
    } catch {
      // Keep scanning
    }
  }
  return null;
}

export class UniversalMcpClient {
  private stdioSessions = new Map<
    string,
    {
      proc: ChildProcessWithoutNullStreams;
      buffer: string;
      pending: Map<string, (resp: McpJsonRpcResponse) => void>;
    }
  >();

  constructor(private readonly options?: { allowLocalhostForTests?: boolean }) {}

  disconnectStdio(serverId: string): void {
    const sess = this.stdioSessions.get(serverId);
    if (sess) {
      try {
        sess.proc.kill();
      } catch {
        // ignore
      }
      this.stdioSessions.delete(serverId);
    }
  }

  close(): void {
    for (const serverId of this.stdioSessions.keys()) this.disconnectStdio(serverId);
  }

  private ensureStdioProcess(server: McpServerRecord): {
    ok: boolean;
    session?: {
      proc: ChildProcessWithoutNullStreams;
      buffer: string;
      pending: Map<string, (resp: McpJsonRpcResponse) => void>;
    };
    error?: string;
  } {
    const existing = this.stdioSessions.get(server.id);
    if (existing && !existing.proc.killed && existing.proc.exitCode === null) {
      return { ok: true, session: existing };
    }
    if (!server.command || !server.command.trim()) {
      return { ok: false, error: 'Stdio MCP server requires a command.' };
    }
    try {
      const proc = spawn(server.command.trim(), server.args ?? [], {
        cwd: server.cwd || process.cwd(),
        stdio: ['pipe', 'pipe', 'pipe'],
        shell: false,
      });
      const sess = {
        proc,
        buffer: '',
        pending: new Map<string, (resp: McpJsonRpcResponse) => void>(),
      };
      proc.stdout.on('data', (chunk: Buffer) => {
        sess.buffer += chunk.toString('utf8');
        const lines = sess.buffer.split(/\r?\n/);
        sess.buffer = lines.pop() ?? '';
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed) continue;
          try {
            const parsed = JSON.parse(trimmed) as McpJsonRpcResponse;
            if (parsed.id !== undefined && parsed.id !== null) {
              const resolver = sess.pending.get(String(parsed.id));
              if (resolver) {
                sess.pending.delete(String(parsed.id));
                resolver(parsed);
              }
            }
          } catch {
            // ignore non-JSON stdout lines
          }
        }
      });
      proc.on('exit', () => {
        for (const [, resolver] of sess.pending) {
          resolver({ error: { code: -32000, message: 'Stdio MCP process exited unexpectedly.' } });
        }
        sess.pending.clear();
        this.stdioSessions.delete(server.id);
      });
      this.stdioSessions.set(server.id, sess);
      return { ok: true, session: sess };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Failed to spawn stdio MCP process.' };
    }
  }

  private async stdioRpcCall(
    server: McpServerRecord,
    method: string,
    params: Record<string, unknown>
  ): Promise<{ ok: boolean; response?: McpJsonRpcResponse; error?: string }> {
    const ensured = this.ensureStdioProcess(server);
    if (!ensured.ok || !ensured.session) {
      return { ok: false, error: ensured.error };
    }
    const sess = ensured.session;
    const isNotification = method.startsWith('notifications/');
    const rpcId = crypto.randomUUID();
    const payload = isNotification
      ? JSON.stringify({ jsonrpc: '2.0', method, params }) + '\n'
      : JSON.stringify({ jsonrpc: '2.0', id: rpcId, method, params }) + '\n';

    if (isNotification) {
      sess.proc.stdin.write(payload);
      return { ok: true, response: { jsonrpc: '2.0', result: {} } };
    }

    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        sess.pending.delete(rpcId);
        resolve({ ok: false, error: `Stdio MCP timeout waiting for ${method}` });
      }, 7000);

      sess.pending.set(rpcId, (resp) => {
        clearTimeout(timer);
        if (resp.error) {
          resolve({ ok: false, error: `MCP RPC error (${resp.error.code}): ${resp.error.message}` });
        } else {
          resolve({ ok: true, response: resp });
        }
      });

      sess.proc.stdin.write(payload);
    });
  }

  private resolveAuthHeaders(db: LumaConnectDB, userId: string, server: McpServerRecord): Record<string, string> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
    };
    if (server.authType === 'none') return headers;
    const token = db.getDecryptedCredential(userId, server.id, 'MCP_AUTH_TOKEN');
    if (token) {
      if (server.authType === 'api_key') {
        headers['X-API-Key'] = token;
        headers.Authorization = `Bearer ${token}`;
      } else {
        headers.Authorization = `Bearer ${token}`;
      }
    }
    return headers;
  }

  private async rpcCall(
    db: LumaConnectDB,
    userId: string,
    server: McpServerRecord,
    method: string,
    params: Record<string, unknown> = {},
    sessionId?: string
  ): Promise<{ ok: boolean; response?: McpJsonRpcResponse; sessionId?: string; error?: string }> {
    if (server.transport === 'stdio') {
      return this.stdioRpcCall(server, method, params);
    }

    const ssrf = await validateRemoteUrl(server.serverUrl, {
      allowLocalhost: Boolean(this.options?.allowLocalhostForTests || process.env.LUMA_ALLOW_LOCAL_MCP === '1'),
      skipDnsLookup: Boolean(this.options?.allowLocalhostForTests),
    });
    if (!ssrf.ok) {
      return { ok: false, error: ssrf.reason || 'Blocked MCP server URL.' };
    }

    const headers = this.resolveAuthHeaders(db, userId, server);
    if (sessionId) headers['Mcp-Session-Id'] = sessionId;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    const rpcId = crypto.randomUUID();

    try {
      const resp = await fetch(server.serverUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: rpcId,
          method,
          params,
        }),
        signal: controller.signal,
      });

      const returnedSession = resp.headers.get('mcp-session-id') || sessionId;
      const contentType = (resp.headers.get('content-type') || '').toLowerCase();
      const rawText = await resp.text();

      if (!resp.ok) {
        return {
          ok: false,
          error: `MCP server returned HTTP ${resp.status}: ${String(redactSecrets(rawText)).slice(0, 200)}`,
        };
      }

      let parsed: McpJsonRpcResponse | null = null;
      if (contentType.includes('text/event-stream')) {
        parsed = parseSseJsonRpc(rawText);
      } else {
        try {
          parsed = JSON.parse(rawText) as McpJsonRpcResponse;
        } catch {
          parsed = parseSseJsonRpc(rawText);
        }
      }

      if (!parsed) {
        return { ok: false, error: 'Invalid JSON-RPC response from MCP server.' };
      }
      if (parsed.error) {
        return {
          ok: false,
          error: `MCP RPC error (${parsed.error.code}): ${String(redactSecrets(parsed.error.message)).slice(0, 200)}`,
        };
      }

      return { ok: true, response: parsed, sessionId: returnedSession };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'MCP connection failed';
      return { ok: false, error: msg };
    } finally {
      clearTimeout(timer);
    }
  }

  async connectAndDiscover(
    db: LumaConnectDB,
    userId: string,
    serverId: string
  ): Promise<{
    ok: boolean;
    server?: McpServerRecord;
    tools?: McpDiscoveredToolRecord[];
    error?: string;
  }> {
    const server = db.getMcpServer(userId, serverId);
    if (!server) return { ok: false, error: 'MCP server not found.' };

    const initRes = await this.rpcCall(db, userId, server, 'initialize', {
      protocolVersion: '2024-11-05',
      capabilities: { tools: {} },
      clientInfo: { name: 'luma-connect-mcp', version: '1.0.0' },
    });

    if (!initRes.ok) {
      db.updateMcpServerStatus(userId, serverId, {
        status: 'error',
        healthStatus: 'unreachable',
      });
      return { ok: false, error: initRes.error };
    }

    const resultObj = initRes.response?.result ?? {};
    const protocolVersion =
      typeof resultObj.protocolVersion === 'string' ? resultObj.protocolVersion : '2024-11-05';
    const serverInfo =
      typeof resultObj.serverInfo === 'object' && resultObj.serverInfo !== null
        ? (resultObj.serverInfo as Record<string, unknown>)
        : {};

    // Fire initialized notification best-effort
    await this.rpcCall(db, userId, server, 'notifications/initialized', {}, initRes.sessionId).catch(
      () => null
    );

    const listRes = await this.rpcCall(db, userId, server, 'tools/list', {}, initRes.sessionId);
    if (!listRes.ok) {
      db.updateMcpServerStatus(userId, serverId, {
        status: 'error',
        healthStatus: 'degraded',
        protocolVersion,
        serverInfo,
      });
      return { ok: false, error: listRes.error };
    }

    const rawTools = Array.isArray(listRes.response?.result?.tools)
      ? (listRes.response?.result?.tools as McpToolSchema[])
      : [];

    const discovered = db.replaceMcpTools(
      userId,
      serverId,
      rawTools.map((t) => ({
        toolName: String(t.name),
        description: String(t.description || ''),
        inputSchema:
          t.inputSchema && typeof t.inputSchema === 'object' ? t.inputSchema : { type: 'object', properties: {} },
      }))
    );

    db.updateMcpServerStatus(userId, serverId, {
      status: 'connected',
      healthStatus: 'healthy',
      protocolVersion,
      serverInfo,
    });

    db.recordAuditLog({
      userId,
      actor: server.name,
      category: 'mcp',
      severity: 'info',
      action: 'mcp_connect_discover',
      details: `Connected to MCP server ${server.name} (${server.id}) and discovered ${discovered.length} tool(s).`,
    });

    return {
      ok: true,
      server: db.getMcpServer(userId, serverId)!,
      tools: discovered,
    };
  }

  async testHealth(
    db: LumaConnectDB,
    userId: string,
    serverId: string
  ): Promise<{ ok: boolean; healthStatus: string; toolCount: number; error?: string }> {
    const server = db.getMcpServer(userId, serverId);
    if (!server) return { ok: false, healthStatus: 'unreachable', toolCount: 0, error: 'MCP server not found.' };

    const listRes = await this.rpcCall(db, userId, server, 'tools/list', {});
    if (!listRes.ok) {
      db.updateMcpServerStatus(userId, serverId, {
        healthStatus: 'unreachable',
        status: server.status === 'connected' ? 'error' : server.status,
      });
      return { ok: false, healthStatus: 'unreachable', toolCount: 0, error: listRes.error };
    }

    const tools = Array.isArray(listRes.response?.result?.tools)
      ? (listRes.response?.result?.tools as McpToolSchema[])
      : [];
    db.updateMcpServerStatus(userId, serverId, {
      healthStatus: 'healthy',
      status: 'connected',
    });
    return { ok: true, healthStatus: 'healthy', toolCount: tools.length };
  }

  async executeTool(
    db: LumaConnectDB,
    userId: string,
    serverId: string,
    toolName: string,
    args: Record<string, unknown>
  ): Promise<{ ok: boolean; result?: unknown; error?: string }> {
    const startedAt = Date.now();
    const server = db.getMcpServer(userId, serverId);
    if (!server) return { ok: false, error: 'MCP server not found.' };
    const logExecution = (
      status: 'success' | 'blocked' | 'error',
      summary: string,
      errorMessage: string | null = null
    ) => db.recordToolExecution({
      userId,
      appId: server.id,
      connectionId: server.id,
      toolName,
      argsRedacted: args,
      status,
      durationMs: Date.now() - startedAt,
      resultSummary: summary,
      errorMessage,
    });
    if (server.status !== 'connected') {
      const error = `MCP server "${server.name}" is disconnected.`;
      logExecution('blocked', error, error);
      return { ok: false, error };
    }
    const tool = db
      .listMcpTools(userId, serverId)
      .find((t) => t.toolName === toolName);
    if (!tool) {
      const error = `MCP tool "${toolName}" is not registered on "${server.name}".`;
      logExecution('error', error, error);
      return { ok: false, error };
    }
    if (!tool.enabled) {
      const error = `MCP tool "${toolName}" is disabled by user permission.`;
      logExecution('blocked', error, error);
      return { ok: false, error };
    }
    if (tool.permission !== 'read') {
      const error = `MCP ${tool.permission} tool "${toolName}" is blocked until an explicit approval workflow is available.`;
      logExecution('blocked', error, error);
      return { ok: false, error };
    }
    const argumentError = validateToolArguments(args, tool.inputSchema);
    if (argumentError) {
      logExecution('blocked', argumentError, argumentError);
      return { ok: false, error: argumentError };
    }

    const res = await this.rpcCall(db, userId, server, 'tools/call', {
      name: toolName,
      arguments: args,
    });
    if (!res.ok) {
      const error = String(redactSecrets(res.error || 'MCP tool execution failed.'));
      logExecution('error', `MCP tool ${toolName} failed.`, error);
      return { ok: false, error };
    }
    const result = redactSecrets(res.response?.result ?? {});
    logExecution('success', `Executed read-only MCP tool ${toolName}.`);
    return { ok: true, result };
  }
}

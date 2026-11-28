import type { LumaConnectDB, TelegramConfigRecord, TradeApprovalRecord } from '../db/database.js';

function getTelegramApiBase(): string {
  return (process.env.TELEGRAM_API_BASE || 'https://api.telegram.org').replace(/\/$/, '');
}

export async function callTelegramApi(
  botToken: string,
  method: string,
  body?: Record<string, unknown>
): Promise<{ ok: boolean; result?: Record<string, unknown>; description?: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const url = `${getTelegramApiBase()}/bot${encodeURIComponent(botToken)}/${method}`;
    const resp = await fetch(url, {
      method: body ? 'POST' : 'GET',
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
    const data = (await resp.json()) as {
      ok?: boolean;
      result?: Record<string, unknown>;
      description?: string;
    };
    return {
      ok: Boolean(resp.ok && data.ok),
      result: data.result,
      description: data.description,
    };
  } catch (err) {
    return {
      ok: false,
      description: err instanceof Error ? err.message : 'Telegram Bot API request failed',
    };
  } finally {
    clearTimeout(timer);
  }
}

export function resolveTelegramBotToken(db: LumaConnectDB, userId: string): string | null {
  const conn = db.getConnection(userId, 'telegram');
  if (conn) {
    const encrypted = db.getDecryptedCredential(userId, conn.id, 'TELEGRAM_BOT_TOKEN');
    if (encrypted) return encrypted;
  }
  const envTok = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (envTok && envTok.length > 10 && !envTok.startsWith('MY_')) return envTok;
  return null;
}

export async function configureAndTestTelegram(
  db: LumaConnectDB,
  userId: string,
  params: {
    botToken?: string;
    chatId: string;
    allowedUserIds?: string[];
    notifications?: Record<string, boolean>;
    interactiveApprovals?: boolean;
    sendTestMessage?: boolean;
  }
): Promise<{ ok: boolean; config?: TelegramConfigRecord; botUsername?: string; error?: string }> {
  const cur = db.getTelegramConfig(userId);
  const existingToken = resolveTelegramBotToken(db, userId);
  const botToken = params.botToken?.trim() || existingToken;
  if (!botToken) {
    return { ok: false, error: 'Telegram bot token is required (obtain from @BotFather).' };
  }
  const chatId = params.chatId.trim() || cur.chatId;
  if (!chatId) {
    return { ok: false, error: 'Telegram Chat ID is required.' };
  }

  // Verify bot token via Telegram Bot API getMe
  const me = await callTelegramApi(botToken, 'getMe');
  if (!me.ok || !me.result) {
    return {
      ok: false,
      error: `Telegram getMe failed: ${me.description || 'Invalid bot token or unreachable Telegram API.'}`,
    };
  }

  const botUsername = String(me.result.username || 'luma_bot');

  const conn = db.upsertConnection({
    userId,
    appId: 'telegram',
    status: 'connected',
    authMethod: 'Telegram Bot API',
    accountLabel: `@${botUsername} (Chat ${chatId})`,
    permissions: ['messages:send', 'approvals:interactive'],
    config: { botUsername, chatId },
  });

  db.saveEncryptedCredential(userId, conn.id, 'TELEGRAM_BOT_TOKEN', botToken);

  const nextCfg: TelegramConfigRecord = {
    ...cur,
    botUsername,
    chatId,
    allowedUserIds: params.allowedUserIds ?? cur.allowedUserIds,
    notifications: { ...cur.notifications, ...(params.notifications ?? {}) },
    interactiveApprovals:
      params.interactiveApprovals !== undefined
        ? params.interactiveApprovals
        : cur.interactiveApprovals,
    status: 'connected',
    lastTestedAt: new Date().toISOString(),
  };
  db.saveTelegramConfig(nextCfg);

  if (params.sendTestMessage !== false) {
    await sendTelegramNotification(db, userId, {
      eventType: 'system_test',
      title: 'LUMA Connect Bot Verified',
      text: `LUMA connected to @${botUsername}. Chat ID ${chatId} is ready for alerts, AI reports, and risk notifications.`,
    });
  }

  db.recordAuditLog({
    userId,
    actor: `@${botUsername}`,
    category: 'messaging',
    severity: 'info',
    action: 'telegram_connected',
    details: `Verified Telegram bot @${botUsername} for chat ${chatId}.`,
  });

  return { ok: true, config: nextCfg, botUsername };
}

export async function sendTelegramNotification(
  db: LumaConnectDB,
  userId: string,
  params: {
    eventType: string;
    title: string;
    text: string;
    approval?: TradeApprovalRecord;
  }
): Promise<{ ok: boolean; status: 'sent' | 'failed' | 'skipped'; messageId?: string; error?: string }> {
  const conn = db.getConnection(userId, 'telegram');
  const cfg = db.getTelegramConfig(userId);
  if (!conn || conn.status !== 'connected' || cfg.status !== 'connected') {
    return { ok: false, status: 'skipped', error: 'Telegram is not connected.' };
  }

  if (
    params.eventType !== 'system_test' &&
    params.eventType !== 'manual_message' &&
    cfg.notifications[params.eventType] === false
  ) {
    db.logTelegramDelivery({
      userId,
      eventType: params.eventType,
      chatId: cfg.chatId,
      messagePreview: `${params.title}: ${params.text}`,
      status: 'skipped',
      errorMessage: `Notification category "${params.eventType}" disabled by user`,
    });
    return { ok: false, status: 'skipped', error: 'Notification event disabled.' };
  }

  const botToken = resolveTelegramBotToken(db, userId);
  if (!botToken || !cfg.chatId) {
    db.logTelegramDelivery({
      userId,
      eventType: params.eventType,
      chatId: cfg.chatId || 'missing',
      messagePreview: `${params.title}: ${params.text}`,
      status: 'failed',
      errorMessage: 'Missing bot token or chat ID',
    });
    return { ok: false, status: 'failed', error: 'Missing Telegram bot token or chat ID.' };
  }

  const formatted = `*[LUMA · ${params.title}]*\n${params.text}`;
  const body: Record<string, unknown> = {
    chat_id: cfg.chatId,
    text: formatted,
    parse_mode: 'Markdown',
    disable_web_page_preview: true,
  };

  if (params.approval && cfg.interactiveApprovals) {
    body.reply_markup = {
      inline_keyboard: [
        [
          { text: `Approve ${params.approval.direction} ${params.approval.symbol}`, callback_data: `approve:${params.approval.id}` },
          { text: 'Reject', callback_data: `reject:${params.approval.id}` },
        ],
      ],
    };
  }

  const apiRes = await callTelegramApi(botToken, 'sendMessage', body);
  if (!apiRes.ok) {
    db.logTelegramDelivery({
      userId,
      eventType: params.eventType,
      chatId: cfg.chatId,
      messagePreview: `${params.title}: ${params.text}`,
      status: 'failed',
      errorMessage: apiRes.description || 'sendMessage error',
    });
    return { ok: false, status: 'failed', error: apiRes.description };
  }

  const msgId = apiRes.result?.message_id ? String(apiRes.result.message_id) : undefined;
  db.logTelegramDelivery({
    userId,
    eventType: params.eventType,
    chatId: cfg.chatId,
    messagePreview: `${params.title}: ${params.text}`,
    status: 'sent',
    telegramMessageId: msgId,
  });
  db.touchConnectionExecuted(userId, 'telegram');
  return { ok: true, status: 'sent', messageId: msgId };
}

export function verifyTelegramIdentity(
  cfg: TelegramConfigRecord,
  senderUserId: string | number | undefined,
  chatId: string | number | undefined
): { authorized: boolean; reason?: string } {
  const chatStr = chatId !== undefined ? String(chatId).trim() : '';
  const userStr = senderUserId !== undefined ? String(senderUserId).trim() : '';

  if (!cfg.chatId || chatStr !== cfg.chatId) {
    return { authorized: false, reason: 'Unauthorized Telegram chat ID.' };
  }
  if (cfg.allowedUserIds.length === 0) {
    return {
      authorized: false,
      reason: 'No authorized Telegram User IDs configured for approval commands.',
    };
  }
  if (!userStr || !cfg.allowedUserIds.includes(userStr)) {
    return {
      authorized: false,
      reason: `Telegram user ${userStr || 'unknown'} is not in the authorized approver list.`,
    };
  }
  return { authorized: true };
}

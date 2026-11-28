import type { LumaConnectDB } from '../db/database.js';
import { sendTelegramNotification } from './telegram.js';

export interface NotificationPayload {
  eventType:
    | 'task_completed'
    | 'market_alert'
    | 'bot_error'
    | 'broker_disconnected'
    | 'risk_warning'
    | 'trade_approval'
    | 'order_executed';
  title: string;
  body: string;
}

export async function dispatchNotifications(
  db: LumaConnectDB,
  userId: string,
  payload: NotificationPayload
): Promise<{ sent: string[]; errors: string[] }> {
  const sent: string[] = [];
  const errors: string[] = [];

  // 1. Telegram (if connected)
  const tg = db.getTelegramConfig(userId);
  if (tg && tg.status === 'connected') {
    const res = await sendTelegramNotification(db, userId, {
      eventType: payload.eventType,
      title: payload.title,
      text: `<b>${payload.title}</b>\n${payload.body}`,
    });
    if (res.ok) sent.push('telegram');
    else if (res.error) errors.push(`telegram: ${res.error}`);
  }

  // 2. Discord Webhook & Email Webhook channels
  const channels = db.platform.listNotificationChannels(userId);
  for (const ch of channels) {
    if (!ch.enabled) continue;
    if (ch.channelType === 'discord') {
      const webhookUrl = String(ch.config.webhookUrl || '').trim();
      if (!webhookUrl.startsWith('https://discord.com/api/webhooks/') && !webhookUrl.startsWith('https://discordapp.com/api/webhooks/')) {
        errors.push('discord: Invalid Discord webhook URL');
        continue;
      }
      try {
        const resp = await fetch(webhookUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            content: `**${payload.title}**\n${payload.body}`,
          }),
        });
        if (resp.ok) sent.push('discord');
        else errors.push(`discord: HTTP ${resp.status}`);
      } catch (err) {
        errors.push(`discord: ${err instanceof Error ? err.message : 'failed'}`);
      }
    }
  }

  return { sent, errors };
}

export async function testNotificationChannel(
  db: LumaConnectDB,
  userId: string,
  channelId: string
): Promise<{ ok: boolean; error?: string }> {
  const channels = db.platform.listNotificationChannels(userId);
  const ch = channels.find((c) => c.id === channelId);
  if (!ch) return { ok: false, error: 'Notification channel not found.' };

  if (ch.channelType === 'discord') {
    const webhookUrl = String(ch.config.webhookUrl || '').trim();
    if (!webhookUrl.startsWith('https://discord.com/api/webhooks/') && !webhookUrl.startsWith('https://discordapp.com/api/webhooks/')) {
      db.platform.upsertNotificationChannel({
        ...ch,
        status: 'error',
        lastError: 'Invalid Discord webhook URL',
        lastTestedAt: new Date().toISOString(),
      });
      return { ok: false, error: 'Discord webhook URL must start with https://discord.com/api/webhooks/' };
    }
    try {
      const resp = await fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: 'LUMA Trading Platform: Discord notification channel verified.' }),
      });
      const ok = resp.ok;
      db.platform.upsertNotificationChannel({
        ...ch,
        status: ok ? 'connected' : 'error',
        lastError: ok ? null : `HTTP ${resp.status}`,
        lastTestedAt: new Date().toISOString(),
      });
      return ok ? { ok: true } : { ok: false, error: `Discord returned HTTP ${resp.status}` };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Connection failed';
      db.platform.upsertNotificationChannel({
        ...ch,
        status: 'error',
        lastError: msg,
        lastTestedAt: new Date().toISOString(),
      });
      return { ok: false, error: msg };
    }
  }

  db.platform.upsertNotificationChannel({
    ...ch,
    status: 'connected',
    lastError: null,
    lastTestedAt: new Date().toISOString(),
  });
  return { ok: true };
}

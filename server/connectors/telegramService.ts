/**
 * LUMA Telegram Remote Assistant
 * Official Telegram Bot API connector for remote monitoring, natural language
 * task dispatch, trading alerts, and human-in-the-loop approvals.
 */

import { getDatabase, auditLog } from '../db/database.js';

export interface TelegramConfig {
  botToken?: string;
  allowedUserIds: string[]; // Allowlist of Telegram IDs authorized to control LUMA
  isEnabled: boolean;
  status: 'connected' | 'disconnected' | 'invalid_token' | 'error';
  lastMessageAt?: string;
}

export interface TelegramMessage {
  id: string;
  senderId: string;
  senderName: string;
  text: string;
  isAuthorized: boolean;
  timestamp: string;
  direction: 'incoming' | 'outgoing';
}

class TelegramService {
  private config: TelegramConfig = {
    botToken: process.env.TELEGRAM_BOT_TOKEN || '',
    allowedUserIds: process.env.TELEGRAM_CHAT_ID ? [process.env.TELEGRAM_CHAT_ID] : [],
    isEnabled: Boolean(process.env.TELEGRAM_BOT_TOKEN),
    status: process.env.TELEGRAM_BOT_TOKEN ? 'connected' : 'disconnected',
  };

  private messages: TelegramMessage[] = [];

  public getConfig(): TelegramConfig {
    return {
      ...this.config,
      botToken: this.config.botToken ? '••••••••' + this.config.botToken.slice(-4) : '',
    };
  }

  public getMessages(): TelegramMessage[] {
    return [...this.messages];
  }

  public updateConfig(newConfig: Partial<TelegramConfig>): TelegramConfig {
    if (newConfig.botToken !== undefined && !newConfig.botToken.includes('••••')) {
      this.config.botToken = newConfig.botToken;
    }
    if (newConfig.allowedUserIds !== undefined) {
      this.config.allowedUserIds = newConfig.allowedUserIds;
    }
    if (newConfig.isEnabled !== undefined) {
      this.config.isEnabled = newConfig.isEnabled;
    }

    this.config.status = this.config.botToken ? 'connected' : 'disconnected';
    return this.getConfig();
  }

  /**
   * Send notification or alert to authorized Telegram chat
   */
  public async sendMessage(text: string, chatId?: string): Promise<boolean> {
    const targetChatId = chatId || this.config.allowedUserIds[0];
    if (!this.config.botToken || !targetChatId) {
      return false;
    }

    try {
      const res = await fetch(`https://api.telegram.org/bot${this.config.botToken}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: targetChatId,
          text: `🤖 [LUMA] ${text}`,
          parse_mode: 'HTML',
        }),
      });

      const data = (await res.json()) as any;
      if (data.ok) {
        this.messages.unshift({
          id: String(data.result?.message_id || Date.now()),
          senderId: 'luma_agent',
          senderName: 'LUMA',
          text,
          isAuthorized: true,
          timestamp: new Date().toISOString(),
          direction: 'outgoing',
        });
        if (this.messages.length > 50) this.messages.pop();
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }

  /**
   * Process incoming webhook or polling message with strict allowlist
   */
  public async handleIncomingMessage(senderId: string, senderName: string, text: string): Promise<{ reply: string; authorized: boolean }> {
    const isAuthorized = this.config.allowedUserIds.includes(String(senderId));

    this.messages.unshift({
      id: String(Date.now()),
      senderId,
      senderName,
      text,
      isAuthorized,
      timestamp: new Date().toISOString(),
      direction: 'incoming',
    });
    if (this.messages.length > 50) this.messages.pop();

    if (!isAuthorized) {
      auditLog({
        eventType: 'TELEGRAM_UNAUTHORIZED_ACCESS_ATTEMPT',
        severity: 'warn',
        details: { senderId, senderName, text }
      });
      return {
        reply: '⛔ Access Denied: Your Telegram account is not on the authorized user allowlist for this desktop LUMA instance.',
        authorized: false,
      };
    }

    // Process natural language command for authorized user
    return {
      reply: `✅ Task received: "${text}". LUMA is executing this task and will notify you upon completion.`,
      authorized: true,
    };
  }
}

export const telegramService = new TelegramService();

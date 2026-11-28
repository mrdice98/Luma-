import type { LumaConnectDB } from '../db/database.js';
import type { TradingBotRecord } from '../db/platformStore.js';
import { fetchMarketQuote } from '../connectors/marketData.js';
import { dispatchNotifications } from '../connectors/notifications.js';
import { stageTradeApproval } from './riskEngine.js';

let botInterval: ReturnType<typeof setInterval> | null = null;

export async function runBotCycle(db: LumaConnectDB, bot: TradingBotRecord): Promise<{
  ok: boolean;
  message: string;
  bot: TradingBotRecord;
}> {
  const riskCfg = db.getRiskConfig(bot.userId);
  if (riskCfg.killSwitchActive) {
    const updated = db.platform.upsertBot({
      ...bot,
      status: 'paused',
      lastRunAt: new Date().toISOString(),
      lastError: 'Paused by Global Kill Switch.',
    });
    return { ok: false, message: 'Kill switch active', bot: updated };
  }

  const symbol = bot.instruments[0] || 'EUR/USD';
  const quote = await fetchMarketQuote(db, bot.userId, symbol);
  const now = new Date().toISOString();

  if (quote.status === 'disconnected' || quote.price === null) {
    const updated = db.platform.upsertBot({
      ...bot,
      lastRunAt: now,
      lastError: quote.error || `Market data disconnected for ${symbol}`,
    });
    db.recordAuditLog({
      userId: bot.userId,
      actor: bot.name,
      category: 'bot',
      severity: 'warning',
      action: 'bot_market_disconnected',
      details: `Bot "${bot.name}" skipped cycle: ${updated.lastError}`,
    });
    return { ok: false, message: updated.lastError || 'Market data disconnected', bot: updated };
  }

  // Deterministic signal evaluation based on live/delayed market quote
  const chg = quote.changePercent ?? 0;
  const signalTriggered = Math.abs(chg) >= 0.45;
  let message = `Scanned ${symbol} at ${quote.price} (${quote.source} · ${quote.status}), change ${chg.toFixed(2)}%. No entry trigger.`;

  if (signalTriggered) {
    const direction: 'BUY' | 'SELL' = chg > 0 ? 'BUY' : 'SELL';
    const slDist = quote.price * 0.008;
    const tpDist = slDist * 2.1;
    const stopLoss = Number((direction === 'BUY' ? quote.price - slDist : quote.price + slDist).toFixed(4));
    const takeProfit = Number((direction === 'BUY' ? quote.price + tpDist : quote.price - tpDist).toFixed(4));

    const staged = await stageTradeApproval(db, bot.userId, {
      appId: bot.brokerId || 'paper',
      symbol,
      direction,
      orderType: 'MARKET',
      quantity: symbol.includes('/') && !symbol.includes('BTC') && !symbol.includes('ETH') ? 10000 : 0.1,
      entryPrice: quote.price,
      stopLoss,
      takeProfit,
      riskPct: bot.riskPerTradePct,
      rationale: `Autonomous bot "${bot.name}" (${bot.strategyName} · ${bot.timeframe}) detected ${chg.toFixed(2)}% move on ${symbol} via ${quote.source}.`,
      requestedMode: bot.tradingMode,
    });

    message = `Signal ${direction} on ${symbol} @ ${quote.price}. Approval ${staged.approval.status}: ${staged.riskValidation.passed ? 'Passed Risk Engine' : staged.riskValidation.reasons.join('; ')}`;

    if (bot.notificationsEnabled) {
      await dispatchNotifications(db, bot.userId, {
        eventType: 'trade_approval',
        title: `Bot ${bot.name}: ${direction} ${symbol}`,
        body: message,
      });
    }
  }

  const updated = db.platform.upsertBot({
    ...bot,
    lastRunAt: now,
    lastSignalAt: signalTriggered ? now : bot.lastSignalAt,
    lastError: null,
  });

  return { ok: true, message, bot: updated };
}

export function startBotScheduler(db: LumaConnectDB, intervalMs = 30_000): void {
  if (botInterval) return;
  botInterval = setInterval(() => {
    const running = db.platform.listAllRunningBots();
    for (const bot of running) {
      void runBotCycle(db, bot).catch(() => null);
    }
  }, intervalMs);
}

export function stopBotScheduler(): void {
  if (botInterval) {
    clearInterval(botInterval);
    botInterval = null;
  }
}

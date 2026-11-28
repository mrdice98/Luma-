import crypto from 'crypto';
import type { LumaConnectDB, WebhookEventRecord } from '../db/database.js';
import { verifyWebhookSignature } from '../security/crypto.js';
import { fetchMarketQuote } from './marketData.js';
import { sendTelegramNotification } from './telegram.js';
import { proposeTradeWithRiskGate } from '../engine/riskEngine.js';

export interface ParsedTradingViewAlert {
  symbol: string;
  timeframe: string;
  signalType: 'BUY' | 'SELL' | 'ALERT';
  indicator: string;
  price: number | null;
  stopLoss: number | null;
  takeProfit: number | null;
  strategyName: string;
  message: string;
}

export function parseTradingViewPayload(rawBody: string): ParsedTradingViewAlert {
  let obj: Record<string, unknown> = {};
  try {
    obj = JSON.parse(rawBody) as Record<string, unknown>;
  } catch {
    // Support plain-text Pine Script alert strings like "BUY EUR/USD 1H @ 1.0844 RSI oversold"
    const symMatch = rawBody.match(/\b([A-Z]{3}\/[A-Z]{3}|BTC\/USD|BTCUSDT|XAU\/USD|EURUSD|GBPUSD|NVDA|AAPL|US500|NAS100)\b/i);
    const tfMatch = rawBody.match(/\b(1m|5m|15m|30m|1H|4H|1D|1W)\b/i);
    const dirMatch = rawBody.match(/\b(BUY|LONG|SELL|SHORT)\b/i);
    const priceMatch = rawBody.match(/@\s*([0-9]+(?:\.[0-9]+)?)/);
    const dirUpper = dirMatch ? dirMatch[1].toUpperCase() : 'ALERT';
    return {
      symbol: (symMatch?.[1] || 'EUR/USD').toUpperCase(),
      timeframe: tfMatch?.[1] || '1H',
      signalType:
        dirUpper === 'BUY' || dirUpper === 'LONG'
          ? 'BUY'
          : dirUpper === 'SELL' || dirUpper === 'SHORT'
          ? 'SELL'
          : 'ALERT',
      indicator: 'Pine Script Alert',
      price: priceMatch ? Number(priceMatch[1]) : null,
      stopLoss: null,
      takeProfit: null,
      strategyName: 'TradingView Alert',
      message: rawBody.slice(0, 280),
    };
  }

  const rawDir = String(obj.signal ?? obj.action ?? obj.side ?? obj.strategy_order ?? 'ALERT').toUpperCase();
  const signalType: ParsedTradingViewAlert['signalType'] =
    rawDir.includes('BUY') || rawDir.includes('LONG')
      ? 'BUY'
      : rawDir.includes('SELL') || rawDir.includes('SHORT')
      ? 'SELL'
      : 'ALERT';

  const rawSym = String(obj.symbol ?? obj.ticker ?? 'EUR/USD').toUpperCase();
  const formattedSym =
    rawSym.length === 6 && !rawSym.includes('/') && /^(EUR|GBP|USD|JPY|AUD|NZD|CAD|CHF|XAU)/.test(rawSym)
      ? `${rawSym.slice(0, 3)}/${rawSym.slice(3)}`
      : rawSym;

  return {
    symbol: formattedSym,
    timeframe: String(obj.timeframe ?? obj.interval ?? '1H'),
    signalType,
    indicator: String(obj.indicator ?? obj.strategy ?? 'TradingView Pine'),
    price: obj.price !== undefined && obj.price !== null ? Number(obj.price) : null,
    stopLoss: obj.stopLoss !== undefined && obj.stopLoss !== null ? Number(obj.stopLoss) : null,
    takeProfit: obj.takeProfit !== undefined && obj.takeProfit !== null ? Number(obj.takeProfit) : null,
    strategyName: String(obj.strategy ?? obj.alert_name ?? 'TradingView Strategy'),
    message: String(obj.message ?? obj.comment ?? `${signalType} signal on ${formattedSym}`),
  };
}

export function getTradingViewSecret(db: LumaConnectDB, userId: string): string {
  const conn = db.getConnection(userId, 'tradingview');
  if (conn) {
    const stored = db.getDecryptedCredential(userId, conn.id, 'TRADINGVIEW_WEBHOOK_SECRET');
    if (stored) return stored;
  }
  const envSec = process.env.TRADINGVIEW_WEBHOOK_SECRET?.trim();
  if (envSec && !envSec.startsWith('MY_')) return envSec;
  return '';
}

export async function processTradingViewWebhook(
  db: LumaConnectDB,
  userId: string,
  params: {
    rawBody: string;
    signatureHeader?: string;
  }
): Promise<{
  ok: boolean;
  verified: boolean;
  event?: WebhookEventRecord;
  approvalId?: string | null;
  error?: string;
}> {
  let bodyObj: Record<string, unknown> = {};
  try {
    bodyObj = JSON.parse(params.rawBody) as Record<string, unknown>;
  } catch {
    bodyObj = { raw: params.rawBody };
  }

  const secret = getTradingViewSecret(db, userId);
  if (!secret) {
    return {
      ok: false,
      verified: false,
      error: 'TradingView webhook secret is not configured. Complete TradingView Connect setup first.',
    };
  }

  const verified = verifyWebhookSignature(
    params.rawBody,
    secret,
    params.signatureHeader,
    typeof bodyObj.secret === 'string' ? bodyObj.secret : undefined
  );

  const parsed = parseTradingViewPayload(params.rawBody);

  if (!verified) {
    const rejectedEvent = db.recordWebhookEvent({
      userId,
      source: 'tradingview',
      verified: false,
      symbol: parsed.symbol,
      timeframe: parsed.timeframe,
      signalType: parsed.signalType,
      indicator: parsed.indicator,
      price: parsed.price,
      payload: bodyObj,
      aiSummary: null,
      approvalId: null,
      status: 'rejected_invalid_signature',
    });
    db.recordAuditLog({
      userId,
      actor: 'TRADINGVIEW_WEBHOOK',
      category: 'security',
      severity: 'warning',
      action: 'tradingview_invalid_signature',
      details: `Rejected unsigned/invalid TradingView alert for ${parsed.symbol}.`,
    });
    return {
      ok: false,
      verified: false,
      event: rejectedEvent,
      error: 'Invalid TradingView webhook signature or secret.',
    };
  }

  const quote = await fetchMarketQuote(db, userId, parsed.symbol);
  const entry = (parsed.price && parsed.price > 0 ? parsed.price : quote.price) ?? 1.0850;
  const dec = entry > 100 ? 2 : 5;
  const dist = entry * (entry > 100 ? 0.012 : 0.0025);
  const dir: 'BUY' | 'SELL' =
    parsed.signalType === 'SELL' ? 'SELL' : parsed.signalType === 'BUY' ? 'BUY' : quote.bias === 'BEARISH' ? 'SELL' : 'BUY';

  const sl =
    parsed.stopLoss && parsed.stopLoss > 0
      ? parsed.stopLoss
      : Number((dir === 'BUY' ? entry - dist : entry + dist).toFixed(dec));
  const tp =
    parsed.takeProfit && parsed.takeProfit > 0
      ? parsed.takeProfit
      : Number((dir === 'BUY' ? entry + dist * 2.2 : entry - dist * 2.2).toFixed(dec));

  const aiSummary = `LUMA TradingView Analysis (${parsed.symbol} · ${parsed.timeframe}): Signal ${parsed.signalType} via ${parsed.indicator} @ ${entry}. Market bias is ${quote.bias} (RSI ${quote.rsi14}, Support ${quote.support}, Resistance ${quote.resistance}). Staged ${dir} proposal with SL ${sl}, TP ${tp}.`;

  let approvalId: string | null = null;
  if (parsed.signalType === 'BUY' || parsed.signalType === 'SELL') {
    const broker = db.getConnection(userId, 'mt5')?.status === 'connected' ? 'mt5' : 'paper-sandbox';
    const prop = await proposeTradeWithRiskGate(db, userId, {
      appId: broker,
      symbol: parsed.symbol,
      direction: dir,
      quantity: parsed.symbol.includes('/') && entry < 50 ? 0.5 : 1,
      entryPrice: entry,
      stopLoss: sl,
      takeProfit: tp,
      riskPct: 0.5,
      rationale: `TradingView ${parsed.strategyName} (${parsed.timeframe}): ${parsed.message}`,
      idempotencyKey: `tv-${parsed.symbol}-${parsed.timeframe}-${dir}-${crypto.createHash('sha256').update(params.rawBody).digest('hex').slice(0, 12)}`,
    });
    approvalId = prop.approval.id;
  }

  const event = db.recordWebhookEvent({
    userId,
    source: 'tradingview',
    verified: true,
    symbol: parsed.symbol,
    timeframe: parsed.timeframe,
    signalType: parsed.signalType,
    indicator: parsed.indicator,
    price: entry,
    payload: bodyObj,
    aiSummary,
    approvalId,
    status: approvalId ? 'analyzed_and_staged' : 'analyzed',
  });

  await sendTelegramNotification(db, userId, {
    eventType: 'ai_analysis_completed',
    title: `TradingView Alert · ${parsed.symbol}`,
    text: aiSummary,
  });

  db.touchConnectionExecuted(userId, 'tradingview');
  return { ok: true, verified: true, event, approvalId };
}

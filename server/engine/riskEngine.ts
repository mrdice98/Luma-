import crypto from 'crypto';
import type { LumaConnectDB, RiskConfigRecord, TradeApprovalRecord } from '../db/database.js';
import { getBrokerConnector } from '../connectors/brokerFramework.js';
import { sendTelegramNotification } from '../connectors/telegram.js';

export interface ProposedTradeInput {
  appId: string;
  symbol: string;
  direction: 'BUY' | 'SELL';
  orderType?: 'MARKET' | 'LIMIT' | 'STOP';
  quantity: number;
  entryPrice: number;
  stopLoss: number;
  takeProfit: number;
  riskPct?: number;
  rationale: string;
  idempotencyKey?: string;
  requestedMode?: 'paper' | 'live';
}

export interface RiskValidationResult {
  passed: boolean;
  reasons: string[];
  computedRiskReward: number;
  computedRiskPct: number;
  notionalUsd: number;
  enforcedMode: 'paper' | 'live';
}

function isWithinTradingWindow(windowStr: string): boolean {
  const match = windowStr.match(/(\d{2}):(\d{2})\s*-\s*(\d{2}):(\d{2})/);
  if (!match) return true;
  const startMin = Number(match[1]) * 60 + Number(match[2]);
  const endMin = Number(match[3]) * 60 + Number(match[4]);
  if (startMin === 0 && endMin >= 23 * 60 + 59) return true;
  const now = new Date();
  const curMin = now.getUTCHours() * 60 + now.getUTCMinutes();
  if (startMin <= endMin) return curMin >= startMin && curMin <= endMin;
  return curMin >= startMin || curMin <= endMin;
}

export function evaluateTradeRisk(
  db: LumaConnectDB,
  userId: string,
  input: ProposedTradeInput
): RiskValidationResult {
  const cfg: RiskConfigRecord = db.getRiskConfig(userId);
  const reasons: string[] = [];

  if (cfg.killSwitchActive) {
    reasons.push('Global Kill Switch is active. All trade proposals and executions are halted.');
  }

  let enforcedMode: 'paper' | 'live' = input.requestedMode === 'live' ? 'live' : 'paper';
  if (enforcedMode === 'live') {
    if (cfg.paperModeOnly || !cfg.liveExecutionAuthorized) {
      reasons.push('Live execution is locked by backend policy (Paper Mode Only is enforced).');
    } else {
      const exch = db.getExchangeAccount(userId, input.appId);
      if (exch && (!exch.executionEnabled || exch.readOnly)) {
        reasons.push(`Connection "${input.appId}" is Read-Only; enable explicit trade execution first.`);
      }
    }
  }

  if (!input.symbol || !input.symbol.trim()) {
    reasons.push('Instrument symbol is required.');
  }
  if (!Number.isFinite(input.quantity) || input.quantity <= 0) {
    reasons.push('Order quantity must be greater than zero.');
  }
  if (!Number.isFinite(input.entryPrice) || input.entryPrice <= 0) {
    reasons.push('Entry price must be positive.');
  }

  // Stop-loss validation
  if (cfg.mandatoryStopLoss) {
    if (!Number.isFinite(input.stopLoss) || input.stopLoss <= 0) {
      reasons.push('Mandatory stop-loss policy requires a valid Stop-Loss price.');
    } else if (input.direction === 'BUY' && input.stopLoss >= input.entryPrice) {
      reasons.push('For BUY trades, Stop-Loss must be strictly below Entry Price.');
    } else if (input.direction === 'SELL' && input.stopLoss <= input.entryPrice) {
      reasons.push('For SELL trades, Stop-Loss must be strictly above Entry Price.');
    }
  }

  // R:R check
  const riskDist = Math.abs(input.entryPrice - input.stopLoss);
  const rewardDist = Math.abs(input.takeProfit - input.entryPrice);
  const rr = riskDist > 0 ? Number((rewardDist / riskDist).toFixed(2)) : 0;
  if (input.takeProfit > 0 && riskDist > 0 && rr < cfg.minRiskReward) {
    reasons.push(`Risk-to-Reward (${rr}) is below minimum threshold (${cfg.minRiskReward}).`);
  }

  // Risk % check
  const computedRiskPct = Number((input.riskPct ?? 0.5).toFixed(2));
  if (computedRiskPct > cfg.maxRiskPerTradePct) {
    reasons.push(
      `Proposed risk (${computedRiskPct}%) exceeds max risk per trade (${cfg.maxRiskPerTradePct}%).`
    );
  }

  // Drawdown & Daily loss check
  const acctEquity = 50000;
  const dailyLossPct = (cfg.dailyRealizedLossUsd / acctEquity) * 100;
  if (dailyLossPct >= cfg.maxDailyLossPct) {
    reasons.push(`Daily realized loss (${dailyLossPct.toFixed(2)}%) reached max daily loss (${cfg.maxDailyLossPct}%).`);
  }
  if (cfg.accountDrawdownPct >= cfg.maxDrawdownPct) {
    reasons.push(`Account drawdown (${cfg.accountDrawdownPct}%) reached max drawdown (${cfg.maxDrawdownPct}%).`);
  }

  // Open positions check
  const brokers = db.listBrokerAccounts(userId);
  const exchanges = db.listExchangeAccounts(userId);
  const openPosCount =
    brokers.reduce((s, b) => s + ((b.positions as unknown[])?.length || 0), 0) +
    exchanges.reduce((s, e) => s + ((e.positions as unknown[])?.length || 0), 0);
  if (openPosCount >= cfg.maxOpenPositions) {
    reasons.push(`Open positions (${openPosCount}) reached max open positions (${cfg.maxOpenPositions}).`);
  }

  // Notional exposure check (forex lots scaled by 100,000 if quantity <= 10 and FX pair)
  const isFx = /^(EUR|GBP|USD|AUD|NZD|CAD|CHF|JPY){2}$/i.test(input.symbol.replace('/', ''));
  const notionalUsd = Number(
    (isFx && input.quantity <= 20
      ? input.quantity * 100000
      : input.quantity * input.entryPrice
    ).toFixed(2)
  );
  if (notionalUsd > cfg.maxPositionSizeUsd && !isFx) {
    reasons.push(
      `Position notional ($${notionalUsd.toLocaleString()}) exceeds max position size ($${cfg.maxPositionSizeUsd.toLocaleString()}).`
    );
  }

  if (!isWithinTradingWindow(cfg.tradingHoursWindow)) {
    reasons.push(`Current UTC time is outside allowed trading hours (${cfg.tradingHoursWindow}).`);
  }

  // Duplicate pending order check
  const recentApprovals = db.listTradeApprovals(userId, 20);
  const duplicatePending = recentApprovals.find(
    (a) =>
      a.status === 'pending' &&
      a.symbol.toUpperCase() === input.symbol.toUpperCase() &&
      a.direction === input.direction &&
      Date.now() - new Date(a.createdAt).getTime() < 60_000
  );
  if (duplicatePending) {
    reasons.push(
      `Duplicate pending ${input.direction} approval already exists for ${input.symbol} (${duplicatePending.id}).`
    );
  }

  return {
    passed: reasons.length === 0,
    reasons,
    computedRiskReward: rr,
    computedRiskPct,
    notionalUsd,
    enforcedMode,
  };
}

export const stageTradeApproval = proposeTradeWithRiskGate;
export async function proposeTradeWithRiskGate(
  db: LumaConnectDB,
  userId: string,
  input: ProposedTradeInput
): Promise<{
  ok: boolean;
  approval: TradeApprovalRecord;
  riskValidation: RiskValidationResult;
  duplicate?: boolean;
}> {
  const idempotencyKey =
    input.idempotencyKey?.trim() ||
    `idem-${input.appId}-${input.symbol}-${input.direction}-${crypto.randomUUID().slice(0, 8)}`;

  const existingIdem = db.findApprovalByIdempotencyKey(userId, idempotencyKey);
  if (existingIdem) {
    return {
      ok: true,
      approval: existingIdem,
      riskValidation: existingIdem.riskCheck as unknown as RiskValidationResult,
      duplicate: true,
    };
  }

  const risk = evaluateTradeRisk(db, userId, input);
  const conn = db.getConnection(userId, input.appId);
  const rrLabel = risk.computedRiskReward > 0 ? `1 : ${risk.computedRiskReward}` : '1 : 2.0';

  const approval = db.createTradeApproval({
    userId,
    connectionId: conn?.id ?? 'paper-sandbox',
    appId: input.appId,
    symbol: input.symbol.toUpperCase(),
    direction: input.direction,
    orderType: input.orderType ?? 'MARKET',
    quantity: input.quantity,
    entryPrice: input.entryPrice,
    stopLoss: input.stopLoss,
    takeProfit: input.takeProfit,
    riskPct: risk.computedRiskPct,
    riskReward: rrLabel,
    mode: risk.enforcedMode,
    rationale: input.rationale,
    idempotencyKey,
    status: risk.passed ? 'pending' : 'blocked',
    riskCheck: risk as unknown as Record<string, unknown>,
  });

  db.recordAuditLog({
    userId,
    actor: 'GUARDIAN_RISK_ENGINE',
    category: 'risk',
    severity: risk.passed ? 'info' : 'warning',
    action: risk.passed ? 'trade_proposed' : 'trade_blocked',
    details: `${approval.direction} ${approval.quantity} ${approval.symbol} @ ${approval.entryPrice} (${approval.mode}): ${
      risk.passed ? 'Passed risk limits, awaiting manual approval' : risk.reasons.join('; ')
    }`,
  });

  if (risk.passed) {
    await sendTelegramNotification(db, userId, {
      eventType: 'trade_proposed',
      title: `Trade Proposal · ${approval.symbol}`,
      text: `Direction: ${approval.direction} (${approval.mode.toUpperCase()})\nEntry: ${approval.entryPrice}\nSL: ${approval.stopLoss} | TP: ${approval.takeProfit}\nRisk: ${approval.riskPct}% (${approval.riskReward})\nID: ${approval.id}`,
      approval,
    });
  } else {
    await sendTelegramNotification(db, userId, {
      eventType: 'risk_limit_reached',
      title: `Risk Gate Blocked · ${approval.symbol}`,
      text: `Blocked ${approval.direction} ${approval.symbol}: ${risk.reasons.join(' | ')}`,
    });
  }

  return { ok: risk.passed, approval, riskValidation: risk };
}

export async function approveAndExecuteTrade(
  db: LumaConnectDB,
  userId: string,
  approvalId: string,
  approvedBy: string
): Promise<{ ok: boolean; approval?: TradeApprovalRecord; error?: string }> {
  const approval = db.getTradeApproval(userId, approvalId);
  if (!approval) return { ok: false, error: 'Trade approval record not found.' };
  if (approval.status === 'executed') {
    return { ok: true, approval }; // Idempotent replay protection
  }
  if (approval.status !== 'pending' && approval.status !== 'approved') {
    return { ok: false, error: `Cannot approve trade in status "${approval.status}".` };
  }

  // Re-run risk check at execution time so late kill-switch or limit changes are enforced
  const recheck = evaluateTradeRisk(db, userId, {
    appId: approval.appId,
    symbol: approval.symbol,
    direction: approval.direction,
    orderType: approval.orderType,
    quantity: approval.quantity,
    entryPrice: approval.entryPrice,
    stopLoss: approval.stopLoss,
    takeProfit: approval.takeProfit,
    riskPct: approval.riskPct,
    rationale: approval.rationale,
    requestedMode: approval.mode,
  });

  // Ignore duplicate-self warning during execution recheck
  const hardErrors = recheck.reasons.filter((r) => !r.startsWith('Duplicate pending'));
  if (hardErrors.length > 0) {
    const blocked = db.resolveTradeApproval(userId, approvalId, {
      status: 'blocked',
      approvedBy,
      executionResult: { ok: false, reasons: hardErrors },
    });
    return { ok: false, approval: blocked ?? undefined, error: hardErrors.join(' ') };
  }

  const connector = getBrokerConnector(approval.appId);
  const conn = db.getConnection(userId, approval.appId);

  let execResult: Record<string, unknown>;
  if (connector && conn && conn.status === 'connected') {
    const res = await connector.submitOrder(db, userId, {
      symbol: approval.symbol,
      side: approval.direction,
      type: approval.orderType,
      quantity: approval.quantity,
      price: approval.entryPrice,
      stopLoss: approval.stopLoss,
      takeProfit: approval.takeProfit,
      mode: approval.mode,
    });
    if (!res.ok) {
      const failed = db.resolveTradeApproval(userId, approvalId, {
        status: 'blocked',
        approvedBy,
        executionResult: res as unknown as Record<string, unknown>,
      });
      return { ok: false, approval: failed ?? undefined, error: res.message };
    }
    execResult = res as unknown as Record<string, unknown>;
    db.touchConnectionExecuted(userId, approval.appId);
  } else {
    execResult = {
      ok: true,
      orderId: `paper-${crypto.randomUUID().slice(0, 8)}`,
      status: 'filled',
      fillPrice: approval.entryPrice,
      message: `Paper Sandbox ${approval.direction} ${approval.quantity} ${approval.symbol} filled @ ${approval.entryPrice}`,
      executedAt: new Date().toISOString(),
    };
  }

  const executed = db.resolveTradeApproval(userId, approvalId, {
    status: 'executed',
    approvedBy,
    executionResult: execResult,
  })!;

  db.recordAuditLog({
    userId,
    actor: approvedBy,
    category: 'order',
    severity: 'info',
    action: 'trade_approved_executed',
    details: String(execResult.message || `Executed ${executed.symbol}`),
  });

  await sendTelegramNotification(db, userId, {
    eventType: 'trade_executed',
    title: `Trade Executed · ${executed.symbol}`,
    text: `${execResult.message}\nApproved by: ${approvedBy}`,
  });

  return { ok: true, approval: executed };
}

export async function rejectTradeApproval(
  db: LumaConnectDB,
  userId: string,
  approvalId: string,
  rejectedBy: string
): Promise<{ ok: boolean; approval?: TradeApprovalRecord; error?: string }> {
  const existing = db.getTradeApproval(userId, approvalId);
  if (!existing) return { ok: false, error: 'Trade approval record not found.' };
  if (existing.status === 'executed') {
    return { ok: false, error: 'Trade already executed and cannot be rejected.' };
  }

  const rejected = db.resolveTradeApproval(userId, approvalId, {
    status: 'rejected',
    approvedBy: rejectedBy,
  })!;

  db.recordAuditLog({
    userId,
    actor: rejectedBy,
    category: 'order',
    severity: 'info',
    action: 'trade_rejected',
    details: `Rejected trade proposal ${rejected.id} (${rejected.direction} ${rejected.symbol})`,
  });

  await sendTelegramNotification(db, userId, {
    eventType: 'trade_rejected',
    title: `Trade Rejected · ${rejected.symbol}`,
    text: `Proposal ${rejected.id} (${rejected.direction} ${rejected.symbol}) was rejected by ${rejectedBy}.`,
  });

  return { ok: true, approval: rejected };
}

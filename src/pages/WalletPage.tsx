import React, { useMemo, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  CandlestickChart,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  KeyRound,
  Layers,
  Plug,
  RefreshCw,
  Scale,
  Search,
  Server,
  ShieldCheck,
  TrendingDown,
  TrendingUp,
  Unplug,
  Wallet,
  X,
} from 'lucide-react';
import { AppLogo } from '../components/AppLogo';
import { useLuma } from '../context/LumaContext';
import type {
  ConnectedTradingAccount,
  MarketCategory,
  TradingIntegration,
} from '../types/luma';

type HistoryFilter = 'all' | 'filled' | 'open' | 'pending' | 'cancelled';
type MarketAppTab = 'All' | MarketCategory;

const APP_MARKET_TABS: MarketAppTab[] = [
  'All',
  'Forex',
  'Crypto',
  'Stocks',
  'Indices',
  'Commodities',
];

const SECRET_REQUIRED_EXCHANGES = new Set([
  'bybit',
  'binance',
  'alpaca',
  'okx',
  'kucoin',
  'kraken',
  'coinbase',
]);

const PASSPHRASE_EXCHANGES = new Set(['okx', 'kucoin']);

const BROKER_LOGIN_PLATFORMS = new Set([
  'mt5',
  'mt4',
  'exness',
  'icmarkets',
  'ctrader',
  'ibkr',
  'ig',
  'tradovate',
]);

interface UnifiedTradeRow {
  id: string;
  timestamp: string;
  symbol: string;
  side: 'BUY' | 'SELL';
  tradeType: string;
  quantity: number;
  price: number;
  stopLoss?: number;
  takeProfit?: number;
  pnl: number | null;
  source: string;
  status: 'open' | 'filled' | 'pending' | 'awaiting_approval' | 'cancelled' | 'rejected';
  positionId?: string;
  orderId?: string;
  exchangeId?: string;
  brokerPositionId?: string;
}

export const WalletPage: React.FC = () => {
  const {
    paperBalance,
    positions,
    orders,
    bots,
    safety,
    integrations,
    connectedAccounts,
    connectTradingAccount,
    switchAccountMode,
    refreshTradingAccount,
    disconnectTradingAccount,
    setActivePage,
    setSelectedSymbol,
    closePaperPosition,
    closeBrokerPosition,
    closeAllPositionsRealTime,
    cancelOrder,
    deleteTradeHistoryItem,
    clearAllTradeHistory,
    updateSafety,
  } = useLuma();

  const [selectedAccountScope, setSelectedAccountScope] = useState<'all' | 'paper' | string>('all');
  const [appMarketTab, setAppMarketTab] = useState<MarketAppTab>('All');
  const [filter, setFilter] = useState<HistoryFilter>('all');
  const [search, setSearch] = useState('');
  const [refreshingId, setRefreshingId] = useState<string | null>(null);
  const [closingBusy, setClosingBusy] = useState(false);
  const [walletActionMsg, setWalletActionMsg] = useState<{ ok: boolean; text: string } | null>(null);

  // Exchange / Broker Connect Modal state
  const [connectingApp, setConnectingApp] = useState<TradingIntegration | null>(null);
  const [accountMode, setAccountMode] = useState<'demo' | 'live'>('demo');
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [apiSecretInput, setApiSecretInput] = useState('');
  const [passphraseInput, setPassphraseInput] = useState('');
  const [bridgeUrlInput, setBridgeUrlInput] = useState('');
  const [accountNumberInput, setAccountNumberInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [serverNameInput, setServerNameInput] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [showSecret, setShowSecret] = useState(false);
  const [showBrokerPassword, setShowBrokerPassword] = useState(false);
  const [connectBusy, setConnectBusy] = useState(false);
  const [connectError, setConnectError] = useState<string | null>(null);

  // Filter trading broker & exchange apps (Forex, Crypto, Stocks, Indices, Commodities)
  const tradingApps = useMemo(
    () =>
      integrations.filter(
        (item) =>
          item.category === 'Broker & Platform' || item.category === 'Crypto Exchange'
      ),
    [integrations]
  );

  const visibleTradingApps = useMemo(() => {
    if (appMarketTab === 'All') return tradingApps;
    return tradingApps.filter((app) => app.assetClasses?.includes(appMarketTab));
  }, [tradingApps, appMarketTab]);

  const connectedByExchangeId = useMemo(
    () => new Map(connectedAccounts.map((a) => [a.exchangeId, a])),
    [connectedAccounts]
  );

  const selectedExchangeAccount: ConnectedTradingAccount | null = useMemo(() => {
    if (selectedAccountScope === 'all' || selectedAccountScope === 'paper') {
      return null;
    }
    return connectedAccounts.find((a) => a.exchangeId === selectedAccountScope) ?? null;
  }, [connectedAccounts, selectedAccountScope]);

  // Paper Sandbox Metrics
  const paperUnrealized = useMemo(
    () => positions.reduce((sum, p) => sum + p.unrealizedPnl, 0),
    [positions]
  );
  const paperUsedMargin = useMemo(
    () => positions.reduce((sum, p) => sum + p.marginUsed, 0),
    [positions]
  );
  const paperEquity = paperBalance + paperUnrealized;

  // Dynamic Wallet KPI Totals (Aggregated All OR Selected Exchange OR Paper Sandbox)
  const walletMetrics = useMemo(() => {
    if (selectedExchangeAccount) {
      const a = selectedExchangeAccount;
      const openWin = a.positions
        .filter((p) => p.unrealizedPnl >= 0)
        .reduce((s, p) => s + p.unrealizedPnl, 0);
      const openLoss = a.positions
        .filter((p) => p.unrealizedPnl < 0)
        .reduce((s, p) => s + Math.abs(p.unrealizedPnl), 0);
      const totalProfit = a.realizedProfit + openWin;
      const totalLoss = a.realizedLoss + openLoss;
      const winCount =
        a.positions.filter((p) => p.unrealizedPnl >= 0).length +
        a.recentTrades.filter((t) => t.status === 'filled' && (t.pnl ?? 0) >= 0).length;
      const lossCount =
        a.positions.filter((p) => p.unrealizedPnl < 0).length +
        a.recentTrades.filter((t) => t.status === 'filled' && (t.pnl ?? 0) < 0).length;

      return {
        balance: a.balance,
        equity: a.equity,
        usedMargin: a.usedMargin,
        freeMargin: a.freeMargin,
        marginLevelPct: a.marginLevelPct,
        unrealizedTotal: a.unrealizedPnl,
        totalProfit,
        totalLoss,
        realizedNet: a.realizedProfit - a.realizedLoss,
        winCount,
        lossCount,
        currency: a.currency,
        scopeLabel: `${a.exchangeName} (${a.accountMode === 'live' ? 'Real' : 'Demo'})`,
      };
    }

    // Paper metrics
    let paperProfit = 0;
    let paperLoss = 0;
    let paperRealized = 0;
    let wins = 0;
    let losses = 0;

    positions.forEach((p) => {
      if (p.unrealizedPnl >= 0) {
        paperProfit += p.unrealizedPnl;
        wins += 1;
      } else {
        paperLoss += Math.abs(p.unrealizedPnl);
        losses += 1;
      }
    });

    orders.forEach((o) => {
      if (typeof o.realizedPnl === 'number') {
        paperRealized += o.realizedPnl;
        if (o.realizedPnl >= 0) {
          paperProfit += o.realizedPnl;
          wins += 1;
        } else {
          paperLoss += Math.abs(o.realizedPnl);
          losses += 1;
        }
      }
    });

    if (paperProfit === 0 && paperLoss === 0) {
      bots.forEach((b) => {
        if (b.demoPnl >= 0) paperProfit += b.demoPnl;
        else paperLoss += Math.abs(b.demoPnl);
      });
    }

    if (selectedAccountScope === 'paper' || connectedAccounts.length === 0) {
      const freeMargin = Math.max(0, paperEquity - paperUsedMargin);
      const marginLevelPct = paperUsedMargin > 0 ? (paperEquity / paperUsedMargin) * 100 : 100;
      return {
        balance: paperBalance,
        equity: paperEquity,
        usedMargin: paperUsedMargin,
        freeMargin,
        marginLevelPct,
        unrealizedTotal: paperUnrealized,
        totalProfit: paperProfit,
        totalLoss: paperLoss,
        realizedNet: paperRealized,
        winCount: wins,
        lossCount: losses,
        currency: 'USD',
        scopeLabel: 'LUMA Paper Sandbox',
      };
    }

    // All Combined (Paper + All Connected Exchanges)
    let totalBalance = paperBalance;
    let totalEquity = paperEquity;
    let totalUsedMargin = paperUsedMargin;
    let totalFreeMargin = Math.max(0, paperEquity - paperUsedMargin);
    let totalUnrealized = paperUnrealized;
    let totalProfit = paperProfit;
    let totalLoss = paperLoss;
    let realizedNet = paperRealized;

    connectedAccounts.forEach((a) => {
      totalBalance += a.balance;
      totalEquity += a.equity;
      totalUsedMargin += a.usedMargin;
      totalFreeMargin += a.freeMargin;
      totalUnrealized += a.unrealizedPnl;
      const openWin = a.positions
        .filter((p) => p.unrealizedPnl >= 0)
        .reduce((s, p) => s + p.unrealizedPnl, 0);
      const openLoss = a.positions
        .filter((p) => p.unrealizedPnl < 0)
        .reduce((s, p) => s + Math.abs(p.unrealizedPnl), 0);
      totalProfit += a.realizedProfit + openWin;
      totalLoss += a.realizedLoss + openLoss;
      realizedNet += a.realizedProfit - a.realizedLoss;
      wins +=
        a.positions.filter((p) => p.unrealizedPnl >= 0).length +
        a.recentTrades.filter((t) => t.status === 'filled' && (t.pnl ?? 0) >= 0).length;
      losses +=
        a.positions.filter((p) => p.unrealizedPnl < 0).length +
        a.recentTrades.filter((t) => t.status === 'filled' && (t.pnl ?? 0) < 0).length;
    });

    const marginLevelPct = totalUsedMargin > 0 ? (totalEquity / totalUsedMargin) * 100 : 100;

    return {
      balance: totalBalance,
      equity: totalEquity,
      usedMargin: totalUsedMargin,
      freeMargin: totalFreeMargin,
      marginLevelPct,
      unrealizedTotal: totalUnrealized,
      totalProfit,
      totalLoss,
      realizedNet,
      winCount: wins,
      lossCount: losses,
      currency: 'USD',
      scopeLabel: `All Accounts (${connectedAccounts.length + 1})`,
    };
  }, [
    selectedExchangeAccount,
    selectedAccountScope,
    connectedAccounts,
    paperBalance,
    paperEquity,
    paperUsedMargin,
    paperUnrealized,
    positions,
    orders,
    bots,
  ]);

  const marginUtilizationPct =
    walletMetrics.equity > 0
      ? Math.min(100, (walletMetrics.usedMargin / walletMetrics.equity) * 100)
      : 0;
  const netPnl = walletMetrics.totalProfit - walletMetrics.totalLoss;
  const totalEvaluatedTrades = walletMetrics.winCount + walletMetrics.lossCount;
  const winRatePct =
    totalEvaluatedTrades > 0 ? (walletMetrics.winCount / totalEvaluatedTrades) * 100 : 0;

  // Unified Trade History across Paper + Connected Exchanges
  const tradeHistoryRows = useMemo<UnifiedTradeRow[]>(() => {
    const rows: UnifiedTradeRow[] = [];

    if (selectedAccountScope === 'all' || selectedAccountScope === 'paper') {
      positions.forEach((p) => {
        rows.push({
          id: `pos-${p.id}`,
          timestamp: p.openedAt,
          symbol: p.symbol,
          side: p.side,
          tradeType: 'OPEN POS',
          quantity: p.size,
          price: p.entryPrice,
          stopLoss: p.stopLoss,
          takeProfit: p.takeProfit,
          pnl: p.unrealizedPnl,
          source: p.botName ?? 'Paper Sandbox',
          status: 'open',
          positionId: p.id,
        });
      });

      orders.forEach((o) => {
        rows.push({
          id: `ord-${o.id}`,
          timestamp: o.timestamp,
          symbol: o.symbol,
          side: o.side,
          tradeType: o.type,
          quantity: o.quantity,
          price: o.price,
          stopLoss: o.stopLoss,
          takeProfit: o.takeProfit,
          pnl: typeof o.realizedPnl === 'number' ? o.realizedPnl : null,
          source: o.proposedBy,
          status: o.status,
          orderId: o.id,
        });
      });
    }

    const scopedExchanges =
      selectedExchangeAccount !== null
        ? [selectedExchangeAccount]
        : selectedAccountScope === 'all'
        ? connectedAccounts
        : [];

    scopedExchanges.forEach((acct) => {
      acct.recentTrades.forEach((t) => {
        rows.push({
          id: `${acct.exchangeId}-${t.id}`,
          timestamp: t.timestamp,
          symbol: t.symbol,
          side: t.side,
          tradeType: t.type,
          quantity: t.quantity,
          price: t.price,
          pnl: t.pnl,
          source: `${acct.exchangeName} (${acct.accountMode === 'live' ? 'Real' : 'Demo'})`,
          status: t.status,
        });
      });

      // Include open positions with direct broker close metadata
      acct.positions.forEach((p) => {
        const existingIdx = rows.findIndex(
          (r) => r.status === 'open' && r.symbol === p.symbol && r.side === p.side && r.exchangeId === acct.exchangeId
        );
        if (existingIdx === -1) {
          rows.push({
            id: `${acct.exchangeId}-${p.id}`,
            timestamp: 'Live Open',
            symbol: p.symbol,
            side: p.side,
            tradeType: `POS (${p.leverage})`,
            quantity: p.size,
            price: p.entryPrice,
            pnl: p.unrealizedPnl,
            source: `${acct.exchangeName} (${acct.accountMode === 'live' ? 'Real' : 'Demo'})`,
            status: 'open',
            exchangeId: acct.exchangeId,
            brokerPositionId: p.id,
          });
        }
      });
    });

    return rows;
  }, [selectedAccountScope, selectedExchangeAccount, connectedAccounts, positions, orders]);

  const filteredHistory = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tradeHistoryRows.filter((row) => {
      if (filter === 'open' && row.status !== 'open') return false;
      if (filter === 'filled' && row.status !== 'filled') return false;
      if (
        filter === 'pending' &&
        row.status !== 'pending' &&
        row.status !== 'awaiting_approval'
      ) {
        return false;
      }
      if (
        filter === 'cancelled' &&
        row.status !== 'cancelled' &&
        row.status !== 'rejected'
      ) {
        return false;
      }
      if (
        q &&
        !row.symbol.toLowerCase().includes(q) &&
        !row.source.toLowerCase().includes(q) &&
        !row.tradeType.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [tradeHistoryRows, filter, search]);

  const counts = useMemo(
    () => ({
      all: tradeHistoryRows.length,
      open: tradeHistoryRows.filter((r) => r.status === 'open').length,
      filled: tradeHistoryRows.filter((r) => r.status === 'filled').length,
      pending: tradeHistoryRows.filter(
        (r) => r.status === 'pending' || r.status === 'awaiting_approval'
      ).length,
      cancelled: tradeHistoryRows.filter(
        (r) => r.status === 'cancelled' || r.status === 'rejected'
      ).length,
    }),
    [tradeHistoryRows]
  );

  const openConnectModal = (app: TradingIntegration, forcedMode?: 'demo' | 'live') => {
    const existing = connectedByExchangeId.get(app.id);
    setConnectingApp(app);
    setAccountMode(forcedMode ?? existing?.accountMode ?? (safety.tradingMode === 'live' ? 'live' : 'demo'));
    setApiKeyInput('');
    setApiSecretInput('');
    setPassphraseInput('');
    setBridgeUrlInput('');
    setAccountNumberInput(existing?.accountNumber ?? '');
    setPasswordInput('');
    setServerNameInput(existing?.serverName ?? app.endpointHint);
    setShowKey(false);
    setShowSecret(false);
    setShowBrokerPassword(false);
    setConnectError(null);
  };

  const handleConnectSubmit = async () => {
    if (!connectingApp) return;
    setConnectError(null);
    setConnectBusy(true);
    const res = await connectTradingAccount({
      exchangeId: connectingApp.id,
      accountMode,
      apiKey: apiKeyInput.trim() || undefined,
      apiSecret: apiSecretInput.trim() || undefined,
      passphrase: passphraseInput.trim() || undefined,
      bridgeUrl: bridgeUrlInput.trim() || undefined,
      accountNumber: accountNumberInput.trim() || undefined,
      password: passwordInput.trim() || undefined,
      serverName: serverNameInput.trim() || undefined,
    });
    setConnectBusy(false);

    if (!res.ok || !res.account) {
      setConnectError(res.error ?? 'Failed to connect trading account.');
      return;
    }

    // Automatically focus the newly connected exchange and sync workspace account mode if Real was connected
    if (res.account.accountMode === 'live') {
      updateSafety({ tradingMode: 'live', liveExecutionUnlocked: true });
    }
    setSelectedAccountScope(res.account.exchangeId);
    setConnectingApp(null);
    setApiKeyInput('');
    setApiSecretInput('');
    setPassphraseInput('');
    setPasswordInput('');
    setWalletActionMsg({
      ok: true,
      text: `Connected ${res.account.exchangeName} (${res.account.accountMode === 'live' ? 'Real / Live' : 'Demo'}) · Account ${res.account.accountNumber}`,
    });
  };

  const handleRefreshExchange = async (exchangeId: string) => {
    setRefreshingId(exchangeId);
    await refreshTradingAccount(exchangeId);
    setRefreshingId(null);
  };

  const handleDisconnectExchange = async (exchangeId: string) => {
    await disconnectTradingAccount(exchangeId);
    if (selectedAccountScope === exchangeId) {
      setSelectedAccountScope('all');
    }
  };

  const handleGlobalAccountModeSwitch = (mode: 'demo' | 'live') => {
    if (mode === 'live') {
      updateSafety({ tradingMode: 'live', liveExecutionUnlocked: true });
      const liveAcct = connectedAccounts.find((a) => a.accountMode === 'live');
      if (liveAcct) setSelectedAccountScope(liveAcct.exchangeId);
      setWalletActionMsg({
        ok: true,
        text: liveAcct
          ? `Switched to Real / Live mode (${liveAcct.exchangeName} ${liveAcct.accountNumber}).`
          : 'Real / Live trading mode active. Connect a Real broker/exchange account below to trade live.',
      });
    } else {
      updateSafety({ tradingMode: 'paper', liveExecutionUnlocked: false });
      const demoAcct = connectedAccounts.find((a) => a.accountMode === 'demo');
      setSelectedAccountScope(demoAcct ? demoAcct.exchangeId : 'paper');
      setWalletActionMsg({
        ok: true,
        text: demoAcct
          ? `Switched to Demo mode (${demoAcct.exchangeName} ${demoAcct.accountNumber}).`
          : 'Switched to Demo / Paper Sandbox account.',
      });
    }
  };

  const handleSwitchExchangeAccountMode = async (acct: ConnectedTradingAccount, targetMode: 'demo' | 'live') => {
    setRefreshingId(acct.exchangeId);
    const res = await switchAccountMode(acct.exchangeId, targetMode);
    setRefreshingId(null);
    if (res.ok && res.account) {
      if (targetMode === 'live') {
        updateSafety({ tradingMode: 'live', liveExecutionUnlocked: true });
      }
      setWalletActionMsg({
        ok: true,
        text: `Switched ${res.account.exchangeName} to ${targetMode === 'live' ? 'Real / Live' : 'Demo'} account.`,
      });
      return;
    }
    const app = tradingApps.find((t) => t.id === acct.exchangeId);
    if (app) {
      openConnectModal(app, targetMode);
      setConnectError(
        res.error ||
          `Enter your ${targetMode === 'live' ? 'Real / Live' : 'Demo'} Login/ID, Password & Server to switch ${acct.exchangeName}.`
      );
    } else {
      setWalletActionMsg({ ok: false, text: res.error || 'Could not switch account mode.' });
    }
  };

  const scopedOpenPositionsCount = useMemo(() => {
    if (selectedAccountScope === 'paper') return positions.length;
    if (selectedExchangeAccount) return selectedExchangeAccount.positions.length;
    return (
      positions.length +
      connectedAccounts.reduce((sum, acct) => sum + acct.positions.length, 0)
    );
  }, [selectedAccountScope, selectedExchangeAccount, positions.length, connectedAccounts]);

  const handleCloseAllPositions = async (scope: 'all' | 'paper' | string = selectedAccountScope) => {
    setClosingBusy(true);
    const res = await closeAllPositionsRealTime(scope);
    setClosingBusy(false);
    setWalletActionMsg({ ok: res.ok, text: res.message });
  };

  const handleCloseSingleBrokerPosition = async (exchangeId: string, positionId: string) => {
    setClosingBusy(true);
    const res = await closeBrokerPosition(exchangeId, positionId);
    setClosingBusy(false);
    setWalletActionMsg({ ok: res.ok, text: res.message });
  };

  const openInMarket = (symbol: string) => {
    setSelectedSymbol(symbol);
    setActivePage('terminal');
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-[#FF0055]">
            MULTI-EXCHANGE WALLET · DEMO & REAL/LIVE ACCOUNT SYNC
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold uppercase tracking-wide text-[#0D0303]">
            Wallet
          </h1>
          <p className="mt-0.5 text-xs text-[#475569]">
            Connect Forex (MT5, MT4, Deriv, Exness, IC Markets, OANDA), Crypto (Bybit, Binance, OKX), Stocks & Indices with Demo or Real/Live accounts.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Global Demo vs Real/Live Account Switcher */}
          <div className="inline-flex items-center rounded-lg border border-black/15 bg-white/90 p-1">
            <button
              type="button"
              onClick={() => handleGlobalAccountModeSwitch('demo')}
              className={`rounded-md px-3 py-1.5 text-xs font-bold transition-colors ${
                safety.tradingMode === 'paper'
                  ? 'bg-[#FF5A1F] text-white'
                  : 'text-[#475569] hover:text-[#0D0303]'
              }`}
            >
              Demo Account
            </button>
            <button
              type="button"
              onClick={() => handleGlobalAccountModeSwitch('live')}
              className={`rounded-md px-3 py-1.5 text-xs font-bold transition-colors ${
                safety.tradingMode === 'live'
                  ? 'bg-emerald-600 text-white'
                  : 'text-[#475569] hover:text-[#0D0303]'
              }`}
            >
              Real / Live
            </button>
          </div>

          {scopedOpenPositionsCount > 0 && (
            <button
              type="button"
              disabled={closingBusy}
              onClick={() => void handleCloseAllPositions()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-600/40 bg-rose-600 px-3 py-2 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-50 transition-colors"
            >
              <X className="h-3.5 w-3.5" />
              <span>{closingBusy ? 'Closing...' : `Close All (${scopedOpenPositionsCount})`}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setActivePage('paper-trading')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-black/15 bg-white/85 px-3 py-2 text-xs font-semibold text-[#0D0303] hover:border-[#0D0303]/35 hover:bg-white transition-colors"
          >
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
            <span>Reset Demo</span>
          </button>
          <button
            type="button"
            onClick={() => setActivePage('terminal')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#FF5A1F] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#e54e17] transition-colors"
          >
            <CandlestickChart className="h-3.5 w-3.5" />
            <span>Open Market</span>
          </button>
        </div>
      </div>

      {walletActionMsg && (
        <div
          className={`flex items-center justify-between rounded-xl border px-4 py-2.5 text-xs ${
            walletActionMsg.ok
              ? 'border-emerald-500/35 bg-[#12141A] text-emerald-300'
              : 'border-rose-500/35 bg-[#12141A] text-rose-300'
          }`}
        >
          <span>{walletActionMsg.text}</span>
          <button
            type="button"
            onClick={() => setWalletActionMsg(null)}
            className="text-gray-400 hover:text-white"
            aria-label="Dismiss notification"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Primary 5 KPI Cards: Account Balance, Equity, Margin, Profit, Loss */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
        {/* Account Balance */}
        <div className="rounded-xl border border-white/8 bg-[#12141A] p-4">
          <div className="flex items-center justify-between text-xs text-gray-400">
            <span>Account Balance</span>
            <Wallet className="h-4 w-4 text-[#FF5A1F]" />
          </div>
          <div className="mt-2 font-mono-tabular text-2xl font-bold text-white">
            ${walletMetrics.balance.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </div>
          <div className="mt-1.5 text-[11px] text-gray-400 truncate">
            {walletMetrics.scopeLabel} · {walletMetrics.currency}
          </div>
        </div>

        {/* Equity */}
        <div className="rounded-xl border border-white/8 bg-[#12141A] p-4">
          <div className="flex items-center justify-between text-xs text-gray-400">
            <span>Equity</span>
            <Scale className="h-4 w-4 text-sky-400" />
          </div>
          <div className="mt-2 font-mono-tabular text-2xl font-bold text-white">
            ${walletMetrics.equity.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </div>
          <div className="mt-1.5 flex items-center gap-1 text-[11px]">
            <span className={walletMetrics.unrealizedTotal >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
              {walletMetrics.unrealizedTotal >= 0 ? '+' : ''}${walletMetrics.unrealizedTotal.toFixed(2)}
            </span>
            <span className="text-gray-500">floating P&L</span>
          </div>
        </div>

        {/* Margin */}
        <div className="rounded-xl border border-white/8 bg-[#12141A] p-4">
          <div className="flex items-center justify-between text-xs text-gray-400">
            <span>Margin</span>
            <Layers className="h-4 w-4 text-amber-400" />
          </div>
          <div className="mt-2 font-mono-tabular text-2xl font-bold text-white">
            ${walletMetrics.freeMargin.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </div>
          <div className="mt-1.5 flex items-center justify-between text-[11px] text-gray-400">
            <span>
              Used:{' '}
              <strong className="font-mono-tabular text-gray-200">
                ${walletMetrics.usedMargin.toLocaleString('en-US', { maximumFractionDigits: 0 })}
              </strong>
            </span>
            <span className="font-mono-tabular text-emerald-400">
              {walletMetrics.marginLevelPct.toFixed(0)}% lvl
            </span>
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full rounded-full bg-amber-400 transition-all"
              style={{ width: `${marginUtilizationPct}%` }}
            />
          </div>
        </div>

        {/* Profit */}
        <div className="rounded-xl border border-emerald-500/20 bg-[#12141A] p-4">
          <div className="flex items-center justify-between text-xs text-gray-400">
            <span>Profit</span>
            <TrendingUp className="h-4 w-4 text-emerald-400" />
          </div>
          <div className="mt-2 flex items-center gap-1.5 font-mono-tabular text-2xl font-bold text-emerald-400">
            <ArrowUpRight className="h-5 w-5 shrink-0" />
            <span>
              +${walletMetrics.totalProfit.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </span>
          </div>
          <div className="mt-1.5 text-[11px] text-gray-400">
            {walletMetrics.winCount} winning trade{walletMetrics.winCount === 1 ? '' : 's'} · Realized & Open
          </div>
        </div>

        {/* Loss */}
        <div className="rounded-xl border border-rose-500/20 bg-[#12141A] p-4">
          <div className="flex items-center justify-between text-xs text-gray-400">
            <span>Loss</span>
            <TrendingDown className="h-4 w-4 text-rose-400" />
          </div>
          <div className="mt-2 flex items-center gap-1.5 font-mono-tabular text-2xl font-bold text-rose-400">
            <ArrowDownRight className="h-5 w-5 shrink-0" />
            <span>
              -${walletMetrics.totalLoss.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </span>
          </div>
          <div className="mt-1.5 text-[11px] text-gray-400">
            {walletMetrics.lossCount} losing trade{walletMetrics.lossCount === 1 ? '' : 's'} · Realized & Open
          </div>
        </div>
      </div>

      {/* Focused Section (div:nth-of-type(3)): Connected Trading Accounts, Exchange Details & Multi-Market Apps */}
      <div className="space-y-4">
        {/* Account Scope Selector & Summary Strip */}
        <div className="rounded-xl border border-white/8 bg-[#12141A] p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-sm font-bold uppercase tracking-wide text-white">
                Connected Trading Accounts ({connectedAccounts.length + 1})
              </h2>
              <p className="text-[11px] text-gray-400">
                Select any connected exchange or broker (like Bybit, Deriv, MT5) to view full account balance, margin, holdings, and positions.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setSelectedAccountScope('all')}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  selectedAccountScope === 'all'
                    ? 'bg-[#FF5A1F] text-white'
                    : 'border border-white/10 bg-[#0D0F14] text-gray-300 hover:text-white'
                }`}
              >
                All Accounts
              </button>
              <button
                type="button"
                onClick={() => setSelectedAccountScope('paper')}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  selectedAccountScope === 'paper'
                    ? 'bg-[#FF5A1F] text-white'
                    : 'border border-white/10 bg-[#0D0F14] text-gray-300 hover:text-white'
                }`}
              >
                Paper Sandbox
              </button>
              {connectedAccounts.map((acct) => (
                <button
                  key={acct.id}
                  type="button"
                  onClick={() => setSelectedAccountScope(acct.exchangeId)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                    selectedAccountScope === acct.exchangeId
                      ? 'bg-[#BBEF1F] text-[#0D0303]'
                      : 'border border-emerald-500/35 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20'
                  }`}
                >
                  <AppLogo
                    id={acct.exchangeId}
                    name={acct.exchangeName}
                    shortCode={acct.shortCode}
                    size="xs"
                  />
                  <span>{acct.exchangeName}</span>
                  <span className="rounded bg-black/25 px-1 py-0.5 text-[9px] uppercase">
                    {acct.accountMode === 'live' ? 'Real' : 'Demo'}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 border-t border-white/8 pt-3 sm:grid-cols-4">
            <div>
              <div className="text-[11px] text-gray-400">Net P&L (Profit − Loss)</div>
              <div
                className={`mt-0.5 font-mono-tabular text-sm font-bold ${
                  netPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {netPnl >= 0 ? '+' : '-'}${Math.abs(netPnl).toFixed(2)}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-gray-400">Closed / Realized Net</div>
              <div
                className={`mt-0.5 font-mono-tabular text-sm font-bold ${
                  walletMetrics.realizedNet >= 0 ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {walletMetrics.realizedNet >= 0 ? '+' : '-'}${Math.abs(walletMetrics.realizedNet).toFixed(2)}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-gray-400">Free Margin Available</div>
              <div className="mt-0.5 font-mono-tabular text-sm font-bold text-white">
                ${walletMetrics.freeMargin.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-gray-400">Win Rate (Evaluated Trades)</div>
              <div className="mt-0.5 font-mono-tabular text-sm font-bold text-white">
                {winRatePct.toFixed(1)}% ({walletMetrics.winCount}W / {walletMetrics.lossCount}L)
              </div>
            </div>
          </div>
        </div>

        {/* Automatic Exchange / Broker Full Account Details Inspector */}
        {selectedExchangeAccount && (
          <div className="rounded-xl border border-[#BBEF1F]/35 bg-[#12141A] p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/8 pb-4">
              <div className="flex items-center gap-3">
                <AppLogo
                  id={selectedExchangeAccount.exchangeId}
                  name={selectedExchangeAccount.exchangeName}
                  shortCode={selectedExchangeAccount.shortCode}
                  size="lg"
                />
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-display text-lg font-bold text-white">
                      {selectedExchangeAccount.exchangeName}
                    </h3>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                        selectedExchangeAccount.accountMode === 'live'
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-sky-500/20 text-sky-300'
                      }`}
                    >
                      {selectedExchangeAccount.accountMode === 'live' ? 'Real Account' : 'Demo / Testnet'}
                    </span>
                    <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-medium text-gray-200">
                      {selectedExchangeAccount.dataSource === 'live_api'
                        ? 'Live API Verified'
                        : 'Bridge Verified'}
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-3 text-[11px] text-gray-400">
                    <span>
                      Account ID:{' '}
                      <strong className="font-mono-tabular text-gray-200">
                        {selectedExchangeAccount.accountNumber}
                      </strong>
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Server className="h-3 w-3 text-gray-500" />
                      {selectedExchangeAccount.serverName}
                    </span>
                    <span>
                      Leverage:{' '}
                      <strong className="text-gray-200">{selectedExchangeAccount.leverage}</strong>
                    </span>
                    <span>Synced {selectedExchangeAccount.lastSyncedAt}</span>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    void handleSwitchExchangeAccountMode(
                      selectedExchangeAccount,
                      selectedExchangeAccount.accountMode === 'live' ? 'demo' : 'live'
                    )
                  }
                  disabled={refreshingId === selectedExchangeAccount.exchangeId}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#0D0F14] px-3 py-1.5 text-xs font-semibold text-gray-200 hover:border-[#FF5A1F] hover:text-white"
                >
                  <span>
                    Switch to {selectedExchangeAccount.accountMode === 'live' ? 'Demo' : 'Real / Live'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => handleRefreshExchange(selectedExchangeAccount.exchangeId)}
                  disabled={refreshingId === selectedExchangeAccount.exchangeId}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-[#0D0F14] px-3 py-1.5 text-xs font-semibold text-white hover:border-[#BBEF1F]"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${
                      refreshingId === selectedExchangeAccount.exchangeId ? 'animate-spin' : ''
                    }`}
                  />
                  <span>Sync Now</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDisconnectExchange(selectedExchangeAccount.exchangeId)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/35 px-3 py-1.5 text-xs font-semibold text-rose-300 hover:bg-rose-500/15"
                >
                  <Unplug className="h-3.5 w-3.5" />
                  <span>Disconnect</span>
                </button>
              </div>
            </div>

            {/* Exchange Holdings & Open Positions */}
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <div className="rounded-lg border border-white/8 bg-[#171A21] p-3.5">
                <div className="mb-2.5 flex items-center justify-between text-xs">
                  <span className="font-semibold text-white">Wallet Asset & Currency Breakdown</span>
                  <span className="text-[11px] text-gray-400">
                    {selectedExchangeAccount.holdings.length} asset(s)
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-white/8 text-gray-400">
                        <th className="py-1.5 pr-2 font-medium">Asset</th>
                        <th className="py-1.5 pr-2 font-medium text-right">Wallet Bal</th>
                        <th className="py-1.5 pr-2 font-medium text-right">Available</th>
                        <th className="py-1.5 font-medium text-right">USD Value</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/6 font-mono-tabular">
                      {selectedExchangeAccount.holdings.map((h) => (
                        <tr key={h.asset}>
                          <td className="py-2 pr-2 font-sans font-semibold text-white">
                            {h.asset}
                          </td>
                          <td className="py-2 pr-2 text-right text-gray-200">
                            {h.walletBalance.toLocaleString('en-US', { maximumFractionDigits: 4 })}
                          </td>
                          <td className="py-2 pr-2 text-right text-gray-300">
                            {h.availableBalance.toLocaleString('en-US', { maximumFractionDigits: 4 })}
                          </td>
                          <td className="py-2 text-right font-semibold text-white">
                            ${h.usdValue.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="rounded-lg border border-white/8 bg-[#171A21] p-3.5">
                <div className="mb-2.5 flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-white">
                    {selectedExchangeAccount.exchangeName} Open Positions ({selectedExchangeAccount.positions.length})
                  </span>
                  {selectedExchangeAccount.positions.length > 0 && (
                    <button
                      type="button"
                      disabled={closingBusy}
                      onClick={() => void handleCloseAllPositions(selectedExchangeAccount.exchangeId)}
                      className="rounded-md border border-rose-500/40 bg-rose-500/15 px-2.5 py-1 text-[11px] font-semibold text-rose-300 hover:bg-rose-500/25 disabled:opacity-50"
                    >
                      Close All ({selectedExchangeAccount.positions.length})
                    </button>
                  )}
                </div>
                {selectedExchangeAccount.positions.length === 0 ? (
                  <p className="py-6 text-center text-xs text-gray-500">
                    No open positions reported on this account.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-white/8 text-gray-400">
                          <th className="py-1.5 pr-2 font-medium">Symbol</th>
                          <th className="py-1.5 pr-2 font-medium">Side</th>
                          <th className="py-1.5 pr-2 font-medium text-right">Size</th>
                          <th className="py-1.5 pr-2 font-medium text-right">Entry</th>
                          <th className="py-1.5 pr-2 font-medium text-right">P&L</th>
                          <th className="py-1.5 font-medium text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/6 font-mono-tabular">
                        {selectedExchangeAccount.positions.map((pos) => (
                          <tr key={pos.id}>
                            <td className="py-2 pr-2 font-sans font-semibold text-white">
                              {pos.symbol}
                            </td>
                            <td
                              className={`py-2 pr-2 font-bold ${
                                pos.side === 'BUY' ? 'text-emerald-400' : 'text-rose-400'
                              }`}
                            >
                              {pos.side}
                            </td>
                            <td className="py-2 pr-2 text-right text-gray-200">{pos.size}</td>
                            <td className="py-2 pr-2 text-right text-gray-300">{pos.entryPrice}</td>
                            <td
                              className={`py-2 pr-2 text-right font-semibold ${
                                pos.unrealizedPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
                              }`}
                            >
                              {pos.unrealizedPnl >= 0 ? '+' : '-'}${Math.abs(pos.unrealizedPnl).toFixed(2)}
                            </td>
                            <td className="py-2 text-right">
                              <button
                                type="button"
                                disabled={closingBusy}
                                onClick={() =>
                                  void handleCloseSingleBrokerPosition(
                                    selectedExchangeAccount.exchangeId,
                                    pos.id
                                  )
                                }
                                className="rounded border border-rose-500/35 bg-rose-500/10 px-2 py-0.5 text-[11px] font-semibold text-rose-300 hover:bg-rose-500/20 disabled:opacity-50"
                              >
                                Close
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Trading Brokers & Exchanges Directory (Forex, Crypto, Stocks, Indices & Commodities) */}
        <div className="rounded-xl border border-white/8 bg-[#12141A] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-bold uppercase tracking-wide text-white">
                Trading Brokers & Exchanges
              </h2>
              <p className="text-xs text-gray-400">
                Connect your real or demo trading apps for Forex (Deriv, MT5, MT4, Exness, OANDA), Crypto (Bybit, Binance, OKX), Stocks (IBKR, Alpaca), Indices & Commodities — connected accounts sync automatically here.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-1 rounded-lg bg-[#0D0F14] p-1">
              {APP_MARKET_TABS.map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setAppMarketTab(tab)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                    appMarketTab === tab
                      ? 'bg-[#FF5A1F] text-white'
                      : 'text-gray-400 hover:bg-white/5 hover:text-white'
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {visibleTradingApps.map((app) => {
              const liveAcct = connectedByExchangeId.get(app.id);
              const isSelected = selectedAccountScope === app.id;

              return (
                <div
                  key={app.id}
                  className={`flex flex-col justify-between rounded-xl border p-3.5 transition-colors ${
                    liveAcct
                      ? isSelected
                        ? 'border-[#BBEF1F] bg-[#171A21]'
                        : 'border-emerald-500/35 bg-[#171A21]'
                      : 'border-white/8 bg-[#171A21]/80 hover:border-white/20'
                  }`}
                >
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <AppLogo
                          id={app.id}
                          name={app.name}
                          shortCode={app.shortCode}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <div className="truncate text-xs font-bold text-white">{app.name}</div>
                          <div className="truncate text-[10px] text-gray-400">
                            {app.assetClasses?.join(' · ') ?? app.category}
                          </div>
                        </div>
                      </div>
                      {liveAcct ? (
                        <span className="shrink-0 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                          {liveAcct.accountMode === 'live' ? 'Real' : 'Demo'}
                        </span>
                      ) : (
                        <span className="shrink-0 text-[10px] text-gray-500">Not Linked</span>
                      )}
                    </div>

                    {liveAcct ? (
                      <div className="rounded-lg border border-white/8 bg-[#0D0F14] p-2.5 text-[11px] space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="text-gray-400">Balance</span>
                          <span className="font-mono-tabular font-bold text-white">
                            ${liveAcct.balance.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                          </span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-gray-400">Equity</span>
                          <span className="font-mono-tabular text-gray-200">
                            ${liveAcct.equity.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                          </span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-gray-400">Free Margin</span>
                          <span className="font-mono-tabular text-emerald-400">
                            ${liveAcct.freeMargin.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                          </span>
                        </div>
                      </div>
                    ) : (
                      <p className="line-clamp-2 text-[11px] leading-relaxed text-gray-400">
                        {app.description}
                      </p>
                    )}
                  </div>

                  <div className="mt-3 flex items-center justify-between gap-2 border-t border-white/8 pt-2.5">
                    {liveAcct ? (
                      <>
                        <button
                          type="button"
                          onClick={() => setSelectedAccountScope(app.id)}
                          className="flex-1 rounded-lg bg-[#BBEF1F] px-2.5 py-1.5 text-[11px] font-bold text-[#0D0303] hover:opacity-90"
                        >
                          {isSelected ? 'Viewing Details' : 'View Account'}
                        </button>
                        <button
                          type="button"
                          onClick={() => openConnectModal(app)}
                          className="rounded-lg border border-white/12 px-2.5 py-1.5 text-[11px] font-medium text-gray-200 hover:text-white"
                        >
                          Edit
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => openConnectModal(app)}
                        className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#FF5A1F] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#FF703D]"
                      >
                        <Plug className="h-3 w-3" />
                        <span>Connect {app.shortCode}</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* History of the Trade (div:nth-of-type(4)) */}
      <div className="rounded-xl border border-white/8 bg-[#12141A] p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold uppercase tracking-wide text-white">
              History of the Trade
            </h2>
            <p className="text-xs text-gray-400">
              Complete log of executed, open, pending, and cancelled trades ({walletMetrics.scopeLabel})
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {tradeHistoryRows.length > 0 && (
              <button
                type="button"
                onClick={clearAllTradeHistory}
                className="rounded-lg border border-white/12 bg-[#0D0F14] px-3 py-1.5 text-xs font-semibold text-gray-300 hover:border-rose-500 hover:text-rose-300"
              >
                Clear All History
              </button>
            )}
            {scopedOpenPositionsCount > 0 && (
              <button
                type="button"
                disabled={closingBusy}
                onClick={() => void handleCloseAllPositions()}
                className="rounded-lg border border-rose-500/40 bg-rose-500/15 px-3 py-1.5 text-xs font-bold text-rose-300 hover:bg-rose-500/25 disabled:opacity-50"
              >
                {closingBusy ? 'Closing...' : `Close All Positions (${scopedOpenPositionsCount})`}
              </button>
            )}
            <div className="relative w-full sm:w-64">
              <Search className="absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-gray-500" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search symbol or exchange..."
                className="w-full rounded-lg border border-white/10 bg-[#0D0F14] py-1.5 pr-3 pl-8 text-xs text-white placeholder-gray-500 outline-none focus:border-[#FF5A1F]"
              />
            </div>
          </div>
        </div>

        {/* Filter Tabs */}
        <div className="mb-4 flex flex-wrap items-center gap-1.5 rounded-lg bg-[#0D0F14] p-1">
          {(
            [
              { id: 'all', label: `All (${counts.all})` },
              { id: 'open', label: `Open Positions (${counts.open})` },
              { id: 'filled', label: `Filled / Closed (${counts.filled})` },
              { id: 'pending', label: `Pending (${counts.pending})` },
              { id: 'cancelled', label: `Cancelled (${counts.cancelled})` },
            ] as { id: HistoryFilter; label: string }[]
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                filter === tab.id
                  ? 'bg-[#FF5A1F] text-white'
                  : 'text-gray-400 hover:bg-white/5 hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Trade History Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-white/8 text-gray-400">
                <th className="py-2.5 pr-3 font-medium">Time</th>
                <th className="py-2.5 pr-3 font-medium">Symbol</th>
                <th className="py-2.5 pr-3 font-medium">Side</th>
                <th className="py-2.5 pr-3 font-medium">Type</th>
                <th className="py-2.5 pr-3 font-medium text-right">Size</th>
                <th className="py-2.5 pr-3 font-medium text-right">Price</th>
                <th className="py-2.5 pr-3 font-medium text-right">SL / TP</th>
                <th className="py-2.5 pr-3 font-medium text-right">Profit / Loss</th>
                <th className="py-2.5 pr-3 font-medium">Account / Source</th>
                <th className="py-2.5 pr-3 font-medium">Status</th>
                <th className="py-2.5 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/6">
              {filteredHistory.length === 0 ? (
                <tr>
                  <td colSpan={11} className="py-8 text-center text-xs text-gray-500">
                    No trades match the selected filter.
                  </td>
                </tr>
              ) : (
                filteredHistory.map((row) => (
                  <tr key={row.id} className="hover:bg-white/[0.02]">
                    <td className="py-3 pr-3 font-mono-tabular text-[11px] text-gray-400 whitespace-nowrap">
                      {row.timestamp}
                    </td>
                    <td className="py-3 pr-3 font-semibold text-white whitespace-nowrap">
                      {row.symbol}
                    </td>
                    <td className="py-3 pr-3">
                      <span
                        className={`inline-flex rounded px-1.5 py-0.5 font-mono-tabular text-[10px] font-bold ${
                          row.side === 'BUY'
                            ? 'bg-emerald-500/15 text-emerald-400'
                            : 'bg-rose-500/15 text-rose-400'
                        }`}
                      >
                        {row.side}
                      </span>
                    </td>
                    <td className="py-3 pr-3 font-mono-tabular text-[11px] text-gray-300">
                      {row.tradeType}
                    </td>
                    <td className="py-3 pr-3 text-right font-mono-tabular text-gray-200">
                      {row.quantity.toLocaleString()}
                    </td>
                    <td className="py-3 pr-3 text-right font-mono-tabular text-gray-200">
                      {row.price}
                    </td>
                    <td className="py-3 pr-3 text-right font-mono-tabular text-[11px] text-gray-400 whitespace-nowrap">
                      {row.stopLoss ?? '—'} / {row.takeProfit ?? '—'}
                    </td>
                    <td className="py-3 pr-3 text-right font-mono-tabular font-semibold whitespace-nowrap">
                      {row.pnl === null ? (
                        <span className="text-gray-500">—</span>
                      ) : (
                        <span className={row.pnl >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                          {row.pnl >= 0 ? '+' : '-'}${Math.abs(row.pnl).toFixed(2)}
                        </span>
                      )}
                    </td>
                    <td className="py-3 pr-3 text-gray-300">{row.source}</td>
                    <td className="py-3 pr-3 whitespace-nowrap">
                      {row.status === 'open' ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-sky-500/15 px-2 py-0.5 text-[10px] font-semibold text-sky-300">
                          <Clock className="h-3 w-3" />
                          Open
                        </span>
                      ) : row.status === 'filled' ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                          <CheckCircle2 className="h-3 w-3" />
                          Filled
                        </span>
                      ) : row.status === 'awaiting_approval' || row.status === 'pending' ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-300 capitalize">
                          {row.status.replace('_', ' ')}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-semibold text-gray-400 capitalize">
                          {row.status}
                        </span>
                      )}
                    </td>
                    <td className="py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {row.positionId && (
                          <button
                            type="button"
                            onClick={() => closePaperPosition(row.positionId!)}
                            className="rounded border border-rose-500/35 bg-rose-500/10 px-2 py-1 text-[11px] font-medium text-rose-300 hover:bg-rose-500/20"
                          >
                            Close
                          </button>
                        )}
                        {row.exchangeId && row.brokerPositionId && (
                          <button
                            type="button"
                            disabled={closingBusy}
                            onClick={() =>
                              void handleCloseSingleBrokerPosition(
                                row.exchangeId!,
                                row.brokerPositionId!
                              )
                            }
                            className="rounded border border-rose-500/35 bg-rose-500/10 px-2 py-1 text-[11px] font-medium text-rose-300 hover:bg-rose-500/20 disabled:opacity-50"
                          >
                            Close
                          </button>
                        )}
                        {row.orderId &&
                          (row.status === 'pending' || row.status === 'awaiting_approval') && (
                            <button
                              type="button"
                              onClick={() => cancelOrder(row.orderId!)}
                              className="inline-flex items-center gap-0.5 rounded border border-rose-500/30 px-2 py-1 text-[11px] font-medium text-rose-300 hover:bg-rose-500/15"
                            >
                              <X className="h-3 w-3" />
                              Cancel
                            </button>
                          )}
                        <button
                          type="button"
                          onClick={() => openInMarket(row.symbol)}
                          className="rounded border border-white/12 px-2 py-1 text-[11px] font-medium text-white hover:border-[#FF5A1F] hover:bg-[#FF5A1F]/15"
                        >
                          Trade
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteTradeHistoryItem(row.id)}
                          title="Delete trade history record"
                          className="rounded border border-white/10 px-2 py-1 text-[11px] font-medium text-gray-400 hover:border-rose-500 hover:bg-rose-500/15 hover:text-rose-300"
                        >
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Connect Trading Account Modal */}
      {connectingApp && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          onClick={() => setConnectingApp(null)}
        >
          <div
            className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-xl border border-white/15 bg-[#12141A] p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/8 pb-3">
              <div className="flex items-center gap-2.5">
                <AppLogo
                  id={connectingApp.id}
                  name={connectingApp.name}
                  shortCode={connectingApp.shortCode}
                  size="sm"
                />
                <div>
                  <h3 className="font-display text-base font-bold text-white">
                    Connect {connectingApp.name}
                  </h3>
                  <p className="text-[11px] text-gray-400">
                    {connectingApp.assetClasses?.join(' · ') ?? connectingApp.category}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setConnectingApp(null)}
                className="text-gray-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3.5 text-xs">
              {/* Demo vs Real Toggle */}
              <div>
                <label className="mb-1 block text-gray-300">Account Environment</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setAccountMode('demo')}
                    className={`rounded-lg border px-3 py-2 font-semibold ${
                      accountMode === 'demo'
                        ? 'border-[#FF5A1F] bg-[#FF5A1F]/15 text-white'
                        : 'border-white/10 bg-[#0D0F14] text-gray-400 hover:text-white'
                    }`}
                  >
                    Demo / Testnet
                  </button>
                  <button
                    type="button"
                    onClick={() => setAccountMode('live')}
                    className={`rounded-lg border px-3 py-2 font-semibold ${
                      accountMode === 'live'
                        ? 'border-emerald-500 bg-emerald-500/15 text-emerald-300'
                        : 'border-white/10 bg-[#0D0F14] text-gray-400 hover:text-white'
                    }`}
                  >
                    Real / Live Account
                  </button>
                </div>
              </div>

              {/* Broker Login / ID, Password, Server & Execution Bridge for MT4/MT5/Forex/Futures */}
              {BROKER_LOGIN_PLATFORMS.has(connectingApp.id) && (
                <div className="space-y-2.5 rounded-lg border border-white/10 bg-[#171A21] p-3">
                  <div className="text-[11px] font-semibold text-white">
                    Broker Credentials ({accountMode === 'live' ? 'Real / Live' : 'Demo'})
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="mb-1 block text-gray-300">Login / Account ID</label>
                      <input
                        value={accountNumberInput}
                        onChange={(e) => setAccountNumberInput(e.target.value)}
                        placeholder="e.g. 50241890"
                        className="w-full rounded-lg border border-white/10 bg-[#0D0F14] px-3 py-2 font-mono-tabular text-white outline-none focus:border-[#FF5A1F]"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-gray-300">Broker Server</label>
                      <input
                        value={serverNameInput}
                        onChange={(e) => setServerNameInput(e.target.value)}
                        placeholder={
                          accountMode === 'live'
                            ? 'e.g. Exness-MT5Real'
                            : 'e.g. MetaQuotes-Demo'
                        }
                        className="w-full rounded-lg border border-white/10 bg-[#0D0F14] px-3 py-2 font-mono-tabular text-white outline-none focus:border-[#FF5A1F]"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="mb-1 block text-gray-300">Broker Password</label>
                    <div className="relative">
                      <input
                        type={showBrokerPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        value={passwordInput}
                        onChange={(e) => setPasswordInput(e.target.value)}
                        placeholder="Enter MT5 / MT4 / Broker account password"
                        className="w-full rounded-lg border border-white/10 bg-[#0D0F14] py-2 pr-9 pl-3 font-mono-tabular text-white outline-none focus:border-[#FF5A1F]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowBrokerPassword((v) => !v)}
                        className="absolute top-1/2 right-2.5 -translate-y-1/2 text-gray-400 hover:text-white"
                        aria-label={showBrokerPassword ? 'Hide broker password' : 'Show broker password'}
                      >
                        {showBrokerPassword ? (
                          <EyeOff className="h-3.5 w-3.5" />
                        ) : (
                          <Eye className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>
                  </div>
                  <div>
                    <label className="mb-1 block text-gray-300">Execution Bridge HTTP URL</label>
                    <input
                      value={bridgeUrlInput}
                      onChange={(e) => setBridgeUrlInput(e.target.value)}
                      placeholder="http://127.0.0.1:8765"
                      className="w-full rounded-lg border border-white/10 bg-[#0D0F14] px-3 py-2 font-mono-tabular text-white outline-none focus:border-[#FF5A1F]"
                    />
                  </div>
                </div>
              )}

              {/* API Key / Token Plug-In */}
              <div className="rounded-lg border border-[#FF0055]/30 bg-[#171A21] p-3 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 font-semibold text-white">
                    <KeyRound className="h-3.5 w-3.5 text-[#BBEF1F]" />
                    <span>
                      {connectingApp.id === 'deriv'
                        ? 'Deriv API Token'
                        : BROKER_LOGIN_PLATFORMS.has(connectingApp.id)
                        ? 'Bridge Bearer Token (Optional)'
                        : 'API Key'}
                    </span>
                  </span>
                  {connectingApp.envVarName && (
                    <code className="rounded bg-[#0D0F14] px-1.5 py-0.5 text-[10px] text-[#BBEF1F]">
                      {connectingApp.envVarName}
                    </code>
                  )}
                </div>

                <div className="relative">
                  <input
                    type={showKey ? 'text' : 'password'}
                    autoComplete="off"
                    value={apiKeyInput}
                    onChange={(e) => setApiKeyInput(e.target.value)}
                    placeholder={
                      BROKER_LOGIN_PLATFORMS.has(connectingApp.id)
                        ? 'Optional Bridge Bearer Token...'
                        : `Paste ${connectingApp.name} API key or token...`
                    }
                    className="w-full rounded-lg border border-white/12 bg-[#0D0F14] py-2 pr-9 pl-3 font-mono-tabular text-xs text-white placeholder-gray-500 outline-none focus:border-[#FF0055]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowKey((v) => !v)}
                    className="absolute top-1/2 right-2.5 -translate-y-1/2 text-gray-400 hover:text-white"
                    aria-label={showKey ? 'Hide API key' : 'Show API key'}
                  >
                    {showKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  </button>
                </div>

                {SECRET_REQUIRED_EXCHANGES.has(connectingApp.id) && (
                  <div className="relative">
                    <input
                      type={showSecret ? 'text' : 'password'}
                      autoComplete="off"
                      value={apiSecretInput}
                      onChange={(e) => setApiSecretInput(e.target.value)}
                      placeholder="API Secret (for live signed balance sync)"
                      className="w-full rounded-lg border border-white/12 bg-[#0D0F14] py-2 pr-9 pl-3 font-mono-tabular text-xs text-white placeholder-gray-500 outline-none focus:border-[#FF0055]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowSecret((v) => !v)}
                      className="absolute top-1/2 right-2.5 -translate-y-1/2 text-gray-400 hover:text-white"
                      aria-label={showSecret ? 'Hide API secret' : 'Show API secret'}
                    >
                      {showSecret ? (
                        <EyeOff className="h-3.5 w-3.5" />
                      ) : (
                        <Eye className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                )}

                {PASSPHRASE_EXCHANGES.has(connectingApp.id) && (
                  <input
                    type="password"
                    autoComplete="off"
                    value={passphraseInput}
                    onChange={(e) => setPassphraseInput(e.target.value)}
                    placeholder="API Passphrase"
                    className="w-full rounded-lg border border-white/12 bg-[#0D0F14] py-2 px-3 font-mono-tabular text-xs text-white placeholder-gray-500 outline-none focus:border-[#FF0055]"
                  />
                )}

                <p className="text-[10px] text-gray-400">
                  Credentials stay in backend server memory only (Read-Only balance/margin sync, never stored in browser storage).
                </p>
              </div>

              {connectError && (
                <div className="rounded-lg border border-rose-500/35 bg-rose-500/10 p-2.5 text-[11px] text-rose-200">
                  {connectError}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setConnectingApp(null)}
                  className="rounded-lg border border-white/10 px-3 py-2 text-gray-300 hover:bg-white/5"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={connectBusy}
                  onClick={handleConnectSubmit}
                  className="rounded-lg bg-[#FF5A1F] px-4 py-2 font-semibold text-white hover:bg-[#FF703D] disabled:opacity-50"
                >
                  {connectBusy ? 'Syncing...' : 'Connect & Fetch'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

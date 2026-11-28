import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  INITIAL_AGENTS,
  INITIAL_BOTS,
  INITIAL_CALENDAR,
  INITIAL_INTEGRATIONS,
  INITIAL_LOGS,
  INITIAL_MARKETS,
  INITIAL_MCP_PLUGINS,
  INITIAL_MESSAGES,
  INITIAL_NEWS,
  INITIAL_NOTIFICATIONS,
  INITIAL_ORDERS,
  INITIAL_POSITIONS,
  INITIAL_PROVIDERS,
  INITIAL_SAFETY,
  INITIAL_SIGNALS,
  INITIAL_STRATEGIES,
  SAMPLE_BACKTESTS,
} from '../services/demoData';
import type {
  AIProvider,
  ActivityLog,
  Agent,
  AgentMessage,
  AgentSkill,
  AppNotification,
  BackendRiskConfig,
  BackendTradeApproval,
  BacktestResult,
  BotConfig,
  ConnectedTradingAccount,
  EconomicEvent,
  MCPPlugin,
  MarketInstrument,
  NewsItem,
  Order,
  PageId,
  Position,
  SafetySettings,
  Signal,
  Strategy,
  TradingIntegration,
} from '../types/luma';

interface LumaContextValue {
  activePage: PageId;
  setActivePage: (page: PageId) => void;
  selectedBotId: string | null;
  setSelectedBotId: (id: string | null) => void;
  selectedSymbol: string;
  setSelectedSymbol: (symbol: string) => void;
  selectedAgentId: string;
  setSelectedAgentId: (id: string) => void;
  commandPaletteOpen: boolean;
  setCommandPaletteOpen: (open: boolean) => void;

  // Domain state
  agents: Agent[];
  messages: AgentMessage[];
  markets: MarketInstrument[];
  priceDirections: Record<string, 'up' | 'down' | 'flat'>;
  bots: BotConfig[];
  strategies: Strategy[];
  signals: Signal[];
  positions: Position[];
  orders: Order[];
  providers: AIProvider[];
  integrations: TradingIntegration[];
  connectedAccounts: ConnectedTradingAccount[];
  mcpPlugins: MCPPlugin[];
  safety: SafetySettings;
  logs: ActivityLog[];
  news: NewsItem[];
  calendar: EconomicEvent[];
  notifications: AppNotification[];
  backtests: BacktestResult[];
  paperBalance: number;
  isOrchestrating: boolean;
  isSyncingProviders: boolean;
  agentSkills: AgentSkill[];

  // Actions
  toggleFavoriteSymbol: (symbol: string) => void;
  sendUserPromptToLuma: (prompt: string, channelId: string, targetAgentId?: string) => void;
  deleteChannelMessages: (channelId: string) => void;
  approveRecommendation: (messageId: string) => void;
  rejectRecommendation: (messageId: string) => void;
  updateAgent: (agentId: string, patch: Partial<Agent>) => void;
  createAgent: (agent: Omit<Agent, 'id' | 'tasks' | 'history' | 'unreadCount' | 'tasksCompleted'>) => Agent;
  duplicateAgent: (agentId: string) => void;
  deleteAgent: (agentId: string) => void;
  createBot: (bot: Omit<BotConfig, 'id' | 'demoPnl' | 'winRate' | 'totalTrades' | 'lastSignalAt'>) => void;
  updateBot: (botId: string, patch: Partial<BotConfig>) => void;
  duplicateBot: (botId: string) => void;
  deleteBot: (botId: string) => void;
  submitPaperOrder: (order: Omit<Order, 'id' | 'timestamp' | 'status' | 'mode'>) => { ok: boolean; message: string };
  submitBrokerOrder: (
    exchangeId: string,
    order: {
      symbol: string;
      side: 'BUY' | 'SELL';
      type: 'MARKET' | 'LIMIT' | 'STOP';
      quantity: number;
      price: number;
      stopLoss?: number;
      takeProfit?: number;
    }
  ) => Promise<{ ok: boolean; message: string }>;
  approveOrder: (orderId: string) => void;
  cancelOrder: (orderId: string) => void;
  closePaperPosition: (positionId: string) => void;
  closeAllPaperPositions: () => { closedCount: number; realizedPnl: number };
  deleteTradeHistoryItem: (id: string) => void;
  clearAllTradeHistory: () => void;
  addAgentSkill: (skill: Omit<AgentSkill, 'id' | 'learnedAt'>) => void;
  deleteAgentSkill: (id: string) => void;
  toggleAgentSkill: (id: string) => void;
  closeBrokerPosition: (
    exchangeId: string,
    positionId: string
  ) => Promise<{ ok: boolean; realizedPnl?: number; message: string }>;
  closeAllPositionsRealTime: (
    scope?: 'all' | 'paper' | string
  ) => Promise<{ ok: boolean; closedCount: number; realizedPnl: number; message: string }>;
  updatePositionSlTp: (positionId: string, sl: number, tp: number) => void;
  createStrategy: (strat: Omit<Strategy, 'id' | 'sampleWinRate' | 'sampleProfitFactor' | 'sampleMaxDrawdown'>) => void;
  updateProvider: (providerId: string, patch: Partial<AIProvider>) => void;
  addProvider: (provider: Omit<AIProvider, 'id' | 'status' | 'usageSummary'>) => AIProvider;
  refreshProvidersFromServer: () => Promise<{ connectedCount: number; newlyConnected: string[] }>;
  testProviderConnection: (providerId: string) => Promise<{ ok: boolean; message: string }>;
  updateIntegration: (id: string, patch: Partial<TradingIntegration>) => void;
  addIntegration: (integration: Omit<TradingIntegration, 'id'>) => TradingIntegration;
  updateMcpPlugin: (id: string, patch: Partial<MCPPlugin>) => void;
  addMcpPlugin: (plugin: Omit<MCPPlugin, 'id'>) => MCPPlugin;
  refreshAppsFromServer: () => Promise<number>;
  plugSecretKey: (params: {
    envVarName: string;
    apiKey: string;
    providerId?: string;
  }) => Promise<{ ok: boolean; discoveredModels: string[]; error?: string }>;
  unplugSecretKey: (envVarName: string) => Promise<{ ok: boolean; hasApiKey: boolean }>;
  refreshTradingAccountsFromServer: () => Promise<ConnectedTradingAccount[]>;
  connectTradingAccount: (params: {
    exchangeId: string;
    accountMode: 'demo' | 'live';
    apiKey?: string;
    apiSecret?: string;
    passphrase?: string;
    bridgeUrl?: string;
    accountNumber?: string;
    serverName?: string;
    password?: string;
  }) => Promise<{ ok: boolean; account?: ConnectedTradingAccount; error?: string }>;
  switchAccountMode: (
    exchangeId: string,
    accountMode: 'demo' | 'live',
    serverName?: string
  ) => Promise<{ ok: boolean; account?: ConnectedTradingAccount; error?: string }>;
  refreshTradingAccount: (
    exchangeId: string
  ) => Promise<{ ok: boolean; account?: ConnectedTradingAccount; error?: string }>;
  disconnectTradingAccount: (exchangeId: string) => Promise<void>;
  toggleMcpTool: (pluginId: string, toolName: string) => void;
  updateSafety: (patch: Partial<SafetySettings>) => void;
  triggerEmergencyStop: () => void;
  clearEmergencyStop: () => void;
  resetPaperAccount: (newBalance: number) => void;
  runSampleBacktest: (params: {
    strategyName: string;
    symbol: string;
    timeframe: string;
    dateRange: string;
    initialCapital: number;
  }) => BacktestResult;
  markAllNotificationsRead: () => void;
  addLog: (entry: Omit<ActivityLog, 'id' | 'timestamp'>) => void;
  resetDemoWorkspace: () => void;
}

const LumaContext = createContext<LumaContextValue | null>(null);

const STORAGE_KEY = 'luma_ui_preferences_v1';

export const LumaProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [activePage, setActivePage] = useState<PageId>('overview');
  const [selectedBotId, setSelectedBotId] = useState<string | null>(null);
  const [selectedSymbol, setSelectedSymbol] = useState<string>('EUR/USD');
  const [selectedAgentId, setSelectedAgentId] = useState<string>('luma');
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);

  const [agents, setAgents] = useState<Agent[]>(INITIAL_AGENTS);
  const [messages, setMessages] = useState<AgentMessage[]>(INITIAL_MESSAGES);
  const [markets, setMarkets] = useState<MarketInstrument[]>(INITIAL_MARKETS);
  const [priceDirections, setPriceDirections] = useState<Record<string, 'up' | 'down' | 'flat'>>({});
  const [bots, setBots] = useState<BotConfig[]>(INITIAL_BOTS);
  const [strategies, setStrategies] = useState<Strategy[]>(INITIAL_STRATEGIES);
  const [signals] = useState<Signal[]>(INITIAL_SIGNALS);
  const [positions, setPositions] = useState<Position[]>(INITIAL_POSITIONS);
  const [orders, setOrders] = useState<Order[]>(INITIAL_ORDERS);
  const [providers, setProviders] = useState<AIProvider[]>(INITIAL_PROVIDERS);
  const [integrations, setIntegrations] = useState<TradingIntegration[]>(INITIAL_INTEGRATIONS);
  const [connectedAccounts, setConnectedAccounts] = useState<ConnectedTradingAccount[]>([]);
  const [mcpPlugins, setMcpPlugins] = useState<MCPPlugin[]>(INITIAL_MCP_PLUGINS);
  const [safety, setSafety] = useState<SafetySettings>(INITIAL_SAFETY);
  const [logs, setLogs] = useState<ActivityLog[]>(INITIAL_LOGS);
  const [news] = useState<NewsItem[]>(INITIAL_NEWS);
  const [calendar] = useState<EconomicEvent[]>(INITIAL_CALENDAR);
  const [notifications, setNotifications] = useState<AppNotification[]>(INITIAL_NOTIFICATIONS);
  const [backtests, setBacktests] = useState<BacktestResult[]>(SAMPLE_BACKTESTS);
  const [paperBalance, setPaperBalance] = useState<number>(0);
  const [isOrchestrating, setIsOrchestrating] = useState(false);
  const [isSyncingProviders, setIsSyncingProviders] = useState(false);
  const [agentSkills, setAgentSkills] = useState<AgentSkill[]>([
    {
      id: 'skill-1',
      name: 'Momentum Breakout & Volume Expansion V2',
      category: 'Strategy',
      description: 'Identifies volume spikes combined with Bollinger band expansion on 1H/4H timeframes for high-probability trend continuation entries.',
      confidence: 96,
      status: 'active',
      learnedAt: 'Today 09:15',
      source: 'Hermes Core Engine',
    },
    {
      id: 'skill-2',
      name: 'Guardian Risk-Parity & Stop-Loss Enforcer',
      category: 'Risk Rule',
      description: 'Enforces mandatory stop-loss placement on every proposed trade and restricts max portfolio risk per trade to <= 1.0%.',
      confidence: 99,
      status: 'active',
      learnedAt: 'Today 08:30',
      source: 'Grok Autonomous Sentinel',
    },
    {
      id: 'skill-3',
      name: 'Multi-Timeframe EMA Trend Convergence',
      category: 'Indicator',
      description: 'Validates 20 EMA and 50 EMA slope alignment across 15m, 1H, and 4H charts before confirming directional bias.',
      confidence: 92,
      status: 'active',
      learnedAt: 'Yesterday',
      source: 'Luma Quant Squad',
    },
    {
      id: 'skill-4',
      name: 'Telegram Interactive Approval Bridge',
      category: 'Execution',
      description: 'Relays trade proposals to authorized Telegram chats with inline /approve and /reject callbacks for secure human-in-the-loop gating.',
      confidence: 98,
      status: 'active',
      learnedAt: '2 days ago',
      source: 'Connected Apps Engine',
    },
  ]);

  // Restore safe non-secret preferences
  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.selectedSymbol) setSelectedSymbol(parsed.selectedSymbol);
        if (parsed.safety) {
          setSafety((prev) => ({
            ...prev,
            maxDailyLossPct: parsed.safety.maxDailyLossPct ?? prev.maxDailyLossPct,
            maxAccountDrawdownPct: parsed.safety.maxAccountDrawdownPct ?? prev.maxAccountDrawdownPct,
            maxRiskPerTradePct: parsed.safety.maxRiskPerTradePct ?? prev.maxRiskPerTradePct,
            manualApprovalRequired: parsed.safety.manualApprovalRequired ?? prev.manualApprovalRequired,
            mandatoryStopLoss: parsed.safety.mandatoryStopLoss ?? prev.mandatoryStopLoss,
          }));
        }
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          selectedSymbol,
          safety: {
            maxDailyLossPct: safety.maxDailyLossPct,
            maxAccountDrawdownPct: safety.maxAccountDrawdownPct,
            maxRiskPerTradePct: safety.maxRiskPerTradePct,
            manualApprovalRequired: safety.manualApprovalRequired,
            mandatoryStopLoss: safety.mandatoryStopLoss,
          },
        })
      );
    } catch {
      // Ignore storage errors
    }
  }, [selectedSymbol, safety]);

  // Global keyboard shortcut Cmd/Ctrl+K for Command Palette
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandPaletteOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Real market data polling engine (no fabricated random ticks)
  useEffect(() => {
    let active = true;
    const pollWatchlist = async () => {
      try {
        const symbols = Array.from(new Set([selectedSymbol, ...markets.slice(0, 12).map((m) => m.symbol)]));
        const resp = await fetch('/api/platform/market/watchlist', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ symbols }),
        });
        if (!resp.ok || !active) return;
        const body = (await resp.json()) as {
          quotes?: Array<{
            symbol: string;
            price: number | null;
            changePercent: number | null;
            high: number | null;
            low: number | null;
            source: string;
            status: 'live' | 'delayed' | 'historical' | 'disconnected';
            lastUpdated: string;
          }>;
        };
        if (!Array.isArray(body.quotes)) return;
        const quoteMap = new Map(body.quotes.map((q) => [q.symbol, q]));
        const nextDirs: Record<string, 'up' | 'down' | 'flat'> = {};
        const latestPrices = new Map<string, number>();

        setMarkets((prev) =>
          prev.map((m) => {
            const q = quoteMap.get(m.symbol);
            if (!q) return m;
            if (q.status === 'disconnected' || q.price === null) {
              nextDirs[m.symbol] = 'flat';
              return {
                ...m,
                dataSource: q.source,
                dataStatus: 'disconnected',
                lastUpdated: q.lastUpdated,
              };
            }
            const nextPrice = Number(q.price.toFixed(m.decimals));
            nextDirs[m.symbol] = nextPrice > m.price ? 'up' : nextPrice < m.price ? 'down' : 'flat';
            latestPrices.set(m.symbol, nextPrice);
            const nextPct = q.changePercent ?? m.changePercent;
            return {
              ...m,
              price: nextPrice,
              changePercent: nextPct,
              high24h: q.high ?? m.high24h,
              low24h: q.low ?? m.low24h,
              trend: nextPct > 0.15 ? 'bullish' : nextPct < -0.15 ? 'bearish' : 'ranging',
              dataSource: q.source,
              dataStatus: q.status,
              lastUpdated: q.lastUpdated,
            };
          })
        );

        setPriceDirections(nextDirs);

        setPositions((prev) =>
          prev.map((pos) => {
            const live = latestPrices.get(pos.symbol);
            if (live === undefined || live === pos.currentPrice) return pos;
            const diff = pos.side === 'BUY' ? live - pos.entryPrice : pos.entryPrice - live;
            const pnl = Number((diff * pos.size).toFixed(2));
            const pnlPct = pos.marginUsed > 0 ? Number(((pnl / pos.marginUsed) * 100).toFixed(2)) : 0;
            return {
              ...pos,
              currentPrice: live,
              unrealizedPnl: pnl,
              unrealizedPnlPct: pnlPct,
            };
          })
        );
      } catch {
        // Keep honest state on network error
      }
    };

    void pollWatchlist();
    const tickTimer = window.setInterval(() => {
      void pollWatchlist();
    }, 10000);

    return () => {
      active = false;
      window.clearInterval(tickTimer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedSymbol]);

  const nowTime = () =>
    new Date().toLocaleTimeString('en-US', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' });

  const shortTime = () =>
    new Date().toLocaleTimeString('en-US', { hour12: false, hour: '2-digit', minute: '2-digit' });

  const addLog = (entry: Omit<ActivityLog, 'id' | 'timestamp'>) => {
    setLogs((prev) => [
      {
        ...entry,
        id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: nowTime(),
      },
      ...prev,
    ]);
  };

  const toggleFavoriteSymbol = (symbol: string) => {
    setMarkets((prev) => prev.map((m) => (m.symbol === symbol ? { ...m, favorite: !m.favorite } : m)));
  };

  const deleteChannelMessages = (channelId: string) => {
    setMessages((prev) => prev.filter((m) => m.channelId !== channelId));
    addLog({
      actor: 'USER',
      category: 'agent',
      severity: 'info',
      message: `Deleted chat thread (${channelId})`,
      details: 'Removed session history from the Agent dashboard.',
    });
  };

  const sendUserPromptToLuma = (prompt: string, channelId: string, targetAgentId?: string) => {
    const trimmed = prompt.trim();
    if (!trimmed) return;

    const userMsg: AgentMessage = {
      id: `m-${Date.now()}`,
      senderId: 'user',
      senderName: 'You',
      senderRole: 'Commander',
      senderColor: '#E5E7EB',
      content: trimmed,
      timestamp: shortTime(),
      channelId,
    };
    setMessages((prev) => [...prev, userMsg]);
    setIsOrchestrating(true);

    const inferredAgentId =
      targetAgentId ??
      (channelId.startsWith('agent-') ? channelId.replace(/^agent-/, '') : 'luma');
    const responder =
      agents.find((a) => a.id === inferredAgentId) ??
      agents.find((a) => a.id === 'luma') ??
      agents[0];

    const streamMsgId = `m-stream-${Date.now() + 1}`;
    setMessages((prev) => [
      ...prev,
      {
        id: streamMsgId,
        senderId: responder.id,
        senderName: responder.name,
        senderRole: responder.role,
        senderColor: responder.color,
        content: '',
        timestamp: shortTime(),
        channelId,
      },
    ]);

    setAgents((prev) =>
      prev.map((a) =>
        a.id === responder.id ? { ...a, status: 'thinking', expression: 'working' } : a
      )
    );

    addLog({
      actor: responder.name,
      category: 'agent',
      severity: 'info',
      message: `${responder.name} dispatched on ${selectedSymbol}`,
      details: `Prompt: "${trimmed.slice(0, 90)}"`,
    });

    void (async () => {
      const collectedTraces: NonNullable<AgentMessage['toolTraces']> = [];
      try {
        const resp = await fetch('/api/platform/chat/stream', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt: trimmed,
            channelId,
            agentId: responder.id,
            selectedSymbol,
          }),
        });

        if (!resp.ok || !resp.body) {
          throw new Error(`Backend chat stream returned HTTP ${resp.status}`);
        }

        const reader = resp.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        let currentEvent = 'message';

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() ?? '';

          for (const rawLine of lines) {
            const line = rawLine.trimEnd();
            if (line.startsWith('event:')) {
              currentEvent = line.slice(6).trim();
              continue;
            }
            if (!line.startsWith('data:')) continue;
            const jsonStr = line.slice(5).trim();
            if (!jsonStr) continue;

            try {
              const payload = JSON.parse(jsonStr) as Record<string, unknown>;

              if (currentEvent === 'token' && typeof payload.data === 'string') {
                setMessages((prev) =>
                  prev.map((m) =>
                    m.id === streamMsgId ? { ...m, content: m.content + payload.data } : m
                  )
                );
              } else if (currentEvent === 'tool_trace' && payload.data) {
                const tr = payload.data as NonNullable<AgentMessage['toolTraces']>[number];
                collectedTraces.push(tr);
                setMessages((prev) =>
                  prev.map((m) =>
                    m.id === streamMsgId ? { ...m, toolTraces: [...collectedTraces] } : m
                  )
                );
              } else if (currentEvent === 'agent_state') {
                const targetId = String(payload.agentId || '');
                const st = String(payload.status || 'online') as Agent['status'];
                const expr = String(payload.expression || 'normal') as Agent['expression'];
                setAgents((prev) =>
                  prev.map((a) => (a.id === targetId ? { ...a, status: st, expression: expr } : a))
                );
              } else if (currentEvent === 'assistant_message') {
                const finalContent = String(payload.content || '');
                const rec = payload.recommendation as AgentMessage['recommendation'] | null;
                setMessages((prev) =>
                  prev.map((m) =>
                    m.id === streamMsgId
                      ? {
                          ...m,
                          id: String(payload.id || streamMsgId),
                          content: finalContent || m.content,
                          ...(collectedTraces.length > 0 ? { toolTraces: collectedTraces } : {}),
                          ...(rec ? { recommendation: rec } : {}),
                        }
                      : m
                  )
                );
              } else if (currentEvent === 'error') {
                const errMsg = String(payload.message || (payload.data as { message?: string })?.message || 'Agent execution failed.');
                setMessages((prev) =>
                  prev.map((m) =>
                    m.id === streamMsgId
                      ? { ...m, content: `Error: ${errMsg}` }
                      : m
                  )
                );
              }
            } catch {
              // ignore malformed SSE chunk
            }
          }
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to reach AI backend.';
        setMessages((prev) =>
          prev.map((m) =>
            m.id === streamMsgId ? { ...m, content: `Error: ${msg}` } : m
          )
        );
      } finally {
        setIsOrchestrating(false);
        setAgents((prev) =>
          prev.map((a) =>
            a.id === responder.id
              ? { ...a, status: 'online', expression: 'happy', tasksCompleted: a.tasksCompleted + 1 }
              : a.status === 'working' || a.status === 'thinking'
              ? { ...a, status: 'online', expression: 'normal' }
              : a
          )
        );
      }
    })();
  };

  const approveRecommendation = (messageId: string) => {
    if (safety.emergencyStopped) return;
    const msg = messages.find((m) => m.id === messageId);
    const rec = msg?.recommendation;
    if (!rec || rec.status !== 'pending_approval') return;

    if (rec.backendApprovalId) {
      void fetch(`/api/connect/approvals/${encodeURIComponent(rec.backendApprovalId)}/approve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ approvedBy: 'Operator (Luma Chat)' }),
      }).catch(() => {
        // Local paper ledger updates immediately regardless
      });
    }

    setMessages((prev) =>
      prev.map((m) =>
        m.id === messageId && m.recommendation
          ? { ...m, recommendation: { ...m.recommendation, status: 'approved_paper' } }
          : m
      )
    );

    const inst = markets.find((m) => m.symbol === rec.symbol);
    const sizeNum = inst?.category === 'Forex' ? 100000 : 2;
    const newPos: Position = {
      id: `pos-${Date.now()}`,
      symbol: rec.symbol,
      category: inst?.category ?? 'Forex',
      side: rec.direction,
      size: sizeNum,
      entryPrice: rec.entry,
      currentPrice: rec.entry,
      stopLoss: rec.stopLoss,
      takeProfit: rec.takeProfit,
      unrealizedPnl: 0,
      unrealizedPnlPct: 0,
      marginUsed: 2200,
      mode: 'paper',
      openedAt: `Today ${shortTime()}`,
      botName: 'LUMA Squad Consensus',
    };
    setPositions((prev) => [newPos, ...prev]);

    setOrders((prev) => [
      {
        id: `ord-${Date.now()}`,
        symbol: rec.symbol,
        side: rec.direction,
        type: 'MARKET',
        quantity: sizeNum,
        price: rec.entry,
        stopLoss: rec.stopLoss,
        takeProfit: rec.takeProfit,
        status: 'filled',
        mode: 'paper',
        proposedBy: 'LUMA Squad (Approved)',
        timestamp: shortTime(),
      },
      ...prev,
    ]);

    addLog({
      actor: 'USER + LUMA',
      category: 'order',
      severity: 'info',
      message: `Approved Paper ${rec.direction} on ${rec.symbol} @ ${rec.entry}`,
      details: `SL ${rec.stopLoss} · TP ${rec.takeProfit} · Simulated in Paper Mode only.`,
    });
  };

  const rejectRecommendation = (messageId: string) => {
    const msg = messages.find((m) => m.id === messageId);
    const rec = msg?.recommendation;
    if (rec?.backendApprovalId) {
      void fetch(`/api/connect/approvals/${encodeURIComponent(rec.backendApprovalId)}/reject`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rejectedBy: 'Operator (Luma Chat)' }),
      }).catch(() => {
        // Ignore
      });
    }

    setMessages((prev) =>
      prev.map((m) =>
        m.id === messageId && m.recommendation
          ? { ...m, recommendation: { ...m.recommendation, status: 'rejected' } }
          : m
      )
    );
    addLog({
      actor: 'USER',
      category: 'order',
      severity: 'info',
      message: 'Declined staged trade recommendation',
      details: 'No paper or live order placed.',
    });
  };

  const updateAgent = (agentId: string, patch: Partial<Agent>) => {
    setAgents((prev) => prev.map((a) => (a.id === agentId ? { ...a, ...patch } : a)));
    void fetch(`/api/platform/agents/${encodeURIComponent(agentId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    }).catch(() => null);
  };

  const createAgent = (
    agent: Omit<Agent, 'id' | 'tasks' | 'history' | 'unreadCount' | 'tasksCompleted'>
  ): Agent => {
    const newAgent: Agent = {
      ...agent,
      id: `agent-${Date.now()}`,
      tasks: [],
      history: [
        {
          id: `h-${Date.now()}`,
          action: 'Agent commissioned',
          detail: `${agent.name} initialized with ${agent.modelId}.`,
          timestamp: shortTime(),
        },
      ],
      unreadCount: 0,
      tasksCompleted: 0,
    };
    setAgents((prev) => [...prev, newAgent]);
    void fetch('/api/platform/agents', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(newAgent),
    }).catch(() => null);
    addLog({
      actor: 'USER',
      category: 'agent',
      severity: 'info',
      message: `Created specialist agent ${agent.name}`,
      details: `Role: ${agent.role} · Model: ${agent.modelId}`,
    });
    return newAgent;
  };

  const duplicateAgent = (agentId: string) => {
    const src = agents.find((a) => a.id === agentId);
    if (!src) return;
    const copy: Agent = {
      ...src,
      id: `agent-${Date.now()}`,
      name: `${src.name} II`,
      unreadCount: 0,
      executionPermitted: false,
      tasks: [],
      history: [
        {
          id: `h-${Date.now()}`,
          action: 'Duplicated',
          detail: `Cloned configuration from ${src.name}.`,
          timestamp: shortTime(),
        },
      ],
    };
    setAgents((prev) => [...prev, copy]);
    void fetch('/api/platform/agents', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(copy),
    }).catch(() => null);
  };

  const deleteAgent = (agentId: string) => {
    if (agentId === 'luma') return; // Protect main orchestrator
    setAgents((prev) => prev.filter((a) => a.id !== agentId));
    if (selectedAgentId === agentId) setSelectedAgentId('luma');
    void fetch(`/api/platform/agents/${encodeURIComponent(agentId)}`, {
      method: 'DELETE',
    }).catch(() => null);
  };

  const createBot = (
    bot: Omit<BotConfig, 'id' | 'demoPnl' | 'winRate' | 'totalTrades' | 'lastSignalAt'>
  ) => {
    const newBot: BotConfig = {
      ...bot,
      id: `bot-${Date.now()}`,
      tradingMode: 'paper', // Enforced safe default
      demoPnl: 0,
      winRate: 0,
      totalTrades: 0,
      lastSignalAt: 'Just created',
    };
    setBots((prev) => [newBot, ...prev]);
    void fetch('/api/platform/bots', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(newBot),
    }).catch(() => null);
    addLog({
      actor: 'USER',
      category: 'bot',
      severity: 'info',
      message: `Created bot "${bot.name}" in Paper Mode`,
      details: `Market: ${bot.marketCategory} · Strategy: ${bot.strategyName}`,
    });
  };

  const updateBot = (botId: string, patch: Partial<BotConfig>) => {
    setBots((prev) => prev.map((b) => (b.id === botId ? { ...b, ...patch } : b)));
    void fetch(`/api/platform/bots/${encodeURIComponent(botId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    }).catch(() => null);
  };

  const duplicateBot = (botId: string) => {
    const src = bots.find((b) => b.id === botId);
    if (!src) return;
    const copy: BotConfig = {
      ...src,
      id: `bot-${Date.now()}`,
      name: `${src.name} (Copy)`,
      status: 'paused',
      demoPnl: 0,
      totalTrades: 0,
    };
    setBots((prev) => [copy, ...prev]);
    void fetch('/api/platform/bots', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(copy),
    }).catch(() => null);
  };

  const deleteBot = (botId: string) => {
    setBots((prev) => prev.filter((b) => b.id !== botId));
    if (selectedBotId === botId) setSelectedBotId(null);
    void fetch(`/api/platform/bots/${encodeURIComponent(botId)}`, {
      method: 'DELETE',
    }).catch(() => null);
  };

  const submitPaperOrder = (
    order: Omit<Order, 'id' | 'timestamp' | 'status' | 'mode'>
  ): { ok: boolean; message: string } => {
    if (safety.emergencyStopped) {
      return { ok: false, message: 'Emergency STOP is active. Clear safety halt before submitting paper orders.' };
    }
    if (safety.mandatoryStopLoss && (!order.stopLoss || order.stopLoss <= 0)) {
      return { ok: false, message: 'Guardian Safety Policy requires a valid Stop-Loss on every order.' };
    }
    if (positions.length >= safety.maxOpenPositions && order.type === 'MARKET') {
      return { ok: false, message: `Max open positions limit (${safety.maxOpenPositions}) reached.` };
    }

    const newOrder: Order = {
      ...order,
      id: `ord-${Date.now()}`,
      status: order.type === 'MARKET' && !safety.manualApprovalRequired ? 'filled' : order.type === 'MARKET' ? 'awaiting_approval' : 'pending',
      mode: 'paper',
      timestamp: shortTime(),
    };

    if (order.type === 'MARKET') {
      // Simulate immediate paper fill when user manually clicks Buy/Sell in terminal
      newOrder.status = 'filled';
      const inst = markets.find((m) => m.symbol === order.symbol);
      const newPos: Position = {
        id: `pos-${Date.now()}`,
        symbol: order.symbol,
        category: inst?.category ?? 'Forex',
        side: order.side,
        size: order.quantity,
        entryPrice: order.price,
        currentPrice: order.price,
        stopLoss: order.stopLoss ?? 0,
        takeProfit: order.takeProfit ?? 0,
        unrealizedPnl: 0,
        unrealizedPnlPct: 0,
        marginUsed: Math.round(order.price * order.quantity * 0.1),
        mode: 'paper',
        openedAt: `Today ${shortTime()}`,
        botName: 'Manual Terminal',
      };
      setPositions((prev) => [newPos, ...prev]);
    }

    setOrders((prev) => [newOrder, ...prev]);
    addLog({
      actor: 'TERMINAL (PAPER)',
      category: 'order',
      severity: 'info',
      message: `${order.type} ${order.side} ${order.quantity} ${order.symbol} @ ${order.price}`,
      details: `Paper simulation order ${newOrder.status}.`,
    });

    return {
      ok: true,
      message: `Paper ${order.type} ${order.side} order for ${order.symbol} ${newOrder.status}.`,
    };
  };

  const approveOrder = (orderId: string) => {
    const ord = orders.find((o) => o.id === orderId);
    if (!ord || safety.emergencyStopped) return;
    setOrders((prev) => prev.map((o) => (o.id === orderId ? { ...o, status: 'filled' } : o)));
    const inst = markets.find((m) => m.symbol === ord.symbol);
    setPositions((prev) => [
      {
        id: `pos-${Date.now()}`,
        symbol: ord.symbol,
        category: inst?.category ?? 'Forex',
        side: ord.side,
        size: ord.quantity,
        entryPrice: ord.price,
        currentPrice: ord.price,
        stopLoss: ord.stopLoss ?? 0,
        takeProfit: ord.takeProfit ?? 0,
        unrealizedPnl: 0,
        unrealizedPnlPct: 0,
        marginUsed: 1850,
        mode: 'paper',
        openedAt: `Today ${shortTime()}`,
        botName: ord.proposedBy,
      },
      ...prev,
    ]);
    addLog({
      actor: 'USER',
      category: 'order',
      severity: 'info',
      message: `Approved pending paper order ${ord.symbol} (${ord.side})`,
      details: `Filled at simulated price ${ord.price}.`,
    });
  };

  const cancelOrder = (orderId: string) => {
    setOrders((prev) => prev.map((o) => (o.id === orderId ? { ...o, status: 'cancelled' } : o)));
  };

  const closePaperPosition = (positionId: string) => {
    const pos = positions.find((p) => p.id === positionId);
    if (!pos) return;
    setPositions((prev) => prev.filter((p) => p.id !== positionId));
    setPaperBalance((b) => Number((b + pos.unrealizedPnl).toFixed(2)));
    const closeOrder: Order = {
      id: `ord-close-${Date.now()}`,
      symbol: pos.symbol,
      side: pos.side === 'BUY' ? 'SELL' : 'BUY',
      type: 'MARKET',
      quantity: pos.size,
      price: pos.currentPrice,
      stopLoss: pos.stopLoss,
      takeProfit: pos.takeProfit,
      status: 'filled',
      mode: pos.mode,
      proposedBy: pos.botName ? `${pos.botName} (Closed)` : 'Manual Close',
      timestamp: `Today ${shortTime()}`,
      realizedPnl: Number(pos.unrealizedPnl.toFixed(2)),
    };
    setOrders((prev) => [closeOrder, ...prev]);
    addLog({
      actor: 'TERMINAL (PAPER)',
      category: 'order',
      severity: 'info',
      message: `Closed Paper Position ${pos.symbol} (${pos.side})`,
      details: `Realized Demo P&L: ${pos.unrealizedPnl >= 0 ? '+' : ''}$${pos.unrealizedPnl.toFixed(2)}`,
    });
  };

  const closeAllPaperPositions = (): { closedCount: number; realizedPnl: number } => {
    if (positions.length === 0) return { closedCount: 0, realizedPnl: 0 };
    const closedCount = positions.length;
    const totalPnl = Number(positions.reduce((s, p) => s + p.unrealizedPnl, 0).toFixed(2));
    const ts = `Today ${shortTime()}`;
    const closedOrders: Order[] = positions.map((pos, idx) => ({
      id: `ord-close-all-${Date.now()}-${idx}`,
      symbol: pos.symbol,
      side: pos.side === 'BUY' ? 'SELL' : 'BUY',
      type: 'MARKET',
      quantity: pos.size,
      price: pos.currentPrice,
      stopLoss: pos.stopLoss,
      takeProfit: pos.takeProfit,
      status: 'filled',
      mode: pos.mode,
      proposedBy: pos.botName ? `${pos.botName} (Close All)` : 'Manual Close All',
      timestamp: ts,
      realizedPnl: Number(pos.unrealizedPnl.toFixed(2)),
    }));
    setPositions([]);
    setPaperBalance((b) => Number((b + totalPnl).toFixed(2)));
    setOrders((prev) => [...closedOrders, ...prev]);
    addLog({
      actor: 'TERMINAL (PAPER)',
      category: 'order',
      severity: 'info',
      message: `Closed all ${closedCount} Paper Position(s) in real time`,
      details: `Net Realized P&L: ${totalPnl >= 0 ? '+' : ''}$${totalPnl.toFixed(2)}`,
    });
    return { closedCount, realizedPnl: totalPnl };
  };

  const deleteTradeHistoryItem = (id: string) => {
    if (id.startsWith('ord-')) {
      const orderId = id.replace('ord-', '');
      setOrders((prev) => prev.filter((o) => o.id !== orderId));
    } else if (id.startsWith('pos-')) {
      const posId = id.replace('pos-', '');
      setPositions((prev) => prev.filter((p) => p.id !== posId));
    } else {
      setOrders((prev) => prev.filter((o) => o.id !== id));
      setPositions((prev) => prev.filter((p) => p.id !== id));
    }
    addLog({
      actor: 'USER',
      category: 'order',
      severity: 'info',
      message: `Deleted trade history record (${id})`,
      details: 'Removed from local active ledger.',
    });
  };

  const clearAllTradeHistory = () => {
    setOrders([]);
    setPositions([]);
    addLog({
      actor: 'USER',
      category: 'order',
      severity: 'warning',
      message: 'Cleared all trade history and open positions ledger',
      details: 'Reset trade records.',
    });
  };

  const addAgentSkill = (skill: Omit<AgentSkill, 'id' | 'learnedAt'>) => {
    const newSkill: AgentSkill = {
      ...skill,
      id: `skill-${Date.now()}`,
      learnedAt: `Today ${shortTime()}`,
    };
    setAgentSkills((prev) => [newSkill, ...prev]);
    addLog({
      actor: 'AGENT MEMORY',
      category: 'agent',
      severity: 'info',
      message: `Learned and saved skill "${skill.name}"`,
      details: `Category: ${skill.category} · Confidence: ${skill.confidence}%`,
    });
  };

  const deleteAgentSkill = (id: string) => {
    setAgentSkills((prev) => prev.filter((s) => s.id !== id));
  };

  const toggleAgentSkill = (id: string) => {
    setAgentSkills((prev) =>
      prev.map((s) => (s.id === id ? { ...s, status: s.status === 'active' ? 'archived' : 'active' } : s))
    );
  };

  const updatePositionSlTp = (positionId: string, sl: number, tp: number) => {
    setPositions((prev) =>
      prev.map((p) => (p.id === positionId ? { ...p, stopLoss: sl, takeProfit: tp } : p))
    );
  };

  const createStrategy = (
    strat: Omit<Strategy, 'id' | 'sampleWinRate' | 'sampleProfitFactor' | 'sampleMaxDrawdown'>
  ) => {
    const newStrat: Strategy = {
      ...strat,
      id: `strat-${Date.now()}`,
      sampleWinRate: 0,
      sampleProfitFactor: 0,
      sampleMaxDrawdown: 0,
    };
    setStrategies((prev) => [newStrat, ...prev]);
    addLog({
      actor: 'FORGE',
      category: 'agent',
      severity: 'info',
      message: `Saved strategy "${strat.name}"`,
      details: `Ready for backend historical backtesting.`,
    });
  };

  const updateProvider = (providerId: string, patch: Partial<AIProvider>) => {
    setProviders((prev) => prev.map((p) => (p.id === providerId ? { ...p, ...patch } : p)));
  };

  const refreshProvidersFromServer = async (): Promise<{
    connectedCount: number;
    newlyConnected: string[];
  }> => {
    setIsSyncingProviders(true);
    try {
      const resp = await fetch('/api/platform/providers');
      if (!resp.ok) return { connectedCount: 0, newlyConnected: [] };
      const data = (await resp.json()) as {
        providers?: Array<{
          id: string;
          name: string;
          shortCode: string;
          description: string;
          authNote: string;
          baseUrl: string;
          authMode: string;
          envVarName: string;
          defaultModel: string;
          status: 'connected' | 'not_configured' | 'error';
          supportsDynamicDiscovery: boolean;
          discoveredModels: Array<{
            id: string;
            name?: string;
            providerId: string;
            contextWindow?: number;
            capabilities?: { vision?: boolean; reasoning?: boolean; tools?: boolean; streaming?: boolean };
          }>;
          lastError: string | null;
          lastCheckedAt: string | null;
          isCustom: boolean;
        }>;
      };

      const serverList = data.providers ?? [];
      const newlyConnected: string[] = [];
      let connectedCount = 0;

      const mapped: AIProvider[] = serverList.map((sp) => {
        if (sp.status === 'connected') connectedCount += 1;
        const modelIds = (sp.discoveredModels ?? []).map((m) => m.id);
        return {
          id: sp.id,
          name: sp.name,
          shortCode: sp.shortCode,
          description: sp.description,
          authMethod: sp.authMode === 'local_none' ? 'Local Gateway' : 'API Key (Backend)',
          authNote: sp.authNote,
          status: sp.status,
          baseUrl: sp.baseUrl,
          models: modelIds,
          discoveredModelsMeta: sp.discoveredModels ?? [],
          defaultModel: sp.defaultModel || modelIds[0] || '',
          supportsDynamicDiscovery: sp.supportsDynamicDiscovery,
          envVarName: sp.envVarName,
          lastTested: sp.lastCheckedAt ? new Date(sp.lastCheckedAt).toLocaleTimeString() : undefined,
          lastError: sp.lastError,
          isCustom: sp.isCustom,
          usageSummary:
            sp.status === 'connected'
              ? `Connected · ${modelIds.length} discovered model(s)`
              : sp.status === 'error'
              ? `Error: ${sp.lastError || 'Authentication failed'}`
              : `Add ${sp.envVarName} to activate`,
        };
      });

      setProviders((prev) => {
        const prevMap = new Map(prev.map((p) => [p.id, p]));
        for (const m of mapped) {
          if (m.status === 'connected' && prevMap.get(m.id)?.status !== 'connected') {
            newlyConnected.push(m.name);
          }
        }
        return mapped;
      });

      return { connectedCount, newlyConnected };
    } catch {
      return { connectedCount: 0, newlyConnected: [] };
    } finally {
      setIsSyncingProviders(false);
    }
  };

  // Auto-discover server-side API keys, models, risk guardrails, agents, bots & conversations on startup
  useEffect(() => {
    void fetch('/api/platform/providers/sync-all', { method: 'POST' })
      .then(() => refreshProvidersFromServer())
      .catch(() => refreshProvidersFromServer());
    void refreshAppsFromServer();
    void refreshTradingAccountsFromServer();
    void fetch('/api/platform/agents')
      .then((r) => (r.ok ? r.json() : null))
      .then((body: { agents?: Array<Record<string, unknown>> } | null) => {
        if (!body?.agents) return;
        if (body.agents.length === 0) {
          for (const a of INITIAL_AGENTS) {
            void fetch('/api/platform/agents', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(a),
            }).catch(() => null);
          }
        } else {
          setAgents((prev) => {
            const dbMap = new Map(body.agents!.map((a) => [String(a.id), a]));
            const merged = prev.map((p) => {
              const dbA = dbMap.get(p.id);
              if (!dbA) return p;
              return {
                ...p,
                providerId: String(dbA.providerId || p.providerId),
                modelId: String(dbA.modelId || p.modelId),
                systemInstructions: String(dbA.systemInstructions || ''),
                tasksCompleted: Number(dbA.tasksCompleted ?? p.tasksCompleted),
              };
            });
            return merged;
          });
        }
      })
      .catch(() => null);
    void fetch('/api/platform/bots')
      .then((r) => (r.ok ? r.json() : null))
      .then((body: { bots?: BotConfig[] } | null) => {
        if (Array.isArray(body?.bots) && body.bots.length > 0) {
          setBots(body.bots);
        }
      })
      .catch(() => null);
    void fetch('/api/platform/conversations')
      .then((r) => (r.ok ? r.json() : null))
      .then((body: { messages?: Array<Record<string, unknown>> } | null) => {
        if (Array.isArray(body?.messages) && body.messages.length > 0) {
          setMessages(
            body.messages.map((m) => ({
              id: String(m.id),
              senderId: String(m.senderId),
              senderName: String(m.senderName),
              senderRole: String(m.senderRole),
              senderColor: String(m.senderColor),
              content: String(m.content),
              timestamp: new Date(String(m.createdAt)).toLocaleTimeString('en-US', {
                hour12: false,
                hour: '2-digit',
                minute: '2-digit',
              }),
              channelId: 'squad-eurusd',
              toolTraces: Array.isArray(m.toolTraces) ? (m.toolTraces as AgentMessage['toolTraces']) : undefined,
              recommendation: (m.recommendation as AgentMessage['recommendation']) || undefined,
            }))
          );
        }
      })
      .catch(() => null);
    void fetch('/api/connect/risk-config')
      .then((r) => (r.ok ? r.json() : null))
      .then((body: { ok?: boolean; riskConfig?: BackendRiskConfig } | null) => {
        if (!body?.ok || !body.riskConfig) return;
        const rc = body.riskConfig;
        setSafety((prev) => ({
          ...prev,
          emergencyStopped: rc.killSwitchActive,
          tradingMode: rc.paperModeOnly ? 'paper' : 'live',
          liveExecutionUnlocked: rc.liveExecutionAuthorized,
          manualApprovalRequired: rc.manualApprovalRequired,
          readOnlyBrokersDefault: rc.readOnlyDefault,
          noWithdrawalPermission: rc.noWithdrawalEnforced,
          maxDailyLossPct: rc.maxDailyLossPct,
          maxAccountDrawdownPct: rc.maxDrawdownPct,
          maxRiskPerTradePct: rc.maxRiskPerTradePct,
          maxOpenPositions: rc.maxOpenPositions,
          maxPositionSizeUsd: rc.maxPositionSizeUsd,
          maxLeverage: rc.maxLeverage,
          mandatoryStopLoss: rc.mandatoryStopLoss,
          tradingHoursWindow: rc.tradingHoursWindow,
        }));
      })
      .catch(() => {
        // Ignore offline probe
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const addProvider = (
    input: Omit<AIProvider, 'id' | 'status' | 'usageSummary'>
  ): AIProvider => {
    const slug = input.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    const id = `${slug || 'custom'}-${Date.now().toString(36).slice(-4)}`;
    const cleanModels = Array.from(
      new Set(input.models.map((m) => m.trim()).filter(Boolean))
    );
    const models = cleanModels.length > 0 ? cleanModels : ['custom-model-v1'];
    const newProvider: AIProvider = {
      ...input,
      id,
      models,
      defaultModel: models.includes(input.defaultModel) ? input.defaultModel : models[0],
      status: 'not_configured',
      usageSummary: input.envVarName
        ? `Add ${input.envVarName} in Secrets/.env to activate`
        : 'Custom provider added',
    };

    setProviders((prev) => [newProvider, ...prev]);
    addLog({
      actor: 'USER',
      category: 'provider',
      severity: 'info',
      message: `Added AI provider ${newProvider.name}`,
      details: `${models.length} model(s) registered${newProvider.envVarName ? ` · Env: ${newProvider.envVarName}` : ''}`,
    });

    if (newProvider.envVarName && /^[A-Z][A-Z0-9_]{2,60}$/.test(newProvider.envVarName)) {
      void fetch('/api/providers/check-env', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ envVarName: newProvider.envVarName }),
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((data: { hasApiKey?: boolean } | null) => {
          if (data?.hasApiKey) {
            setProviders((prev) =>
              prev.map((p) =>
                p.id === id
                  ? {
                      ...p,
                      status: 'connected',
                      usageSummary: `Connected · Server API Key Active (${p.models.length} models)`,
                      lastTested: shortTime(),
                    }
                  : p
              )
            );
          }
        })
        .catch(() => {
          // Ignore server probe errors
        });
    }

    return newProvider;
  };

  const testProviderConnection = async (providerId: string) => {
    const prov = providers.find((p) => p.id === providerId);
    if (!prov) return { ok: false, message: 'Provider not found' };

    try {
      const resp = await fetch(`/api/platform/providers/${encodeURIComponent(providerId)}/test`, {
        method: 'POST',
      });
      const body = (await resp.json()) as {
        ok?: boolean;
        provider?: { discoveredModels?: Array<{ id: string }> };
        error?: string;
        usedFallback?: boolean;
      };
      await refreshProvidersFromServer();
      const count = body.provider?.discoveredModels?.length ?? 0;
      const message = body.ok
        ? `Connected to ${prov.name}. Discovered ${count} live model(s)${body.usedFallback ? ' (documented fallback)' : ''}.`
        : body.error || `Authentication or connectivity check failed for ${prov.name}.`;

      addLog({
        actor: prov.name,
        category: 'provider',
        severity: body.ok ? 'info' : 'warning',
        message: body.ok ? `Verified ${prov.name} (${count} models)` : `Failed ${prov.name} check`,
        details: message,
      });
      return { ok: Boolean(body.ok), message };
    } catch {
      return { ok: false, message: 'Network error contacting backend provider registry.' };
    }
  };

  const updateIntegration = (id: string, patch: Partial<TradingIntegration>) => {
    setIntegrations((prev) => prev.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  };

  const addIntegration = (input: Omit<TradingIntegration, 'id'>): TradingIntegration => {
    const slug = input.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    const newItem: TradingIntegration = {
      ...input,
      id: `app-${slug || 'custom'}-${Date.now().toString(36).slice(-4)}`,
    };
    setIntegrations((prev) => [newItem, ...prev]);
    addLog({
      actor: newItem.name,
      category: 'mcp',
      severity: 'info',
      message: `Connected app "${newItem.name}" (${newItem.connectionMode ?? 'Direct Connect'})`,
      details: `Endpoint: ${newItem.endpointHint}`,
    });
    return newItem;
  };

  const updateMcpPlugin = (id: string, patch: Partial<MCPPlugin>) => {
    setMcpPlugins((prev) => prev.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  };

  const addMcpPlugin = (input: Omit<MCPPlugin, 'id'>): MCPPlugin => {
    const slug = input.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    const newPlugin: MCPPlugin = {
      ...input,
      id: `mcp-${slug || 'custom'}-${Date.now().toString(36).slice(-4)}`,
    };
    setMcpPlugins((prev) => [newPlugin, ...prev]);
    addLog({
      actor: newPlugin.name,
      category: 'mcp',
      severity: 'info',
      message: `Added MCP & App connector "${newPlugin.name}"`,
      details: `Transport: ${newPlugin.transport} · Endpoint: ${newPlugin.endpoint}`,
    });
    return newPlugin;
  };

  const refreshAppsFromServer = async (): Promise<number> => {
    try {
      const resp = await fetch('/api/apps/discover');
      if (!resp.ok) return 0;
      const body = (await resp.json()) as {
        apps?: Array<{ id: string; hasApiKey: boolean }>;
      };
      const activeSet = new Set((body.apps ?? []).filter((a) => a.hasApiKey).map((a) => a.id));
      if (activeSet.size === 0) return 0;

      setIntegrations((prev) =>
        prev.map((item) =>
          activeSet.has(item.id)
            ? { ...item, lastSync: 'Server API key present; connection not verified' }
            : item
        )
      );
      return activeSet.size;
    } catch {
      return 0;
    }
  };

  const refreshTradingAccountsFromServer = async (): Promise<ConnectedTradingAccount[]> => {
    try {
      const resp = await fetch('/api/trading-accounts');
      if (!resp.ok) return [];
      const body = (await resp.json()) as { accounts?: ConnectedTradingAccount[] };
      const list = Array.isArray(body.accounts) ? body.accounts : [];
      setConnectedAccounts(list);
      if (list.length > 0) {
        const byId = new Map(list.map((a) => [a.exchangeId, a]));
        setIntegrations((prev) =>
          prev.map((item) => {
            const matched = byId.get(item.id);
            return matched
              ? {
                  ...item,
                  status: 'connected',
                  lastSync: `${matched.accountMode === 'live' ? 'Live' : 'Demo'} Synced`,
                }
              : item;
          })
        );
      }
      return list;
    } catch {
      return [];
    }
  };

  const connectTradingAccount = async (params: {
    exchangeId: string;
    accountMode: 'demo' | 'live';
    apiKey?: string;
    apiSecret?: string;
    passphrase?: string;
    bridgeUrl?: string;
    accountNumber?: string;
    serverName?: string;
    password?: string;
  }): Promise<{ ok: boolean; account?: ConnectedTradingAccount; error?: string }> => {
    try {
      const resp = await fetch('/api/trading-accounts/connect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
      });
      const body = (await resp.json()) as {
        ok?: boolean;
        account?: ConnectedTradingAccount;
        error?: string;
      };
      if (!resp.ok || !body.ok || !body.account) {
        return {
          ok: false,
          error: body.error ?? 'Unable to connect trading account.',
        };
      }
      const acct = body.account;
      setConnectedAccounts((prev) => [
        acct,
        ...prev.filter((item) => item.exchangeId !== acct.exchangeId),
      ]);
      setIntegrations((prev) =>
        prev.map((item) =>
          item.id === acct.exchangeId
            ? {
                ...item,
                status: 'connected',
                lastSync: `${acct.accountMode === 'live' ? 'Live' : 'Demo'} · ${acct.lastSyncedAt}`,
              }
            : item
        )
      );
      addLog({
        actor: acct.exchangeName,
        category: 'mcp',
        severity: 'info',
        message: `Connected ${acct.accountLabel} (${acct.accountNumber})`,
        details: `Balance ${acct.currency} ${acct.balance.toLocaleString()} · Equity ${acct.equity.toLocaleString()} · Margin ${acct.freeMargin.toLocaleString()}`,
      });
      return { ok: true, account: acct };
    } catch {
      return { ok: false, error: 'Network error connecting trading account.' };
    }
  };

  const switchAccountMode = async (
    exchangeId: string,
    accountMode: 'demo' | 'live',
    serverName?: string
  ): Promise<{ ok: boolean; account?: ConnectedTradingAccount; error?: string }> => {
    try {
      const resp = await fetch(`/api/trading-accounts/${encodeURIComponent(exchangeId)}/mode`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accountMode, serverName }),
      });
      const body = (await resp.json()) as {
        ok?: boolean;
        account?: ConnectedTradingAccount;
        error?: string;
      };
      if (!resp.ok || !body.ok || !body.account) {
        return {
          ok: false,
          error: body.error ?? `Unable to switch ${exchangeId} to ${accountMode === 'live' ? 'Real/Live' : 'Demo'} mode.`,
        };
      }
      const acct = body.account;
      setConnectedAccounts((prev) =>
        prev.map((item) => (item.exchangeId === acct.exchangeId ? acct : item))
      );
      addLog({
        actor: acct.exchangeName,
        category: 'safety',
        severity: accountMode === 'live' ? 'warning' : 'info',
        message: `Switched ${acct.exchangeName} to ${accountMode === 'live' ? 'Real / Live' : 'Demo'} account`,
        details: `Account ID ${acct.accountNumber} · Server ${acct.serverName}`,
      });
      return { ok: true, account: acct };
    } catch {
      return { ok: false, error: 'Network error switching account mode.' };
    }
  };

  const submitBrokerOrder = async (
    exchangeId: string,
    order: {
      symbol: string;
      side: 'BUY' | 'SELL';
      type: 'MARKET' | 'LIMIT' | 'STOP';
      quantity: number;
      price: number;
      stopLoss?: number;
      takeProfit?: number;
    }
  ): Promise<{ ok: boolean; message: string }> => {
    if (safety.emergencyStopped) {
      return { ok: false, message: 'Emergency STOP is active. Clear safety halt before trading.' };
    }
    if (safety.mandatoryStopLoss && (!order.stopLoss || order.stopLoss <= 0)) {
      return { ok: false, message: 'Guardian Safety Policy requires a valid Stop-Loss on every order.' };
    }
    try {
      const resp = await fetch(`/api/trading-accounts/${encodeURIComponent(exchangeId)}/order`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(order),
      });
      const body = (await resp.json()) as {
        ok?: boolean;
        account?: ConnectedTradingAccount;
        message?: string;
        error?: string;
      };
      if (!resp.ok || !body.ok || !body.account) {
        return { ok: false, message: body.error ?? body.message ?? 'Broker order rejected.' };
      }
      setConnectedAccounts((prev) =>
        prev.map((item) => (item.exchangeId === body.account!.exchangeId ? body.account! : item))
      );
      addLog({
        actor: body.account.exchangeName,
        category: 'order',
        severity: body.account.accountMode === 'live' ? 'warning' : 'info',
        message: body.message ?? `Executed ${order.side} ${order.symbol} on ${body.account.exchangeName}`,
        details: `${body.account.accountMode === 'live' ? 'Real/Live' : 'Demo'} · Account ${body.account.accountNumber}`,
      });
      return { ok: true, message: body.message ?? 'Order submitted.' };
    } catch {
      return { ok: false, message: 'Network error submitting broker order.' };
    }
  };

  const closeBrokerPosition = async (
    exchangeId: string,
    positionId: string
  ): Promise<{ ok: boolean; realizedPnl?: number; message: string }> => {
    try {
      const resp = await fetch(
        `/api/trading-accounts/${encodeURIComponent(exchangeId)}/positions/${encodeURIComponent(positionId)}/close`,
        { method: 'POST' }
      );
      const body = (await resp.json()) as {
        ok?: boolean;
        account?: ConnectedTradingAccount;
        realizedPnl?: number;
        error?: string;
      };
      if (!resp.ok || !body.ok || !body.account) {
        return { ok: false, message: body.error ?? 'Failed closing broker position.' };
      }
      setConnectedAccounts((prev) =>
        prev.map((item) => (item.exchangeId === body.account!.exchangeId ? body.account! : item))
      );
      const pnl = Number(body.realizedPnl ?? 0);
      addLog({
        actor: body.account.exchangeName,
        category: 'order',
        severity: 'info',
        message: `Closed position on ${body.account.exchangeName} (${body.account.accountMode === 'live' ? 'Real' : 'Demo'})`,
        details: `Realized P&L: ${pnl >= 0 ? '+' : ''}$${pnl.toFixed(2)}`,
      });
      return { ok: true, realizedPnl: pnl, message: `Closed ${body.account.exchangeName} position.` };
    } catch {
      return { ok: false, message: 'Network error closing broker position.' };
    }
  };

  const closeAllPositionsRealTime = async (
    scope: 'all' | 'paper' | string = 'all'
  ): Promise<{ ok: boolean; closedCount: number; realizedPnl: number; message: string }> => {
    let closedCount = 0;
    let realizedPnl = 0;

    if (scope === 'all' || scope === 'paper') {
      const paperRes = closeAllPaperPositions();
      closedCount += paperRes.closedCount;
      realizedPnl += paperRes.realizedPnl;
    }

    if (scope !== 'paper') {
      const targets =
        scope === 'all'
          ? connectedAccounts.filter((a) => a.positions.length > 0)
          : connectedAccounts.filter((a) => a.exchangeId === scope && a.positions.length > 0);

      if (targets.length > 0) {
        try {
          const url =
            scope === 'all'
              ? '/api/trading-accounts/close-all'
              : `/api/trading-accounts/${encodeURIComponent(scope)}/positions/close-all`;
          const resp = await fetch(url, { method: 'POST' });
          const body = (await resp.json()) as {
            ok?: boolean;
            closedCount?: number;
            realizedPnl?: number;
            account?: ConnectedTradingAccount;
            accounts?: ConnectedTradingAccount[];
            error?: string;
          };
          if (resp.ok && body.ok) {
            closedCount += Number(body.closedCount ?? 0);
            realizedPnl += Number(body.realizedPnl ?? 0);
            if (Array.isArray(body.accounts)) {
              setConnectedAccounts(body.accounts);
            } else if (body.account) {
              setConnectedAccounts((prev) =>
                prev.map((a) => (a.exchangeId === body.account!.exchangeId ? body.account! : a))
              );
            }
          } else {
            return {
              ok: closedCount > 0,
              closedCount,
              realizedPnl: Number(realizedPnl.toFixed(2)),
              message: body.error ?? 'Some broker positions could not be closed.',
            };
          }
        } catch {
          return {
            ok: closedCount > 0,
            closedCount,
            realizedPnl: Number(realizedPnl.toFixed(2)),
            message: 'Network error closing connected broker positions.',
          };
        }
      }
    }

    const totalRounded = Number(realizedPnl.toFixed(2));
    return {
      ok: true,
      closedCount,
      realizedPnl: totalRounded,
      message:
        closedCount === 0
          ? 'No open positions to close.'
          : `Closed ${closedCount} position(s) in real time (Net ${totalRounded >= 0 ? '+' : ''}$${totalRounded.toFixed(2)}).`,
    };
  };

  const refreshTradingAccount = async (
    exchangeId: string
  ): Promise<{ ok: boolean; account?: ConnectedTradingAccount; error?: string }> => {
    try {
      const resp = await fetch(`/api/trading-accounts/${encodeURIComponent(exchangeId)}/refresh`, {
        method: 'POST',
      });
      const body = (await resp.json()) as {
        ok?: boolean;
        account?: ConnectedTradingAccount;
        error?: string;
      };
      if (!resp.ok || !body.ok || !body.account) {
        return { ok: false, error: body.error ?? 'Could not refresh account.' };
      }
      const acct = body.account;
      setConnectedAccounts((prev) =>
        prev.map((item) => (item.exchangeId === acct.exchangeId ? acct : item))
      );
      return { ok: true, account: acct };
    } catch {
      return { ok: false, error: 'Network error refreshing account.' };
    }
  };

  const disconnectTradingAccount = async (exchangeId: string) => {
    try {
      await fetch(`/api/trading-accounts/${encodeURIComponent(exchangeId)}`, {
        method: 'DELETE',
      });
    } catch {
      // Ignore network errors on cleanup
    }
    setConnectedAccounts((prev) => prev.filter((item) => item.exchangeId !== exchangeId));
    setIntegrations((prev) =>
      prev.map((item) =>
        item.id === exchangeId ? { ...item, status: 'disconnected', lastSync: undefined } : item
      )
    );
  };

  const plugSecretKey = async (params: {
    envVarName: string;
    apiKey: string;
    providerId?: string;
  }): Promise<{ ok: boolean; discoveredModels: string[]; error?: string }> => {
    try {
      if (params.providerId) {
        const resp = await fetch(`/api/platform/providers/${encodeURIComponent(params.providerId)}/key`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ apiKey: params.apiKey }),
        });
        const body = (await resp.json()) as {
          ok?: boolean;
          provider?: { discoveredModels?: Array<{ id: string }> };
          error?: string;
        };
        await refreshProvidersFromServer();
        const models = (body.provider?.discoveredModels ?? []).map((m) => m.id);
        return {
          ok: Boolean(body.ok),
          discoveredModels: models,
          error: body.error,
        };
      }

      const resp = await fetch('/api/credentials/plug', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
      });
      const body = (await resp.json()) as {
        ok?: boolean;
        discoveredModels?: string[];
        error?: string;
      };
      if (!resp.ok || !body.ok) {
        return {
          ok: false,
          discoveredModels: [],
          error: body.error ?? 'Could not plug in key on server.',
        };
      }
      await Promise.all([
        refreshProvidersFromServer(),
        refreshAppsFromServer(),
        refreshTradingAccountsFromServer(),
      ]);
      return { ok: true, discoveredModels: body.discoveredModels ?? [] };
    } catch {
      return { ok: false, discoveredModels: [], error: 'Network error contacting server.' };
    }
  };

  const unplugSecretKey = async (
    envVarName: string
  ): Promise<{ ok: boolean; hasApiKey: boolean }> => {
    try {
      const resp = await fetch('/api/credentials/plug', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ envVarName }),
      });
      const body = (await resp.json()) as { ok?: boolean; hasApiKey?: boolean };
      await Promise.all([
        refreshProvidersFromServer(),
        refreshAppsFromServer(),
        refreshTradingAccountsFromServer(),
      ]);
      return { ok: Boolean(body.ok), hasApiKey: Boolean(body.hasApiKey) };
    } catch {
      return { ok: false, hasApiKey: false };
    }
  };

  const toggleMcpTool = (pluginId: string, toolName: string) => {
    setMcpPlugins((prev) =>
      prev.map((p) =>
        p.id === pluginId
          ? {
              ...p,
              tools: p.tools.map((t) => (t.name === toolName ? { ...t, enabled: !t.enabled } : t)),
            }
          : p
      )
    );
  };

  const syncSafetyToBackend = (patch: Partial<SafetySettings>) => {
    const payload: Record<string, unknown> = {};
    if (patch.emergencyStopped !== undefined) payload.killSwitchActive = patch.emergencyStopped;
    if (patch.tradingMode !== undefined) payload.paperModeOnly = patch.tradingMode === 'paper';
    if (patch.liveExecutionUnlocked !== undefined) {
      payload.liveExecutionAuthorized = patch.liveExecutionUnlocked;
    }
    if (patch.manualApprovalRequired !== undefined) {
      payload.manualApprovalRequired = patch.manualApprovalRequired;
    }
    if (patch.maxDailyLossPct !== undefined) payload.maxDailyLossPct = patch.maxDailyLossPct;
    if (patch.maxAccountDrawdownPct !== undefined) {
      payload.maxDrawdownPct = patch.maxAccountDrawdownPct;
    }
    if (patch.maxRiskPerTradePct !== undefined) {
      payload.maxRiskPerTradePct = patch.maxRiskPerTradePct;
    }
    if (patch.maxOpenPositions !== undefined) payload.maxOpenPositions = patch.maxOpenPositions;
    if (patch.maxPositionSizeUsd !== undefined) {
      payload.maxPositionSizeUsd = patch.maxPositionSizeUsd;
    }
    if (patch.maxLeverage !== undefined) payload.maxLeverage = patch.maxLeverage;
    if (patch.mandatoryStopLoss !== undefined) payload.mandatoryStopLoss = patch.mandatoryStopLoss;
    if (patch.tradingHoursWindow !== undefined) {
      payload.tradingHoursWindow = patch.tradingHoursWindow;
    }
    if (Object.keys(payload).length === 0) return;

    void fetch('/api/connect/risk-config', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }).catch(() => {
      // Ignore background sync failures
    });
  };

  const updateSafety = (patch: Partial<SafetySettings>) => {
    setSafety((prev) => ({ ...prev, ...patch }));
    syncSafetyToBackend(patch);
  };

  const triggerEmergencyStop = () => {
    const patch: Partial<SafetySettings> = {
      emergencyStopped: true,
      liveExecutionUnlocked: false,
      tradingMode: 'paper',
    };
    setSafety((prev) => ({ ...prev, ...patch }));
    syncSafetyToBackend(patch);
    setBots((prev) => prev.map((b) => ({ ...b, status: 'stopped' })));
    setAgents((prev) =>
      prev.map((a) =>
        a.id === 'executor' ? { ...a, status: 'paused', executionPermitted: false, expression: 'alert' } : a
      )
    );
    addLog({
      actor: 'EMERGENCY STOP',
      category: 'safety',
      severity: 'critical',
      message: 'Global Emergency STOP triggered by user',
      details: 'All running bots stopped, Executor locked, and Live mode disabled.',
    });
    setNotifications((prev) => [
      {
        id: `notif-${Date.now()}`,
        title: 'Emergency STOP Activated',
        message: 'All automated bots halted and order execution locked.',
        timestamp: shortTime(),
        type: 'safety',
        read: false,
      },
      ...prev,
    ]);
  };

  const clearEmergencyStop = () => {
    setSafety((prev) => ({ ...prev, emergencyStopped: false }));
    syncSafetyToBackend({ emergencyStopped: false });
    addLog({
      actor: 'USER',
      category: 'safety',
      severity: 'warning',
      message: 'Cleared Emergency STOP state',
      details: 'Paper mode active; bots remain stopped until manually restarted.',
    });
  };

  const resetPaperAccount = (newBalance: number) => {
    setPaperBalance(newBalance);
    setPositions([]);
    addLog({
      actor: 'PAPER SANDBOX',
      category: 'safety',
      severity: 'info',
      message: `Reset Paper Account balance to $${newBalance.toLocaleString()}`,
      details: 'Cleared simulated demo positions.',
    });
  };

  const runSampleBacktest = (params: {
    strategyName: string;
    symbol: string;
    timeframe: string;
    dateRange: string;
    initialCapital: number;
  }): BacktestResult => {
    const base = params.initialCapital;
    const curve = [
      { step: 'W1', equity: base },
      { step: 'W2', equity: Math.round(base * 1.018) },
      { step: 'W3', equity: Math.round(base * 1.009) },
      { step: 'W4', equity: Math.round(base * 1.036) },
      { step: 'W5', equity: Math.round(base * 1.052) },
      { step: 'W6', equity: Math.round(base * 1.041) },
      { step: 'W7', equity: Math.round(base * 1.078) },
      { step: 'W8', equity: Math.round(base * 1.112) },
    ];
    const result: BacktestResult = {
      id: `bt-${Date.now()}`,
      strategyName: params.strategyName,
      symbol: params.symbol,
      timeframe: params.timeframe,
      dateRange: `${params.dateRange} (Sample Preview)`,
      initialCapital: base,
      finalEquity: curve[curve.length - 1].equity,
      netReturnPct: 11.2,
      profitFactor: 1.76,
      winRate: 58.4,
      maxDrawdownPct: 4.8,
      totalTrades: 64,
      avgTradeReturnPct: 0.24,
      riskReward: '1 : 2.15',
      equityCurve: curve,
      isSampleDemo: true,
    };
    setBacktests((prev) => [result, ...prev]);
    return result;
  };

  const markAllNotificationsRead = () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
  };

  const resetDemoWorkspace = () => {
    setAgents(INITIAL_AGENTS);
    setMessages(INITIAL_MESSAGES);
    setBots(INITIAL_BOTS);
    setPositions(INITIAL_POSITIONS);
    setOrders(INITIAL_ORDERS);
    setSafety(INITIAL_SAFETY);
    setPaperBalance(0);
    localStorage.removeItem(STORAGE_KEY);
  };

  return (
    <LumaContext.Provider
      value={{
        activePage,
        setActivePage,
        selectedBotId,
        setSelectedBotId,
        selectedSymbol,
        setSelectedSymbol,
        selectedAgentId,
        setSelectedAgentId,
        commandPaletteOpen,
        setCommandPaletteOpen,
        agents,
        messages,
        markets,
        priceDirections,
        bots,
        strategies,
        signals,
        positions,
        orders,
        providers,
        integrations,
        connectedAccounts,
        mcpPlugins,
        safety,
        logs,
        news,
        calendar,
        notifications,
        backtests,
        paperBalance,
        isOrchestrating,
        isSyncingProviders,
        agentSkills,
        toggleFavoriteSymbol,
        sendUserPromptToLuma,
        deleteChannelMessages,
        approveRecommendation,
        rejectRecommendation,
        updateAgent,
        createAgent,
        duplicateAgent,
        deleteAgent,
        createBot,
        updateBot,
        duplicateBot,
        deleteBot,
        submitPaperOrder,
        submitBrokerOrder,
        approveOrder,
        cancelOrder,
        closePaperPosition,
        closeAllPaperPositions,
        deleteTradeHistoryItem,
        clearAllTradeHistory,
        addAgentSkill,
        deleteAgentSkill,
        toggleAgentSkill,
        closeBrokerPosition,
        closeAllPositionsRealTime,
        updatePositionSlTp,
        createStrategy,
        updateProvider,
        addProvider,
        refreshProvidersFromServer,
        testProviderConnection,
        updateIntegration,
        addIntegration,
        updateMcpPlugin,
        addMcpPlugin,
        refreshAppsFromServer,
        plugSecretKey,
        unplugSecretKey,
        refreshTradingAccountsFromServer,
        connectTradingAccount,
        switchAccountMode,
        refreshTradingAccount,
        disconnectTradingAccount,
        toggleMcpTool,
        updateSafety,
        triggerEmergencyStop,
        clearEmergencyStop,
        resetPaperAccount,
        runSampleBacktest,
        markAllNotificationsRead,
        addLog,
        resetDemoWorkspace,
      }}
    >
      {children}
    </LumaContext.Provider>
  );
};

export function useLuma() {
  const ctx = useContext(LumaContext);
  if (!ctx) throw new Error('useLuma must be used inside LumaProvider');
  return ctx;
}

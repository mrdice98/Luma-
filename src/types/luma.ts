export type PageId =
  | 'overview'
  | 'terminal'
  | 'markets'
  | 'wallet'
  | 'bots'
  | 'bot-builder'
  | 'agent-workspace'
  | 'computer-control'
  | 'self-repair'
  | 'memory-center'
  | 'skill-library'
  | 'telegram-center'
  | 'strategies'
  | 'signals'
  | 'portfolio'
  | 'positions'
  | 'orders'
  | 'backtesting'
  | 'paper-trading'
  | 'ai-providers'
  | 'integrations'
  | 'mcp-marketplace'
  | 'activity-logs'
  | 'settings';

export type MarketCategory = 'Forex' | 'Crypto' | 'Stocks' | 'Indices' | 'Commodities';

export type AgentStatus = 'online' | 'thinking' | 'working' | 'completed' | 'paused' | 'error';

export type RobotExpression = 'normal' | 'exploring' | 'working' | 'happy' | 'alert' | 'idle' | 'error';

export type TradingMode = 'paper' | 'live';

export interface AgentTask {
  id: string;
  title: string;
  status: 'queued' | 'in_progress' | 'completed' | 'blocked';
  timestamp: string;
  symbol?: string;
}

export interface AgentActivityItem {
  id: string;
  action: string;
  detail: string;
  timestamp: string;
}

export interface Agent {
  id: string;
  name: string;
  role: string;
  description: string;
  color: string;
  accentColor: string;
  chassisStyle: 'orchestrator' | 'scout' | 'forge' | 'pulse' | 'guardian' | 'executor';
  status: AgentStatus;
  expression: RobotExpression;
  providerId: string;
  modelId: string;
  systemInstructions?: string;
  allowedTools?: string[];
  isPaused?: boolean;
  connectionStatus: 'ready' | 'standby' | 'disabled' | 'error';
  executionPermitted: boolean;
  responsibilities: string[];
  tasks: AgentTask[];
  history: AgentActivityItem[];
  unreadCount: number;
  winContribution?: number;
  tasksCompleted: number;
}

export interface AgentWorkflowStep {
  id: string;
  agentId: string;
  agentName: string;
  label: string;
  status: 'pending' | 'active' | 'completed' | 'blocked';
  summary: string;
}

export interface TradeRecommendation {
  id: string;
  backendApprovalId?: string;
  symbol: string;
  direction: 'BUY' | 'SELL';
  entry: number;
  stopLoss: number;
  takeProfit: number;
  positionSize: string;
  riskPercent: number;
  riskReward: string;
  confidence: number;
  rationale: string;
  status: 'pending_approval' | 'approved_paper' | 'rejected' | 'execution_locked';
}

export interface AgentMessage {
  id: string;
  senderId: string; // 'user' or agent.id
  senderName: string;
  senderRole: string;
  senderColor: string;
  content: string;
  timestamp: string;
  channelId: string;
  tableData?: {
    headers: string[];
    rows: string[][];
  };
  workflowSteps?: AgentWorkflowStep[];
  recommendation?: TradeRecommendation;
  toolTraces?: Array<{
    toolName: string;
    appName: string;
    appId: string;
    status: 'success' | 'error';
    summary: string;
  }>;
}

export interface MarketInstrument {
  symbol: string;
  name: string;
  category: MarketCategory;
  price: number;
  decimals: number;
  changePercent: number;
  changeAbsolute: number;
  high24h: number;
  low24h: number;
  volume: string;
  trend: 'bullish' | 'bearish' | 'ranging';
  spread: string;
  favorite: boolean;
  dataSource?: string;
  dataStatus?: 'live' | 'delayed' | 'historical' | 'disconnected';
  lastUpdated?: string;
}

export interface Candle {
  time: number;
  label: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface BotConfig {
  id: string;
  name: string;
  description: string;
  avatarColor: string;
  chassisStyle: Agent['chassisStyle'];
  status: 'running' | 'paused' | 'stopped';
  marketCategory: MarketCategory;
  instruments: string[];
  strategyId: string;
  strategyName: string;
  timeframe: '1m' | '5m' | '15m' | '1H' | '4H' | '1D';
  indicators: string[];
  providerId: string;
  modelId: string;
  assignedAgentIds: string[];
  brokerId: string;
  tradingMode: TradingMode;
  riskPerTradePct: number;
  maxDailyLossPct: number;
  stopLossRequired: boolean;
  notificationsEnabled: boolean;
  schedule: string;
  demoPnl: number;
  winRate: number;
  totalTrades: number;
  lastSignalAt: string;
}

export interface BotTemplate {
  id: string;
  name: string;
  description: string;
  marketCategory: MarketCategory;
  instruments: string[];
  timeframe: BotConfig['timeframe'];
  indicators: string[];
  strategyName: string;
  riskPerTradePct: number;
  avatarColor: string;
  chassisStyle: Agent['chassisStyle'];
  recommendedAgents: string[];
}

export interface Strategy {
  id: string;
  name: string;
  description: string;
  category: MarketCategory;
  instruments: string[];
  timeframe: BotConfig['timeframe'];
  indicators: string[];
  entryRules: string[];
  exitRules: string[];
  stopLossRule: string;
  takeProfitRule: string;
  sampleWinRate: number;
  sampleProfitFactor: number;
  sampleMaxDrawdown: number;
  status: 'active' | 'draft';
}

export interface Signal {
  id: string;
  symbol: string;
  category: MarketCategory;
  direction: 'BUY' | 'SELL';
  timeframe: string;
  entryPrice: number;
  stopLoss: number;
  takeProfit: number;
  riskReward: string;
  confidence: number;
  sourceAgent: string;
  rationale: string;
  timestamp: string;
  status: 'active' | 'triggered' | 'expired';
}

export interface Position {
  id: string;
  symbol: string;
  category: MarketCategory;
  side: 'BUY' | 'SELL';
  size: number;
  entryPrice: number;
  currentPrice: number;
  stopLoss: number;
  takeProfit: number;
  unrealizedPnl: number;
  unrealizedPnlPct: number;
  marginUsed: number;
  mode: TradingMode;
  openedAt: string;
  botName?: string;
}

export interface Order {
  id: string;
  symbol: string;
  side: 'BUY' | 'SELL';
  type: 'MARKET' | 'LIMIT' | 'STOP';
  quantity: number;
  price: number;
  stopLoss?: number;
  takeProfit?: number;
  status: 'pending' | 'awaiting_approval' | 'filled' | 'cancelled' | 'rejected';
  mode: TradingMode;
  proposedBy: string;
  timestamp: string;
  realizedPnl?: number;
}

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

export interface AgentTaskItem {
  id: string;
  agentId: string;
  title: string;
  prompt: string;
  status: 'queued' | 'planning' | 'running' | 'waiting_approval' | 'completed' | 'failed' | 'cancelled';
  plan: Array<{ id: string; title: string; agentId: string; status: string }>;
  currentStep: number;
  resultSummary: string | null;
  errorMessage: string | null;
  retryCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface AIProvider {
  id: string;
  name: string;
  shortCode: string;
  description: string;
  authMethod: 'API Key (Backend)' | 'Official OAuth' | 'Local Gateway' | 'Custom Endpoint';
  authNote: string;
  status: 'connected' | 'not_configured' | 'error';
  baseUrl: string;
  models: string[];
  discoveredModelsMeta?: DiscoveredModelMeta[];
  defaultModel: string;
  supportsDynamicDiscovery: boolean;
  usageSummary: string;
  envVarName?: string;
  lastTested?: string;
  lastError?: string | null;
  isCustom?: boolean;
}

export type IntegrationCapability =
  | 'Market Data'
  | 'Account Monitor'
  | 'Charting'
  | 'Order Execution'
  | 'Alerts & Webhooks';

export interface TradingIntegration {
  id: string;
  name: string;
  shortCode: string;
  category:
    | 'Broker & Platform'
    | 'Crypto Exchange'
    | 'Charting & Data'
    | 'Messaging Apps'
    | 'Apps & Commerce';
  assetClasses?: MarketCategory[];
  description: string;
  connectionArchitecture: string;
  connectionMode?: 'Direct Connect' | 'API Bridge' | 'Official OAuth' | 'MCP Server';
  envVarName?: string;
  status: 'connected' | 'disconnected';
  permissionLevel: 'read_only' | 'chart_webhooks' | 'execution_disabled' | 'execution_enabled';
  capabilities: IntegrationCapability[];
  implementedCapabilities: IntegrationCapability[];
  endpointHint: string;
  lastSync?: string;
}

export type MCPCategory =
  | 'Messaging Apps'
  | 'Apps & Commerce'
  | 'Brokers & Exchanges'
  | 'Trading Platforms'
  | 'Market Data'
  | 'News & Research'
  | 'AI Tools'
  | 'Analytics'
  | 'Automation'
  | 'Notifications'
  | 'Developer Tools';

export interface MCPTool {
  name: string;
  description: string;
  permission: 'read' | 'write' | 'execute';
  enabled: boolean;
}

export interface MCPPlugin {
  id: string;
  name: string;
  author: string;
  version: string;
  category: MCPCategory;
  description: string;
  transport: 'stdio' | 'sse' | 'streamable-http';
  connectionType?: 'Direct Connect' | 'API' | 'Official OAuth' | 'MCP Bridge';
  envVarName?: string;
  endpoint: string;
  status: 'connected' | 'installed' | 'available';
  defaultPermission: 'read_only' | 'elevated_approval';
  tools: MCPTool[];
  installCount: string;
}

export interface SafetySettings {
  emergencyStopped: boolean;
  tradingMode: TradingMode;
  liveExecutionUnlocked: boolean;
  manualApprovalRequired: boolean;
  readOnlyBrokersDefault: boolean;
  noWithdrawalPermission: boolean;
  maxDailyLossPct: number;
  maxAccountDrawdownPct: number;
  maxRiskPerTradePct: number;
  maxOpenPositions: number;
  maxPositionSizeUsd: number;
  maxLeverage: number;
  mandatoryStopLoss: boolean;
  tradingHoursWindow: string;
  allowedInstruments: string[];
}

export interface ActivityLog {
  id: string;
  timestamp: string;
  actor: string;
  category: 'agent' | 'bot' | 'order' | 'safety' | 'provider' | 'mcp';
  severity: 'info' | 'warning' | 'critical';
  message: string;
  details: string;
}

export interface NewsItem {
  id: string;
  title: string;
  source: string;
  timestamp: string;
  sentiment: 'bullish' | 'bearish' | 'neutral';
  impact: 'high' | 'medium' | 'low';
  relatedSymbols: string[];
}

export interface EconomicEvent {
  id: string;
  time: string;
  currency: string;
  event: string;
  impact: 'high' | 'medium' | 'low';
  forecast: string;
  previous: string;
  actual?: string;
}

export interface AppNotification {
  id: string;
  title: string;
  message: string;
  timestamp: string;
  type: 'signal' | 'approval' | 'safety' | 'system';
  read: boolean;
}

export interface BacktestResult {
  id: string;
  strategyName: string;
  symbol: string;
  timeframe: string;
  dateRange: string;
  initialCapital: number;
  finalEquity: number;
  netReturnPct: number;
  profitFactor: number;
  winRate: number;
  maxDrawdownPct: number;
  totalTrades: number;
  avgTradeReturnPct: number;
  riskReward: string;
  equityCurve: { step: string; equity: number }[];
  isSampleDemo: true;
}

export interface ExchangeAssetHolding {
  asset: string;
  walletBalance: number;
  availableBalance: number;
  usdValue: number;
  unrealizedPnl?: number;
}

export interface ExchangeAccountPosition {
  id: string;
  symbol: string;
  side: 'BUY' | 'SELL';
  size: number;
  entryPrice: number;
  markPrice: number;
  unrealizedPnl: number;
  leverage: string;
  marginUsed: number;
}

export interface ExchangeTradeHistoryItem {
  id: string;
  timestamp: string;
  symbol: string;
  side: 'BUY' | 'SELL';
  type: string;
  quantity: number;
  price: number;
  pnl: number | null;
  status: 'open' | 'filled' | 'pending' | 'cancelled';
}

export interface ConnectedTradingAccount {
  id: string;
  exchangeId: string;
  exchangeName: string;
  shortCode: string;
  assetClasses: MarketCategory[];
  accountMode: 'demo' | 'live';
  dataSource: 'live_api' | 'bridge_api';
  accountLabel: string;
  accountNumber: string;
  serverName: string;
  currency: string;
  leverage: string;
  balance: number;
  equity: number;
  usedMargin: number;
  freeMargin: number;
  marginLevelPct: number;
  unrealizedPnl: number;
  realizedProfit: number;
  realizedLoss: number;
  holdings: ExchangeAssetHolding[];
  positions: ExchangeAccountPosition[];
  recentTrades: ExchangeTradeHistoryItem[];
  lastSyncedAt: string;
  statusNote?: string;
}

export interface MarketChatMessage {
  id: string;
  symbol: string;
  senderName: string;
  senderRole: string;
  avatarColor: string;
  content: string;
  timestamp: string;
  isAgent?: boolean;
  agentId?: string;
  priceSnapshot?: number;
}

export interface ChartAnalysisResult {
  symbol: string;
  timeframe: string;
  bias: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
  confidence: number;
  direction: 'BUY' | 'SELL';
  entry: number;
  stopLoss: number;
  takeProfit: number;
  support: number;
  resistance: number;
  riskReward: string;
  pattern: string;
  summary: string;
  agentNotes: Array<{ agent: string; note: string }>;
  poweredBy: 'gemini' | 'luma-quant';
}

export type ConnectAppCategory =
  | 'Trading & Brokers'
  | 'Crypto Exchanges'
  | 'Market Data'
  | 'Messaging'
  | 'Portfolio & Analytics'
  | 'Automation';

export interface ConnectToolRecord {
  id: string;
  userId: string;
  connectionId: string;
  appId: string;
  toolName: string;
  permission: 'read' | 'write' | 'execute';
  enabled: boolean;
  description: string;
}

export interface ConnectAppItem {
  id: string;
  name: string;
  shortCode: string;
  category: ConnectAppCategory;
  authType: 'oauth2' | 'api_key' | 'bridge' | 'webhook' | 'mcp';
  description: string;
  permissionsSummary: string;
  scopes: string[];
  envVarName: string | null;
  oauthAuthorizeUrl: string | null;
  docsNote: string;
  isPopular: boolean;
  status: 'connected' | 'disconnected' | 'expired' | 'error';
  connection: {
    id: string;
    status: string;
    authMethod: string;
    accountLabel: string;
    permissions: string[];
    lastConnectedAt: string;
    lastSyncedAt: string | null;
    lastExecutedAt: string | null;
    expiresAt: string | null;
  } | null;
  tools: ConnectToolRecord[];
  accountSummary: Record<string, unknown> | null;
}

export interface RemoteMcpTool {
  id: string;
  serverId: string;
  toolName: string;
  description: string;
  inputSchema: Record<string, unknown>;
  permission: 'read' | 'write' | 'execute';
  enabled: boolean;
  discoveredAt: string;
}

export interface RemoteMcpServer {
  id: string;
  name: string;
  serverUrl: string;
  transport: 'streamable-http' | 'sse';
  authType: 'none' | 'bearer' | 'api_key' | 'oauth2';
  status: 'connected' | 'disconnected' | 'error';
  healthStatus: 'healthy' | 'degraded' | 'unreachable' | 'unknown';
  lastHealthCheckAt: string | null;
  protocolVersion: string | null;
  serverInfo: Record<string, unknown>;
  createdAt: string;
  tools: RemoteMcpTool[];
}

export interface BackendRiskConfig {
  userId: string;
  paperModeOnly: boolean;
  liveExecutionAuthorized: boolean;
  manualApprovalRequired: boolean;
  readOnlyDefault: boolean;
  noWithdrawalEnforced: boolean;
  killSwitchActive: boolean;
  maxRiskPerTradePct: number;
  maxDailyLossPct: number;
  maxDrawdownPct: number;
  maxOpenPositions: number;
  maxPositionSizeUsd: number;
  maxLeverage: number;
  minRiskReward: number;
  mandatoryStopLoss: boolean;
  tradingHoursWindow: string;
  dailyRealizedLossUsd: number;
  accountDrawdownPct: number;
  updatedAt: string;
}

export interface BackendTradeApproval {
  id: string;
  appId: string;
  symbol: string;
  direction: 'BUY' | 'SELL';
  orderType: 'MARKET' | 'LIMIT' | 'STOP';
  quantity: number;
  entryPrice: number;
  stopLoss: number;
  takeProfit: number;
  riskPct: number;
  riskReward: string;
  mode: 'paper' | 'live';
  rationale: string;
  idempotencyKey: string;
  status: 'pending' | 'approved' | 'rejected' | 'executed' | 'blocked';
  riskCheck: { passed?: boolean; reasons?: string[]; computedRiskReward?: number };
  approvedBy: string | null;
  executionResult: Record<string, unknown> | null;
  createdAt: string;
  resolvedAt: string | null;
}

export interface ToolExecutionLogItem {
  id: string;
  appId: string;
  connectionId: string;
  toolName: string;
  argsRedacted: unknown;
  status: 'success' | 'blocked' | 'error';
  durationMs: number;
  resultSummary: string;
  errorMessage: string | null;
  executedAt: string;
}

export interface TradingViewWebhookEvent {
  id: string;
  source: string;
  verified: boolean;
  symbol: string;
  timeframe: string;
  signalType: string;
  indicator: string;
  price: number | null;
  aiSummary: string | null;
  approvalId: string | null;
  status: string;
  receivedAt: string;
}

export interface TelegramConfigState {
  botUsername: string;
  chatId: string;
  allowedUserIds: string[];
  notifications: Record<string, boolean>;
  interactiveApprovals: boolean;
  status: 'connected' | 'disconnected' | 'error';
  lastTestedAt: string | null;
}

export interface TelegramDeliveryLogItem {
  id: string;
  event_type: string;
  chat_id: string;
  message_preview: string;
  status: string;
  telegram_message_id: string | null;
  error_message: string | null;
  created_at: string;
}

export interface AgentSkill {
  id: string;
  name: string;
  category: 'Strategy' | 'Risk Rule' | 'Execution' | 'Indicator' | 'Custom';
  description: string;
  confidence: number;
  status: 'active' | 'optimizing' | 'archived';
  learnedAt: string;
  source: string;
}



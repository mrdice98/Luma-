import type { DatabaseSync } from 'node:sqlite';

export interface AppCatalogSeed {
  id: string;
  name: string;
  short_code: string;
  category:
    | 'Trading & Brokers'
    | 'Crypto Exchanges'
    | 'Market Data'
    | 'Messaging'
    | 'Portfolio & Analytics'
    | 'Automation';
  auth_type: 'oauth2' | 'api_key' | 'bridge' | 'webhook' | 'mcp';
  description: string;
  permissions_summary: string;
  scopes: string[];
  default_tools: Array<{
    name: string;
    description: string;
    permission: 'read' | 'write' | 'execute';
    defaultEnabled: boolean;
  }>;
  env_var_name: string | null;
  oauth_authorize_url: string | null;
  docs_note: string;
  is_popular: number;
}

export const APP_CATALOG_SEEDS: AppCatalogSeed[] = [
  // 1. Trading & Brokers
  {
    id: 'mt5',
    name: 'MetaTrader 5 (MT5)',
    short_code: 'MT5',
    category: 'Trading & Brokers',
    auth_type: 'bridge',
    description:
      'Connect MetaTrader 5 via secure backend bridge to monitor balance, equity, margin, open positions, orders, symbol specs, and submit approval-gated trades.',
    permissions_summary: 'Read account equity, positions, history, market quotes · Execution gated by Risk Engine',
    scopes: ['account:read', 'positions:read', 'orders:read', 'market:read', 'orders:execute_gated'],
    default_tools: [
      { name: 'mt5_get_account_info', description: 'Retrieve MT5 balance, equity, margin, free margin & bridge health', permission: 'read', defaultEnabled: true },
      { name: 'mt5_get_positions', description: 'Retrieve open MT5 positions and floating P&L', permission: 'read', defaultEnabled: true },
      { name: 'mt5_get_orders', description: 'Retrieve pending MT5 orders and recent deal history', permission: 'read', defaultEnabled: true },
      { name: 'mt5_get_symbol_info', description: 'Retrieve MT5 symbol specification, spread and live bid/ask', permission: 'read', defaultEnabled: true },
      { name: 'mt5_propose_order', description: 'Stage an MT5 order through Guardian Risk Gate & Manual Approval', permission: 'execute', defaultEnabled: false },
    ],
    env_var_name: 'MT5_BRIDGE_TOKEN',
    oauth_authorize_url: null,
    docs_note: 'Credentials never enter browser storage or AI prompts; local/remote MT5 Python bridge communicates via bearer token.',
    is_popular: 1,
  },
  {
    id: 'mt4',
    name: 'MetaTrader 4 (MT4)',
    short_code: 'MT4',
    category: 'Trading & Brokers',
    auth_type: 'bridge',
    description: 'Legacy Forex & CFD terminal bridge via backend ZeroMQ / EA adapter for read-only account & position telemetry.',
    permissions_summary: 'Read account balance, equity, margin & open Forex positions',
    scopes: ['account:read', 'positions:read', 'market:read'],
    default_tools: [
      { name: 'mt4_get_account_info', description: 'Retrieve MT4 account balance, equity and margin', permission: 'read', defaultEnabled: true },
      { name: 'mt4_get_positions', description: 'Retrieve open MT4 tickets and floating P&L', permission: 'read', defaultEnabled: true },
      { name: 'mt4_propose_order', description: 'Stage MT4 order proposal for human approval', permission: 'execute', defaultEnabled: false },
    ],
    env_var_name: 'MT4_BRIDGE_TOKEN',
    oauth_authorize_url: null,
    docs_note: 'Requires MT4 bridge EA running on local/private host.',
    is_popular: 0,
  },
  {
    id: 'ibkr',
    name: 'Interactive Brokers',
    short_code: 'IB',
    category: 'Trading & Brokers',
    auth_type: 'oauth2',
    description: 'Equities, options, futures, and FX via IBKR Client Portal Gateway / OAuth with institutional account telemetry.',
    permissions_summary: 'Read portfolio balances, positions & market quotes · Trade proposals approval-gated',
    scopes: ['portfolio:read', 'positions:read', 'orders:read'],
    default_tools: [
      { name: 'ibkr_get_account', description: 'Retrieve IBKR net liquidation, buying power and margin', permission: 'read', defaultEnabled: true },
      { name: 'ibkr_get_positions', description: 'List open equities/futures/FX positions in IBKR', permission: 'read', defaultEnabled: true },
      { name: 'ibkr_propose_order', description: 'Stage IBKR order proposal via Guardian Risk Gate', permission: 'execute', defaultEnabled: false },
    ],
    env_var_name: 'IBKR_API_KEY',
    oauth_authorize_url: 'https://www.interactivebrokers.com/oauth2/authorize',
    docs_note: 'Authorize through IBKR OAuth / Client Portal session; LUMA never asks for IBKR password.',
    is_popular: 1,
  },
  {
    id: 'ctrader',
    name: 'cTrader Open API',
    short_code: 'cT',
    category: 'Trading & Brokers',
    auth_type: 'oauth2',
    description: 'Spotware cTrader Open API v2 official OAuth connection for ECN Forex & CFD brokers.',
    permissions_summary: 'OAuth read access to cTrader accounts, positions, deals & quotes',
    scopes: ['accounts', 'trading:read'],
    default_tools: [
      { name: 'ctrader_get_account', description: 'Retrieve cTrader account balance, equity & margin', permission: 'read', defaultEnabled: true },
      { name: 'ctrader_get_positions', description: 'List open cTrader positions', permission: 'read', defaultEnabled: true },
      { name: 'ctrader_propose_order', description: 'Stage cTrader trade proposal for approval', permission: 'execute', defaultEnabled: false },
    ],
    env_var_name: 'CTRADER_ACCESS_TOKEN',
    oauth_authorize_url: 'https://openapi.ctrader.com/apps/auth',
    docs_note: 'Uses official cTrader OAuth2 authorization code + PKCE.',
    is_popular: 1,
  },
  {
    id: 'deriv',
    name: 'Deriv',
    short_code: 'DV',
    category: 'Trading & Brokers',
    auth_type: 'oauth2',
    description: 'Connect Deriv real or demo accounts via official OAuth or scoped API token for Forex, Synthetic Indices & Commodities.',
    permissions_summary: 'Read balance, open contracts & ticks · No payment/withdrawal scope requested',
    scopes: ['read', 'trading_information'],
    default_tools: [
      { name: 'deriv_get_account', description: 'Fetch Deriv balance, currency & account status', permission: 'read', defaultEnabled: true },
      { name: 'deriv_get_positions', description: 'Fetch open Deriv contracts', permission: 'read', defaultEnabled: true },
      { name: 'deriv_propose_order', description: 'Stage Deriv trade proposal for approval', permission: 'execute', defaultEnabled: false },
    ],
    env_var_name: 'DERIV_API_TOKEN',
    oauth_authorize_url: 'https://oauth.deriv.com/oauth2/authorize',
    docs_note: 'Supports official Deriv OAuth or scoped read/trade token (payments scope blocked).',
    is_popular: 1,
  },
  {
    id: 'oanda',
    name: 'OANDA v20',
    short_code: 'OA',
    category: 'Trading & Brokers',
    auth_type: 'api_key',
    description: 'Forex & CFD practice/live REST v20 adapter with streaming spreads, margin status, and position tracking.',
    permissions_summary: 'Read-only API token default · Practice environment first',
    scopes: ['account:read', 'pricing:read', 'positions:read'],
    default_tools: [
      { name: 'oanda_get_account', description: 'Retrieve OANDA NAV, margin available & unrealized P&L', permission: 'read', defaultEnabled: true },
      { name: 'oanda_get_positions', description: 'Retrieve open OANDA currency positions', permission: 'read', defaultEnabled: true },
      { name: 'oanda_propose_order', description: 'Stage OANDA order proposal for approval', permission: 'execute', defaultEnabled: false },
    ],
    env_var_name: 'OANDA_API_KEY',
    oauth_authorize_url: null,
    docs_note: 'Uses personal v20 bearer token stored encrypted at rest.',
    is_popular: 0,
  },
  {
    id: 'alpaca',
    name: 'Alpaca Markets',
    short_code: 'AL',
    category: 'Trading & Brokers',
    auth_type: 'oauth2',
    description: 'US Equities and Crypto brokerage API defaulting to Alpaca Paper Trading with OAuth or API Key/Secret.',
    permissions_summary: 'Paper trading & account read default · Live execution locked until explicitly authorized',
    scopes: ['account:write', 'data'],
    default_tools: [
      { name: 'alpaca_get_account', description: 'Retrieve Alpaca buying power, cash & portfolio value', permission: 'read', defaultEnabled: true },
      { name: 'alpaca_get_positions', description: 'List open Alpaca stock & crypto positions', permission: 'read', defaultEnabled: true },
      { name: 'alpaca_propose_order', description: 'Stage Alpaca order proposal through Guardian Risk Gate', permission: 'execute', defaultEnabled: false },
    ],
    env_var_name: 'ALPACA_API_KEY',
    oauth_authorize_url: 'https://app.alpaca.markets/oauth/authorize',
    docs_note: 'Supports Alpaca OAuth2 or Key/Secret (Paper endpoint default).',
    is_popular: 0,
  },
  {
    id: 'exness',
    name: 'Exness (MT4/MT5)',
    short_code: 'EX',
    category: 'Trading & Brokers',
    auth_type: 'bridge',
    description: 'Connect Exness Demo or Real/Live Forex, Gold & CFD accounts via Login ID, Server, Password & Execution Bridge.',
    permissions_summary: 'Read account balance, equity, margin & open positions · Approval-gated execution',
    scopes: ['account:read', 'positions:read', 'orders:execute_gated'],
    default_tools: [
      { name: 'exness_get_account', description: 'Retrieve Exness account balance, equity and margin', permission: 'read', defaultEnabled: true },
      { name: 'exness_get_positions', description: 'List open Exness Forex & CFD positions', permission: 'read', defaultEnabled: true },
      { name: 'exness_propose_order', description: 'Stage Exness order proposal via Guardian Risk Gate', permission: 'execute', defaultEnabled: false },
    ],
    env_var_name: 'EXNESS_BRIDGE_TOKEN',
    oauth_authorize_url: null,
    docs_note: 'Enter your Exness MT4/MT5 Login ID, Server (e.g. Exness-MT5Real or MT5Trial), Password, and Execution Bridge HTTP URL.',
    is_popular: 1,
  },
  {
    id: 'icmarkets',
    name: 'IC Markets',
    short_code: 'IC',
    category: 'Trading & Brokers',
    auth_type: 'bridge',
    description: 'Raw Spread ECN Forex & CFD broker via MT4/MT5/cTrader Execution Bridge for Demo or Real/Live trading.',
    permissions_summary: 'Read account balance, equity, margin & open positions · Approval-gated execution',
    scopes: ['account:read', 'positions:read', 'orders:execute_gated'],
    default_tools: [
      { name: 'icmarkets_get_account', description: 'Retrieve IC Markets balance, equity and margin', permission: 'read', defaultEnabled: true },
      { name: 'icmarkets_get_positions', description: 'List open IC Markets positions', permission: 'read', defaultEnabled: true },
      { name: 'icmarkets_propose_order', description: 'Stage IC Markets order proposal', permission: 'execute', defaultEnabled: false },
    ],
    env_var_name: 'ICMARKETS_BRIDGE_TOKEN',
    oauth_authorize_url: null,
    docs_note: 'Enter your IC Markets Login ID, Server, Password, and Execution Bridge HTTP URL.',
    is_popular: 0,
  },
  {
    id: 'ig',
    name: 'IG Markets',
    short_code: 'IG',
    category: 'Trading & Brokers',
    auth_type: 'bridge',
    description: 'FCA-regulated Forex, Indices & CFD brokerage with REST API & MT4 bridge support for Demo and Live accounts.',
    permissions_summary: 'Read IG balance, positions & spreads · Risk-gated execution',
    scopes: ['account:read', 'positions:read', 'orders:execute_gated'],
    default_tools: [
      { name: 'ig_get_account', description: 'Retrieve IG Markets balance, equity and margin', permission: 'read', defaultEnabled: true },
      { name: 'ig_get_positions', description: 'List open IG positions', permission: 'read', defaultEnabled: true },
      { name: 'ig_propose_order', description: 'Stage IG Markets order proposal', permission: 'execute', defaultEnabled: false },
    ],
    env_var_name: 'IG_BRIDGE_TOKEN',
    oauth_authorize_url: null,
    docs_note: 'Connect IG Demo or Real account via bridge URL or API token.',
    is_popular: 0,
  },
  {
    id: 'tradovate',
    name: 'Tradovate Futures',
    short_code: 'TVF',
    category: 'Trading & Brokers',
    auth_type: 'bridge',
    description: 'CME Futures & Micro-Futures broker integration for Demo and Live trading.',
    permissions_summary: 'Read futures margin, positions & fills · Approval-gated execution',
    scopes: ['account:read', 'positions:read', 'orders:execute_gated'],
    default_tools: [
      { name: 'tradovate_get_account', description: 'Retrieve Tradovate account equity and margin', permission: 'read', defaultEnabled: true },
      { name: 'tradovate_get_positions', description: 'List open Tradovate futures positions', permission: 'read', defaultEnabled: true },
      { name: 'tradovate_propose_order', description: 'Stage Tradovate order proposal', permission: 'execute', defaultEnabled: false },
    ],
    env_var_name: 'TRADOVATE_BRIDGE_TOKEN',
    oauth_authorize_url: null,
    docs_note: 'Supports Tradovate Demo & Live bridge connectivity.',
    is_popular: 0,
  },

  // 2. Crypto Exchanges
  {
    id: 'binance',
    name: 'Binance',
    short_code: 'BN',
    category: 'Crypto Exchanges',
    auth_type: 'api_key',
    description: 'Spot & Testnet crypto market feeds, balances, open orders, and optional gated order execution.',
    permissions_summary: 'Read-only API key recommended · Withdrawal permissions strictly prohibited',
    scopes: ['spot:read', 'market:read'],
    default_tools: [
      { name: 'binance_get_account', description: 'Read Binance asset balances and margin summary', permission: 'read', defaultEnabled: true },
      { name: 'binance_get_orders', description: 'List open Binance spot orders and fills', permission: 'read', defaultEnabled: true },
      { name: 'binance_propose_order', description: 'Stage Binance order (requires execution opt-in + manual approval)', permission: 'execute', defaultEnabled: false },
    ],
    env_var_name: 'BINANCE_API_KEY',
    oauth_authorize_url: null,
    docs_note: 'Never enable "Enable Withdrawals" on your Binance API key.',
    is_popular: 1,
  },
  {
    id: 'bybit',
    name: 'Bybit v5',
    short_code: 'BY',
    category: 'Crypto Exchanges',
    auth_type: 'api_key',
    description: 'Unified Trading Account API v5 for wallet balances, perpetual positions, orders, and testnet execution.',
    permissions_summary: 'Read-only Unified Account default · Zero withdrawal permission',
    scopes: ['unified:read', 'positions:read'],
    default_tools: [
      { name: 'bybit_get_account', description: 'Read Bybit Unified equity, wallet & available margin', permission: 'read', defaultEnabled: true },
      { name: 'bybit_get_positions', description: 'Read open Bybit derivatives positions', permission: 'read', defaultEnabled: true },
      { name: 'bybit_propose_order', description: 'Stage Bybit order (requires execution opt-in + approval)', permission: 'execute', defaultEnabled: false },
    ],
    env_var_name: 'BYBIT_API_KEY',
    oauth_authorize_url: null,
    docs_note: 'Create a Read-Only Bybit v5 API key; do not grant Asset Transfer or Withdrawal permissions.',
    is_popular: 1,
  },
  {
    id: 'okx',
    name: 'OKX',
    short_code: 'OK',
    category: 'Crypto Exchanges',
    auth_type: 'api_key',
    description: 'Multi-asset crypto spot & perpetuals exchange with native simulated trading header support.',
    permissions_summary: 'Read-only default with OKX Simulated Demo support · Zero withdrawal scope',
    scopes: ['account:read', 'trade:read'],
    default_tools: [
      { name: 'okx_get_account', description: 'Fetch OKX total equity, coin balances & margin', permission: 'read', defaultEnabled: true },
      { name: 'okx_get_positions', description: 'Fetch open OKX positions', permission: 'read', defaultEnabled: true },
      { name: 'okx_propose_order', description: 'Stage OKX order proposal for approval', permission: 'execute', defaultEnabled: false },
    ],
    env_var_name: 'OKX_API_KEY',
    oauth_authorize_url: null,
    docs_note: 'Requires API Key + Secret + Passphrase (encrypted at rest; zero withdrawal rights).',
    is_popular: 1,
  },
  {
    id: 'coinbase',
    name: 'Coinbase Advanced',
    short_code: 'CB',
    category: 'Crypto Exchanges',
    auth_type: 'oauth2',
    description: 'Regulated US crypto spot portfolio balances, order history, and Advanced Trade quotes via OAuth or Cloud API key.',
    permissions_summary: 'OAuth read-only portfolio & orders · Withdrawal scopes never requested',
    scopes: ['wallet:accounts:read', 'wallet:orders:read'],
    default_tools: [
      { name: 'coinbase_get_account', description: 'Fetch Coinbase account balances and USD valuation', permission: 'read', defaultEnabled: true },
      { name: 'coinbase_get_orders', description: 'Fetch recent Coinbase Advanced orders', permission: 'read', defaultEnabled: true },
      { name: 'coinbase_propose_order', description: 'Stage Coinbase order proposal for approval', permission: 'execute', defaultEnabled: false },
    ],
    env_var_name: 'COINBASE_API_KEY',
    oauth_authorize_url: 'https://www.coinbase.com/oauth/authorize',
    docs_note: 'Uses Coinbase OAuth2 (read-only scopes) or CDP read-only API token.',
    is_popular: 1,
  },
  {
    id: 'kraken',
    name: 'Kraken Pro',
    short_code: 'KR',
    category: 'Crypto Exchanges',
    auth_type: 'api_key',
    description: 'Spot & margin balances, open orders, ledger history, and real-time orderbook snapshots on Kraken.',
    permissions_summary: 'Query Funds & Query Orders only · Withdraw/Deposit strictly excluded',
    scopes: ['funds:read', 'orders:read'],
    default_tools: [
      { name: 'kraken_get_account', description: 'Retrieve Kraken spot balances and trade balance', permission: 'read', defaultEnabled: true },
      { name: 'kraken_get_orders', description: 'Retrieve open Kraken orders', permission: 'read', defaultEnabled: true },
      { name: 'kraken_propose_order', description: 'Stage Kraken order proposal for approval', permission: 'execute', defaultEnabled: false },
    ],
    env_var_name: 'KRAKEN_API_KEY',
    oauth_authorize_url: null,
    docs_note: 'Enable only Query Funds / Query Open Orders on Kraken API permissions.',
    is_popular: 0,
  },

  // 3. Market Data
  {
    id: 'tradingview',
    name: 'TradingView',
    short_code: 'TV',
    category: 'Market Data',
    auth_type: 'webhook',
    description:
      'Receive HMAC-verified TradingView Pine Script alerts, indicator triggers & price alerts; launch external charts & stage AI trade proposals.',
    permissions_summary: 'Inbound Webhook Alerts + Chart Links (TradingView does not offer unrestricted broker OAuth)',
    scopes: ['webhooks:receive', 'alerts:parse'],
    default_tools: [
      { name: 'tv_list_alerts', description: 'Retrieve recent verified TradingView webhook alerts', permission: 'read', defaultEnabled: true },
      { name: 'tv_parse_signal', description: 'Parse symbol, timeframe & strategy signal from alert payload', permission: 'read', defaultEnabled: true },
    ],
    env_var_name: 'TRADINGVIEW_WEBHOOK_SECRET',
    oauth_authorize_url: null,
    docs_note: 'TradingView does not expose unrestricted account OAuth or direct trade execution API; LUMA integrates via verified Webhooks & Chart links.',
    is_popular: 1,
  },
  {
    id: 'finnhub',
    name: 'Finnhub',
    short_code: 'FH',
    category: 'Market Data',
    auth_type: 'api_key',
    description: 'Real-time equities, forex, and crypto quotes, market news sentiment, and earnings calendars via Finnhub API.',
    permissions_summary: 'Read-only market data & financial news',
    scopes: ['quotes:read', 'news:read'],
    default_tools: [
      { name: 'finnhub_get_quote', description: 'Fetch real-time Finnhub quote & intraday change for symbol', permission: 'read', defaultEnabled: true },
      { name: 'finnhub_get_news', description: 'Fetch latest market headlines from Finnhub', permission: 'read', defaultEnabled: true },
    ],
    env_var_name: 'FINNHUB_API_KEY',
    oauth_authorize_url: null,
    docs_note: 'Uses Finnhub API token stored encrypted at rest.',
    is_popular: 1,
  },
  {
    id: 'polygon',
    name: 'Polygon.io',
    short_code: 'PG',
    category: 'Market Data',
    auth_type: 'api_key',
    description: 'Institutional US stocks, options, forex, and crypto OHLCV aggregates and tick snapshots.',
    permissions_summary: 'Read-only market aggregates & reference data',
    scopes: ['aggregates:read', 'snapshots:read'],
    default_tools: [
      { name: 'polygon_get_aggregates', description: 'Fetch OHLCV candles from Polygon.io', permission: 'read', defaultEnabled: true },
    ],
    env_var_name: 'POLYGON_API_KEY',
    oauth_authorize_url: null,
    docs_note: 'Uses Polygon.io API key stored encrypted at rest.',
    is_popular: 0,
  },
  {
    id: 'alphavantage',
    name: 'Alpha Vantage',
    short_code: 'AV',
    category: 'Market Data',
    auth_type: 'api_key',
    description: 'Global stocks, FX exchange rates, technical indicators (RSI/EMA/MACD), and macro series.',
    permissions_summary: 'Read-only quotes & technical indicator feeds',
    scopes: ['market:read', 'indicators:read'],
    default_tools: [
      { name: 'alphavantage_get_quote', description: 'Fetch FX or equity quote from Alpha Vantage', permission: 'read', defaultEnabled: true },
    ],
    env_var_name: 'ALPHA_VANTAGE_API_KEY',
    oauth_authorize_url: null,
    docs_note: 'Uses Alpha Vantage API key stored encrypted at rest.',
    is_popular: 0,
  },
  {
    id: 'twelvedata',
    name: 'Twelve Data',
    short_code: 'TD',
    category: 'Market Data',
    auth_type: 'api_key',
    description: 'Low-latency Forex, crypto, ETF, and stock time series and real-time prices across global venues.',
    permissions_summary: 'Read-only price & time series endpoints',
    scopes: ['timeseries:read'],
    default_tools: [
      { name: 'twelvedata_get_price', description: 'Fetch real-time price & OHLC series from Twelve Data', permission: 'read', defaultEnabled: true },
    ],
    env_var_name: 'TWELVE_DATA_API_KEY',
    oauth_authorize_url: null,
    docs_note: 'Uses Twelve Data API key stored encrypted at rest.',
    is_popular: 0,
  },

  // 4. Messaging
  {
    id: 'telegram',
    name: 'Telegram',
    short_code: 'TG',
    category: 'Messaging',
    auth_type: 'api_key',
    description:
      'Real Telegram Bot API integration for AI analysis reports, trade alerts, risk warnings, daily summaries, and interactive trade approvals.',
    permissions_summary: 'Bot API sendMessage + verified Telegram User ID approval commands',
    scopes: ['messages:send', 'approvals:interactive'],
    default_tools: [
      { name: 'telegram_send_alert', description: 'Send formatted market alert or AI analysis report to Telegram', permission: 'write', defaultEnabled: true },
      { name: 'telegram_send_trade_proposal', description: 'Send interactive Approve/Reject trade proposal message to Telegram', permission: 'write', defaultEnabled: true },
      { name: 'telegram_get_delivery_logs', description: 'Inspect recent Telegram message delivery statuses', permission: 'read', defaultEnabled: true },
    ],
    env_var_name: 'TELEGRAM_BOT_TOKEN',
    oauth_authorize_url: null,
    docs_note: 'Create a bot via @BotFather, paste bot token + chat ID, and verify allowed Telegram User IDs.',
    is_popular: 1,
  },
  {
    id: 'discord',
    name: 'Discord',
    short_code: 'DC',
    category: 'Messaging',
    auth_type: 'webhook',
    description: 'Stream LUMA trading briefs, TradingView webhook alerts, and Guardian risk warnings to Discord channels.',
    permissions_summary: 'Webhook / Bot channel posting only',
    scopes: ['messages:send'],
    default_tools: [
      { name: 'discord_send_alert', description: 'Dispatch trading summary embed to Discord channel', permission: 'write', defaultEnabled: true },
    ],
    env_var_name: 'DISCORD_BOT_TOKEN',
    oauth_authorize_url: null,
    docs_note: 'Supports Discord Channel Webhook URL or Bot Token.',
    is_popular: 1,
  },
  {
    id: 'slack',
    name: 'Slack',
    short_code: 'SL',
    category: 'Messaging',
    auth_type: 'oauth2',
    description: 'Desk collaboration channel for morning briefs, risk limit alerts, and trade approval notifications.',
    permissions_summary: 'chat:write to designated trading desk channel',
    scopes: ['chat:write'],
    default_tools: [
      { name: 'slack_post_message', description: 'Post structured trading desk alert to Slack', permission: 'write', defaultEnabled: true },
    ],
    env_var_name: 'SLACK_BOT_TOKEN',
    oauth_authorize_url: 'https://slack.com/oauth/v2/authorize',
    docs_note: 'Uses Slack OAuth2 or Bot User OAuth Token.',
    is_popular: 0,
  },
  {
    id: 'whatsapp',
    name: 'WhatsApp Business',
    short_code: 'WA',
    category: 'Messaging',
    auth_type: 'api_key',
    description: 'Deliver high-priority risk warnings and trade alerts through the Meta WhatsApp Cloud API.',
    permissions_summary: 'WhatsApp Cloud API message dispatch',
    scopes: ['whatsapp_business_messaging'],
    default_tools: [
      { name: 'whatsapp_send_alert', description: 'Dispatch alert message via WhatsApp Cloud API', permission: 'write', defaultEnabled: true },
    ],
    env_var_name: 'WHATSAPP_ACCESS_TOKEN',
    oauth_authorize_url: null,
    docs_note: 'Requires Meta WhatsApp Business Cloud API access token & Phone Number ID.',
    is_popular: 0,
  },

  // 5. Portfolio & Analytics
  {
    id: 'portfolio-tracker',
    name: 'LUMA Portfolio Tracker',
    short_code: 'PT',
    category: 'Portfolio & Analytics',
    auth_type: 'bridge',
    description: 'Cross-broker net equity, currency allocation, margin utilization, and exposure aggregation across connected accounts.',
    permissions_summary: 'Read-only aggregation across connected brokers & exchanges',
    scopes: ['portfolio:read'],
    default_tools: [
      { name: 'portfolio_get_consolidated', description: 'Aggregate balance, equity, margin & open exposure across all connected accounts', permission: 'read', defaultEnabled: true },
    ],
    env_var_name: null,
    oauth_authorize_url: null,
    docs_note: 'Reads live metadata from connected brokers and crypto exchanges.',
    is_popular: 1,
  },
  {
    id: 'trade-journal',
    name: 'Quant Trade Journal',
    short_code: 'TJ',
    category: 'Portfolio & Analytics',
    auth_type: 'bridge',
    description: 'Automated execution journal recording entry/exit prices, R:R ratios, approval audit trail, and win-rate analytics.',
    permissions_summary: 'Read/append trade journal entries from approved executions',
    scopes: ['journal:read', 'journal:write'],
    default_tools: [
      { name: 'journal_get_performance', description: 'Compute win rate, profit factor, and recent realized P&L', permission: 'read', defaultEnabled: true },
    ],
    env_var_name: null,
    oauth_authorize_url: null,
    docs_note: 'Backed directly by LUMA SQLite trade_approvals & audit_logs.',
    is_popular: 0,
  },
  {
    id: 'risk-analytics',
    name: 'Guardian Risk Engine',
    short_code: 'GR',
    category: 'Portfolio & Analytics',
    auth_type: 'bridge',
    description: 'Real-time pre-trade risk scoring, drawdown monitoring, exposure caps, and position sizing calculator.',
    permissions_summary: 'Read/validate backend quantitative risk rules',
    scopes: ['risk:read', 'risk:validate'],
    default_tools: [
      { name: 'risk_evaluate_trade', description: 'Validate a proposed trade against backend risk_configs limits', permission: 'read', defaultEnabled: true },
    ],
    env_var_name: null,
    oauth_authorize_url: null,
    docs_note: 'Always enforced server-side before any order execution.',
    is_popular: 1,
  },

  // 6. Automation
  {
    id: 'mcp-universal',
    name: 'Universal MCP Client',
    short_code: 'MC',
    category: 'Automation',
    auth_type: 'mcp',
    description: 'Connect any remote Model Context Protocol (MCP) server over Streamable HTTP or SSE with automatic tool discovery.',
    permissions_summary: 'SSRF-guarded remote JSON-RPC 2.0 · Per-tool enable/disable permissions',
    scopes: ['mcp:discover', 'mcp:invoke'],
    default_tools: [
      { name: 'mcp_list_connected_tools', description: 'List all tools discovered from active MCP servers', permission: 'read', defaultEnabled: true },
    ],
    env_var_name: null,
    oauth_authorize_url: null,
    docs_note: 'Manage servers on the MCP Store or directly via Connect.',
    is_popular: 1,
  },
  {
    id: 'webhooks-engine',
    name: 'Inbound & Outbound Webhooks',
    short_code: 'WH',
    category: 'Automation',
    auth_type: 'webhook',
    description: 'HMAC-signed webhook ingestion and outbound event notifications for n8n, Zapier, Make, or custom trading scripts.',
    permissions_summary: 'HMAC SHA-256 verified payloads + SSRF-safe outbound dispatch',
    scopes: ['webhooks:receive', 'webhooks:dispatch'],
    default_tools: [
      { name: 'webhook_list_events', description: 'List recent verified inbound webhook events', permission: 'read', defaultEnabled: true },
    ],
    env_var_name: 'LUMA_WEBHOOK_SECRET',
    oauth_authorize_url: null,
    docs_note: 'Supports X-Luma-Signature HMAC SHA-256 validation.',
    is_popular: 0,
  },
  {
    id: 'gmail',
    name: 'Gmail Workspace',
    short_code: 'GM',
    category: 'Automation',
    auth_type: 'oauth2',
    description: 'Official Google Sign-In integration for macro email digests and operator-confirmed trade reports.',
    permissions_summary: 'Google OAuth2 client-side session',
    scopes: ['https://www.googleapis.com/auth/gmail.readonly'],
    default_tools: [
      { name: 'gmail_digest_status', description: 'Check Gmail OAuth digest connection status', permission: 'read', defaultEnabled: true },
    ],
    env_var_name: null,
    oauth_authorize_url: 'https://accounts.google.com/o/oauth2/v2/auth',
    docs_note: 'Uses Google Workspace client-side OAuth.',
    is_popular: 0,
  },
];

export function runMigrations(db: DatabaseSync): void {
  db.exec(`
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL
    );
  `);

  const applied = new Set<number>(
    (db.prepare('SELECT version FROM schema_migrations').all() as Array<{ version: number }>).map(
      (r) => r.version
    )
  );

  if (!applied.has(1)) {
    db.exec(`
      CREATE TABLE IF NOT EXISTS app_catalog (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        short_code TEXT NOT NULL,
        category TEXT NOT NULL,
        auth_type TEXT NOT NULL,
        description TEXT NOT NULL,
        permissions_summary TEXT NOT NULL,
        scopes_json TEXT NOT NULL,
        default_tools_json TEXT NOT NULL,
        env_var_name TEXT,
        oauth_authorize_url TEXT,
        docs_note TEXT NOT NULL,
        is_popular INTEGER NOT NULL DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS user_connections (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        app_id TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'connected',
        auth_method TEXT NOT NULL,
        account_label TEXT NOT NULL,
        permissions_json TEXT NOT NULL,
        config_json TEXT NOT NULL DEFAULT '{}',
        last_connected_at TEXT NOT NULL,
        last_synced_at TEXT,
        last_executed_at TEXT,
        expires_at TEXT,
        UNIQUE(user_id, app_id)
      );

      CREATE TABLE IF NOT EXISTS broker_accounts (
        id TEXT PRIMARY KEY,
        connection_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        broker_id TEXT NOT NULL,
        account_mode TEXT NOT NULL DEFAULT 'demo',
        account_number TEXT NOT NULL,
        server_name TEXT NOT NULL,
        currency TEXT NOT NULL DEFAULT 'USD',
        leverage TEXT NOT NULL DEFAULT '1:100',
        balance REAL NOT NULL DEFAULT 0,
        equity REAL NOT NULL DEFAULT 0,
        used_margin REAL NOT NULL DEFAULT 0,
        free_margin REAL NOT NULL DEFAULT 0,
        margin_level_pct REAL NOT NULL DEFAULT 0,
        unrealized_pnl REAL NOT NULL DEFAULT 0,
        bridge_health TEXT NOT NULL DEFAULT 'healthy',
        bridge_mode TEXT NOT NULL DEFAULT 'sandbox_bridge',
        positions_json TEXT NOT NULL DEFAULT '[]',
        orders_json TEXT NOT NULL DEFAULT '[]',
        history_json TEXT NOT NULL DEFAULT '[]',
        metadata_json TEXT NOT NULL DEFAULT '{}',
        last_sync_at TEXT NOT NULL,
        UNIQUE(user_id, broker_id)
      );

      CREATE TABLE IF NOT EXISTS exchange_accounts (
        id TEXT PRIMARY KEY,
        connection_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        exchange_id TEXT NOT NULL,
        account_mode TEXT NOT NULL DEFAULT 'demo',
        read_only INTEGER NOT NULL DEFAULT 1,
        execution_enabled INTEGER NOT NULL DEFAULT 0,
        no_withdrawal_verified INTEGER NOT NULL DEFAULT 1,
        currency TEXT NOT NULL DEFAULT 'USDT',
        balance REAL NOT NULL DEFAULT 0,
        equity REAL NOT NULL DEFAULT 0,
        holdings_json TEXT NOT NULL DEFAULT '[]',
        positions_json TEXT NOT NULL DEFAULT '[]',
        orders_json TEXT NOT NULL DEFAULT '[]',
        history_json TEXT NOT NULL DEFAULT '[]',
        last_sync_at TEXT NOT NULL,
        UNIQUE(user_id, exchange_id)
      );

      CREATE TABLE IF NOT EXISTS oauth_sessions (
        state TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        app_id TEXT NOT NULL,
        code_verifier TEXT NOT NULL,
        redirect_uri TEXT NOT NULL,
        scopes_json TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending',
        created_at TEXT NOT NULL,
        expires_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS encrypted_credentials (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        connection_id TEXT NOT NULL,
        credential_key TEXT NOT NULL,
        ciphertext TEXT NOT NULL,
        iv TEXT NOT NULL,
        auth_tag TEXT NOT NULL,
        key_version INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE(user_id, connection_id, credential_key)
      );

      CREATE TABLE IF NOT EXISTS mcp_servers (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        name TEXT NOT NULL,
        server_url TEXT NOT NULL,
        transport TEXT NOT NULL DEFAULT 'streamable-http',
        auth_type TEXT NOT NULL DEFAULT 'none',
        status TEXT NOT NULL DEFAULT 'disconnected',
        health_status TEXT NOT NULL DEFAULT 'unknown',
        last_health_check_at TEXT,
        protocol_version TEXT,
        server_info_json TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS mcp_discovered_tools (
        id TEXT PRIMARY KEY,
        server_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        tool_name TEXT NOT NULL,
        description TEXT NOT NULL,
        input_schema_json TEXT NOT NULL DEFAULT '{}',
        permission TEXT NOT NULL DEFAULT 'read',
        enabled INTEGER NOT NULL DEFAULT 1,
        discovered_at TEXT NOT NULL,
        UNIQUE(server_id, tool_name)
      );

      CREATE TABLE IF NOT EXISTS tool_permissions (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        connection_id TEXT NOT NULL,
        app_id TEXT NOT NULL,
        tool_name TEXT NOT NULL,
        permission TEXT NOT NULL DEFAULT 'read',
        enabled INTEGER NOT NULL DEFAULT 1,
        description TEXT NOT NULL DEFAULT '',
        schema_json TEXT NOT NULL DEFAULT '{}',
        UNIQUE(user_id, app_id, tool_name)
      );

      CREATE TABLE IF NOT EXISTS trading_account_metadata (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        connection_id TEXT NOT NULL,
        symbol TEXT NOT NULL,
        contract_size REAL NOT NULL DEFAULT 100000,
        min_lot REAL NOT NULL DEFAULT 0.01,
        lot_step REAL NOT NULL DEFAULT 0.01,
        digits INTEGER NOT NULL DEFAULT 5,
        spread REAL NOT NULL DEFAULT 0.8,
        updated_at TEXT NOT NULL,
        UNIQUE(connection_id, symbol)
      );

      CREATE TABLE IF NOT EXISTS telegram_config (
        user_id TEXT PRIMARY KEY,
        bot_username TEXT NOT NULL DEFAULT '',
        chat_id TEXT NOT NULL DEFAULT '',
        allowed_user_ids_json TEXT NOT NULL DEFAULT '[]',
        notifications_json TEXT NOT NULL DEFAULT '{}',
        interactive_approvals INTEGER NOT NULL DEFAULT 1,
        status TEXT NOT NULL DEFAULT 'disconnected',
        last_tested_at TEXT,
        webhook_secret TEXT NOT NULL DEFAULT ''
      );

      CREATE TABLE IF NOT EXISTS telegram_delivery_logs (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        event_type TEXT NOT NULL,
        chat_id TEXT NOT NULL,
        message_preview TEXT NOT NULL,
        status TEXT NOT NULL,
        telegram_message_id TEXT,
        error_message TEXT,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS tradingview_subscriptions (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        name TEXT NOT NULL,
        symbol_filter TEXT NOT NULL DEFAULT '*',
        timeframe_filter TEXT NOT NULL DEFAULT '*',
        auto_analyze INTEGER NOT NULL DEFAULT 1,
        forward_telegram INTEGER NOT NULL DEFAULT 1,
        stage_approval INTEGER NOT NULL DEFAULT 1,
        active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS webhook_events (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        source TEXT NOT NULL,
        verified INTEGER NOT NULL DEFAULT 0,
        symbol TEXT NOT NULL,
        timeframe TEXT NOT NULL,
        signal_type TEXT NOT NULL,
        indicator TEXT NOT NULL,
        price REAL,
        payload_json TEXT NOT NULL,
        ai_summary TEXT,
        approval_id TEXT,
        status TEXT NOT NULL,
        received_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS tool_execution_logs (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        app_id TEXT NOT NULL,
        connection_id TEXT NOT NULL,
        tool_name TEXT NOT NULL,
        args_redacted_json TEXT NOT NULL,
        status TEXT NOT NULL,
        duration_ms INTEGER NOT NULL DEFAULT 0,
        result_summary TEXT NOT NULL,
        error_message TEXT,
        executed_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS trade_approvals (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        connection_id TEXT NOT NULL,
        app_id TEXT NOT NULL,
        symbol TEXT NOT NULL,
        direction TEXT NOT NULL,
        order_type TEXT NOT NULL DEFAULT 'MARKET',
        quantity REAL NOT NULL,
        entry_price REAL NOT NULL,
        stop_loss REAL NOT NULL,
        take_profit REAL NOT NULL,
        risk_pct REAL NOT NULL,
        risk_reward TEXT NOT NULL,
        mode TEXT NOT NULL DEFAULT 'paper',
        rationale TEXT NOT NULL,
        idempotency_key TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending',
        risk_check_json TEXT NOT NULL DEFAULT '{}',
        approved_by TEXT,
        execution_result_json TEXT,
        created_at TEXT NOT NULL,
        resolved_at TEXT,
        UNIQUE(user_id, idempotency_key)
      );

      CREATE TABLE IF NOT EXISTS audit_logs (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        actor TEXT NOT NULL,
        category TEXT NOT NULL,
        severity TEXT NOT NULL,
        action TEXT NOT NULL,
        details TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS risk_configs (
        user_id TEXT PRIMARY KEY,
        paper_mode_only INTEGER NOT NULL DEFAULT 1,
        live_execution_authorized INTEGER NOT NULL DEFAULT 0,
        manual_approval_required INTEGER NOT NULL DEFAULT 1,
        read_only_default INTEGER NOT NULL DEFAULT 1,
        no_withdrawal_enforced INTEGER NOT NULL DEFAULT 1,
        kill_switch_active INTEGER NOT NULL DEFAULT 0,
        max_risk_per_trade_pct REAL NOT NULL DEFAULT 1.0,
        max_daily_loss_pct REAL NOT NULL DEFAULT 3.0,
        max_drawdown_pct REAL NOT NULL DEFAULT 8.0,
        max_open_positions INTEGER NOT NULL DEFAULT 6,
        max_position_size_usd REAL NOT NULL DEFAULT 25000,
        max_leverage REAL NOT NULL DEFAULT 10,
        min_risk_reward REAL NOT NULL DEFAULT 1.2,
        mandatory_stop_loss INTEGER NOT NULL DEFAULT 1,
        trading_hours_window TEXT NOT NULL DEFAULT '00:00 - 23:59 UTC',
        daily_realized_loss_usd REAL NOT NULL DEFAULT 0,
        account_drawdown_pct REAL NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL
      );
    `);

    db.prepare(
      'INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)'
    ).run(1, '001_luma_connect_initial', new Date().toISOString());
  }

  const m2 = db
    .prepare('SELECT 1 FROM schema_migrations WHERE version = ?')
    .get(2) as { 1: number } | undefined;

  if (!m2) {
    db.exec(`
      CREATE TABLE IF NOT EXISTS ai_providers (
        id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        name TEXT NOT NULL,
        short_code TEXT NOT NULL,
        base_url TEXT NOT NULL,
        auth_mode TEXT NOT NULL DEFAULT 'bearer',
        env_var_name TEXT NOT NULL,
        default_model TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'not_configured',
        supports_dynamic_discovery INTEGER NOT NULL DEFAULT 1,
        discovered_models_json TEXT NOT NULL DEFAULT '[]',
        last_error TEXT,
        last_checked_at TEXT,
        is_custom INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL,
        PRIMARY KEY (user_id, id)
      );

      CREATE TABLE IF NOT EXISTS agents (
        id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        name TEXT NOT NULL,
        role TEXT NOT NULL,
        description TEXT NOT NULL,
        color TEXT NOT NULL DEFAULT '#FF5A1F',
        accent_color TEXT NOT NULL DEFAULT '#FF8A5B',
        chassis_style TEXT NOT NULL DEFAULT 'orchestrator',
        status TEXT NOT NULL DEFAULT 'online',
        expression TEXT NOT NULL DEFAULT 'normal',
        provider_id TEXT NOT NULL DEFAULT 'google',
        model_id TEXT NOT NULL DEFAULT '',
        system_instructions TEXT NOT NULL DEFAULT '',
        allowed_tools_json TEXT NOT NULL DEFAULT '["*"]',
        permissions_json TEXT NOT NULL DEFAULT '{"read":true,"write":false,"execute":false}',
        execution_permitted INTEGER NOT NULL DEFAULT 0,
        is_paused INTEGER NOT NULL DEFAULT 0,
        responsibilities_json TEXT NOT NULL DEFAULT '[]',
        tasks_completed INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL,
        PRIMARY KEY (user_id, id)
      );

      CREATE TABLE IF NOT EXISTS conversations (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        title TEXT NOT NULL,
        channel_id TEXT NOT NULL,
        agent_id TEXT NOT NULL DEFAULT 'luma',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS conversation_messages (
        id TEXT PRIMARY KEY,
        conversation_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        sender_id TEXT NOT NULL,
        sender_name TEXT NOT NULL,
        sender_role TEXT NOT NULL,
        sender_color TEXT NOT NULL,
        content TEXT NOT NULL,
        provider_id TEXT,
        model_id TEXT,
        token_usage_json TEXT,
        tool_traces_json TEXT,
        workflow_steps_json TEXT,
        recommendation_json TEXT,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS agent_memory (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        agent_id TEXT NOT NULL DEFAULT 'all',
        category TEXT NOT NULL DEFAULT 'Preference',
        title TEXT NOT NULL,
        content TEXT NOT NULL,
        confidence INTEGER NOT NULL DEFAULT 95,
        status TEXT NOT NULL DEFAULT 'active',
        source TEXT NOT NULL DEFAULT 'User',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS agent_tasks (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        conversation_id TEXT,
        agent_id TEXT NOT NULL DEFAULT 'luma',
        title TEXT NOT NULL,
        prompt TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'queued',
        plan_json TEXT NOT NULL DEFAULT '[]',
        current_step INTEGER NOT NULL DEFAULT 0,
        result_summary TEXT,
        error_message TEXT,
        retry_count INTEGER NOT NULL DEFAULT 0,
        max_retries INTEGER NOT NULL DEFAULT 2,
        requires_approval INTEGER NOT NULL DEFAULT 0,
        approval_id TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        completed_at TEXT
      );

      CREATE TABLE IF NOT EXISTS trading_bots (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        name TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        avatar_color TEXT NOT NULL DEFAULT '#FF5A1F',
        chassis_style TEXT NOT NULL DEFAULT 'orchestrator',
        status TEXT NOT NULL DEFAULT 'paused',
        market_category TEXT NOT NULL DEFAULT 'Forex',
        instruments_json TEXT NOT NULL DEFAULT '["EUR/USD"]',
        strategy_id TEXT NOT NULL DEFAULT 'custom',
        strategy_name TEXT NOT NULL DEFAULT 'Trend Following',
        timeframe TEXT NOT NULL DEFAULT '15m',
        indicators_json TEXT NOT NULL DEFAULT '["EMA 20/50","RSI 14"]',
        provider_id TEXT NOT NULL DEFAULT 'google',
        model_id TEXT NOT NULL DEFAULT '',
        assigned_agent_ids_json TEXT NOT NULL DEFAULT '["luma","scout","forge","guardian"]',
        broker_id TEXT NOT NULL DEFAULT 'paper',
        trading_mode TEXT NOT NULL DEFAULT 'paper',
        risk_per_trade_pct REAL NOT NULL DEFAULT 0.5,
        max_daily_loss_pct REAL NOT NULL DEFAULT 2.0,
        stop_loss_required INTEGER NOT NULL DEFAULT 1,
        notifications_enabled INTEGER NOT NULL DEFAULT 1,
        schedule TEXT NOT NULL DEFAULT '24/7',
        demo_pnl REAL NOT NULL DEFAULT 0,
        win_rate REAL NOT NULL DEFAULT 0,
        total_trades INTEGER NOT NULL DEFAULT 0,
        last_signal_at TEXT,
        last_run_at TEXT,
        last_error TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS paper_accounts (
        user_id TEXT PRIMARY KEY,
        balance REAL NOT NULL DEFAULT 50000,
        initial_balance REAL NOT NULL DEFAULT 50000,
        realized_pnl REAL NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS paper_positions (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        symbol TEXT NOT NULL,
        side TEXT NOT NULL,
        size REAL NOT NULL,
        entry_price REAL NOT NULL,
        current_price REAL NOT NULL,
        stop_loss REAL NOT NULL DEFAULT 0,
        take_profit REAL NOT NULL DEFAULT 0,
        margin_used REAL NOT NULL DEFAULT 0,
        unrealized_pnl REAL NOT NULL DEFAULT 0,
        opened_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS paper_orders (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        symbol TEXT NOT NULL,
        side TEXT NOT NULL,
        order_type TEXT NOT NULL,
        quantity REAL NOT NULL,
        price REAL NOT NULL,
        stop_loss REAL NOT NULL DEFAULT 0,
        take_profit REAL NOT NULL DEFAULT 0,
        status TEXT NOT NULL,
        mode TEXT NOT NULL DEFAULT 'paper',
        pnl REAL,
        created_at TEXT NOT NULL,
        filled_at TEXT
      );

      CREATE TABLE IF NOT EXISTS notification_channels (
        id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        channel_type TEXT NOT NULL,
        enabled INTEGER NOT NULL DEFAULT 0,
        config_json TEXT NOT NULL DEFAULT '{}',
        status TEXT NOT NULL DEFAULT 'disconnected',
        last_tested_at TEXT,
        last_error TEXT,
        updated_at TEXT NOT NULL,
        PRIMARY KEY (user_id, id)
      );
    `);

    // Add stdio columns to mcp_servers if not present
    const mcpCols = db.prepare('PRAGMA table_info(mcp_servers)').all() as Array<{ name: string }>;
    const colNames = new Set(mcpCols.map((c) => c.name));
    if (!colNames.has('command')) {
      db.exec('ALTER TABLE mcp_servers ADD COLUMN command TEXT');
    }
    if (!colNames.has('args_json')) {
      db.exec("ALTER TABLE mcp_servers ADD COLUMN args_json TEXT NOT NULL DEFAULT '[]'");
    }
    if (!colNames.has('cwd')) {
      db.exec('ALTER TABLE mcp_servers ADD COLUMN cwd TEXT');
    }

    db.prepare(
      'INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)'
    ).run(2, '002_luma_autonomous_platform', new Date().toISOString());
  }

  // Upsert catalog seeds so any new apps appear on upgrades
  const upsertCatalog = db.prepare(`
    INSERT INTO app_catalog (
      id, name, short_code, category, auth_type, description, permissions_summary,
      scopes_json, default_tools_json, env_var_name, oauth_authorize_url, docs_note, is_popular
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      name = excluded.name,
      short_code = excluded.short_code,
      category = excluded.category,
      auth_type = excluded.auth_type,
      description = excluded.description,
      permissions_summary = excluded.permissions_summary,
      scopes_json = excluded.scopes_json,
      default_tools_json = excluded.default_tools_json,
      env_var_name = excluded.env_var_name,
      oauth_authorize_url = excluded.oauth_authorize_url,
      docs_note = excluded.docs_note,
      is_popular = excluded.is_popular
  `);

  for (const seed of APP_CATALOG_SEEDS) {
    upsertCatalog.run(
      seed.id,
      seed.name,
      seed.short_code,
      seed.category,
      seed.auth_type,
      seed.description,
      seed.permissions_summary,
      JSON.stringify(seed.scopes),
      JSON.stringify(seed.default_tools),
      seed.env_var_name,
      seed.oauth_authorize_url,
      seed.docs_note,
      seed.is_popular
    );
  }
}

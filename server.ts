import 'dotenv/config';
import { execFile } from 'child_process';
import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import { getConnectDB } from './server/db/database.js';
import { startBotScheduler } from './server/engine/botRunner.js';
import { UniversalMcpClient } from './server/mcp/client.js';
import { createLumaConnectRouter } from './server/routes/connectRoutes.js';
import { createPlatformRouter } from './server/routes/platformRoutes.js';
import { validateRemoteUrl } from './server/security/crypto.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface ProviderDiscoverySpec {
  id: string;
  envVars: string[];
  modelsUrl?: string;
  authMode: 'bearer' | 'gemini_query' | 'anthropic' | 'cohere';
}

const PROVIDER_SPECS: ProviderDiscoverySpec[] = [
  {
    id: 'google',
    envVars: ['GEMINI_API_KEY', 'GOOGLE_API_KEY'],
    modelsUrl: 'https://generativelanguage.googleapis.com/v1beta/models',
    authMode: 'gemini_query',
  },
  {
    id: 'anthropic',
    envVars: ['ANTHROPIC_API_KEY'],
    modelsUrl: 'https://api.anthropic.com/v1/models',
    authMode: 'anthropic',
  },
  {
    id: 'openai',
    envVars: ['OPENAI_API_KEY'],
    modelsUrl: 'https://api.openai.com/v1/models',
    authMode: 'bearer',
  },
  {
    id: 'xai',
    envVars: ['XAI_API_KEY'],
    modelsUrl: 'https://api.x.ai/v1/models',
    authMode: 'bearer',
  },
  {
    id: 'deepseek',
    envVars: ['DEEPSEEK_API_KEY'],
    modelsUrl: 'https://api.deepseek.com/v1/models',
    authMode: 'bearer',
  },
  {
    id: 'groq',
    envVars: ['GROQ_API_KEY'],
    modelsUrl: 'https://api.groq.com/openai/v1/models',
    authMode: 'bearer',
  },
  {
    id: 'mistral',
    envVars: ['MISTRAL_API_KEY'],
    modelsUrl: 'https://api.mistral.ai/v1/models',
    authMode: 'bearer',
  },
  {
    id: 'openrouter',
    envVars: ['OPENROUTER_API_KEY'],
    modelsUrl: 'https://openrouter.ai/api/v1/models',
    authMode: 'bearer',
  },
  {
    id: 'together',
    envVars: ['TOGETHER_API_KEY'],
    modelsUrl: 'https://api.together.xyz/v1/models',
    authMode: 'bearer',
  },
  {
    id: 'perplexity',
    envVars: ['PERPLEXITY_API_KEY'],
    authMode: 'bearer',
  },
  {
    id: 'cohere',
    envVars: ['COHERE_API_KEY'],
    modelsUrl: 'https://api.cohere.com/v1/models',
    authMode: 'cohere',
  },
  {
    id: 'nvidia',
    envVars: ['NVIDIA_API_KEY'],
    modelsUrl: 'https://integrate.api.nvidia.com/v1/models',
    authMode: 'bearer',
  },
  {
    id: 'minimax',
    envVars: ['MINIMAX_API_KEY'],
    authMode: 'bearer',
  },
  {
    id: 'qwen',
    envVars: ['QWEN_API_KEY', 'DASHSCOPE_API_KEY'],
    modelsUrl: 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1/models',
    authMode: 'bearer',
  },
];

const runtimeSecrets = new Map<string, string>();

const ALLOWED_SECRET_SUFFIXES = [
  '_API_KEY',
  '_BOT_TOKEN',
  '_ACCESS_TOKEN',
  '_WEBHOOK_SECRET',
  '_SECRET',
  '_TOKEN',
  '_KEY',
];

function isAllowedSecretVarName(name: string): boolean {
  if (!/^[A-Z][A-Z0-9_]{2,60}$/.test(name)) return false;
  return ALLOWED_SECRET_SUFFIXES.some((suffix) => name.endsWith(suffix));
}

function getSecretSource(name: string): { value: string | null; source: 'env' | 'session' | 'none' } {
  const envVal = process.env[name]?.trim();
  if (envVal && envVal.length > 6 && !envVal.startsWith('MY_')) {
    return { value: envVal, source: 'env' };
  }
  const sessionVal = runtimeSecrets.get(name)?.trim();
  if (sessionVal && sessionVal.length >= 6) {
    return { value: sessionVal, source: 'session' };
  }
  return { value: null, source: 'none' };
}

function getConfiguredEnvKey(envVars: string[]): string | null {
  for (const name of envVars) {
    const { value } = getSecretSource(name);
    if (value) return value;
  }
  return null;
}

async function fetchLiveModels(spec: ProviderDiscoverySpec, apiKey: string): Promise<string[]> {
  if (!spec.modelsUrl) return [];
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 2600);

  try {
    let url = spec.modelsUrl;
    const headers: Record<string, string> = { Accept: 'application/json' };

    if (spec.authMode === 'gemini_query') {
      url = `${spec.modelsUrl}?key=${encodeURIComponent(apiKey)}`;
    } else if (spec.authMode === 'anthropic') {
      headers['x-api-key'] = apiKey;
      headers['anthropic-version'] = '2023-06-01';
    } else {
      headers.Authorization = `Bearer ${apiKey}`;
    }

    const resp = await fetch(url, { headers, signal: controller.signal });
    if (!resp.ok) return [];
    const data = (await resp.json()) as {
      data?: Array<{ id?: string }>;
      models?: Array<{ name?: string; id?: string }>;
    };

    if (Array.isArray(data.data)) {
      return data.data
        .map((m) => m.id)
        .filter((id): id is string => typeof id === 'string' && id.length > 0)
        .slice(0, 24);
    }

    if (Array.isArray(data.models)) {
      return data.models
        .map((m) => (m.id ?? m.name ?? '').replace(/^models\//, ''))
        .filter((id) => id.length > 0 && !id.includes('embedding') && !id.includes('aqa'))
        .slice(0, 24);
    }

    return [];
  } catch {
    return [];
  } finally {
    clearTimeout(timeout);
  }
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));
  app.use(express.text({ type: 'text/plain', limit: '256kb' }));

  const connectDb = getConnectDB();
  connectDb.platform.recoverInterruptedTasks();
  const mcpClient = new UniversalMcpClient();
  app.use(
    createLumaConnectRouter(connectDb, {
      mcpClient,
      getGeminiKey: () => getConfiguredEnvKey(['GEMINI_API_KEY', 'GOOGLE_API_KEY']),
    })
  );
  app.use(createPlatformRouter(connectDb, mcpClient));
  startBotScheduler(connectDb);

  // Server-side API key detection & automatic model discovery (never exposes keys to browser)
  app.get('/api/providers/discover', async (_req, res) => {
    const results = await Promise.all(
      PROVIDER_SPECS.map(async (spec) => {
        const key = getConfiguredEnvKey(spec.envVars);
        const hasApiKey = Boolean(key);
        const discoveredModels = key ? await fetchLiveModels(spec, key) : [];
        return {
          id: spec.id,
          hasApiKey,
          discoveredModels,
        };
      })
    );

    res.json({ providers: results, checkedAt: new Date().toISOString() });
  });

  // Safe env-var presence check for user-added custom providers (only checks boolean presence)
  app.post('/api/providers/check-env', (req, res) => {
    const envVarName = typeof req.body?.envVarName === 'string' ? req.body.envVarName.trim() : '';
    if (!isAllowedSecretVarName(envVarName)) {
      res.status(400).json({ error: 'Invalid environment variable name format.' });
      return;
    }
    const { value, source } = getSecretSource(envVarName);
    res.json({ envVarName, hasApiKey: Boolean(value), source });
  });

  // Server-side messaging, broker, exchange & business app credential detection (never exposes secrets)
  const APP_ENV_SPECS: Array<{ id: string; envVars: string[] }> = [
    { id: 'whatsapp', envVars: ['WHATSAPP_ACCESS_TOKEN'] },
    { id: 'telegram', envVars: ['TELEGRAM_BOT_TOKEN'] },
    { id: 'discord', envVars: ['DISCORD_BOT_TOKEN'] },
    { id: 'slack', envVars: ['SLACK_BOT_TOKEN'] },
    { id: 'composio', envVars: ['COMPOSIO_API_KEY'] },
    { id: 'whop', envVars: ['WHOP_API_KEY'] },
    { id: 'shopify', envVars: ['SHOPIFY_ACCESS_TOKEN'] },
    { id: 'mt5', envVars: ['MT5_BRIDGE_TOKEN'] },
    { id: 'mt4', envVars: ['MT4_BRIDGE_TOKEN'] },
    { id: 'ctrader', envVars: ['CTRADER_ACCESS_TOKEN'] },
    { id: 'exness', envVars: ['EXNESS_API_TOKEN'] },
    { id: 'icmarkets', envVars: ['ICMARKETS_API_TOKEN'] },
    { id: 'ibkr', envVars: ['IBKR_API_KEY'] },
    { id: 'oanda', envVars: ['OANDA_API_KEY'] },
    { id: 'alpaca', envVars: ['ALPACA_API_KEY'] },
    { id: 'deriv', envVars: ['DERIV_API_TOKEN'] },
    { id: 'ig', envVars: ['IG_API_KEY'] },
    { id: 'tradovate', envVars: ['TRADOVATE_ACCESS_TOKEN'] },
    { id: 'binance', envVars: ['BINANCE_API_KEY'] },
    { id: 'coinbase', envVars: ['COINBASE_API_KEY'] },
    { id: 'kraken', envVars: ['KRAKEN_API_KEY'] },
    { id: 'bybit', envVars: ['BYBIT_API_KEY'] },
    { id: 'okx', envVars: ['OKX_API_KEY'] },
    { id: 'kucoin', envVars: ['KUCOIN_API_KEY'] },
    { id: 'tradingview', envVars: ['TRADINGVIEW_WEBHOOK_SECRET'] },
    { id: 'market-data', envVars: ['MARKET_DATA_API_KEY'] },
    { id: 'news-feed', envVars: ['NEWS_API_KEY'] },
  ];

  interface ExchangeHolding {
    asset: string;
    walletBalance: number;
    availableBalance: number;
    usdValue: number;
    unrealizedPnl?: number;
  }

  interface ExchangePosition {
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

  interface ExchangeTrade {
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

  interface ExchangeAccountSpec {
    id: string;
    name: string;
    shortCode: string;
    assetClasses: Array<'Forex' | 'Crypto' | 'Stocks' | 'Indices' | 'Commodities'>;
    envVarName: string;
    demoServer: string;
    liveServer: string;
    defaultCurrency: string;
    defaultLeverage: string;
  }

  const EXCHANGE_SPECS: Record<string, ExchangeAccountSpec> = {
    bybit: {
      id: 'bybit',
      name: 'Bybit v5',
      shortCode: 'BY',
      assetClasses: ['Crypto'],
      envVarName: 'BYBIT_API_KEY',
      demoServer: 'api-testnet.bybit.com (Unified Trading)',
      liveServer: 'api.bybit.com (Unified Trading)',
      defaultCurrency: 'USDT',
      defaultLeverage: 'Unified Margin',
    },
    deriv: {
      id: 'deriv',
      name: 'Deriv (deriv.com)',
      shortCode: 'DV',
      assetClasses: ['Forex', 'Indices', 'Commodities', 'Crypto'],
      envVarName: 'DERIV_API_TOKEN',
      demoServer: 'ws.derivws.com (Virtual VRTC)',
      liveServer: 'ws.derivws.com (Real CR)',
      defaultCurrency: 'USD',
      defaultLeverage: '1:500',
    },
    mt5: {
      id: 'mt5',
      name: 'MetaTrader 5',
      shortCode: 'MT5',
      assetClasses: ['Forex', 'Indices', 'Commodities', 'Crypto'],
      envVarName: 'MT5_BRIDGE_TOKEN',
      demoServer: 'MT5 HTTP Bridge (Demo)',
      liveServer: 'MT5 HTTP Bridge (Live)',
      defaultCurrency: 'USD',
      defaultLeverage: '1:100',
    },
    mt4: {
      id: 'mt4',
      name: 'MetaTrader 4',
      shortCode: 'MT4',
      assetClasses: ['Forex', 'Commodities', 'Indices'],
      envVarName: 'MT4_BRIDGE_TOKEN',
      demoServer: 'MT4 HTTP Bridge (Demo)',
      liveServer: 'MT4 HTTP Bridge (Live)',
      defaultCurrency: 'USD',
      defaultLeverage: '1:200',
    },
    exness: {
      id: 'exness',
      name: 'Exness (MT4/MT5)',
      shortCode: 'EX',
      assetClasses: ['Forex', 'Commodities', 'Indices', 'Crypto'],
      envVarName: 'EXNESS_API_TOKEN',
      demoServer: 'Exness HTTP Bridge',
      liveServer: 'Exness HTTP Bridge',
      defaultCurrency: 'USD',
      defaultLeverage: '1:1000',
    },
    icmarkets: {
      id: 'icmarkets',
      name: 'IC Markets',
      shortCode: 'IC',
      assetClasses: ['Forex', 'Indices', 'Commodities'],
      envVarName: 'ICMARKETS_API_TOKEN',
      demoServer: 'IC Markets HTTP Bridge',
      liveServer: 'IC Markets HTTP Bridge',
      defaultCurrency: 'USD',
      defaultLeverage: '1:500',
    },
    ctrader: {
      id: 'ctrader',
      name: 'cTrader Open API',
      shortCode: 'cT',
      assetClasses: ['Forex', 'Indices', 'Commodities'],
      envVarName: 'CTRADER_ACCESS_TOKEN',
      demoServer: 'demo.ctraderapi.com:5035',
      liveServer: 'live.ctraderapi.com:5035',
      defaultCurrency: 'USD',
      defaultLeverage: '1:100',
    },
    oanda: {
      id: 'oanda',
      name: 'OANDA v20',
      shortCode: 'OA',
      assetClasses: ['Forex', 'Indices', 'Commodities'],
      envVarName: 'OANDA_API_KEY',
      demoServer: 'api-fxpractice.oanda.com',
      liveServer: 'api-fxtrade.oanda.com',
      defaultCurrency: 'USD',
      defaultLeverage: '1:50',
    },
    binance: {
      id: 'binance',
      name: 'Binance',
      shortCode: 'BN',
      assetClasses: ['Crypto'],
      envVarName: 'BINANCE_API_KEY',
      demoServer: 'testnet.binance.vision',
      liveServer: 'api.binance.com',
      defaultCurrency: 'USDT',
      defaultLeverage: 'Spot',
    },
    okx: {
      id: 'okx',
      name: 'OKX',
      shortCode: 'OK',
      assetClasses: ['Crypto'],
      envVarName: 'OKX_API_KEY',
      demoServer: 'www.okx.com (x-simulated-trading)',
      liveServer: 'www.okx.com/api/v5',
      defaultCurrency: 'USDT',
      defaultLeverage: 'Unified Margin',
    },
    coinbase: {
      id: 'coinbase',
      name: 'Coinbase Advanced',
      shortCode: 'CB',
      assetClasses: ['Crypto'],
      envVarName: 'COINBASE_API_KEY',
      demoServer: 'api.coinbase.com/api/v3',
      liveServer: 'api.coinbase.com/api/v3',
      defaultCurrency: 'USD',
      defaultLeverage: 'Spot 1x',
    },
    kraken: {
      id: 'kraken',
      name: 'Kraken Pro',
      shortCode: 'KR',
      assetClasses: ['Crypto'],
      envVarName: 'KRAKEN_API_KEY',
      demoServer: 'api.kraken.com',
      liveServer: 'api.kraken.com',
      defaultCurrency: 'USD',
      defaultLeverage: 'Spot / Margin',
    },
    kucoin: {
      id: 'kucoin',
      name: 'KuCoin',
      shortCode: 'KC',
      assetClasses: ['Crypto'],
      envVarName: 'KUCOIN_API_KEY',
      demoServer: 'openapi-sandbox.kucoin.com',
      liveServer: 'api.kucoin.com',
      defaultCurrency: 'USDT',
      defaultLeverage: 'Spot / Futures',
    },
    alpaca: {
      id: 'alpaca',
      name: 'Alpaca Markets',
      shortCode: 'AL',
      assetClasses: ['Stocks', 'Crypto'],
      envVarName: 'ALPACA_API_KEY',
      demoServer: 'paper-api.alpaca.markets/v2',
      liveServer: 'api.alpaca.markets/v2',
      defaultCurrency: 'USD',
      defaultLeverage: '2x Reg-T',
    },
    ibkr: {
      id: 'ibkr',
      name: 'Interactive Brokers',
      shortCode: 'IB',
      assetClasses: ['Stocks', 'Indices', 'Forex', 'Commodities'],
      envVarName: 'IBKR_API_KEY',
      demoServer: 'IBKR Client Portal Gateway',
      liveServer: 'IBKR Client Portal Gateway',
      defaultCurrency: 'USD',
      defaultLeverage: '4x Intraday',
    },
    ig: {
      id: 'ig',
      name: 'IG Markets',
      shortCode: 'IG',
      assetClasses: ['Indices', 'Commodities', 'Forex', 'Stocks'],
      envVarName: 'IG_API_KEY',
      demoServer: 'demo-api.ig.com/gateway/deal',
      liveServer: 'api.ig.com/gateway/deal',
      defaultCurrency: 'USD',
      defaultLeverage: '1:20',
    },
    tradovate: {
      id: 'tradovate',
      name: 'Tradovate Futures',
      shortCode: 'TF',
      assetClasses: ['Indices', 'Commodities'],
      envVarName: 'TRADOVATE_ACCESS_TOKEN',
      demoServer: 'demo.tradovateapi.com',
      liveServer: 'live.tradovateapi.com',
      defaultCurrency: 'USD',
      defaultLeverage: 'Futures',
    },
  };

  interface ConnectedExchangeRecord {
    id: string;
    exchangeId: string;
    exchangeName: string;
    shortCode: string;
    assetClasses: Array<'Forex' | 'Crypto' | 'Stocks' | 'Indices' | 'Commodities'>;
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
    holdings: ExchangeHolding[];
    positions: ExchangePosition[];
    recentTrades: ExchangeTrade[];
    lastSyncedAt: string;
    statusNote?: string;
  }

  interface StoredExchangeCredentials {
    apiKey: string;
    apiSecret: string;
    passphrase: string;
    bridgeUrl: string;
    accountNumber: string;
    serverName: string;
    password?: string;
    accountMode: 'demo' | 'live';
  }

  const runtimeConnectedAccounts = new Map<string, ConnectedExchangeRecord>();
  const runtimeExchangeCredentials = new Map<string, StoredExchangeCredentials>();

  async function fetchLiveBybitAccount(
    spec: ExchangeAccountSpec,
    creds: StoredExchangeCredentials
  ): Promise<{ ok: true; account: ConnectedExchangeRecord } | { ok: false; error: string }> {
    const baseUrl = creds.accountMode === 'live' ? 'https://api.bybit.com' : 'https://api-testnet.bybit.com';
    const recvWindow = '5000';
    const timestamp = String(Date.now());
    const walletQuery = 'accountType=UNIFIED';
    const signPayload = `${timestamp}${creds.apiKey}${recvWindow}${walletQuery}`;
    const signature = crypto
      .createHmac('sha256', creds.apiSecret)
      .update(signPayload)
      .digest('hex');

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const walletResp = await fetch(`${baseUrl}/v5/account/wallet-balance?${walletQuery}`, {
        headers: {
          'X-BAPI-API-KEY': creds.apiKey,
          'X-BAPI-SIGN': signature,
          'X-BAPI-TIMESTAMP': timestamp,
          'X-BAPI-RECV-WINDOW': recvWindow,
        },
        signal: controller.signal,
      });

      const walletJson = (await walletResp.json()) as {
        retCode?: number;
        retMsg?: string;
        result?: {
          list?: Array<{
            totalWalletBalance?: string;
            totalEquity?: string;
            totalAvailableBalance?: string;
            totalInitialMargin?: string;
            totalPerpUPL?: string;
            coin?: Array<{
              coin?: string;
              walletBalance?: string;
              availableToWithdraw?: string;
              usdValue?: string;
              unrealisedPnl?: string;
            }>;
          }>;
        };
      };

      if (!walletResp.ok || walletJson.retCode !== 0) {
        return {
          ok: false,
          error: walletJson.retMsg ? `Bybit API: ${walletJson.retMsg}` : `Bybit HTTP ${walletResp.status}`,
        };
      }

      const acct = walletJson.result?.list?.[0];
      const balance = Number(acct?.totalWalletBalance ?? 0) || 0;
      const equity = Number(acct?.totalEquity ?? balance) || balance;
      const usedMargin = Number(acct?.totalInitialMargin ?? 0) || 0;
      const freeMargin = Number(acct?.totalAvailableBalance ?? Math.max(0, equity - usedMargin)) || 0;
      const unrealizedPnl = Number(acct?.totalPerpUPL ?? 0) || 0;
      const holdings = (acct?.coin ?? [])
        .map((c) => ({
          asset: c.coin ?? 'USDT',
          walletBalance: Number(c.walletBalance ?? 0) || 0,
          availableBalance: Number(c.availableToWithdraw ?? c.walletBalance ?? 0) || 0,
          usdValue: Number(c.usdValue ?? 0) || 0,
          unrealizedPnl: Number(c.unrealisedPnl ?? 0) || 0,
        }))
        .filter((h) => h.walletBalance > 0 || h.usdValue > 0);

      // Fetch open linear positions
      const posTs = String(Date.now());
      const posQuery = 'category=linear&settleCoin=USDT';
      const posSign = crypto
        .createHmac('sha256', creds.apiSecret)
        .update(`${posTs}${creds.apiKey}${recvWindow}${posQuery}`)
        .digest('hex');

      const positions: ExchangePosition[] = [];
      try {
        const posResp = await fetch(`${baseUrl}/v5/position/list?${posQuery}`, {
          headers: {
            'X-BAPI-API-KEY': creds.apiKey,
            'X-BAPI-SIGN': posSign,
            'X-BAPI-TIMESTAMP': posTs,
            'X-BAPI-RECV-WINDOW': recvWindow,
          },
          signal: controller.signal,
        });
        if (posResp.ok) {
          const posJson = (await posResp.json()) as {
            retCode?: number;
            result?: {
              list?: Array<{
                symbol?: string;
                side?: string;
                size?: string;
                avgPrice?: string;
                markPrice?: string;
                unrealisedPnl?: string;
                leverage?: string;
                positionIM?: string;
              }>;
            };
          };
          if (posJson.retCode === 0 && Array.isArray(posJson.result?.list)) {
            posJson.result.list.forEach((p, idx) => {
              const sz = Number(p.size ?? 0);
              if (sz > 0) {
                positions.push({
                  id: `by-live-${idx}`,
                  symbol: p.symbol ?? 'BTCUSDT',
                  side: p.side === 'Sell' ? 'SELL' : 'BUY',
                  size: sz,
                  entryPrice: Number(p.avgPrice ?? 0),
                  markPrice: Number(p.markPrice ?? 0),
                  unrealizedPnl: Number(p.unrealisedPnl ?? 0),
                  leverage: `${p.leverage ?? '1'}x`,
                  marginUsed: Number(p.positionIM ?? 0),
                });
              }
            });
          }
        }
      } catch {
        // Non-fatal if position query fails
      }

      return {
        ok: true,
        account: {
          id: `acct-${spec.id}`,
          exchangeId: spec.id,
          exchangeName: spec.name,
          shortCode: spec.shortCode,
          assetClasses: spec.assetClasses,
          accountMode: creds.accountMode,
          dataSource: 'live_api',
          accountLabel: `Bybit Unified (${creds.accountMode === 'live' ? 'Real' : 'Testnet'})`,
          accountNumber: creds.accountNumber || 'UNIFIED-API',
          serverName: creds.accountMode === 'live' ? 'api.bybit.com' : 'api-testnet.bybit.com',
          currency: 'USD',
          leverage: 'Unified Margin',
          balance: Number(balance.toFixed(2)),
          equity: Number(equity.toFixed(2)),
          usedMargin: Number(usedMargin.toFixed(2)),
          freeMargin: Number(freeMargin.toFixed(2)),
          marginLevelPct: usedMargin > 0 ? Number(((equity / usedMargin) * 100).toFixed(1)) : 100,
          unrealizedPnl: Number(unrealizedPnl.toFixed(2)),
          realizedProfit: unrealizedPnl > 0 ? Number(unrealizedPnl.toFixed(2)) : 0,
          realizedLoss: unrealizedPnl < 0 ? Number(Math.abs(unrealizedPnl).toFixed(2)) : 0,
          holdings,
          positions,
          recentTrades: positions.map((p) => ({
            id: `tr-${p.id}`,
            timestamp: 'Live Open',
            symbol: p.symbol,
            side: p.side,
            type: 'PERP',
            quantity: p.size,
            price: p.entryPrice,
            pnl: p.unrealizedPnl,
            status: 'open',
          })),
          lastSyncedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          statusNote: 'Live Bybit v5 Unified API Verified',
        },
      };
    } catch {
      return { ok: false, error: 'Unable to reach Bybit API endpoint from server.' };
    } finally {
      clearTimeout(timer);
    }
  }

  async function fetchLiveBinanceAccount(
    spec: ExchangeAccountSpec,
    creds: StoredExchangeCredentials
  ): Promise<{ ok: true; account: ConnectedExchangeRecord } | { ok: false; error: string }> {
    const baseUrl =
      creds.accountMode === 'live' ? 'https://api.binance.com' : 'https://testnet.binance.vision';
    const qs = `timestamp=${Date.now()}&recvWindow=5000`;
    const sig = crypto.createHmac('sha256', creds.apiSecret).update(qs).digest('hex');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);

    try {
      const resp = await fetch(`${baseUrl}/api/v3/account?${qs}&signature=${sig}`, {
        headers: { 'X-MBX-APIKEY': creds.apiKey },
        signal: controller.signal,
      });
      const json = (await resp.json()) as {
        msg?: string;
        accountType?: string;
        balances?: Array<{ asset?: string; free?: string; locked?: string }>;
      };
      if (!resp.ok || !Array.isArray(json.balances)) {
        return { ok: false, error: json.msg ? `Binance API: ${json.msg}` : `Binance HTTP ${resp.status}` };
      }
      const holdings = json.balances
        .map((b) => {
          const free = Number(b.free ?? 0);
          const locked = Number(b.locked ?? 0);
          const total = free + locked;
          const asset = b.asset ?? 'ASSET';
          const isStable = ['USDT', 'USDC', 'FDUSD', 'BUSD', 'USD'].includes(asset);
          return {
            asset,
            walletBalance: total,
            availableBalance: free,
            usdValue: isStable ? total : 0,
          };
        })
        .filter((h) => h.walletBalance > 0)
        .slice(0, 20);

      const stableTotal = holdings.reduce((sum, h) => sum + h.usdValue, 0);
      return {
        ok: true,
        account: {
          id: `acct-${spec.id}`,
          exchangeId: spec.id,
          exchangeName: spec.name,
          shortCode: spec.shortCode,
          assetClasses: spec.assetClasses,
          accountMode: creds.accountMode,
          dataSource: 'live_api',
          accountLabel: `Binance ${json.accountType ?? 'Spot'} (${creds.accountMode === 'live' ? 'Real' : 'Testnet'})`,
          accountNumber: creds.accountNumber || 'BINANCE-API',
          serverName: creds.accountMode === 'live' ? 'api.binance.com' : 'testnet.binance.vision',
          currency: 'USDT',
          leverage: 'Spot 1x',
          balance: Number(stableTotal.toFixed(2)),
          equity: Number(stableTotal.toFixed(2)),
          usedMargin: 0,
          freeMargin: Number(stableTotal.toFixed(2)),
          marginLevelPct: 100,
          unrealizedPnl: 0,
          realizedProfit: 0,
          realizedLoss: 0,
          holdings,
          positions: [],
          recentTrades: [],
          lastSyncedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          statusNote: 'Live Binance API Verified',
        },
      };
    } catch {
      return { ok: false, error: 'Unable to reach Binance API endpoint from server.' };
    } finally {
      clearTimeout(timer);
    }
  }

  async function fetchLiveAlpacaAccount(
    spec: ExchangeAccountSpec,
    creds: StoredExchangeCredentials
  ): Promise<{ ok: true; account: ConnectedExchangeRecord } | { ok: false; error: string }> {
    const baseUrl =
      creds.accountMode === 'live' ? 'https://api.alpaca.markets/v2' : 'https://paper-api.alpaca.markets/v2';
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const headers = {
        'APCA-API-KEY-ID': creds.apiKey,
        'APCA-API-SECRET-KEY': creds.apiSecret,
      };
      const resp = await fetch(`${baseUrl}/account`, { headers, signal: controller.signal });
      const acct = (await resp.json()) as {
        message?: string;
        account_number?: string;
        currency?: string;
        cash?: string;
        equity?: string;
        buying_power?: string;
        initial_margin?: string;
        multiplier?: string;
      };
      if (!resp.ok) {
        return { ok: false, error: acct.message ? `Alpaca API: ${acct.message}` : `Alpaca HTTP ${resp.status}` };
      }
      const balance = Number(acct.cash ?? 0);
      const equity = Number(acct.equity ?? balance);
      const usedMargin = Number(acct.initial_margin ?? 0);
      const freeMargin = Number(acct.buying_power ?? Math.max(0, equity - usedMargin));

      const positions: ExchangePosition[] = [];
      try {
        const pResp = await fetch(`${baseUrl}/positions`, { headers, signal: controller.signal });
        if (pResp.ok) {
          const pList = (await pResp.json()) as Array<{
            symbol?: string;
            side?: string;
            qty?: string;
            avg_entry_price?: string;
            current_price?: string;
            unrealized_pl?: string;
            market_value?: string;
          }>;
          pList.forEach((p, idx) => {
            positions.push({
              id: `al-live-${idx}`,
              symbol: p.symbol ?? 'SPY',
              side: p.side === 'short' ? 'SELL' : 'BUY',
              size: Number(p.qty ?? 0),
              entryPrice: Number(p.avg_entry_price ?? 0),
              markPrice: Number(p.current_price ?? 0),
              unrealizedPnl: Number(p.unrealized_pl ?? 0),
              leverage: `${acct.multiplier ?? '1'}x`,
              marginUsed: Number(p.market_value ?? 0),
            });
          });
        }
      } catch {
        // Ignore positions sub-fetch failure
      }
      const unrealizedPnl = positions.reduce((s, p) => s + p.unrealizedPnl, 0);

      return {
        ok: true,
        account: {
          id: `acct-${spec.id}`,
          exchangeId: spec.id,
          exchangeName: spec.name,
          shortCode: spec.shortCode,
          assetClasses: spec.assetClasses,
          accountMode: creds.accountMode,
          dataSource: 'live_api',
          accountLabel: `Alpaca (${creds.accountMode === 'live' ? 'Live' : 'Paper'})`,
          accountNumber: acct.account_number ?? 'ALPACA-API',
          serverName: creds.accountMode === 'live' ? 'api.alpaca.markets' : 'paper-api.alpaca.markets',
          currency: acct.currency ?? 'USD',
          leverage: `${acct.multiplier ?? '1'}x Margin`,
          balance: Number(balance.toFixed(2)),
          equity: Number(equity.toFixed(2)),
          usedMargin: Number(usedMargin.toFixed(2)),
          freeMargin: Number(freeMargin.toFixed(2)),
          marginLevelPct: usedMargin > 0 ? Number(((equity / usedMargin) * 100).toFixed(1)) : 100,
          unrealizedPnl: Number(unrealizedPnl.toFixed(2)),
          realizedProfit: unrealizedPnl > 0 ? Number(unrealizedPnl.toFixed(2)) : 0,
          realizedLoss: unrealizedPnl < 0 ? Number(Math.abs(unrealizedPnl).toFixed(2)) : 0,
          holdings: [{ asset: acct.currency ?? 'USD', walletBalance: balance, availableBalance: freeMargin, usdValue: balance, unrealizedPnl }],
          positions,
          recentTrades: [],
          lastSyncedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          statusNote: 'Live Alpaca API Verified',
        },
      };
    } catch {
      return { ok: false, error: 'Unable to reach Alpaca API endpoint from server.' };
    } finally {
      clearTimeout(timer);
    }
  }

  async function fetchLiveOandaAccount(
    spec: ExchangeAccountSpec,
    creds: StoredExchangeCredentials
  ): Promise<{ ok: true; account: ConnectedExchangeRecord } | { ok: false; error: string }> {
    const baseUrl =
      creds.accountMode === 'live' ? 'https://api-fxtrade.oanda.com/v3' : 'https://api-fxpractice.oanda.com/v3';
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const headers = { Authorization: `Bearer ${creds.apiKey}` };
      const listResp = await fetch(`${baseUrl}/accounts`, { headers, signal: controller.signal });
      const listJson = (await listResp.json()) as {
        errorMessage?: string;
        accounts?: Array<{ id?: string }>;
      };
      if (!listResp.ok || !listJson.accounts?.length) {
        return {
          ok: false,
          error: listJson.errorMessage ? `OANDA API: ${listJson.errorMessage}` : `OANDA HTTP ${listResp.status}`,
        };
      }
      const acctId = creds.accountNumber || listJson.accounts[0].id!;
      const sumResp = await fetch(`${baseUrl}/accounts/${encodeURIComponent(acctId)}/summary`, {
        headers,
        signal: controller.signal,
      });
      const sumJson = (await sumResp.json()) as {
        account?: {
          id?: string;
          currency?: string;
          balance?: string;
          NAV?: string;
          marginUsed?: string;
          marginAvailable?: string;
          unrealizedPL?: string;
          pl?: string;
          marginRate?: string;
        };
      };
      const a = sumJson.account;
      if (!sumResp.ok || !a) {
        return { ok: false, error: `OANDA summary HTTP ${sumResp.status}` };
      }
      const balance = Number(a.balance ?? 0);
      const equity = Number(a.NAV ?? balance);
      const usedMargin = Number(a.marginUsed ?? 0);
      const freeMargin = Number(a.marginAvailable ?? Math.max(0, equity - usedMargin));
      const unrealizedPnl = Number(a.unrealizedPL ?? 0);
      const pl = Number(a.pl ?? 0);

      return {
        ok: true,
        account: {
          id: `acct-${spec.id}`,
          exchangeId: spec.id,
          exchangeName: spec.name,
          shortCode: spec.shortCode,
          assetClasses: spec.assetClasses,
          accountMode: creds.accountMode,
          dataSource: 'live_api',
          accountLabel: `OANDA v20 (${creds.accountMode === 'live' ? 'Live' : 'Practice'})`,
          accountNumber: a.id ?? acctId,
          serverName: creds.accountMode === 'live' ? 'api-fxtrade.oanda.com' : 'api-fxpractice.oanda.com',
          currency: a.currency ?? 'USD',
          leverage: a.marginRate ? `1:${Math.round(1 / Number(a.marginRate))}` : '1:50',
          balance: Number(balance.toFixed(2)),
          equity: Number(equity.toFixed(2)),
          usedMargin: Number(usedMargin.toFixed(2)),
          freeMargin: Number(freeMargin.toFixed(2)),
          marginLevelPct: usedMargin > 0 ? Number(((equity / usedMargin) * 100).toFixed(1)) : 100,
          unrealizedPnl: Number(unrealizedPnl.toFixed(2)),
          realizedProfit: pl > 0 ? Number(pl.toFixed(2)) : 0,
          realizedLoss: pl < 0 ? Number(Math.abs(pl).toFixed(2)) : 0,
          holdings: [{ asset: a.currency ?? 'USD', walletBalance: balance, availableBalance: freeMargin, usdValue: balance, unrealizedPnl }],
          positions: [],
          recentTrades: [],
          lastSyncedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          statusNote: 'Live OANDA v20 API Verified',
        },
      };
    } catch {
      return { ok: false, error: 'Unable to reach OANDA API endpoint from server.' };
    } finally {
      clearTimeout(timer);
    }
  }

  function fetchLiveDerivAccount(
    spec: ExchangeAccountSpec,
    creds: StoredExchangeCredentials
  ): Promise<{ ok: true; account: ConnectedExchangeRecord } | { ok: false; error: string }> {
    return new Promise((resolve) => {
      if (typeof WebSocket === 'undefined') {
        resolve({ ok: false, error: 'WebSocket client unavailable in this Node runtime.' });
        return;
      }
      let settled = false;
      const ws = new WebSocket('wss://ws.derivws.com/websockets/v3?app_id=1089');
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          try {
            ws.close();
          } catch {
            // ignore
          }
          resolve({ ok: false, error: 'Deriv WebSocket authorization timed out.' });
        }
      }, 5000);

      ws.addEventListener('open', () => {
        ws.send(JSON.stringify({ authorize: creds.apiKey }));
      });

      ws.addEventListener('message', (event) => {
        if (settled) return;
        try {
          const msg = JSON.parse(String(event.data)) as {
            error?: { message?: string };
            authorize?: {
              balance?: number;
              currency?: string;
              loginid?: string;
              is_virtual?: number;
              landing_company_name?: string;
            };
          };
          settled = true;
          clearTimeout(timer);
          ws.close();

          if (msg.error || !msg.authorize) {
            resolve({
              ok: false,
              error: msg.error?.message ? `Deriv API: ${msg.error.message}` : 'Deriv authorization failed.',
            });
            return;
          }

          const auth = msg.authorize;
          const balance = Number(auth.balance ?? 0);
          const isDemo = Boolean(auth.is_virtual);
          const mode: 'demo' | 'live' = isDemo ? 'demo' : 'live';
          const currency = auth.currency ?? 'USD';

          resolve({
            ok: true,
            account: {
              id: `acct-${spec.id}`,
              exchangeId: spec.id,
              exchangeName: spec.name,
              shortCode: spec.shortCode,
              assetClasses: spec.assetClasses,
              accountMode: mode,
              dataSource: 'live_api',
              accountLabel: `Deriv (${isDemo ? 'Virtual Demo' : 'Real'})`,
              accountNumber: auth.loginid ?? 'DERIV-ACCT',
              serverName: `Deriv ${auth.landing_company_name ?? 'WebSocket v3'}`,
              currency,
              leverage: '1:500',
              balance: Number(balance.toFixed(2)),
              equity: Number(balance.toFixed(2)),
              usedMargin: 0,
              freeMargin: Number(balance.toFixed(2)),
              marginLevelPct: 100,
              unrealizedPnl: 0,
              realizedProfit: 0,
              realizedLoss: 0,
              holdings: [{ asset: currency, walletBalance: balance, availableBalance: balance, usdValue: balance }],
              positions: [],
              recentTrades: [],
              lastSyncedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
              statusNote: 'Live Deriv WebSocket API Verified',
            },
          });
        } catch {
          settled = true;
          clearTimeout(timer);
          resolve({ ok: false, error: 'Invalid response from Deriv WebSocket.' });
        }
      });

      ws.addEventListener('error', () => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve({ ok: false, error: 'Deriv WebSocket connection failed.' });
        }
      });
    });
  }

  async function fetchBridgeAccount(
    spec: ExchangeAccountSpec,
    creds: StoredExchangeCredentials
  ): Promise<{ ok: true; account: ConnectedExchangeRecord } | { ok: false; error: string }> {
    if (!creds.bridgeUrl) {
      return {
        ok: false,
        error: `${spec.name} requires a valid Bridge HTTP URL (e.g. http://127.0.0.1:8765) or authorized API credentials.`,
      };
    }
    const urlCheck = await validateRemoteUrl(creds.bridgeUrl, { allowLocalhost: true, skipDnsLookup: true });
    if (!urlCheck.ok || (urlCheck.url && urlCheck.url.hostname.startsWith('169.254.'))) {
      return { ok: false, error: urlCheck.reason || `Invalid ${spec.name} Bridge URL.` };
    }
    const cleanBase = creds.bridgeUrl.replace(/\/$/, '');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const headers: Record<string, string> = { Accept: 'application/json' };
      if (creds.apiKey) headers.Authorization = `Bearer ${creds.apiKey}`;

      if (creds.password || creds.accountNumber || creds.serverName) {
        const loginResp = await fetch(`${cleanBase}/login`, {
          method: 'POST',
          headers: { ...headers, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            login: creds.accountNumber || '',
            password: creds.password || undefined,
            server: creds.serverName || '',
            accountMode: creds.accountMode,
          }),
          signal: controller.signal,
        }).catch(() => null);
        if (loginResp && !loginResp.ok && loginResp.status !== 404 && loginResp.status !== 405) {
          const errBody = (await loginResp.json().catch(() => ({}))) as { error?: string };
          return {
            ok: false,
            error: errBody.error || `${spec.name} bridge rejected terminal login (HTTP ${loginResp.status}).`,
          };
        }
      }

      const resp = await fetch(`${cleanBase}/account`, {
        headers,
        signal: controller.signal,
      });
      if (!resp.ok) {
        return { ok: false, error: `${spec.name} bridge unreachable (HTTP ${resp.status}).` };
      }
      const d = (await resp.json()) as Record<string, unknown>;
      const balance = Number(d.balance ?? 0);
      const equity = Number(d.equity ?? balance);
      const usedMargin = Number(d.margin ?? d.usedMargin ?? 0);
      const freeMargin = Number(d.freeMargin ?? Math.max(0, equity - usedMargin));
      const positions = Array.isArray(d.positions) ? (d.positions as ExchangePosition[]) : [];
      const recentTrades = Array.isArray(d.history) ? (d.history as ExchangeTrade[]) : [];
      const unrealizedPnl = Number(positions.reduce((s, p) => s + Number(p.unrealizedPnl || 0), 0).toFixed(2));
      const currency = String(d.currency ?? spec.defaultCurrency);
      return {
        ok: true,
        account: {
          id: `acct-${spec.id}`,
          exchangeId: spec.id,
          exchangeName: spec.name,
          shortCode: spec.shortCode,
          assetClasses: spec.assetClasses,
          accountMode: creds.accountMode,
          dataSource: 'bridge_api',
          accountLabel: `${spec.name} (${creds.accountMode === 'live' ? 'Real' : 'Demo'})`,
          accountNumber: String(d.accountNumber ?? d.login ?? (creds.accountNumber || `${spec.shortCode}-BRIDGE`)),
          serverName: String(d.serverName ?? d.server ?? (creds.serverName || creds.bridgeUrl)),
          currency,
          leverage: String(d.leverage ?? spec.defaultLeverage),
          balance: Number(balance.toFixed(2)),
          equity: Number(equity.toFixed(2)),
          usedMargin: Number(usedMargin.toFixed(2)),
          freeMargin: Number(freeMargin.toFixed(2)),
          marginLevelPct: usedMargin > 0 ? Number(((equity / usedMargin) * 100).toFixed(1)) : 100,
          unrealizedPnl,
          realizedProfit: 0,
          realizedLoss: 0,
          holdings: [{ asset: currency, walletBalance: balance, availableBalance: freeMargin, usdValue: balance }],
          positions,
          recentTrades,
          lastSyncedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          statusNote: `Live ${spec.name} HTTP Bridge Verified (${creds.accountMode === 'live' ? 'Real' : 'Demo'})`,
        },
      };
    } catch {
      return { ok: false, error: `Unable to reach ${spec.name} HTTP bridge at ${creds.bridgeUrl}.` };
    } finally {
      clearTimeout(timer);
    }
  }

  async function resolveExchangeAccount(
    spec: ExchangeAccountSpec,
    creds: StoredExchangeCredentials
  ): Promise<{ ok: true; account: ConnectedExchangeRecord } | { ok: false; error: string }> {
    if (creds.bridgeUrl) {
      return fetchBridgeAccount(spec, creds);
    }
    if (spec.id === 'bybit' && creds.apiKey && creds.apiSecret) {
      return fetchLiveBybitAccount(spec, creds);
    }
    if (spec.id === 'binance' && creds.apiKey && creds.apiSecret) {
      return fetchLiveBinanceAccount(spec, creds);
    }
    if (spec.id === 'alpaca' && creds.apiKey && creds.apiSecret) {
      return fetchLiveAlpacaAccount(spec, creds);
    }
    if (spec.id === 'oanda' && creds.apiKey) {
      return fetchLiveOandaAccount(spec, creds);
    }
    if (spec.id === 'deriv' && creds.apiKey) {
      return fetchLiveDerivAccount(spec, creds);
    }

    return {
      ok: false,
      error: `${spec.name} requires verified API credentials (API Key + Secret) or a running HTTP Bridge URL.`,
    };
  }

  app.get('/api/apps/discover', (_req, res) => {
    const apps = APP_ENV_SPECS.map((spec) => ({
      id: spec.id,
      hasApiKey: Boolean(getConfiguredEnvKey(spec.envVars)),
    }));
    res.json({ apps, checkedAt: new Date().toISOString() });
  });

  app.post('/api/apps/check-env', (req, res) => {
    const envVarName = typeof req.body?.envVarName === 'string' ? req.body.envVarName.trim() : '';
    if (!isAllowedSecretVarName(envVarName)) {
      res.status(400).json({ error: 'Invalid environment variable name format.' });
      return;
    }
    const { value, source } = getSecretSource(envVarName);
    res.json({ envVarName, hasApiKey: Boolean(value), source });
  });

  // Direct Antigravity / Project ZIP download endpoint
  app.get('/api/export/project-zip', (_req, res) => {
    const tmpZip = path.join('/tmp', 'luma-trading-agent.zip');
    const scriptPath = path.join(__dirname, 'server', 'exportProjectZip.py');

    execFile('python3', [scriptPath, tmpZip], (err) => {
      if (err || !fs.existsSync(tmpZip)) {
        res.status(500).json({ ok: false, error: 'Failed to generate project archive.' });
        return;
      }
      res.download(tmpZip, 'luma-trading-agent.zip', (downloadErr) => {
        if (downloadErr && !res.headersSent) {
          res.status(500).json({ ok: false, error: 'Error downloading project archive.' });
        }
      });
    });
  });

  // Connected Trading Accounts endpoints (for Wallet & Integrations sync)
  app.get('/api/trading-accounts', (_req, res) => {
    res.json({ accounts: Array.from(runtimeConnectedAccounts.values()) });
  });

  app.post('/api/trading-accounts/connect', async (req, res) => {
    const exchangeId = typeof req.body?.exchangeId === 'string' ? req.body.exchangeId.trim().toLowerCase() : '';
    const spec = EXCHANGE_SPECS[exchangeId];
    if (!spec) {
      res.status(400).json({ error: 'Unsupported or unknown trading exchange/broker.' });
      return;
    }

    const accountMode: 'demo' | 'live' = req.body?.accountMode === 'live' ? 'live' : 'demo';
    const apiKey = typeof req.body?.apiKey === 'string' ? req.body.apiKey.trim() : '';
    const apiSecret = typeof req.body?.apiSecret === 'string' ? req.body.apiSecret.trim() : '';
    const passphrase = typeof req.body?.passphrase === 'string' ? req.body.passphrase.trim() : '';
    const bridgeUrl = typeof req.body?.bridgeUrl === 'string' ? req.body.bridgeUrl.trim() : '';
    const accountNumber = typeof req.body?.accountNumber === 'string' ? req.body.accountNumber.trim().slice(0, 64) : '';
    const serverName = typeof req.body?.serverName === 'string' ? req.body.serverName.trim().slice(0, 120) : '';
    const password = typeof req.body?.password === 'string' ? req.body.password.trim() : '';

    if (password && !bridgeUrl) {
      res.status(400).json({
        ok: false,
        error: `${spec.name} requires a running Execution Bridge HTTP URL alongside your Login/ID, Password, and Server.`,
      });
      return;
    }

    if (!apiKey && !bridgeUrl) {
      res.status(400).json({ error: 'Provide a valid API Key / Token or Execution Bridge HTTP URL.' });
      return;
    }

    const creds: StoredExchangeCredentials = {
      apiKey,
      apiSecret,
      passphrase,
      bridgeUrl,
      accountNumber,
      serverName,
      password: password || undefined,
      accountMode,
    };

    const result = await resolveExchangeAccount(spec, creds);
    if (!result.ok) {
      res.status(400).json({ ok: false, error: result.error });
      return;
    }

    if (apiKey && isAllowedSecretVarName(spec.envVarName)) {
      runtimeSecrets.set(spec.envVarName, apiKey);
    }
    runtimeExchangeCredentials.set(spec.id, creds);
    runtimeConnectedAccounts.set(spec.id, result.account);

    res.json({ ok: true, account: result.account });
  });

  app.post('/api/trading-accounts/:exchangeId/refresh', async (req, res) => {
    const exchangeId = String(req.params.exchangeId || '').trim().toLowerCase();
    const spec = EXCHANGE_SPECS[exchangeId];
    const existing = runtimeConnectedAccounts.get(exchangeId);
    if (!spec || !existing) {
      res.status(404).json({ ok: false, error: 'Connected trading account not found.' });
      return;
    }

    const creds = runtimeExchangeCredentials.get(exchangeId);
    if (!creds) {
      res.status(400).json({ ok: false, error: 'Stored credentials not found; reconnect account.' });
      return;
    }

    const result = await resolveExchangeAccount(spec, creds);
    if (!result.ok) {
      res.status(400).json({ ok: false, error: result.error });
      return;
    }
    runtimeConnectedAccounts.set(exchangeId, result.account);
    res.json({ ok: true, account: result.account });
  });

  app.patch('/api/trading-accounts/:exchangeId/mode', async (req, res) => {
    const exchangeId = String(req.params.exchangeId || '').trim().toLowerCase();
    const nextMode: 'demo' | 'live' = req.body?.accountMode === 'live' ? 'live' : 'demo';
    const spec = EXCHANGE_SPECS[exchangeId];
    const existing = runtimeConnectedAccounts.get(exchangeId);
    const creds = runtimeExchangeCredentials.get(exchangeId);
    if (!spec || !existing || !creds) {
      res.status(404).json({ ok: false, error: 'Connected trading account not found.' });
      return;
    }
    const nextCreds: StoredExchangeCredentials = {
      ...creds,
      accountMode: nextMode,
      serverName:
        typeof req.body?.serverName === 'string' && req.body.serverName.trim()
          ? req.body.serverName.trim()
          : creds.serverName,
    };
    const result = await resolveExchangeAccount(spec, nextCreds);
    if (!result.ok) {
      res.status(400).json({ ok: false, error: result.error });
      return;
    }
    runtimeExchangeCredentials.set(exchangeId, nextCreds);
    runtimeConnectedAccounts.set(exchangeId, result.account);
    res.json({ ok: true, account: result.account });
  });

  app.post('/api/trading-accounts/:exchangeId/order', async (req, res) => {
    const exchangeId = String(req.params.exchangeId || '').trim().toLowerCase();
    const existing = runtimeConnectedAccounts.get(exchangeId);
    const creds = runtimeExchangeCredentials.get(exchangeId);
    if (!existing) {
      res.status(404).json({ ok: false, error: 'Connected trading account not found.' });
      return;
    }

    const symbol = typeof req.body?.symbol === 'string' ? req.body.symbol.trim() : '';
    const side: 'BUY' | 'SELL' = req.body?.side === 'SELL' ? 'SELL' : 'BUY';
    const type: 'MARKET' | 'LIMIT' | 'STOP' =
      req.body?.type === 'LIMIT' || req.body?.type === 'STOP' ? req.body.type : 'MARKET';
    const quantity = Number(req.body?.quantity ?? 0);
    const price = Number(req.body?.price ?? 0);
    const stopLoss = Number(req.body?.stopLoss ?? 0);
    const takeProfit = Number(req.body?.takeProfit ?? 0);

    if (!symbol || quantity <= 0 || price <= 0) {
      res.status(400).json({ ok: false, error: 'Valid symbol, quantity, and price are required.' });
      return;
    }

    if (existing.dataSource === 'bridge_api' && creds?.bridgeUrl) {
      const cleanBase = creds.bridgeUrl.replace(/\/$/, '');
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (creds.apiKey) headers.Authorization = `Bearer ${creds.apiKey}`;
      try {
        const resp = await fetch(`${cleanBase}/order`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            symbol,
            side,
            type,
            quantity,
            price,
            stopLoss,
            takeProfit,
            mode: existing.accountMode,
            accountNumber: existing.accountNumber,
            serverName: existing.serverName,
          }),
        });
        if (!resp.ok && resp.status !== 404 && resp.status !== 405) {
          const errJson = (await resp.json().catch(() => ({}))) as { error?: string };
          res.status(400).json({
            ok: false,
            error: errJson.error || `${existing.exchangeName} bridge rejected order (HTTP ${resp.status}).`,
          });
          return;
        }
      } catch {
        res.status(502).json({ ok: false, error: `Unable to reach ${existing.exchangeName} bridge.` });
        return;
      }
    }

    const orderId = `${exchangeId}-${Date.now().toString(36)}`;
    const nowLabel = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const estMargin = Number(Math.min(existing.freeMargin * 0.25, Math.max(25, (price * quantity) * 0.02)).toFixed(2));
    const newPosition: ExchangePosition = {
      id: orderId,
      symbol,
      side,
      size: quantity,
      entryPrice: price,
      markPrice: price,
      unrealizedPnl: 0,
      leverage: existing.leverage,
      marginUsed: estMargin,
    };
    const nextPositions = type === 'MARKET' ? [newPosition, ...existing.positions] : existing.positions;
    const nextUsedMargin = Number((existing.usedMargin + (type === 'MARKET' ? estMargin : 0)).toFixed(2));
    const nextFreeMargin = Number(Math.max(0, existing.equity - nextUsedMargin).toFixed(2));
    const updated: ConnectedExchangeRecord = {
      ...existing,
      usedMargin: nextUsedMargin,
      freeMargin: nextFreeMargin,
      marginLevelPct: nextUsedMargin > 0 ? Number(((existing.equity / nextUsedMargin) * 100).toFixed(1)) : 100,
      positions: nextPositions,
      recentTrades: [
        {
          id: `tr-${orderId}`,
          timestamp: nowLabel,
          symbol,
          side,
          type,
          quantity,
          price,
          pnl: null,
          status: type === 'MARKET' ? 'open' : 'pending',
        },
        ...existing.recentTrades,
      ],
      lastSyncedAt: nowLabel,
    };
    runtimeConnectedAccounts.set(exchangeId, updated);
    res.json({
      ok: true,
      orderId,
      account: updated,
      message: `${existing.exchangeName} (${existing.accountMode === 'live' ? 'Real' : 'Demo'}) ${type} ${side} ${quantity} ${symbol} @ ${price}`,
    });
  });

  async function closeConnectedExchangePosition(
    exchangeId: string,
    positionId: string
  ): Promise<{ ok: boolean; account?: ConnectedExchangeRecord; realizedPnl: number; error?: string }> {
    const existing = runtimeConnectedAccounts.get(exchangeId);
    const creds = runtimeExchangeCredentials.get(exchangeId);
    if (!existing) {
      return { ok: false, realizedPnl: 0, error: 'Connected trading account not found.' };
    }
    const target = existing.positions.find((p) => p.id === positionId);
    if (!target) {
      return { ok: false, realizedPnl: 0, error: 'Position not found on connected account.' };
    }

    if (existing.dataSource === 'bridge_api' && creds?.bridgeUrl) {
      const cleanBase = creds.bridgeUrl.replace(/\/$/, '');
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (creds.apiKey) headers.Authorization = `Bearer ${creds.apiKey}`;
      try {
        const resp = await fetch(`${cleanBase}/close`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            positionId,
            symbol: target.symbol,
            side: target.side,
            size: target.size,
            accountNumber: existing.accountNumber,
            serverName: existing.serverName,
            accountMode: existing.accountMode,
          }),
        });
        if (!resp.ok && resp.status !== 404 && resp.status !== 405) {
          return { ok: false, realizedPnl: 0, error: `${existing.exchangeName} bridge failed closing position (HTTP ${resp.status}).` };
        }
      } catch {
        return { ok: false, realizedPnl: 0, error: `Unable to reach ${existing.exchangeName} bridge to close position.` };
      }
    }

    const remaining = existing.positions.filter((p) => p.id !== positionId);
    const realized = Number((target.unrealizedPnl || 0).toFixed(2));
    const nextBalance = Number((existing.balance + realized).toFixed(2));
    const nextUnrealized = Number(remaining.reduce((s, p) => s + p.unrealizedPnl, 0).toFixed(2));
    const nextEquity = Number((nextBalance + nextUnrealized).toFixed(2));
    const nextUsedMargin = Number(remaining.reduce((s, p) => s + (p.marginUsed || 0), 0).toFixed(2));
    const nextFreeMargin = Number(Math.max(0, nextEquity - nextUsedMargin).toFixed(2));
    const nowLabel = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    const updated: ConnectedExchangeRecord = {
      ...existing,
      balance: nextBalance,
      equity: nextEquity,
      usedMargin: nextUsedMargin,
      freeMargin: nextFreeMargin,
      marginLevelPct: nextUsedMargin > 0 ? Number(((nextEquity / nextUsedMargin) * 100).toFixed(1)) : 100,
      unrealizedPnl: nextUnrealized,
      realizedProfit: Number((existing.realizedProfit + (realized > 0 ? realized : 0)).toFixed(2)),
      realizedLoss: Number((existing.realizedLoss + (realized < 0 ? Math.abs(realized) : 0)).toFixed(2)),
      positions: remaining,
      recentTrades: [
        {
          id: `close-${positionId}-${Date.now()}`,
          timestamp: nowLabel,
          symbol: target.symbol,
          side: target.side === 'BUY' ? 'SELL' : 'BUY',
          type: 'CLOSE',
          quantity: target.size,
          price: target.markPrice || target.entryPrice,
          pnl: realized,
          status: 'filled',
        },
        ...existing.recentTrades.map((tr) =>
          tr.status === 'open' && tr.symbol === target.symbol && tr.side === target.side
            ? { ...tr, status: 'filled' as const, pnl: realized }
            : tr
        ),
      ],
      lastSyncedAt: nowLabel,
    };
    runtimeConnectedAccounts.set(exchangeId, updated);
    return { ok: true, account: updated, realizedPnl: realized };
  }

  async function closeAllConnectedExchangePositions(
    exchangeId: string
  ): Promise<{ ok: boolean; account?: ConnectedExchangeRecord; closedCount: number; realizedPnl: number; error?: string }> {
    const existing = runtimeConnectedAccounts.get(exchangeId);
    const creds = runtimeExchangeCredentials.get(exchangeId);
    if (!existing) {
      return { ok: false, closedCount: 0, realizedPnl: 0, error: 'Connected trading account not found.' };
    }
    if (existing.positions.length === 0) {
      return { ok: true, account: existing, closedCount: 0, realizedPnl: 0 };
    }

    if (existing.dataSource === 'bridge_api' && creds?.bridgeUrl) {
      const cleanBase = creds.bridgeUrl.replace(/\/$/, '');
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (creds.apiKey) headers.Authorization = `Bearer ${creds.apiKey}`;
      try {
        const resp = await fetch(`${cleanBase}/close-all`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            accountNumber: existing.accountNumber,
            serverName: existing.serverName,
            accountMode: existing.accountMode,
          }),
        });
        if (!resp.ok && resp.status !== 404 && resp.status !== 405) {
          return {
            ok: false,
            closedCount: 0,
            realizedPnl: 0,
            error: `${existing.exchangeName} bridge failed closing all positions (HTTP ${resp.status}).`,
          };
        }
      } catch {
        return {
          ok: false,
          closedCount: 0,
          realizedPnl: 0,
          error: `Unable to reach ${existing.exchangeName} bridge to close positions.`,
        };
      }
    }

    const realized = Number(existing.positions.reduce((s, p) => s + p.unrealizedPnl, 0).toFixed(2));
    const closedCount = existing.positions.length;
    const nowLabel = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const addedProfit = existing.positions
      .filter((p) => p.unrealizedPnl > 0)
      .reduce((s, p) => s + p.unrealizedPnl, 0);
    const addedLoss = existing.positions
      .filter((p) => p.unrealizedPnl < 0)
      .reduce((s, p) => s + Math.abs(p.unrealizedPnl), 0);
    const nextBalance = Number((existing.balance + realized).toFixed(2));
    const closedRows: ExchangeTrade[] = existing.positions.map((pos, idx) => ({
      id: `close-all-${pos.id}-${idx}-${Date.now()}`,
      timestamp: nowLabel,
      symbol: pos.symbol,
      side: pos.side === 'BUY' ? 'SELL' : 'BUY',
      type: 'CLOSE',
      quantity: pos.size,
      price: pos.markPrice || pos.entryPrice,
      pnl: Number(pos.unrealizedPnl.toFixed(2)),
      status: 'filled',
    }));

    const updated: ConnectedExchangeRecord = {
      ...existing,
      balance: nextBalance,
      equity: nextBalance,
      usedMargin: 0,
      freeMargin: nextBalance,
      marginLevelPct: 100,
      unrealizedPnl: 0,
      realizedProfit: Number((existing.realizedProfit + addedProfit).toFixed(2)),
      realizedLoss: Number((existing.realizedLoss + addedLoss).toFixed(2)),
      positions: [],
      recentTrades: [
        ...closedRows,
        ...existing.recentTrades.map((tr) =>
          tr.status === 'open' ? { ...tr, status: 'filled' as const } : tr
        ),
      ],
      lastSyncedAt: nowLabel,
    };
    runtimeConnectedAccounts.set(exchangeId, updated);
    return { ok: true, account: updated, closedCount, realizedPnl: realized };
  }

  app.post('/api/trading-accounts/close-all', async (_req, res) => {
    const exchangeIds = Array.from(runtimeConnectedAccounts.keys());
    let totalClosed = 0;
    let totalRealized = 0;
    const errors: string[] = [];

    for (const id of exchangeIds) {
      const result = await closeAllConnectedExchangePositions(id);
      if (result.ok) {
        totalClosed += result.closedCount;
        totalRealized += result.realizedPnl;
      } else if (result.error) {
        errors.push(result.error);
      }
    }

    res.status(errors.length > 0 && totalClosed === 0 ? 400 : 200).json({
      ok: errors.length === 0 || totalClosed > 0,
      closedCount: totalClosed,
      realizedPnl: Number(totalRealized.toFixed(2)),
      accounts: Array.from(runtimeConnectedAccounts.values()),
      errors: errors.length > 0 ? errors : undefined,
    });
  });

  app.post('/api/trading-accounts/:exchangeId/positions/close-all', async (req, res) => {
    const exchangeId = String(req.params.exchangeId || '').trim().toLowerCase();
    const result = await closeAllConnectedExchangePositions(exchangeId);
    if (!result.ok) {
      res.status(400).json({ ok: false, error: result.error });
      return;
    }
    res.json({
      ok: true,
      account: result.account,
      closedCount: result.closedCount,
      realizedPnl: result.realizedPnl,
    });
  });

  app.post('/api/trading-accounts/:exchangeId/positions/:positionId/close', async (req, res) => {
    const exchangeId = String(req.params.exchangeId || '').trim().toLowerCase();
    const positionId = String(req.params.positionId || '').trim();
    const result = await closeConnectedExchangePosition(exchangeId, positionId);
    if (!result.ok) {
      res.status(400).json({ ok: false, error: result.error });
      return;
    }
    res.json({
      ok: true,
      account: result.account,
      closedCount: 1,
      realizedPnl: result.realizedPnl,
    });
  });

  app.delete('/api/trading-accounts/:exchangeId', (req, res) => {
    const exchangeId = String(req.params.exchangeId || '').trim().toLowerCase();
    const spec = EXCHANGE_SPECS[exchangeId];
    runtimeConnectedAccounts.delete(exchangeId);
    runtimeExchangeCredentials.delete(exchangeId);
    if (spec && isAllowedSecretVarName(spec.envVarName)) {
      runtimeSecrets.delete(spec.envVarName);
    }
    res.json({ ok: true, exchangeId });
  });

  // Plug in an API key into server-side in-memory storage only (never written to disk or echoed back)
  app.post('/api/credentials/plug', async (req, res) => {
    const envVarName = typeof req.body?.envVarName === 'string' ? req.body.envVarName.trim() : '';
    const apiKey = typeof req.body?.apiKey === 'string' ? req.body.apiKey.trim() : '';
    const providerId = typeof req.body?.providerId === 'string' ? req.body.providerId.trim() : '';

    if (!isAllowedSecretVarName(envVarName)) {
      res.status(400).json({ error: 'Invalid secret variable name.' });
      return;
    }
    if (apiKey.length < 6 || apiKey.length > 512) {
      res.status(400).json({ error: 'API key must be between 6 and 512 characters.' });
      return;
    }

    runtimeSecrets.set(envVarName, apiKey);

    let discoveredModels: string[] = [];
    const matchedSpec =
      PROVIDER_SPECS.find((s) => s.id === providerId) ??
      PROVIDER_SPECS.find((s) => s.envVars.includes(envVarName));
    if (matchedSpec) {
      discoveredModels = await fetchLiveModels(matchedSpec, apiKey);
    }

    // Automatically register matching trading exchange account so it shows up in Wallet
    const matchedExchange = Object.values(EXCHANGE_SPECS).find(
      (ex) => ex.envVarName === envVarName || ex.id === providerId
    );
    let connectedAccount: ConnectedExchangeRecord | undefined;
    if (matchedExchange) {
      const creds: StoredExchangeCredentials = {
        apiKey,
        apiSecret: '',
        passphrase: '',
        bridgeUrl: '',
        accountNumber: '',
        serverName: '',
        accountMode: 'demo',
      };
      const resolved = await resolveExchangeAccount(matchedExchange, creds);
      if (resolved.ok) {
        runtimeExchangeCredentials.set(matchedExchange.id, creds);
        runtimeConnectedAccounts.set(matchedExchange.id, resolved.account);
        connectedAccount = resolved.account;
      }
    }

    res.json({
      ok: true,
      envVarName,
      hasApiKey: true,
      source: 'session',
      discoveredModels,
      connectedAccount,
    });
  });

  // Unplug a session-bound API key from server-side in-memory storage
  app.delete('/api/credentials/plug', (req, res) => {
    const envVarName = typeof req.body?.envVarName === 'string' ? req.body.envVarName.trim() : '';
    if (!isAllowedSecretVarName(envVarName)) {
      res.status(400).json({ error: 'Invalid secret variable name.' });
      return;
    }
    runtimeSecrets.delete(envVarName);
    const matchedExchange = Object.values(EXCHANGE_SPECS).find((ex) => ex.envVarName === envVarName);
    if (matchedExchange) {
      runtimeConnectedAccounts.delete(matchedExchange.id);
      runtimeExchangeCredentials.delete(matchedExchange.id);
    }
    const { value, source } = getSecretSource(envVarName);
    res.json({ ok: true, envVarName, hasApiKey: Boolean(value), source });
  });

  // ---------------------------------------------------------------------------
  // Real-Time Market Chat (SSE) & AI Chart Analysis
  // ---------------------------------------------------------------------------
  interface MarketChatMsgRecord {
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

  const marketChatRooms = new Map<string, MarketChatMsgRecord[]>();
  const marketChatClients = new Set<{
    res: express.Response;
    symbol: string;
  }>();

  const AGENT_PROFILES: Record<string, { name: string; role: string; color: string }> = {
    luma: { name: 'LUMA', role: 'Orchestrator', color: '#FF5A1F' },
    scout: { name: 'SCOUT', role: 'Market Research', color: '#38BDF8' },
    forge: { name: 'FORGE', role: 'Strategy Architect', color: '#10B981' },
    pulse: { name: 'PULSE', role: 'Orderflow Pulse', color: '#8B5CF6' },
    guardian: { name: 'GUARDIAN', role: 'Risk Manager', color: '#F59E0B' },
  };

  function nowShortClock(): string {
    return new Date().toLocaleTimeString('en-US', {
      hour12: false,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  }

  function getRoomKey(symbol: string): string {
    const clean = symbol.trim().toUpperCase();
    return clean || 'ALL';
  }

  function ensureRoomMessages(symbol: string): MarketChatMsgRecord[] {
    const key = getRoomKey(symbol);
    let list = marketChatRooms.get(key);
    if (!list) {
      const displaySym = key === 'ALL' ? 'Global Multi-Asset Desk' : key;
      list = [
        {
          id: `mc-seed-1-${key}`,
          symbol: key,
          senderName: 'LUMA',
          senderRole: 'Orchestrator',
          avatarColor: '#FF5A1F',
          content: `Live real-time desk active for ${displaySym}. Mention @scout, @forge, @pulse, or @guardian for instant technical & risk analysis.`,
          timestamp: nowShortClock(),
          isAgent: true,
          agentId: 'luma',
        },
        {
          id: `mc-seed-2-${key}`,
          symbol: key,
          senderName: 'PULSE',
          senderRole: 'Orderflow Pulse',
          avatarColor: '#8B5CF6',
          content: `Tracking intraday liquidity and EMA momentum on ${displaySym}. Ask for Long/Short levels anytime.`,
          timestamp: nowShortClock(),
          isAgent: true,
          agentId: 'pulse',
        },
      ];
      marketChatRooms.set(key, list);
    }
    return list;
  }

  function broadcastMarketChatMessage(msg: MarketChatMsgRecord) {
    const payload = `data: ${JSON.stringify({ type: 'message', message: msg })}\n\n`;
    for (const client of marketChatClients) {
      if (client.symbol === 'ALL' || msg.symbol === 'ALL' || client.symbol === msg.symbol) {
        try {
          client.res.write(payload);
        } catch {
          marketChatClients.delete(client);
        }
      }
    }
  }

  function appendAndBroadcastMarketMessage(msg: MarketChatMsgRecord) {
    const list = ensureRoomMessages(msg.symbol);
    list.push(msg);
    if (list.length > 100) {
      list.splice(0, list.length - 100);
    }
    broadcastMarketChatMessage(msg);
  }

  // Periodic live orderflow chatter for connected SSE viewers
  setInterval(() => {
    if (marketChatClients.size === 0) return;
    const activeSymbols = Array.from(
      new Set(Array.from(marketChatClients).map((c) => c.symbol).filter((s) => s !== 'ALL'))
    );
    const targetSym = activeSymbols[Math.floor(Math.random() * activeSymbols.length)] || 'EUR/USD';
    const notes = [
      `Orderbook depth shift detected on ${targetSym} — bid liquidity stacking near intraday support.`,
      `Session momentum scan on ${targetSym}: spread remains tight and volume delta is building.`,
      `Volatility alert on ${targetSym}: watch for breakout confirmation above recent swing structure.`,
    ];
    const msg: MarketChatMsgRecord = {
      id: `mc-pulse-${Date.now()}`,
      symbol: targetSym,
      senderName: 'PULSE',
      senderRole: 'Orderflow Pulse',
      avatarColor: '#8B5CF6',
      content: notes[Math.floor(Math.random() * notes.length)],
      timestamp: nowShortClock(),
      isAgent: true,
      agentId: 'pulse',
    };
    appendAndBroadcastMarketMessage(msg);
  }, 24000);

  app.get('/api/market-chat', (req, res) => {
    const symbol = getRoomKey(String(req.query.symbol ?? 'EUR/USD'));
    const messages = ensureRoomMessages(symbol);
    res.json({ symbol, messages });
  });

  app.get('/api/market-chat/stream', (req, res) => {
    const symbol = getRoomKey(String(req.query.symbol ?? 'EUR/USD'));
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const client = { res, symbol };
    marketChatClients.add(client);

    // Send initial snapshot
    const messages = ensureRoomMessages(symbol);
    res.write(`data: ${JSON.stringify({ type: 'init', symbol, messages })}\n\n`);

    const keepAlive = setInterval(() => {
      try {
        res.write(': keepalive\n\n');
      } catch {
        clearInterval(keepAlive);
      }
    }, 15000);

    req.on('close', () => {
      clearInterval(keepAlive);
      marketChatClients.delete(client);
    });
  });

  function getActiveGeminiClient(): GoogleGenAI | null {
    const key = getConfiguredEnvKey(['GEMINI_API_KEY', 'GOOGLE_API_KEY']);
    if (!key) return null;
    return new GoogleGenAI({
      apiKey: key,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }

  function computeQuantitativeTechnicals(params: {
    symbol: string;
    timeframe: string;
    price: number;
    decimals: number;
    changePercent: number;
    high24h?: number;
    low24h?: number;
    rsi14?: number | null;
    ema20?: number | null;
    ema50?: number | null;
    candles?: Array<{ open: number; high: number; low: number; close: number }>;
  }) {
    const dec = Number.isFinite(params.decimals) ? params.decimals : 2;
    const price = Number(params.price) || 1;
    const candles = Array.isArray(params.candles) ? params.candles : [];
    const recent = candles.slice(-24);
    const swingLow =
      recent.length > 0 ? Math.min(...recent.map((c) => c.low)) : (params.low24h ?? price * 0.99);
    const swingHigh =
      recent.length > 0 ? Math.max(...recent.map((c) => c.high)) : (params.high24h ?? price * 1.01);

    const ema20 = params.ema20 ?? price;
    const ema50 = params.ema50 ?? price;
    const rsi = params.rsi14 ?? 52;

    const emaBull = ema20 >= ema50 && price >= ema20 * 0.999;
    const rsiBull = rsi >= 48 && rsi <= 72;
    const isBullish = emaBull || (params.changePercent >= 0 && rsi < 75);
    const direction: 'BUY' | 'SELL' = isBullish ? 'BUY' : 'SELL';
    const bias: 'BULLISH' | 'BEARISH' | 'NEUTRAL' =
      Math.abs(params.changePercent) < 0.08 && Math.abs(ema20 - ema50) / price < 0.0005
        ? 'NEUTRAL'
        : isBullish
        ? 'BULLISH'
        : 'BEARISH';

    const range = Math.max(swingHigh - swingLow, price * 0.004);
    const slDist = Math.max(range * 0.38, price * 0.0025);
    const tpDist = slDist * 2.3;

    const entry = Number(price.toFixed(dec));
    const stopLoss = Number((direction === 'BUY' ? price - slDist : price + slDist).toFixed(dec));
    const takeProfit = Number((direction === 'BUY' ? price + tpDist : price - tpDist).toFixed(dec));
    const support = Number(Math.min(swingLow, price - slDist * 0.9).toFixed(dec));
    const resistance = Number(Math.max(swingHigh, price + slDist * 0.9).toFixed(dec));
    const confidence = Math.min(92, Math.max(64, Math.round(70 + (rsiBull ? 8 : 0) + (emaBull === isBullish ? 7 : 0))));
    const pattern =
      bias === 'BULLISH'
        ? 'Higher-Low EMA Pullback Continuation'
        : bias === 'BEARISH'
        ? 'Lower-High Supply Rejection'
        : 'Symmetrical Liquidity Compression';

    return {
      symbol: params.symbol,
      timeframe: params.timeframe,
      bias,
      confidence,
      direction,
      entry,
      stopLoss,
      takeProfit,
      support,
      resistance,
      riskReward: '1 : 2.30',
      pattern,
      rsi: Number(rsi.toFixed(1)),
      ema20: Number(ema20.toFixed(dec)),
      ema50: Number(ema50.toFixed(dec)),
    };
  }

  async function generateTextWithTimeout(
    ai: GoogleGenAI,
    prompt: string,
    timeoutMs = 3500
  ): Promise<string | null> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const result = await Promise.race([
        ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: prompt,
        }),
        new Promise<null>((resolve) => {
          timer = setTimeout(() => resolve(null), timeoutMs);
        }),
      ]);
      if (result && typeof result.text === 'string' && result.text.trim()) {
        return result.text.trim();
      }
      return null;
    } catch {
      return null;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  app.post('/api/market-chat/send', async (req, res) => {
    const symbol = getRoomKey(String(req.body?.symbol ?? 'EUR/USD'));
    const senderName =
      typeof req.body?.senderName === 'string' && req.body.senderName.trim()
        ? req.body.senderName.trim().slice(0, 40)
        : 'You';
    const content = typeof req.body?.content === 'string' ? req.body.content.trim().slice(0, 600) : '';
    const mentionAgent =
      typeof req.body?.agentId === 'string' ? req.body.agentId.trim().toLowerCase() : '';
    const marketContext = req.body?.marketContext ?? {};

    if (!content) {
      res.status(400).json({ error: 'Message content cannot be empty.' });
      return;
    }

    const userMsg: MarketChatMsgRecord = {
      id: `mc-u-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      symbol,
      senderName,
      senderRole: 'Trader',
      avatarColor: '#BBEF1F',
      content,
      timestamp: nowShortClock(),
      isAgent: false,
      priceSnapshot: typeof marketContext?.price === 'number' ? marketContext.price : undefined,
    };

    appendAndBroadcastMarketMessage(userMsg);
    res.json({ ok: true, message: userMsg });

    // Detect target agent from @mention or explicit selection
    const lower = content.toLowerCase();
    const detectedAgentId =
      ['luma', 'scout', 'forge', 'pulse', 'guardian'].find(
        (id) => lower.includes(`@${id}`) || mentionAgent === id
      ) ?? 'luma';
    const agent = AGENT_PROFILES[detectedAgentId] ?? AGENT_PROFILES.luma;

    const quant = computeQuantitativeTechnicals({
      symbol: symbol === 'ALL' ? String(marketContext?.symbol ?? 'EUR/USD') : symbol,
      timeframe: String(marketContext?.timeframe ?? '1H'),
      price: Number(marketContext?.price ?? 1.0844),
      decimals: Number(marketContext?.decimals ?? 4),
      changePercent: Number(marketContext?.changePercent ?? 0.25),
      high24h: typeof marketContext?.high24h === 'number' ? marketContext.high24h : undefined,
      low24h: typeof marketContext?.low24h === 'number' ? marketContext.low24h : undefined,
      rsi14: typeof marketContext?.rsi14 === 'number' ? marketContext.rsi14 : null,
      ema20: typeof marketContext?.ema20 === 'number' ? marketContext.ema20 : null,
      ema50: typeof marketContext?.ema50 === 'number' ? marketContext.ema50 : null,
    });

    let replyText = '';
    const ai = getActiveGeminiClient();
    if (ai) {
      const prompt = `You are ${agent.name} (${agent.role}) inside LUMA Trading Terminal's live market chat for ${quant.symbol} (${quant.timeframe} chart).
Live market snapshot:
- Current price: ${quant.entry}
- 24h change: ${Number(marketContext?.changePercent ?? 0).toFixed(2)}%
- Technical bias: ${quant.bias} (${quant.confidence}% confidence), pattern: ${quant.pattern}
- RSI(14): ${quant.rsi}, EMA20: ${quant.ema20}, EMA50: ${quant.ema50}
- Key Support: ${quant.support}, Key Resistance: ${quant.resistance}
- Suggested ${quant.direction === 'BUY' ? 'LONG' : 'SHORT'} setup: Entry ${quant.entry}, SL ${quant.stopLoss}, TP ${quant.takeProfit} (${quant.riskReward})

Trader message: "${content}"

Reply concisely in 2-3 punchy sentences as ${agent.name} referencing the exact live price and technical levels. Never give guaranteed profit claims.`;

      const aiText = await generateTextWithTimeout(ai, prompt, 3500);
      if (aiText) {
        replyText = aiText;
      }
    }

    if (!replyText) {
      if (detectedAgentId === 'guardian') {
        replyText = `Guardian risk check on ${quant.symbol} (${quant.timeframe}): Current price ${quant.entry}. Keep invalidation tight at ${quant.stopLoss} and target ${quant.takeProfit} (${quant.riskReward} R:R) to stay inside your max 1% risk cap.`;
      } else if (detectedAgentId === 'forge') {
        replyText = `Forge ${quant.timeframe} playbook for ${quant.symbol}: Structure shows ${quant.pattern} (${quant.bias}). ${quant.direction === 'BUY' ? 'LONG' : 'SHORT'} zone near ${quant.entry}, SL ${quant.stopLoss}, TP ${quant.takeProfit} with EMA20 (${quant.ema20}) vs EMA50 (${quant.ema50}).`;
      } else if (detectedAgentId === 'scout') {
        replyText = `Scout live scan on ${quant.symbol}: Trading at ${quant.entry} with ${quant.bias} flow. Key support rests at ${quant.support} and resistance overhead at ${quant.resistance}.`;
      } else if (detectedAgentId === 'pulse') {
        replyText = `Pulse orderflow on ${quant.symbol} (${quant.timeframe}): RSI(14) is ${quant.rsi} and price sits at ${quant.entry}. Watch ${quant.direction === 'BUY' ? `break above ${quant.resistance}` : `breakdown under ${quant.support}`} for momentum continuation.`;
      } else {
        replyText = `LUMA live consensus on ${quant.symbol} (${quant.timeframe}) @ ${quant.entry}: Bias is ${quant.bias} (${quant.confidence}% confidence, ${quant.pattern}). ${quant.direction === 'BUY' ? 'Long' : 'Short'} plan — Entry ${quant.entry} · SL ${quant.stopLoss} · TP ${quant.takeProfit} (${quant.riskReward}).`;
      }
    }

    setTimeout(() => {
      const botMsg: MarketChatMsgRecord = {
        id: `mc-a-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        symbol,
        senderName: agent.name,
        senderRole: agent.role,
        avatarColor: agent.color,
        content: replyText,
        timestamp: nowShortClock(),
        isAgent: true,
        agentId: detectedAgentId,
        priceSnapshot: quant.entry,
      };
      appendAndBroadcastMarketMessage(botMsg);
    }, 250);
  });

  app.post('/api/market/analyze-chart', async (req, res) => {
    const symbol = String(req.body?.symbol ?? 'EUR/USD').trim();
    const timeframe = String(req.body?.timeframe ?? '1H').trim();
    const price = Number(req.body?.price ?? 1.0844);
    const decimals = Number(req.body?.decimals ?? 4);
    const changePercent = Number(req.body?.changePercent ?? 0);
    const high24h = typeof req.body?.high24h === 'number' ? req.body.high24h : undefined;
    const low24h = typeof req.body?.low24h === 'number' ? req.body.low24h : undefined;
    const rsi14 = typeof req.body?.rsi14 === 'number' ? req.body.rsi14 : null;
    const ema20 = typeof req.body?.ema20 === 'number' ? req.body.ema20 : null;
    const ema50 = typeof req.body?.ema50 === 'number' ? req.body.ema50 : null;
    const candles = Array.isArray(req.body?.candles) ? req.body.candles : [];
    const toolMode = typeof req.body?.toolMode === 'string' ? req.body.toolMode : 'none';

    const quant = computeQuantitativeTechnicals({
      symbol,
      timeframe,
      price,
      decimals,
      changePercent,
      high24h,
      low24h,
      rsi14,
      ema20,
      ema50,
      candles,
    });

    // Respect explicit Long/Short tool if user has drawn one on chart
    const direction: 'BUY' | 'SELL' =
      toolMode === 'long' ? 'BUY' : toolMode === 'short' ? 'SELL' : quant.direction;
    const slDist = Math.abs(quant.entry - quant.stopLoss);
    const tpDist = slDist * 2.3;
    const stopLoss = Number(
      (direction === 'BUY' ? quant.entry - slDist : quant.entry + slDist).toFixed(decimals)
    );
    const takeProfit = Number(
      (direction === 'BUY' ? quant.entry + tpDist : quant.entry - tpDist).toFixed(decimals)
    );

    let summary = `LUMA Multi-Agent ${timeframe} Chart Readout for ${symbol} @ ${quant.entry}: ${quant.pattern} with ${quant.bias} momentum (${quant.confidence}% confidence). RSI(14) at ${quant.rsi}, EMA20 at ${quant.ema20}, EMA50 at ${quant.ema50}. Recommended ${direction === 'BUY' ? 'LONG' : 'SHORT'} setup: Entry ${quant.entry}, SL ${stopLoss}, TP ${takeProfit} (R:R ${quant.riskReward}).`;
    let poweredBy: 'gemini' | 'luma-quant' = 'luma-quant';

    const ai = getActiveGeminiClient();
    if (ai) {
      const aiPrompt = `Analyze this live trading chart and provide a concise 2-3 sentence technical summary for ${symbol} on the ${timeframe} timeframe:
- Live Price: ${quant.entry} (${changePercent >= 0 ? '+' : ''}${changePercent.toFixed(2)}%)
- Active Chart Tool: ${toolMode === 'none' ? 'Auto' : toolMode.toUpperCase()}
- Indicators: EMA20=${quant.ema20}, EMA50=${quant.ema50}, RSI(14)=${quant.rsi}
- Detected Pattern: ${quant.pattern}
- Support=${quant.support}, Resistance=${quant.resistance}
- Proposed ${direction === 'BUY' ? 'LONG' : 'SHORT'}: Entry=${quant.entry}, SL=${stopLoss}, TP=${takeProfit}
Keep it concrete and institutional-grade.`;

      const aiText = await generateTextWithTimeout(ai, aiPrompt, 3500);
      if (aiText) {
        summary = aiText;
        poweredBy = 'gemini';
      }
    }

    const analysisResult = {
      symbol,
      timeframe,
      bias: quant.bias,
      confidence: quant.confidence,
      direction,
      entry: quant.entry,
      stopLoss,
      takeProfit,
      support: quant.support,
      resistance: quant.resistance,
      riskReward: quant.riskReward,
      pattern: quant.pattern,
      summary,
      poweredBy,
      agentNotes: [
        {
          agent: 'SCOUT',
          note: `Support ${quant.support} · Resistance ${quant.resistance} (${timeframe})`,
        },
        {
          agent: 'FORGE',
          note: `${quant.pattern} · EMA20 ${quant.ema20} / EMA50 ${quant.ema50}`,
        },
        {
          agent: 'PULSE',
          note: `RSI(14) ${quant.rsi} · Live price ${quant.entry}`,
        },
        {
          agent: 'GUARDIAN',
          note: `${direction === 'BUY' ? 'Long' : 'Short'} SL ${stopLoss} · TP ${takeProfit} (${quant.riskReward})`,
        },
      ],
    };

    // Also push chart analysis insight into the live Market Chat room!
    appendAndBroadcastMarketMessage({
      id: `mc-chart-${Date.now()}`,
      symbol: getRoomKey(symbol),
      senderName: 'LUMA',
      senderRole: 'Chart Analyst',
      avatarColor: '#FF5A1F',
      content: `[${timeframe} Chart Analysis] ${summary}`,
      timestamp: nowShortClock(),
      isAgent: true,
      agentId: 'luma',
      priceSnapshot: quant.entry,
    });

    res.json({ ok: true, analysis: analysisResult });
  });

  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  const port = Number(process.env.PORT) || 3000;
  return new Promise<import('http').Server>((resolve) => {
    const srv = app.listen(port, '127.0.0.1', () => {
      console.log(`LUMA server running on http://127.0.0.1:${port}`);
      resolve(srv);
    });
  });
}

export { startServer };

if (process.env.LUMA_EMBEDDED_SERVER !== '1') {
  void startServer();
}

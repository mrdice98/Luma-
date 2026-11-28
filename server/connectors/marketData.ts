import type { LumaConnectDB } from '../db/database.js';

export type MarketDataStatus = 'live' | 'delayed' | 'historical' | 'disconnected';

export interface MarketQuote {
  symbol: string;
  price: number | null;
  bid: number | null;
  ask: number | null;
  changePercent: number | null;
  high: number | null;
  low: number | null;
  volume: number | null;
  rsi14: number | null;
  ema20: number | null;
  ema50: number | null;
  support: number | null;
  resistance: number | null;
  bias: 'BULLISH' | 'BEARISH' | 'NEUTRAL' | 'UNKNOWN';
  source: string;
  status: MarketDataStatus;
  lastUpdated: string;
  error?: string;
}

export interface MarketCandle {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface MarketCandlesResponse {
  symbol: string;
  timeframe: string;
  candles: MarketCandle[];
  source: string;
  status: MarketDataStatus;
  lastUpdated: string;
  error?: string;
}

const CRYPTO_BINANCE_MAP: Record<string, string> = {
  'BTC/USD': 'BTCUSDT',
  'BTCUSD': 'BTCUSDT',
  'BTC/USDT': 'BTCUSDT',
  'BTCUSDT': 'BTCUSDT',
  'ETH/USD': 'ETHUSDT',
  'ETHUSD': 'ETHUSDT',
  'ETH/USDT': 'ETHUSDT',
  'ETHUSDT': 'ETHUSDT',
  'SOL/USD': 'SOLUSDT',
  'SOLUSD': 'SOLUSDT',
  'SOL/USDT': 'SOLUSDT',
  'SOLUSDT': 'SOLUSDT',
  'XRP/USD': 'XRPUSDT',
  'XRPUSD': 'XRPUSDT',
  'XRP/USDT': 'XRPUSDT',
  'XRPUSDT': 'XRPUSDT',
};

const COINGECKO_MAP: Record<string, string> = {
  'BTC/USD': 'bitcoin',
  'BTCUSD': 'bitcoin',
  'ETH/USD': 'ethereum',
  'ETHUSD': 'ethereum',
  'SOL/USD': 'solana',
  'SOLUSD': 'solana',
  'XRP/USD': 'ripple',
  'XRPUSD': 'ripple',
};

const BINANCE_INTERVAL_MAP: Record<string, string> = {
  '1m': '1m',
  '3m': '3m',
  '5m': '5m',
  '15m': '15m',
  '30m': '30m',
  '45m': '30m',
  '1H': '1h',
  '2H': '2h',
  '4H': '4h',
  '1D': '1d',
  '1W': '1w',
  '1M': '1M',
};

const TWELVEDATA_INTERVAL_MAP: Record<string, string> = {
  '1m': '1min',
  '3m': '5min',
  '5m': '5min',
  '15m': '15min',
  '30m': '30min',
  '45m': '45min',
  '1H': '1h',
  '2H': '2h',
  '4H': '4h',
  '1D': '1day',
  '1W': '1week',
  '1M': '1month',
};

async function fetchJsonSafe(url: string, timeoutMs = 4500): Promise<unknown | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(url, { signal: controller.signal });
    if (!resp.ok) return null;
    return await resp.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function getProviderKey(db: LumaConnectDB, userId: string, appId: string, envVar: string): string | null {
  const conn = db.getConnection(userId, appId);
  const fromDb = conn ? db.getDecryptedCredential(userId, conn.id, envVar) : null;
  if (fromDb && fromDb.trim()) return fromDb.trim();
  const fromEnv = process.env[envVar]?.trim();
  if (fromEnv && !fromEnv.startsWith('MY_')) return fromEnv;
  return null;
}

export async function fetchMarketQuote(
  db: LumaConnectDB,
  userId: string,
  symbol: string,
  preferredProvider?: string
): Promise<MarketQuote> {
  const clean = symbol.trim().toUpperCase();
  const now = new Date().toISOString();

  // 1. Binance Public Spot Market Data (for Crypto pairs)
  const binanceSym = CRYPTO_BINANCE_MAP[clean] || CRYPTO_BINANCE_MAP[clean.replace('/', '')];
  if (binanceSym && (!preferredProvider || preferredProvider === 'binance')) {
    const data = (await fetchJsonSafe(
      `https://api.binance.com/api/v3/ticker/24hr?symbol=${encodeURIComponent(binanceSym)}`
    )) as Record<string, unknown> | null;
    if (data && data.lastPrice && Number(data.lastPrice) > 0) {
      const price = Number(data.lastPrice);
      const bid = data.bidPrice ? Number(data.bidPrice) : price;
      const ask = data.askPrice ? Number(data.askPrice) : price;
      const changePercent = Number(data.priceChangePercent ?? 0);
      const high = Number(data.highPrice ?? price);
      const low = Number(data.lowPrice ?? price);
      const volume = Number(data.volume ?? 0);
      return {
        symbol: clean,
        price,
        bid,
        ask,
        changePercent,
        high,
        low,
        volume,
        rsi14: null,
        ema20: null,
        ema50: null,
        support: low,
        resistance: high,
        bias: changePercent > 0.15 ? 'BULLISH' : changePercent < -0.15 ? 'BEARISH' : 'NEUTRAL',
        source: 'Binance Spot API',
        status: 'live',
        lastUpdated: now,
      };
    }
  }

  // 2. CoinGecko Public API (for Crypto fallback)
  const cgId = COINGECKO_MAP[clean] || COINGECKO_MAP[clean.replace('/', '')];
  if (cgId && (!preferredProvider || preferredProvider === 'coingecko')) {
    const data = (await fetchJsonSafe(
      `https://api.coingecko.com/api/v3/simple/price?ids=${encodeURIComponent(cgId)}&vs_currencies=usd&include_24hr_change=true`
    )) as Record<string, Record<string, number>> | null;
    const entry = data?.[cgId];
    if (entry && typeof entry.usd === 'number' && entry.usd > 0) {
      const price = entry.usd;
      const changePercent = Number((entry.usd_24h_change ?? 0).toFixed(2));
      return {
        symbol: clean,
        price,
        bid: price,
        ask: price,
        changePercent,
        high: null,
        low: null,
        volume: null,
        rsi14: null,
        ema20: null,
        ema50: null,
        support: null,
        resistance: null,
        bias: changePercent > 0.15 ? 'BULLISH' : changePercent < -0.15 ? 'BEARISH' : 'NEUTRAL',
        source: 'CoinGecko API',
        status: 'delayed',
        lastUpdated: now,
      };
    }
  }

  // 3. Twelve Data (Forex, Stocks, Indices, Commodities, Crypto)
  const tdKey = getProviderKey(db, userId, 'twelvedata', 'TWELVE_DATA_API_KEY');
  if (tdKey && (!preferredProvider || preferredProvider === 'twelvedata')) {
    const data = (await fetchJsonSafe(
      `https://api.twelvedata.com/quote?symbol=${encodeURIComponent(clean)}&apikey=${encodeURIComponent(tdKey)}`
    )) as Record<string, unknown> | null;
    if (data && data.close && Number(data.close) > 0) {
      const price = Number(data.close);
      const changePercent = Number(data.percent_change ?? 0);
      const high = data.high ? Number(data.high) : null;
      const low = data.low ? Number(data.low) : null;
      const volume = data.volume ? Number(data.volume) : null;
      return {
        symbol: clean,
        price,
        bid: price,
        ask: price,
        changePercent,
        high,
        low,
        volume,
        rsi14: null,
        ema20: null,
        ema50: null,
        support: low,
        resistance: high,
        bias: changePercent > 0.12 ? 'BULLISH' : changePercent < -0.12 ? 'BEARISH' : 'NEUTRAL',
        source: 'Twelve Data',
        status: 'live',
        lastUpdated: now,
      };
    }
  }

  // 4. Finnhub (Stocks & Forex)
  const fhKey = getProviderKey(db, userId, 'finnhub', 'FINNHUB_API_KEY');
  if (fhKey && (!preferredProvider || preferredProvider === 'finnhub')) {
    const fhSym = clean.includes('/') ? `OANDA:${clean.replace('/', '_')}` : clean;
    const data = (await fetchJsonSafe(
      `https://finnhub.io/api/v1/quote?symbol=${encodeURIComponent(fhSym)}&token=${encodeURIComponent(fhKey)}`
    )) as Record<string, unknown> | null;
    if (data && typeof data.c === 'number' && data.c > 0) {
      const price = data.c;
      const changePercent = typeof data.dp === 'number' ? data.dp : 0;
      const high = typeof data.h === 'number' && data.h > 0 ? data.h : null;
      const low = typeof data.l === 'number' && data.l > 0 ? data.l : null;
      return {
        symbol: clean,
        price,
        bid: price,
        ask: price,
        changePercent,
        high,
        low,
        volume: null,
        rsi14: null,
        ema20: null,
        ema50: null,
        support: low,
        resistance: high,
        bias: changePercent > 0.12 ? 'BULLISH' : changePercent < -0.12 ? 'BEARISH' : 'NEUTRAL',
        source: 'Finnhub',
        status: 'live',
        lastUpdated: now,
      };
    }
  }

  // 5. Polygon / Massive
  const polyKey = getProviderKey(db, userId, 'polygon', 'POLYGON_API_KEY');
  if (polyKey && (!preferredProvider || preferredProvider === 'polygon')) {
    const polyTicker = clean.includes('/') ? `C:${clean.replace('/', '')}` : clean;
    const data = (await fetchJsonSafe(
      `https://api.polygon.io/v2/aggs/ticker/${encodeURIComponent(polyTicker)}/prev?adjusted=true&apiKey=${encodeURIComponent(polyKey)}`
    )) as Record<string, unknown> | null;
    const bar = Array.isArray(data?.results) ? (data.results[0] as Record<string, unknown>) : null;
    if (bar && typeof bar.c === 'number' && bar.c > 0) {
      const price = bar.c;
      const open = typeof bar.o === 'number' && bar.o > 0 ? bar.o : price;
      const changePercent = Number((((price - open) / open) * 100).toFixed(2));
      return {
        symbol: clean,
        price,
        bid: price,
        ask: price,
        changePercent,
        high: typeof bar.h === 'number' ? bar.h : null,
        low: typeof bar.l === 'number' ? bar.l : null,
        volume: typeof bar.v === 'number' ? bar.v : null,
        rsi14: null,
        ema20: null,
        ema50: null,
        support: typeof bar.l === 'number' ? bar.l : null,
        resistance: typeof bar.h === 'number' ? bar.h : null,
        bias: changePercent > 0.12 ? 'BULLISH' : changePercent < -0.12 ? 'BEARISH' : 'NEUTRAL',
        source: 'Polygon.io',
        status: 'delayed',
        lastUpdated: now,
      };
    }
  }

  // 6. Alpha Vantage (Forex & Crypto)
  const avKey = getProviderKey(db, userId, 'alphavantage', 'ALPHA_VANTAGE_API_KEY');
  if (avKey && (!preferredProvider || preferredProvider === 'alphavantage')) {
    const [fromCur, toCur] = clean.includes('/') ? clean.split('/') : [clean, 'USD'];
    const data = (await fetchJsonSafe(
      `https://www.alphavantage.co/query?function=CURRENCY_EXCHANGE_RATE&from_currency=${encodeURIComponent(fromCur)}&to_currency=${encodeURIComponent(toCur)}&apikey=${encodeURIComponent(avKey)}`
    )) as Record<string, unknown> | null;
    const rateObj = data?.['Realtime Currency Exchange Rate'] as Record<string, unknown> | undefined;
    const val = rateObj ? Number(rateObj['5. Exchange Rate']) : 0;
    if (val > 0) {
      return {
        symbol: clean,
        price: val,
        bid: rateObj?.['8. Bid Price'] ? Number(rateObj['8. Bid Price']) : val,
        ask: rateObj?.['9. Ask Price'] ? Number(rateObj['9. Ask Price']) : val,
        changePercent: null,
        high: null,
        low: null,
        volume: null,
        rsi14: null,
        ema20: null,
        ema50: null,
        support: null,
        resistance: null,
        bias: 'UNKNOWN',
        source: 'Alpha Vantage',
        status: 'delayed',
        lastUpdated: now,
      };
    }
  }

  // Disconnected — never fabricate market prices
  return {
    symbol: clean,
    price: null,
    bid: null,
    ask: null,
    changePercent: null,
    high: null,
    low: null,
    volume: null,
    rsi14: null,
    ema20: null,
    ema50: null,
    support: null,
    resistance: null,
    bias: 'UNKNOWN',
    source: 'disconnected',
    status: 'disconnected',
    lastUpdated: now,
    error: `No connected market-data provider returned a quote for ${clean}. Connect Twelve Data, Finnhub, Polygon, or Alpha Vantage for Forex/Stocks.`,
  };
}

export async function fetchMarketCandles(
  db: LumaConnectDB,
  userId: string,
  symbol: string,
  timeframe = '1H',
  limit = 120
): Promise<MarketCandlesResponse> {
  const clean = symbol.trim().toUpperCase();
  const now = new Date().toISOString();

  // 1. Binance Public Klines for Crypto
  const binanceSym = CRYPTO_BINANCE_MAP[clean] || CRYPTO_BINANCE_MAP[clean.replace('/', '')];
  if (binanceSym) {
    const interval = BINANCE_INTERVAL_MAP[timeframe] || '1h';
    const raw = (await fetchJsonSafe(
      `https://api.binance.com/api/v3/klines?symbol=${encodeURIComponent(binanceSym)}&interval=${interval}&limit=${Math.min(limit, 500)}`
    )) as unknown[] | null;
    if (Array.isArray(raw) && raw.length > 0) {
      const candles: MarketCandle[] = raw.map((row) => {
        const arr = row as [number, string, string, string, string, string];
        return {
          time: Number(arr[0]),
          open: Number(arr[1]),
          high: Number(arr[2]),
          low: Number(arr[3]),
          close: Number(arr[4]),
          volume: Number(arr[5]),
        };
      });
      return {
        symbol: clean,
        timeframe,
        candles,
        source: 'Binance Spot API',
        status: 'live',
        lastUpdated: now,
      };
    }
  }

  // 2. Twelve Data Time Series
  const tdKey = getProviderKey(db, userId, 'twelvedata', 'TWELVE_DATA_API_KEY');
  if (tdKey) {
    const interval = TWELVEDATA_INTERVAL_MAP[timeframe] || '1h';
    const data = (await fetchJsonSafe(
      `https://api.twelvedata.com/time_series?symbol=${encodeURIComponent(clean)}&interval=${interval}&outputsize=${Math.min(limit, 300)}&apikey=${encodeURIComponent(tdKey)}`
    )) as { values?: Array<Record<string, string>> } | null;
    if (Array.isArray(data?.values) && data.values.length > 0) {
      const candles: MarketCandle[] = data.values
        .slice()
        .reverse()
        .map((v) => ({
          time: new Date(v.datetime).getTime(),
          open: Number(v.open),
          high: Number(v.high),
          low: Number(v.low),
          close: Number(v.close),
          volume: Number(v.volume || 0),
        }));
      return {
        symbol: clean,
        timeframe,
        candles,
        source: 'Twelve Data',
        status: 'live',
        lastUpdated: now,
      };
    }
  }

  return {
    symbol: clean,
    timeframe,
    candles: [],
    source: 'disconnected',
    status: 'disconnected',
    lastUpdated: now,
    error: `No live OHLC candle provider connected for ${clean}.`,
  };
}

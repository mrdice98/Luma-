import type { Candle, MarketInstrument } from '../types/luma';

export const TRADINGVIEW_TIMEFRAMES = [
  '1m',
  '3m',
  '5m',
  '15m',
  '30m',
  '45m',
  '1H',
  '2H',
  '4H',
  '1D',
  '1W',
  '1M',
] as const;

export type TradingViewTimeframe = (typeof TRADINGVIEW_TIMEFRAMES)[number];

const TF_STEP_MINUTES: Record<string, number> = {
  '1m': 1,
  '3m': 3,
  '5m': 5,
  '15m': 15,
  '30m': 30,
  '45m': 45,
  '1H': 60,
  '2H': 120,
  '4H': 240,
  '1D': 1440,
  '1W': 10080,
  '1M': 43200,
};

export function getTimeframeMs(timeframe: string): number {
  return (TF_STEP_MINUTES[timeframe] ?? 60) * 60_000;
}

// Deterministic pseudo-random generator for reproducible sample candlesticks
function seededRandom(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

export function formatCandleLabel(timeMs: number, timeframe: string): string {
  const d = new Date(timeMs);
  if (timeframe === '1D' || timeframe === '1W' || timeframe === '1M') {
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  }
  return d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false });
}

export function generateSampleCandles(
  instrument: MarketInstrument,
  timeframe: string,
  count = 160
): Candle[] {
  const stepMs = getTimeframeMs(timeframe);
  const seed =
    instrument.symbol.split('').reduce((acc, ch) => acc + ch.charCodeAt(0) * 19, 0) +
    timeframe.split('').reduce((acc, ch) => acc + ch.charCodeAt(0) * 31, 0);
  const rand = seededRandom(seed);

  const tfVolScale = Math.sqrt((TF_STEP_MINUTES[timeframe] ?? 60) / 60);
  const baseVol =
    instrument.category === 'Crypto'
      ? instrument.price * 0.0075
      : instrument.category === 'Forex'
      ? instrument.price * 0.0013
      : instrument.category === 'Indices'
      ? instrument.price * 0.0038
      : instrument.price * 0.0042;
  const volatility = Math.max(baseVol * Math.min(2.8, Math.max(0.28, tfVolScale)), instrument.price * 0.0004);

  const candles: Candle[] = [];
  const alignedNow = Math.floor(Date.now() / stepMs) * stepMs;
  let price = instrument.price * (1 - (rand() - 0.45) * 0.022);

  for (let i = 0; i < count; i++) {
    const time = alignedNow - (count - 1 - i) * stepMs;
    const wave = Math.sin(i / 9) * volatility * 0.22;
    const drift = (instrument.changePercent >= 0 ? 0.06 : -0.06) * volatility;
    const delta = (rand() - 0.48) * volatility + drift + wave;
    const open = price;
    let close = open + delta;

    // Anchor final candle close smoothly to current instrument price
    if (i === count - 1) {
      close = instrument.price;
    }

    const wickUp = rand() * volatility * 0.72;
    const wickDown = rand() * volatility * 0.72;
    const high = Math.max(open, close) + wickUp;
    const low = Math.min(open, close) - wickDown;
    const volume = Math.round(1400 + rand() * 8800 + Math.abs(delta / volatility) * 4400);

    candles.push({
      time,
      label: formatCandleLabel(time, timeframe),
      open: Number(open.toFixed(instrument.decimals)),
      high: Number(high.toFixed(instrument.decimals)),
      low: Number(low.toFixed(instrument.decimals)),
      close: Number(close.toFixed(instrument.decimals)),
      volume,
    });

    price = close;
  }

  return candles;
}

export function calculateEMA(candles: Candle[], period: number): (number | null)[] {
  if (candles.length === 0) return [];
  const k = 2 / (period + 1);
  const result: (number | null)[] = [];
  let ema = candles[0].close;

  for (let i = 0; i < candles.length; i++) {
    ema = candles[i].close * k + ema * (1 - k);
    result.push(i >= period - 1 ? ema : null);
  }
  return result;
}

export function calculateRSI(candles: Candle[], period = 14): (number | null)[] {
  const result: (number | null)[] = new Array(candles.length).fill(null);
  if (candles.length <= period) return result;

  let gains = 0;
  let losses = 0;
  for (let i = 1; i <= period; i++) {
    const diff = candles[i].close - candles[i - 1].close;
    if (diff >= 0) gains += diff;
    else losses -= diff;
  }
  let avgGain = gains / period;
  let avgLoss = losses / period;
  result[period] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);

  for (let i = period + 1; i < candles.length; i++) {
    const diff = candles[i].close - candles[i - 1].close;
    avgGain = (avgGain * (period - 1) + Math.max(diff, 0)) / period;
    avgLoss = (avgLoss * (period - 1) + Math.max(-diff, 0)) / period;
    result[i] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
  }
  return result;
}

export function calculateBollingerBands(
  candles: Candle[],
  period = 20,
  stdDevMult = 2
): { upper: (number | null)[]; middle: (number | null)[]; lower: (number | null)[] } {
  const upper: (number | null)[] = [];
  const middle: (number | null)[] = [];
  const lower: (number | null)[] = [];

  for (let i = 0; i < candles.length; i++) {
    if (i < period - 1) {
      upper.push(null);
      middle.push(null);
      lower.push(null);
      continue;
    }
    const slice = candles.slice(i - period + 1, i + 1);
    const mean = slice.reduce((acc, c) => acc + c.close, 0) / period;
    const variance = slice.reduce((acc, c) => acc + (c.close - mean) ** 2, 0) / period;
    const std = Math.sqrt(variance);
    middle.push(mean);
    upper.push(mean + std * stdDevMult);
    lower.push(mean - std * stdDevMult);
  }

  return { upper, middle, lower };
}

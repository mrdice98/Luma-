import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowRight,
  Crosshair,
  Maximize2,
  Minus,
  MousePointer,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  TrendingDown,
  TrendingUp,
  XCircle,
} from 'lucide-react';
import {
  calculateBollingerBands,
  calculateEMA,
  calculateRSI,
  formatCandleLabel,
  generateSampleCandles,
  getTimeframeMs,
} from '../services/marketFeed';
import type { Candle, ChartAnalysisResult, MarketInstrument } from '../types/luma';

export type ChartStyleMode = 'candles' | 'hollow' | 'line' | 'area';
export type DrawingTool = 'crosshair' | 'hline' | 'trend' | 'long' | 'short';

const DEFAULT_FRONT_BARS = 14;

interface PositionOverlay {
  side: 'long' | 'short';
  entry: number;
  takeProfit: number;
  stopLoss: number;
  anchorTimeIdx: number; // global slot index; >= candles.length sits in open front space
  durationBars: number;
}

interface TrendDrawing {
  id: string;
  idx1: number;
  price1: number;
  idx2: number;
  price2: number;
}

interface HLineDrawing {
  id: string;
  price: number;
  color: string;
  label?: string;
}

interface CandlestickChartProps {
  instrument: MarketInstrument;
  timeframe: string;
  chartStyle?: ChartStyleMode;
  showEma20?: boolean;
  showEma50?: boolean;
  showBollinger?: boolean;
  showRsi?: boolean;
  height?: number;
  openPositionsCount?: number;
  openPositionsPnl?: number;
  closingPositions?: boolean;
  onCloseAllPositions?: () => void;
  onApplySetup?: (setup: {
    side: 'BUY' | 'SELL';
    entry: number;
    stopLoss: number;
    takeProfit: number;
  }) => void;
}

export const CandlestickChart: React.FC<CandlestickChartProps> = ({
  instrument,
  timeframe,
  chartStyle = 'candles',
  showEma20 = true,
  showEma50 = true,
  showBollinger = false,
  showRsi = true,
  height = 600,
  openPositionsCount = 0,
  openPositionsPnl = 0,
  closingPositions = false,
  onCloseAllPositions,
  onApplySetup,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  // Live evolving candles for the active symbol + timeframe
  const [candles, setCandles] = useState<Candle[]>(() =>
    generateSampleCandles(instrument, timeframe, 160)
  );
  const [countdownSec, setCountdownSec] = useState<number>(15);

  // TradingView Pan & Zoom state (negative panOffset reveals empty future "front" space)
  const [visibleCount, setVisibleCount] = useState<number>(64);
  const [panOffset, setPanOffset] = useState<number>(-DEFAULT_FRONT_BARS);
  const [priceScaleFactor, setPriceScaleFactor] = useState<number>(1);
  const [pricePanOffset, setPricePanOffset] = useState<number>(0);

  // Interaction & Crosshair state
  const [hoverPos, setHoverPos] = useState<{
    slot: number;
    price: number;
    x: number;
    y: number;
  } | null>(null);
  const [activeTool, setActiveTool] = useState<DrawingTool>('crosshair');
  const [positionOverlay, setPositionOverlay] = useState<PositionOverlay | null>(null);
  const [hLines, setHLines] = useState<HLineDrawing[]>([]);
  const [trendLines, setTrendLines] = useState<TrendDrawing[]>([]);
  const [pendingTrendStart, setPendingTrendStart] = useState<{ idx: number; price: number } | null>(
    null
  );

  // Dragging states
  const dragRef = useRef<
    | { type: 'pan'; startX: number; startY: number; startPan: number; startPricePan: number }
    | { type: 'yscale'; startY: number; startScale: number }
    | { type: 'pos-handle'; handle: 'entry' | 'tp' | 'sl' }
    | {
        type: 'pos-move';
        startX: number;
        startY: number;
        startAnchor: number;
        startEntry: number;
        startTp: number;
        startSl: number;
      }
    | { type: 'pos-width'; boxLeft: number }
    | null
  >(null);

  // Reset history & fetch real OHLC candles when symbol or timeframe changes
  useEffect(() => {
    let active = true;
    setCandles(generateSampleCandles(instrument, timeframe, 160));
    setPanOffset(-DEFAULT_FRONT_BARS);
    setPriceScaleFactor(1);
    setPricePanOffset(0);
    setPositionOverlay(null);
    setHLines([]);
    setTrendLines([]);
    setPendingTrendStart(null);
    setAiAnalysis(null);
    setAnalysisError(null);
    setCountdownSec(15);

    void fetch(
      `/api/platform/market/candles?symbol=${encodeURIComponent(instrument.symbol)}&timeframe=${encodeURIComponent(timeframe)}&limit=160`
    )
      .then((r) => (r.ok ? r.json() : null))
      .then((body: { status?: string; candles?: Array<{ time: number; open: number; high: number; low: number; close: number; volume: number }> } | null) => {
        if (!active || !body || body.status === 'disconnected' || !Array.isArray(body.candles) || body.candles.length === 0) {
          return;
        }
        setCandles(
          body.candles.map((c) => ({
            time: c.time,
            label: formatCandleLabel(c.time, timeframe),
            open: c.open,
            high: c.high,
            low: c.low,
            close: c.close,
            volume: c.volume,
          }))
        );
      })
      .catch(() => null);

    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [instrument.symbol, timeframe]);

  // AI Chart Analysis state
  const [analyzing, setAnalyzing] = useState(false);
  const [aiAnalysis, setAiAnalysis] = useState<ChartAnalysisResult | null>(null);
  const [analysisError, setAnalysisError] = useState<string | null>(null);

  // Update rightmost live candle whenever instrument.price ticks in real time
  useEffect(() => {
    setCandles((prev) => {
      if (prev.length === 0) return prev;
      const copy = [...prev];
      const last = { ...copy[copy.length - 1] };
      const liveClose = Number(instrument.price.toFixed(instrument.decimals));
      last.close = liveClose;
      last.high = Number(Math.max(last.high, liveClose).toFixed(instrument.decimals));
      last.low = Number(Math.min(last.low, liveClose).toFixed(instrument.decimals));
      last.volume += Math.round(45 + Math.random() * 140);
      copy[copy.length - 1] = last;
      return copy;
    });
  }, [instrument.price, instrument.decimals]);

  // Live candle countdown + form new bar periodically so chart physically advances over time
  useEffect(() => {
    const timer = window.setInterval(() => {
      setCountdownSec((prev) => {
        if (prev > 1) return prev - 1;

        setCandles((curr) => {
          if (curr.length === 0) return curr;
          const prevLast = curr[curr.length - 1];
          const stepMs = getTimeframeMs(timeframe);
          const nextTime = prevLast.time + stepMs;
          const nextCandle: Candle = {
            time: nextTime,
            label: formatCandleLabel(nextTime, timeframe),
            open: prevLast.close,
            high: prevLast.close,
            low: prevLast.close,
            close: prevLast.close,
            volume: 650,
          };
          return [...curr.slice(1), nextCandle];
        });

        return 15;
      });
    }, 1000);

    return () => window.clearInterval(timer);
  }, [timeframe]);

  const ema20 = useMemo(() => calculateEMA(candles, 20), [candles]);
  const ema50 = useMemo(() => calculateEMA(candles, 50), [candles]);
  const bbands = useMemo(() => calculateBollingerBands(candles, 20, 2), [candles]);
  const rsi14 = useMemo(() => calculateRSI(candles, 14), [candles]);

  // Geometry constants
  const width = 940;
  const padLeft = 10;
  const padRight = 76;
  const padTop = 36;
  const bottomAxisH = 24;
  const rsiHeight = showRsi ? 72 : 0;
  const rsiGap = showRsi ? 16 : 0;
  const priceHeight = height - bottomAxisH - rsiHeight - rsiGap;
  const rsiTop = priceHeight + rsiGap;
  const volHeight = 46;
  const plotW = width - padLeft - padRight;

  // Continuous Slot Coordinate System (supports scrolling left into history AND right past live bar into front space)
  const futurePaddingMax = Math.max(40, Math.round(visibleCount * 0.85));
  const maxPan = Math.max(0, candles.length - 8);
  const minPan = -futurePaddingMax;
  const clampedPan = Math.min(maxPan, Math.max(minPan, panOffset));

  const rightGlobalSlot = candles.length - 1 - clampedPan;
  const leftGlobalSlot = rightGlobalSlot - visibleCount + 1;

  const stepX = plotW / Math.max(1, visibleCount);
  const candleW = Math.max(2.5, Math.min(18, stepX * 0.66));

  const xForSlot = (slot: number) => padLeft + (slot - leftGlobalSlot) * stepX + stepX / 2;
  const slotFromSvgX = (svgX: number) =>
    Math.round(leftGlobalSlot + (svgX - padLeft - stepX / 2) / stepX);

  const startIdx = Math.max(0, Math.floor(leftGlobalSlot));
  const endIdx = Math.min(candles.length, Math.ceil(rightGlobalSlot) + 1);
  const displayedCandles = candles.slice(startIdx, endIdx);
  const rangeSource = displayedCandles.length > 0 ? displayedCandles : candles.slice(-visibleCount);

  const rawMinLow = Math.min(...rangeSource.map((c) => c.low));
  const rawMaxHigh = Math.max(...rangeSource.map((c) => c.high));

  const baseRange = Math.max(rawMaxHigh - rawMinLow, instrument.price * 0.0012);
  const centerPrice = (rawMaxHigh + rawMinLow) / 2 + pricePanOffset;
  const halfSpan = (baseRange * 0.58) / priceScaleFactor;
  const yMin = centerPrice - halfSpan;
  const yMax = centerPrice + halfSpan;
  const maxVol = Math.max(...rangeSource.map((c) => c.volume), 1);

  const yPrice = (val: number) =>
    padTop + ((yMax - val) / Math.max(1e-9, yMax - yMin)) * (priceHeight - padTop - 8);

  const priceFromY = (svgY: number) => {
    const ratio = (svgY - padTop) / Math.max(1, priceHeight - padTop - 8);
    return yMax - ratio * (yMax - yMin);
  };

  const yVol = (vol: number) => priceHeight - (vol / maxVol) * volHeight;

  const panBoundsRef = useRef({ minPan, maxPan, stepX });
  panBoundsRef.current = { minPan, maxPan, stepX };

  // Non-passive wheel/trackpad listener: horizontal deltaX (or Shift+wheel) pans left-to-right; deltaY zooms
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY) || e.shiftKey) {
        const rawDelta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
        const { minPan: mn, maxPan: mx, stepX: sx } = panBoundsRef.current;
        const dBars = rawDelta / Math.max(8, sx * 0.75);
        setPanOffset((prev) => Math.min(mx, Math.max(mn, prev - dBars)));
      } else {
        const delta = e.deltaY > 0 ? 6 : -6;
        setVisibleCount((prev) => Math.min(candles.length, Math.max(16, prev + delta)));
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [candles.length]);

  const buildLinePath = (series: (number | null)[], yMap: (v: number) => number) => {
    let d = '';
    for (let i = 0; i < displayedCandles.length; i++) {
      const globalIdx = startIdx + i;
      const v = series[globalIdx];
      if (v === null || v === undefined) continue;
      const x = xForSlot(globalIdx);
      const y = yMap(v);
      d += d === '' ? `M ${x.toFixed(1)} ${y.toFixed(1)}` : ` L ${x.toFixed(1)} ${y.toFixed(1)}`;
    }
    return d;
  };

  const ema20Path = showEma20 ? buildLinePath(ema20, yPrice) : '';
  const ema50Path = showEma50 ? buildLinePath(ema50, yPrice) : '';
  const bbUpperPath = showBollinger ? buildLinePath(bbands.upper, yPrice) : '';
  const bbLowerPath = showBollinger ? buildLinePath(bbands.lower, yPrice) : '';
  const rsiPath = showRsi
    ? buildLinePath(rsi14, (v) => rsiTop + ((100 - v) / 100) * rsiHeight)
    : '';

  const priceLinePath = useMemo(() => {
    let d = '';
    displayedCandles.forEach((c, i) => {
      const x = xForSlot(startIdx + i);
      const y = yPrice(c.close);
      d += d === '' ? `M ${x.toFixed(1)} ${y.toFixed(1)}` : ` L ${x.toFixed(1)} ${y.toFixed(1)}`;
    });
    return d;
  }, [displayedCandles, startIdx, leftGlobalSlot, stepX, yMin, yMax]);

  const liveCandle = candles[candles.length - 1];
  const hoveredCandle =
    hoverPos !== null && hoverPos.slot >= 0 && hoverPos.slot < candles.length
      ? candles[hoverPos.slot]
      : null;
  const activeCandle = hoveredCandle ?? liveCandle;
  const activeGlobalIdx = hoveredCandle ? hoverPos!.slot : candles.length - 1;
  const activeRsi = rsi14[activeGlobalIdx];
  const activeEma20 = ema20[activeGlobalIdx];
  const activeEma50 = ema50[activeGlobalIdx];

  const getLabelForSlot = (slot: number): string => {
    if (slot >= 0 && slot < candles.length) {
      return candles[slot].label;
    }
    if (!liveCandle) return '';
    const offsetBars = slot - (candles.length - 1);
    return formatCandleLabel(liveCandle.time + offsetBars * getTimeframeMs(timeframe), timeframe);
  };

  const priceLevels = [0.1, 0.3, 0.5, 0.7, 0.9].map((t) => yMin + (yMax - yMin) * t);

  const timeTicks = useMemo(() => {
    const startSlot = Math.round(leftGlobalSlot);
    const endSlot = Math.round(rightGlobalSlot);
    const span = Math.max(1, endSlot - startSlot);
    const seen = new Set<number>();
    const list: Array<{ slot: number; x: number; label: string }> = [];
    for (let k = 0; k < 6; k++) {
      const slot = Math.round(startSlot + ((k + 0.5) / 6) * span);
      if (seen.has(slot)) continue;
      seen.add(slot);
      const x = padLeft + (slot - leftGlobalSlot) * stepX + stepX / 2;
      if (x < padLeft + 24 || x > width - padRight - 24) continue;
      const lbl =
        slot >= 0 && slot < candles.length
          ? candles[slot].label
          : liveCandle
            ? formatCandleLabel(
                liveCandle.time + (slot - (candles.length - 1)) * getTimeframeMs(timeframe),
                timeframe
              )
            : '';
      if (lbl) list.push({ slot, x, label: lbl });
    }
    return list;
  }, [leftGlobalSlot, rightGlobalSlot, stepX, candles, liveCandle, timeframe]);

  const getSvgCoords = (clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    const x = ((clientX - rect.left) / rect.width) * width;
    const y = ((clientY - rect.top) / rect.height) * height;
    return { x, y };
  };

  const activatePositionTool = (
    side: 'long' | 'short',
    customEntry?: number,
    customSlot?: number
  ) => {
    setActiveTool(side);
    const entry = Number((customEntry ?? instrument.price).toFixed(instrument.decimals));
    const unit = Math.max(
      baseRange * 0.24,
      entry * (instrument.category === 'Forex' ? 0.0024 : 0.014)
    );
    const takeProfit = Number(
      (side === 'long' ? entry + unit * 2.2 : entry - unit * 2.2).toFixed(instrument.decimals)
    );
    const stopLoss = Number(
      (side === 'long' ? entry - unit : entry + unit).toFixed(instrument.decimals)
    );
    const durationBars = Math.max(12, Math.round(visibleCount * 0.24));
    const slot = customSlot ?? candles.length;

    // Ensure the open front area is scrolled into view when clicking Long/Short from toolbar
    if (customSlot === undefined && clampedPan > -(durationBars + 4)) {
      setPanOffset(-Math.min(futurePaddingMax, Math.max(DEFAULT_FRONT_BARS, durationBars + 6)));
    }

    setPositionOverlay({
      side,
      entry,
      takeProfit,
      stopLoss,
      anchorTimeIdx: slot,
      durationBars,
    });
  };

  const handleSvgPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    const pt = getSvgCoords(e.clientX, e.clientY);
    if (!pt) return;

    // Right price scale vertical zoom drag
    if (pt.x > width - padRight) {
      e.currentTarget.setPointerCapture(e.pointerId);
      dragRef.current = {
        type: 'yscale',
        startY: pt.y,
        startScale: priceScaleFactor,
      };
      return;
    }

    const clickedSlot = slotFromSvgX(pt.x);
    const clickedPrice = Number(priceFromY(pt.y).toFixed(instrument.decimals));

    if (activeTool === 'hline') {
      setHLines((prev) => [
        ...prev,
        { id: `hl-${Date.now()}`, price: clickedPrice, color: '#2962FF' },
      ]);
      setActiveTool('crosshair');
      return;
    }

    if (activeTool === 'trend') {
      if (!pendingTrendStart) {
        setPendingTrendStart({ idx: clickedSlot, price: clickedPrice });
      } else {
        setTrendLines((prev) => [
          ...prev,
          {
            id: `tl-${Date.now()}`,
            idx1: pendingTrendStart.idx,
            price1: pendingTrendStart.price,
            idx2: clickedSlot,
            price2: clickedPrice,
          },
        ]);
        setPendingTrendStart(null);
        setActiveTool('crosshair');
      }
      return;
    }

    // Clicking anywhere on chart (including open front space) when Long/Short tool is selected places it there
    if (activeTool === 'long' || activeTool === 'short') {
      activatePositionTool(activeTool, clickedPrice, clickedSlot);
      setActiveTool('crosshair');
      return;
    }

    // Default smooth left-to-right & vertical pan drag
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      type: 'pan',
      startX: pt.x,
      startY: pt.y,
      startPan: clampedPan,
      startPricePan: pricePanOffset,
    };
  };

  const handleSvgPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const pt = getSvgCoords(e.clientX, e.clientY);
    if (!pt) return;

    if (dragRef.current) {
      const d = dragRef.current;
      if (d.type === 'pan') {
        const dxBars = (pt.x - d.startX) / Math.max(4, stepX);
        const nextPan = Math.min(maxPan, Math.max(minPan, d.startPan + dxBars));
        setPanOffset(nextPan);

        const dyPrice = ((pt.y - d.startY) / Math.max(1, priceHeight - padTop)) * (yMax - yMin);
        setPricePanOffset(d.startPricePan + dyPrice);
      } else if (d.type === 'yscale') {
        const dy = pt.y - d.startY;
        const nextScale = Math.min(4, Math.max(0.35, d.startScale * (1 - dy / 180)));
        setPriceScaleFactor(nextScale);
      } else if (d.type === 'pos-handle' && positionOverlay) {
        const nextVal = Number(priceFromY(pt.y).toFixed(instrument.decimals));
        setPositionOverlay((prev) => {
          if (!prev) return null;
          if (d.handle === 'entry') return { ...prev, entry: nextVal };
          if (d.handle === 'tp') return { ...prev, takeProfit: nextVal };
          return { ...prev, stopLoss: nextVal };
        });
      } else if (d.type === 'pos-move' && positionOverlay) {
        const dBars = Math.round((pt.x - d.startX) / Math.max(4, stepX));
        const dPrice = priceFromY(pt.y) - priceFromY(d.startY);
        const nextAnchor = Math.max(
          0,
          Math.min(candles.length + futurePaddingMax - 4, d.startAnchor + dBars)
        );
        setPositionOverlay((prev) =>
          prev
            ? {
                ...prev,
                anchorTimeIdx: nextAnchor,
                entry: Number((d.startEntry + dPrice).toFixed(instrument.decimals)),
                takeProfit: Number((d.startTp + dPrice).toFixed(instrument.decimals)),
                stopLoss: Number((d.startSl + dPrice).toFixed(instrument.decimals)),
              }
            : null
        );
      } else if (d.type === 'pos-width' && positionOverlay) {
        const nextBars = Math.max(
          4,
          Math.min(80, Math.round((pt.x - d.boxLeft) / Math.max(4, stepX)))
        );
        setPositionOverlay((prev) => (prev ? { ...prev, durationBars: nextBars } : null));
      }
      return;
    }

    if (pt.x >= padLeft && pt.x <= width - padRight && pt.y >= padTop && pt.y <= priceHeight) {
      const slot = slotFromSvgX(pt.x);
      setHoverPos({
        slot,
        price: priceFromY(pt.y),
        x: xForSlot(slot),
        y: pt.y,
      });
    } else {
      setHoverPos(null);
    }
  };

  const handleSvgPointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    if (dragRef.current) {
      dragRef.current = null;
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // ignore if not captured
      }
    }
  };

  const handleAiAnalyze = async () => {
    setAnalyzing(true);
    setAnalysisError(null);
    try {
      const resp = await fetch('/api/market/analyze-chart', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          symbol: instrument.symbol,
          timeframe,
          price: liveCandle?.close ?? instrument.price,
          decimals: instrument.decimals,
          changePercent: instrument.changePercent,
          high24h: instrument.high24h,
          low24h: instrument.low24h,
          rsi14: rsi14[rsi14.length - 1] ?? null,
          ema20: ema20[ema20.length - 1] ?? null,
          ema50: ema50[ema50.length - 1] ?? null,
          candles: candles.slice(-30),
          toolMode: positionOverlay?.side ?? 'none',
        }),
      });
      const data = (await resp.json()) as {
        ok?: boolean;
        analysis?: ChartAnalysisResult;
        error?: string;
      };
      if (!resp.ok || !data.ok || !data.analysis) {
        setAnalysisError(data.error ?? 'Could not run AI chart analysis.');
        return;
      }
      const res = data.analysis;
      setAiAnalysis(res);

      // Draw Support/Resistance lines & Long/Short zone right at the open front of the chart
      setHLines((prev) => [
        ...prev.filter((h) => !h.id.startsWith('ai-')),
        { id: 'ai-sup', price: res.support, color: '#089981', label: 'AI Support' },
        { id: 'ai-res', price: res.resistance, color: '#F23645', label: 'AI Resistance' },
      ]);
      const durationBars = Math.max(14, Math.round(visibleCount * 0.24));
      setPanOffset(-Math.min(futurePaddingMax, Math.max(DEFAULT_FRONT_BARS, durationBars + 6)));
      setPositionOverlay({
        side: res.direction === 'BUY' ? 'long' : 'short',
        entry: res.entry,
        takeProfit: res.takeProfit,
        stopLoss: res.stopLoss,
        anchorTimeIdx: candles.length,
        durationBars,
      });
    } catch {
      setAnalysisError('Network error running AI chart analysis.');
    } finally {
      setAnalyzing(false);
    }
  };

  const resetView = () => {
    setVisibleCount(64);
    setPanOffset(-DEFAULT_FRONT_BARS);
    setPriceScaleFactor(1);
    setPricePanOffset(0);
  };

  const liveUp = (liveCandle?.close ?? instrument.price) >= (liveCandle?.open ?? instrument.price);
  const liveTagColor = liveUp ? '#089981' : '#F23645';

  // Compute Long / Short R:R box metrics
  const posMetrics = useMemo(() => {
    if (!positionOverlay) return null;
    const risk = Math.abs(positionOverlay.entry - positionOverlay.stopLoss);
    const reward = Math.abs(positionOverlay.takeProfit - positionOverlay.entry);
    const rr = risk > 0 ? reward / risk : 0;
    const rewardPct = positionOverlay.entry > 0 ? (reward / positionOverlay.entry) * 100 : 0;
    const riskPct = positionOverlay.entry > 0 ? (risk / positionOverlay.entry) * 100 : 0;
    return { rr, rewardPct, riskPct };
  }, [positionOverlay]);

  return (
    <div className="w-full select-none space-y-2">
      {/* Main TradingView Container: Left Drawing Rail + Full-Space Interactive Superchart */}
      <div className="flex w-full overflow-hidden rounded-lg border border-[#2A2E39] bg-[#131722]">
        {/* TradingView Left Drawing Toolbar */}
        <div className="flex w-10 shrink-0 flex-col items-center gap-1.5 border-r border-[#2A2E39] bg-[#1E222D] py-2.5">
          <button
            type="button"
            onClick={() => setActiveTool('crosshair')}
            title="Crosshair / Pan"
            className={`flex h-7 w-7 items-center justify-center rounded transition-colors ${
              activeTool === 'crosshair'
                ? 'bg-[#2962FF] text-white'
                : 'text-gray-400 hover:bg-white/5 hover:text-white'
            }`}
          >
            <Crosshair className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => setActiveTool('hline')}
            title="Horizontal S/R Line (Click chart)"
            className={`flex h-7 w-7 items-center justify-center rounded transition-colors ${
              activeTool === 'hline'
                ? 'bg-[#2962FF] text-white'
                : 'text-gray-400 hover:bg-white/5 hover:text-white'
            }`}
          >
            <Minus className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => {
              setPendingTrendStart(null);
              setActiveTool('trend');
            }}
            title="Trendline (Click 2 points)"
            className={`flex h-7 w-7 items-center justify-center rounded transition-colors ${
              activeTool === 'trend'
                ? 'bg-[#2962FF] text-white'
                : 'text-gray-400 hover:bg-white/5 hover:text-white'
            }`}
          >
            <MousePointer className="h-3.5 w-3.5" />
          </button>

          <div className="my-1 h-px w-5 bg-[#2A2E39]" />

          <button
            type="button"
            onClick={() => {
              if (positionOverlay?.side === 'long') {
                setPositionOverlay(null);
                setActiveTool('crosshair');
              } else {
                activatePositionTool('long');
              }
            }}
            title="Long Position Tool (Front Risk/Reward)"
            className={`flex h-7 w-7 items-center justify-center rounded transition-colors ${
              positionOverlay?.side === 'long'
                ? 'bg-[#089981] text-white'
                : 'text-gray-400 hover:bg-white/5 hover:text-emerald-400'
            }`}
          >
            <TrendingUp className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => {
              if (positionOverlay?.side === 'short') {
                setPositionOverlay(null);
                setActiveTool('crosshair');
              } else {
                activatePositionTool('short');
              }
            }}
            title="Short Position Tool (Front Risk/Reward)"
            className={`flex h-7 w-7 items-center justify-center rounded transition-colors ${
              positionOverlay?.side === 'short'
                ? 'bg-[#F23645] text-white'
                : 'text-gray-400 hover:bg-white/5 hover:text-rose-400'
            }`}
          >
            <TrendingDown className="h-4 w-4" />
          </button>

          <div className="my-1 h-px w-5 bg-[#2A2E39]" />

          <button
            type="button"
            onClick={() => setVisibleCount((v) => Math.max(16, v - 12))}
            title="Zoom In"
            className="flex h-7 w-7 items-center justify-center rounded text-gray-400 hover:bg-white/5 hover:text-white"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={() => setVisibleCount((v) => Math.min(candles.length, v + 12))}
            title="Zoom Out"
            className="flex h-7 w-7 items-center justify-center rounded text-gray-400 hover:bg-white/5 hover:text-white"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={resetView}
            title="Fit Chart & Show Front"
            className="flex h-7 w-7 items-center justify-center rounded text-gray-400 hover:bg-white/5 hover:text-white"
          >
            <Maximize2 className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={handleAiAnalyze}
            disabled={analyzing}
            title="AI Analyze Chart"
            className="flex h-7 w-7 items-center justify-center rounded bg-[#2962FF]/20 text-[#BBEF1F] hover:bg-[#2962FF] hover:text-white disabled:opacity-50 transition-colors"
          >
            {analyzing ? (
              <RefreshCw className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" />
            )}
          </button>

          {positionOverlay && onApplySetup && (
            <button
              type="button"
              onClick={() =>
                onApplySetup({
                  side: positionOverlay.side === 'long' ? 'BUY' : 'SELL',
                  entry: positionOverlay.entry,
                  stopLoss: positionOverlay.stopLoss,
                  takeProfit: positionOverlay.takeProfit,
                })
              }
              title="Apply Setup to Order Ticket"
              className="flex h-7 w-7 items-center justify-center rounded bg-[#089981]/20 text-emerald-300 hover:bg-[#089981] hover:text-white transition-colors"
            >
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setHLines([]);
              setTrendLines([]);
              setPositionOverlay(null);
              setPendingTrendStart(null);
              setActiveTool('crosshair');
            }}
            title="Remove All Drawings"
            className="flex h-7 w-7 items-center justify-center rounded text-gray-400 hover:bg-white/5 hover:text-rose-400"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* SVG Chart Viewport (Fits full available space) */}
        <div className="flex flex-1 min-w-0 flex-col">
          <div ref={containerRef} className="relative flex-1 min-w-0">
            {/* TradingView Floating OHLCV Legend */}
            <div className="pointer-events-none absolute top-2 left-3 z-10 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]">
              <span className="font-bold text-white">
                {instrument.symbol} · {timeframe}
              </span>
              <span className="font-mono-tabular text-gray-400">
                O <span className="text-gray-200">{activeCandle?.open.toFixed(instrument.decimals)}</span>
              </span>
              <span className="font-mono-tabular text-gray-400">
                H <span className="text-gray-200">{activeCandle?.high.toFixed(instrument.decimals)}</span>
              </span>
              <span className="font-mono-tabular text-gray-400">
                L <span className="text-gray-200">{activeCandle?.low.toFixed(instrument.decimals)}</span>
              </span>
              <span className="font-mono-tabular text-gray-400">
                C{' '}
                <span
                  className={
                    (activeCandle?.close ?? 0) >= (activeCandle?.open ?? 0)
                      ? 'text-[#089981] font-semibold'
                      : 'text-[#F23645] font-semibold'
                  }
                >
                  {activeCandle?.close.toFixed(instrument.decimals)}
                </span>
              </span>
              {showEma20 && activeEma20 !== null && activeEma20 !== undefined && (
                <span className="font-mono-tabular text-[#FF9800]">
                  EMA20 {activeEma20.toFixed(instrument.decimals)}
                </span>
              )}
              {showEma50 && activeEma50 !== null && activeEma50 !== undefined && (
                <span className="font-mono-tabular text-[#2962FF]">
                  EMA50 {activeEma50.toFixed(instrument.decimals)}
                </span>
              )}
              {showRsi && activeRsi !== null && activeRsi !== undefined && (
                <span className="font-mono-tabular text-violet-400">
                  RSI(14) {activeRsi.toFixed(1)}
                </span>
              )}
            </div>

            {openPositionsCount > 0 && onCloseAllPositions && (
              <div className="pointer-events-auto absolute top-2 right-[84px] z-10 flex items-center gap-2 rounded-lg border border-rose-500/40 bg-[#1E222D]/95 px-2.5 py-1 text-[11px] shadow-lg">
                <span className="font-mono-tabular text-gray-300">
                  {openPositionsCount} Open ·{' '}
                  <strong
                    className={
                      openPositionsPnl >= 0 ? 'text-[#089981]' : 'text-[#F23645]'
                    }
                  >
                    {openPositionsPnl >= 0 ? '+' : ''}${openPositionsPnl.toFixed(2)}
                  </strong>
                </span>
                <button
                  type="button"
                  disabled={closingPositions}
                  onClick={onCloseAllPositions}
                  title="Close all open positions in real time"
                  className="inline-flex items-center gap-1 rounded bg-[#F23645] px-2 py-0.5 text-[10px] font-bold text-white hover:bg-[#D92D3B] disabled:opacity-50 transition-colors cursor-pointer"
                >
                  <XCircle className="h-3 w-3" />
                  <span>{closingPositions ? 'Closing...' : 'Close All'}</span>
                </button>
              </div>
            )}

            {activeTool === 'hline' && (
              <div className="pointer-events-none absolute top-9 left-3 z-10 rounded bg-[#2962FF]/85 px-2 py-0.5 text-[10px] font-medium text-white">
                Click chart to place Horizontal Level
              </div>
            )}
            {activeTool === 'trend' && (
              <div className="pointer-events-none absolute top-9 left-3 z-10 rounded bg-[#2962FF]/85 px-2 py-0.5 text-[10px] font-medium text-white">
                {pendingTrendStart ? 'Click end point for Trendline' : 'Click start point for Trendline'}
              </div>
            )}
            {(activeTool === 'long' || activeTool === 'short') && (
              <div className="pointer-events-none absolute top-9 left-3 z-10 rounded bg-[#1E222D]/95 border border-white/15 px-2 py-0.5 text-[10px] font-medium text-gray-200">
                Click anywhere (including front space) to place {activeTool.toUpperCase()} or drag handles directly
              </div>
            )}

            <svg
              ref={svgRef}
              viewBox={`0 0 ${width} ${height}`}
              className={`block w-full touch-none ${
                activeTool === 'hline' || activeTool === 'trend'
                  ? 'cursor-crosshair'
                  : 'cursor-grab active:cursor-grabbing'
              }`}
              onPointerDown={handleSvgPointerDown}
              onPointerMove={handleSvgPointerMove}
              onPointerUp={handleSvgPointerUp}
              onPointerLeave={() => {
                setHoverPos(null);
                dragRef.current = null;
              }}
              onDoubleClick={() => {
                setPriceScaleFactor(1);
                setPricePanOffset(0);
              }}
            >
              <defs>
                <linearGradient id="tvAreaGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#2962FF" stopOpacity="0.35" />
                  <stop offset="100%" stopColor="#2962FF" stopOpacity="0.02" />
                </linearGradient>
                <clipPath id="tvPlotClip">
                  <rect x={padLeft} y={padTop} width={plotW} height={Math.max(1, priceHeight - padTop)} />
                </clipPath>
              </defs>

              {/* Grid: Horizontal Price Levels + Right Y-Axis */}
              {priceLevels.map((lvl, i) => {
                const y = yPrice(lvl);
                return (
                  <g key={`pl-${i}`}>
                    <line
                      x1={padLeft}
                      y1={y}
                      x2={width - padRight}
                      y2={y}
                      stroke="#2A2E39"
                      strokeWidth="0.7"
                      strokeDasharray="2 3"
                    />
                    <text
                      x={width - padRight + 8}
                      y={y + 3.5}
                      fill="#787B86"
                      fontSize="10"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {lvl.toFixed(instrument.decimals)}
                    </text>
                  </g>
                );
              })}

              {/* Grid: Vertical Time Levels + Bottom X-Axis (including Future Front Timestamps) */}
              {timeTicks.map(({ slot, x, label }) => (
                <g key={`xt-${slot}`}>
                  <line
                    x1={x}
                    y1={padTop}
                    x2={x}
                    y2={priceHeight}
                    stroke="#2A2E39"
                    strokeWidth="0.6"
                    strokeDasharray="2 4"
                  />
                  <text
                    x={x}
                    y={priceHeight + 15}
                    textAnchor="middle"
                    fill={slot >= candles.length ? '#94A3B8' : '#787B86'}
                    fontSize="10"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {label}
                  </text>
                </g>
              ))}

              {/* Right Price Axis Divider & Bottom Axis Divider */}
              <line
                x1={width - padRight}
                y1={0}
                x2={width - padRight}
                y2={height}
                stroke="#2A2E39"
                strokeWidth="1"
              />
              <line
                x1={0}
                y1={priceHeight}
                x2={width}
                y2={priceHeight}
                stroke="#2A2E39"
                strokeWidth="1"
              />

              {/* Clipped Plot Area: Candles, Volume, EMAs, Trendlines, Long/Short Overlay */}
              <g clipPath="url(#tvPlotClip)">
                {/* Volume Histogram */}
                {displayedCandles.map((c, i) => {
                  const globalIdx = startIdx + i;
                  const x = xForSlot(globalIdx) - candleW / 2;
                  const topY = yVol(c.volume);
                  const barH = Math.max(1, priceHeight - topY);
                  const up = c.close >= c.open;
                  return (
                    <rect
                      key={`vol-${c.time}-${globalIdx}`}
                      x={x}
                      y={topY}
                      width={candleW}
                      height={barH}
                      fill={up ? 'rgba(8, 153, 129, 0.24)' : 'rgba(242, 54, 69, 0.24)'}
                    />
                  );
                })}

                {/* Bollinger Bands */}
                {showBollinger && bbUpperPath && (
                  <>
                    <path
                      d={bbUpperPath}
                      fill="none"
                      stroke="#00BCD4"
                      strokeWidth="1"
                      strokeDasharray="3 2"
                      opacity={0.75}
                    />
                    <path
                      d={bbLowerPath}
                      fill="none"
                      stroke="#00BCD4"
                      strokeWidth="1"
                      strokeDasharray="3 2"
                      opacity={0.75}
                    />
                  </>
                )}

                {/* Chart Series: Candles / Hollow / Line / Area */}
                {chartStyle === 'line' || chartStyle === 'area' ? (
                  <>
                    {chartStyle === 'area' && priceLinePath && displayedCandles.length > 0 && (
                      <path
                        d={`${priceLinePath} L ${xForSlot(startIdx + displayedCandles.length - 1).toFixed(1)} ${priceHeight} L ${xForSlot(startIdx).toFixed(1)} ${priceHeight} Z`}
                        fill="url(#tvAreaGrad)"
                      />
                    )}
                    {priceLinePath && (
                      <path d={priceLinePath} fill="none" stroke="#2962FF" strokeWidth="2" />
                    )}
                  </>
                ) : (
                  displayedCandles.map((c, i) => {
                    const globalIdx = startIdx + i;
                    const cx = xForSlot(globalIdx);
                    const x = cx - candleW / 2;
                    const up = c.close >= c.open;
                    const color = up ? '#089981' : '#F23645';
                    const yOpen = yPrice(c.open);
                    const yClose = yPrice(c.close);
                    const yHigh = yPrice(c.high);
                    const yLow = yPrice(c.low);
                    const bodyTop = Math.min(yOpen, yClose);
                    const bodyH = Math.max(1.5, Math.abs(yClose - yOpen));
                    const isHollow = chartStyle === 'hollow' && up;

                    return (
                      <g key={`bar-${c.time}-${globalIdx}`}>
                        <line x1={cx} y1={yHigh} x2={cx} y2={yLow} stroke={color} strokeWidth="1.2" />
                        <rect
                          x={x}
                          y={bodyTop}
                          width={candleW}
                          height={bodyH}
                          fill={isHollow ? '#131722' : color}
                          stroke={color}
                          strokeWidth={isHollow ? '1.2' : '0'}
                          rx="0.6"
                        />
                      </g>
                    );
                  })
                )}

                {/* EMA Overlays */}
                {ema20Path && (
                  <path d={ema20Path} fill="none" stroke="#FF9800" strokeWidth="1.5" opacity={0.95} />
                )}
                {ema50Path && (
                  <path d={ema50Path} fill="none" stroke="#2962FF" strokeWidth="1.5" opacity={0.9} />
                )}

                {/* User / AI Horizontal Lines (inside plot) */}
                {hLines.map((hl) => {
                  const y = yPrice(hl.price);
                  if (y < padTop || y > priceHeight) return null;
                  return (
                    <g key={hl.id}>
                      <line
                        x1={padLeft}
                        y1={y}
                        x2={width - padRight}
                        y2={y}
                        stroke={hl.color}
                        strokeWidth="1.2"
                        strokeDasharray="5 3"
                      />
                      {hl.label && (
                        <text
                          x={padLeft + 8}
                          y={y - 4}
                          fill={hl.color}
                          fontSize="10"
                          fontWeight="600"
                          fontFamily="JetBrains Mono, monospace"
                        >
                          {hl.label} ({hl.price.toFixed(instrument.decimals)})
                        </text>
                      )}
                    </g>
                  );
                })}

                {/* User Trendlines */}
                {trendLines.map((tl) => {
                  const x1 = xForSlot(tl.idx1);
                  const y1 = yPrice(tl.price1);
                  const x2 = xForSlot(tl.idx2);
                  const y2 = yPrice(tl.price2);
                  return (
                    <g key={tl.id}>
                      <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#2962FF" strokeWidth="1.8" />
                      <circle cx={x1} cy={y1} r="3" fill="#2962FF" />
                      <circle cx={x2} cy={y2} r="3" fill="#2962FF" />
                    </g>
                  );
                })}

                {/* TradingView Interactive Long / Short Risk-Reward Overlay (Movable to Front + Resizable) */}
                {positionOverlay &&
                  posMetrics &&
                  (() => {
                    const boxLeft = xForSlot(positionOverlay.anchorTimeIdx) - stepX / 2;
                    const boxW = Math.max(48, positionOverlay.durationBars * stepX);
                    const entryY = yPrice(positionOverlay.entry);
                    const tpY = yPrice(positionOverlay.takeProfit);
                    const slY = yPrice(positionOverlay.stopLoss);

                    const profitTop = Math.min(entryY, tpY);
                    const profitH = Math.max(8, Math.abs(tpY - entryY));
                    const lossTop = Math.min(entryY, slY);
                    const lossH = Math.max(8, Math.abs(slY - entryY));

                    return (
                      <g>
                        {/* Draggable Body Area (Move setup horizontally into front or vertically) */}
                        <g
                          className="cursor-move"
                          onPointerDown={(ev) => {
                            ev.stopPropagation();
                            const pt = getSvgCoords(ev.clientX, ev.clientY);
                            if (!pt) return;
                            svgRef.current?.setPointerCapture(ev.pointerId);
                            dragRef.current = {
                              type: 'pos-move',
                              startX: pt.x,
                              startY: pt.y,
                              startAnchor: positionOverlay.anchorTimeIdx,
                              startEntry: positionOverlay.entry,
                              startTp: positionOverlay.takeProfit,
                              startSl: positionOverlay.stopLoss,
                            };
                          }}
                        >
                          {/* Profit Zone (Green) */}
                          <rect
                            x={boxLeft}
                            y={profitTop}
                            width={boxW}
                            height={profitH}
                            fill="rgba(8, 153, 129, 0.24)"
                            stroke="#089981"
                            strokeWidth="1"
                          />
                          {/* Stop-Loss Zone (Red) */}
                          <rect
                            x={boxLeft}
                            y={lossTop}
                            width={boxW}
                            height={lossH}
                            fill="rgba(242, 54, 69, 0.24)"
                            stroke="#F23645"
                            strokeWidth="1"
                          />
                          {/* Entry Divider Line */}
                          <line
                            x1={boxLeft}
                            y1={entryY}
                            x2={boxLeft + boxW}
                            y2={entryY}
                            stroke="#D1D4DC"
                            strokeWidth="1.4"
                          />

                          {/* Labels */}
                          <text
                            x={boxLeft + 8}
                            y={tpY + (positionOverlay.side === 'long' ? 14 : -6)}
                            fill="#6EE7B7"
                            fontSize="10"
                            fontWeight="600"
                            fontFamily="JetBrains Mono, monospace"
                          >
                            TP {positionOverlay.takeProfit.toFixed(instrument.decimals)} (+
                            {posMetrics.rewardPct.toFixed(2)}%)
                          </text>

                          <rect
                            x={boxLeft + boxW / 2 - 58}
                            y={entryY - 10}
                            width={116}
                            height={20}
                            rx="4"
                            fill="#1E222D"
                            stroke="#434651"
                          />
                          <text
                            x={boxLeft + boxW / 2}
                            y={entryY + 3.5}
                            textAnchor="middle"
                            fill="#FFFFFF"
                            fontSize="10"
                            fontWeight="700"
                            fontFamily="JetBrains Mono, monospace"
                          >
                            {positionOverlay.side.toUpperCase()} · R:R {posMetrics.rr.toFixed(2)}
                          </text>

                          <text
                            x={boxLeft + 8}
                            y={slY + (positionOverlay.side === 'long' ? -6 : 14)}
                            fill="#FDA4AF"
                            fontSize="10"
                            fontWeight="600"
                            fontFamily="JetBrains Mono, monospace"
                          >
                            SL {positionOverlay.stopLoss.toFixed(instrument.decimals)} (-
                            {posMetrics.riskPct.toFixed(2)}%)
                          </text>
                        </g>

                        {/* Right-Edge Width Resize Grip */}
                        <rect
                          x={boxLeft + boxW - 4}
                          y={Math.min(profitTop, lossTop)}
                          width={8}
                          height={Math.max(20, Math.abs(tpY - slY))}
                          fill="transparent"
                          className="cursor-ew-resize"
                          onPointerDown={(ev) => {
                            ev.stopPropagation();
                            svgRef.current?.setPointerCapture(ev.pointerId);
                            dragRef.current = { type: 'pos-width', boxLeft };
                          }}
                        />

                        {/* Draggable Vertical Handle Grips (TP / Entry / SL) */}
                        <circle
                          cx={boxLeft + boxW}
                          cy={tpY}
                          r="5"
                          fill="#089981"
                          stroke="#FFFFFF"
                          strokeWidth="1.5"
                          className="cursor-ns-resize"
                          onPointerDown={(ev) => {
                            ev.stopPropagation();
                            svgRef.current?.setPointerCapture(ev.pointerId);
                            dragRef.current = { type: 'pos-handle', handle: 'tp' };
                          }}
                        />
                        <circle
                          cx={boxLeft}
                          cy={entryY}
                          r="5"
                          fill="#2962FF"
                          stroke="#FFFFFF"
                          strokeWidth="1.5"
                          className="cursor-ns-resize"
                          onPointerDown={(ev) => {
                            ev.stopPropagation();
                            svgRef.current?.setPointerCapture(ev.pointerId);
                            dragRef.current = { type: 'pos-handle', handle: 'entry' };
                          }}
                        />
                        <circle
                          cx={boxLeft + boxW}
                          cy={slY}
                          r="5"
                          fill="#F23645"
                          stroke="#FFFFFF"
                          strokeWidth="1.5"
                          className="cursor-ns-resize"
                          onPointerDown={(ev) => {
                            ev.stopPropagation();
                            svgRef.current?.setPointerCapture(ev.pointerId);
                            dragRef.current = { type: 'pos-handle', handle: 'sl' };
                          }}
                        />
                      </g>
                    );
                  })()}
              </g>

              {/* Right Y-Axis Tags for Horizontal S/R Lines */}
              {hLines.map((hl) => {
                const y = yPrice(hl.price);
                if (y < padTop || y > priceHeight) return null;
                return (
                  <g key={`hl-tag-${hl.id}`}>
                    <rect
                      x={width - padRight + 2}
                      y={y - 9}
                      width={70}
                      height={18}
                      rx="3"
                      fill={hl.color}
                    />
                    <text
                      x={width - padRight + 37}
                      y={y + 3.5}
                      textAnchor="middle"
                      fill="#FFFFFF"
                      fontSize="9.5"
                      fontWeight="600"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {hl.price.toFixed(instrument.decimals)}
                    </text>
                  </g>
                );
              })}

              {/* Right Y-Axis Price Tags for Long/Short TP, Entry, and SL */}
              {positionOverlay &&
                [
                  { val: positionOverlay.takeProfit, bg: '#089981' },
                  { val: positionOverlay.entry, bg: '#2962FF' },
                  { val: positionOverlay.stopLoss, bg: '#F23645' },
                ].map((tag, idx) => {
                  const y = yPrice(tag.val);
                  if (y < padTop || y > priceHeight) return null;
                  return (
                    <g key={`pos-axis-${idx}`}>
                      <rect
                        x={width - padRight + 2}
                        y={y - 9}
                        width={70}
                        height={18}
                        rx="3"
                        fill={tag.bg}
                      />
                      <text
                        x={width - padRight + 37}
                        y={y + 3.5}
                        textAnchor="middle"
                        fill="#FFFFFF"
                        fontSize="9.5"
                        fontWeight="600"
                        fontFamily="JetBrains Mono, monospace"
                      >
                        {tag.val.toFixed(instrument.decimals)}
                      </text>
                    </g>
                  );
                })}

              {/* Live Moving Price Line (extends across front space to right price axis) & Badge */}
              {liveCandle &&
                (() => {
                  const lastY = Math.max(
                    padTop,
                    Math.min(priceHeight - 10, yPrice(liveCandle.close))
                  );
                  return (
                    <g>
                      <line
                        x1={padLeft}
                        y1={lastY}
                        x2={width - padRight}
                        y2={lastY}
                        stroke={liveTagColor}
                        strokeWidth="1"
                        strokeDasharray="3 3"
                        opacity={0.85}
                      />
                      <rect
                        x={width - padRight + 2}
                        y={lastY - 10}
                        width={70}
                        height={28}
                        rx="3"
                        fill={liveTagColor}
                      />
                      <text
                        x={width - padRight + 37}
                        y={lastY + 2}
                        textAnchor="middle"
                        fill="#FFFFFF"
                        fontSize="10"
                        fontWeight="700"
                        fontFamily="JetBrains Mono, monospace"
                      >
                        {liveCandle.close.toFixed(instrument.decimals)}
                      </text>
                      <text
                        x={width - padRight + 37}
                        y={lastY + 13}
                        textAnchor="middle"
                        fill="rgba(255,255,255,0.88)"
                        fontSize="8.5"
                        fontFamily="JetBrains Mono, monospace"
                      >
                        00:{String(countdownSec).padStart(2, '0')}
                      </text>
                    </g>
                  );
                })()}

              {/* Crosshair & Dynamic Axis Labels (supports empty front slots too) */}
              {hoverPos && (
                <g pointerEvents="none">
                  <line
                    x1={hoverPos.x}
                    y1={padTop}
                    x2={hoverPos.x}
                    y2={priceHeight}
                    stroke="#787B86"
                    strokeWidth="0.8"
                    strokeDasharray="3 3"
                  />
                  <line
                    x1={padLeft}
                    y1={hoverPos.y}
                    x2={width - padRight}
                    y2={hoverPos.y}
                    stroke="#787B86"
                    strokeWidth="0.8"
                    strokeDasharray="3 3"
                  />
                  {/* Crosshair Y-axis price pill */}
                  <rect
                    x={width - padRight + 2}
                    y={hoverPos.y - 9}
                    width={70}
                    height={18}
                    rx="3"
                    fill="#363A45"
                  />
                  <text
                    x={width - padRight + 37}
                    y={hoverPos.y + 3.5}
                    textAnchor="middle"
                    fill="#FFFFFF"
                    fontSize="9.5"
                    fontWeight="600"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {hoverPos.price.toFixed(instrument.decimals)}
                  </text>
                  {/* Crosshair X-axis time label */}
                  {(() => {
                    const slotLbl = getLabelForSlot(hoverPos.slot);
                    if (!slotLbl) return null;
                    const clampedX = Math.max(
                      padLeft + 28,
                      Math.min(width - padRight - 28, hoverPos.x)
                    );
                    return (
                      <>
                        <rect
                          x={clampedX - 28}
                          y={priceHeight + 2}
                          width={56}
                          height={18}
                          rx="3"
                          fill="#363A45"
                        />
                        <text
                          x={clampedX}
                          y={priceHeight + 14}
                          textAnchor="middle"
                          fill="#FFFFFF"
                          fontSize="9.5"
                          fontWeight="600"
                          fontFamily="JetBrains Mono, monospace"
                        >
                          {slotLbl}
                        </text>
                      </>
                    );
                  })()}
                </g>
              )}

              {/* RSI Subchart */}
              {showRsi && (
                <g transform={`translate(0, ${rsiTop})`}>
                  <rect
                    x={padLeft}
                    y={0}
                    width={plotW}
                    height={rsiHeight}
                    fill="#0E121B"
                    rx="4"
                    stroke="#2A2E39"
                  />
                  <line
                    x1={padLeft}
                    y1={rsiHeight * 0.3}
                    x2={width - padRight}
                    y2={rsiHeight * 0.3}
                    stroke="rgba(242, 54, 69, 0.28)"
                    strokeDasharray="2 2"
                  />
                  <line
                    x1={padLeft}
                    y1={rsiHeight * 0.7}
                    x2={width - padRight}
                    y2={rsiHeight * 0.7}
                    stroke="rgba(8, 153, 129, 0.28)"
                    strokeDasharray="2 2"
                  />
                  {rsiPath && (
                    <path
                      d={rsiPath.replace(
                        /([ML])\s+([\d.]+)\s+([\d.]+)/g,
                        (_m, cmd, x, y) => `${cmd} ${x} ${(Number(y) - rsiTop).toFixed(1)}`
                      )}
                      fill="none"
                      stroke="#A78BFA"
                      strokeWidth="1.5"
                    />
                  )}
                  <text
                    x={padLeft + 8}
                    y={14}
                    fill="#9CA3AF"
                    fontSize="10"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    RSI(14): {activeRsi?.toFixed(1) ?? '—'}
                  </text>
                </g>
              )}
            </svg>
          </div>
        </div>
      </div>

      {/* AI Chart Analysis Card */}
      {analysisError && (
        <div className="rounded-lg border border-rose-500/30 bg-rose-950/30 px-3 py-2 text-xs text-rose-200">
          {analysisError}
        </div>
      )}

      {aiAnalysis && (
        <div className="rounded-lg border border-[#2962FF]/40 bg-[#1E222D] p-3.5 text-xs space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-bold text-white">
              <Activity className="h-4 w-4 text-[#2962FF]" />
              <span>
                LUMA Multi-Agent Chart Analysis · {aiAnalysis.symbol} ({aiAnalysis.timeframe}) ·{' '}
                <span
                  className={
                    aiAnalysis.bias === 'BULLISH'
                      ? 'text-[#089981]'
                      : aiAnalysis.bias === 'BEARISH'
                        ? 'text-[#F23645]'
                        : 'text-amber-300'
                  }
                >
                  {aiAnalysis.bias} ({aiAnalysis.confidence}%)
                </span>
              </span>
            </div>
            <div className="flex items-center gap-2">
              {onApplySetup && (
                <button
                  type="button"
                  onClick={() =>
                    onApplySetup({
                      side: aiAnalysis.direction,
                      entry: aiAnalysis.entry,
                      stopLoss: aiAnalysis.stopLoss,
                      takeProfit: aiAnalysis.takeProfit,
                    })
                  }
                  className="rounded bg-[#089981] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#07826D]"
                >
                  Load {aiAnalysis.direction === 'BUY' ? 'Long' : 'Short'} to Ticket
                </button>
              )}
              <button
                type="button"
                onClick={() => setAiAnalysis(null)}
                className="text-gray-400 hover:text-white px-1"
                aria-label="Close analysis"
              >
                ✕
              </button>
            </div>
          </div>

          <p className="text-gray-200 leading-relaxed">{aiAnalysis.summary}</p>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 pt-1">
            {aiAnalysis.agentNotes.map((n) => (
              <div
                key={n.agent}
                className="rounded-md border border-[#2A2E39] bg-[#131722] px-2.5 py-1.5"
              >
                <div className="text-[10px] font-bold text-gray-400">{n.agent}</div>
                <div className="mt-0.5 font-mono-tabular text-[11px] text-gray-200">{n.note}</div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

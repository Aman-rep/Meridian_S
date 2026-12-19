import React, { useEffect, useMemo, useRef, useState } from 'react';
import { RotateCcw, ZoomIn, ZoomOut } from 'lucide-react';
import { formatAxisTime, formatCandleTime, formatCompactNumber, formatPrice } from '../lib/markets';
import { Candle, MarketAnalysis, Timeframe } from '../lib/types';

type SubPanelMode = 'rsi' | 'macd' | 'volume';

interface MarketChartProps {
  candles: Candle[];
  analysis: MarketAnalysis;
  timeframe: Timeframe;
  decimals: number;
  displaySymbol: string;
  useOptimalPlan?: boolean;
}

interface OverlayState {
  ema: boolean;
  bollinger: boolean;
  levels: boolean;
  markers: boolean;
}

export function MarketChart({
  candles,
  analysis,
  timeframe,
  decimals,
  displaySymbol,
  useOptimalPlan = false,
}: MarketChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [subPanel, setSubPanel] = useState<SubPanelMode>('rsi');
  const [overlays, setOverlays] = useState<OverlayState>({
    ema: true,
    bollinger: false,
    levels: true,
    markers: true,
  });

  // Visible window defined by bar count & offset from right edge (0 = pinned to latest bar)
  const [visibleCount, setVisibleCount] = useState<number>(110);
  const [rightOffset, setRightOffset] = useState<number>(0);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [chartSize, setChartSize] = useState<{ width: number; height: number }>({
    width: 900,
    height: 460,
  });

  const dragRef = useRef<{ active: boolean; startX: number; startOffset: number }>({
    active: false,
    startX: 0,
    startOffset: 0,
  });

  // Reset pan when switching symbol/timeframe candle set length meaningfully
  useEffect(() => {
    setRightOffset(0);
    setVisibleCount((prev) => Math.min(Math.max(prev, 60), Math.max(candles.length, 60)));
    setHoverIdx(null);
  }, [displaySymbol, timeframe, candles.length > 0 ? candles[0].time : 0]);

  // Responsive ResizeObserver
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0) {
        const height = rect.width < 640 ? 380 : 470;
        setChartSize({ width: Math.floor(rect.width), height });
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const clampedVisibleCount = Math.min(Math.max(25, visibleCount), Math.max(25, candles.length));
  const maxRightOffset = Math.max(0, candles.length - clampedVisibleCount);
  const safeRightOffset = Math.min(Math.max(0, rightOffset), maxRightOffset);
  const endIdx = candles.length - safeRightOffset;
  const startIdx = Math.max(0, endIdx - clampedVisibleCount);

  const markerByIndex = useMemo(() => {
    const map = new Map<number, MarketAnalysis['markers'][number]>();
    for (const m of analysis.markers) {
      map.set(m.index, m);
    }
    return map;
  }, [analysis.markers]);

  // Draw chart on DPR-scaled HTML5 canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || candles.length === 0) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = chartSize.width;
    const height = chartSize.height;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, width, height);

    // Background
    ctx.fillStyle = '#0B0F14';
    ctx.fillRect(0, 0, width, height);

    const padLeft = 12;
    const padRight = width < 520 ? 78 : 92;
    const padTop = 18;
    const padBottom = 26;
    const subGap = 14;
    const plotWidth = Math.max(100, width - padLeft - padRight);
    const totalInnerH = Math.max(200, height - padTop - padBottom - subGap);
    const mainHeight = Math.round(totalInnerH * 0.72);
    const subTop = padTop + mainHeight + subGap;
    const subHeight = totalInnerH - mainHeight;

    const slice = candles.slice(startIdx, endIdx);
    if (slice.length === 0) return;

    const slotWidth = plotWidth / slice.length;
    const candleWidth = Math.max(2, Math.min(12, slotWidth * 0.66));

    // Calculate price Y bounds across candles + visible overlays
    let minPrice = Infinity;
    let maxPrice = -Infinity;
    for (let i = startIdx; i < endIdx; i++) {
      const c = candles[i];
      if (c.low < minPrice) minPrice = c.low;
      if (c.high > maxPrice) maxPrice = c.high;

      if (overlays.ema) {
        const e21 = analysis.series.ema21[i];
        const e50 = analysis.series.ema50[i];
        if (e21 !== null) {
          minPrice = Math.min(minPrice, e21);
          maxPrice = Math.max(maxPrice, e21);
        }
        if (e50 !== null) {
          minPrice = Math.min(minPrice, e50);
          maxPrice = Math.max(maxPrice, e50);
        }
      }
      if (overlays.bollinger) {
        const up = analysis.series.bbUpper[i];
        const lo = analysis.series.bbLower[i];
        if (up !== null) maxPrice = Math.max(maxPrice, up);
        if (lo !== null) minPrice = Math.min(minPrice, lo);
      }
    }

    // Include active trade plan SL / TP levels when viewing latest bars
    const tp = analysis.tradePlan;
    const opt = analysis.optimalSlTp;
    const drawOptimalLevels = Boolean(overlays.levels && useOptimalPlan && opt && safeRightOffset < 35);
    const drawStandardLevels = Boolean(
      overlays.levels && !drawOptimalLevels && tp && safeRightOffset < 35 && tp.action !== 'NEUTRAL',
    );
    const showActiveLevels = drawOptimalLevels || drawStandardLevels;

    if (drawOptimalLevels && opt) {
      minPrice = Math.min(minPrice, opt.stopLoss, opt.takeProfit);
      maxPrice = Math.max(maxPrice, opt.stopLoss, opt.takeProfit);
    } else if (drawStandardLevels && tp) {
      minPrice = Math.min(minPrice, tp.stopLoss, tp.tp1, tp.tp2);
      maxPrice = Math.max(maxPrice, tp.stopLoss, tp.tp1, tp.tp2);
    }

    if (!Number.isFinite(minPrice) || !Number.isFinite(maxPrice) || maxPrice <= minPrice) {
      minPrice = candles[endIdx - 1].close * 0.98;
      maxPrice = candles[endIdx - 1].close * 1.02;
    }

    const padding = (maxPrice - minPrice) * 0.08;
    minPrice -= padding;
    maxPrice += padding;

    const priceToY = (p: number) =>
      padTop + ((maxPrice - p) / (maxPrice - minPrice)) * mainHeight;
    const idxToX = (globalIdx: number) =>
      padLeft + (globalIdx - startIdx + 0.5) * slotWidth;

    // Reserve Y bands for colored price-axis callout tags so background grid labels never collide
    const reservedLabelYs: number[] = [priceToY(candles[candles.length - 1].close)];
    if (drawOptimalLevels && opt) {
      reservedLabelYs.push(priceToY(opt.stopLoss), priceToY(opt.takeProfit));
    } else if (drawStandardLevels && tp) {
      reservedLabelYs.push(priceToY(tp.stopLoss), priceToY(tp.tp1), priceToY(tp.tp2));
    }

    // Grid lines (main panel)
    ctx.strokeStyle = '#18202B';
    ctx.lineWidth = 1;
    ctx.font = '11px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';

    const yTicks = 5;
    for (let t = 0; t <= yTicks; t++) {
      const ratio = t / yTicks;
      const y = padTop + ratio * mainHeight;
      const val = maxPrice - ratio * (maxPrice - minPrice);

      ctx.beginPath();
      ctx.moveTo(padLeft, Math.round(y) + 0.5);
      ctx.lineTo(width - padRight, Math.round(y) + 0.5);
      ctx.stroke();

      const collides = reservedLabelYs.some((ry) => Math.abs(ry - y) < 16);
      if (!collides) {
        ctx.fillStyle = '#64748B';
        ctx.fillText(formatPrice(val, decimals), width - padRight + 8, y);
      }
    }

    // Subtle vertical time grid
    const xLabelCount = width < 520 ? 4 : 6;
    const xStep = Math.max(1, Math.floor(slice.length / xLabelCount));
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    for (let k = 0; k < slice.length; k += xStep) {
      const gi = startIdx + k;
      const x = Math.round(idxToX(gi)) + 0.5;
      ctx.strokeStyle = '#141B25';
      ctx.beginPath();
      ctx.moveTo(x, padTop);
      ctx.lineTo(x, padTop + mainHeight);
      ctx.stroke();

      ctx.strokeStyle = '#141B25';
      ctx.beginPath();
      ctx.moveTo(x, subTop);
      ctx.lineTo(x, subTop + subHeight);
      ctx.stroke();

      ctx.fillStyle = '#64748B';
      ctx.fillText(formatAxisTime(candles[gi].time, timeframe), x, subTop + subHeight + 7);
    }

    // Divider line between main and sub-panel
    ctx.strokeStyle = '#1E2733';
    ctx.beginPath();
    ctx.moveTo(padLeft, subTop - subGap / 2 + 0.5);
    ctx.lineTo(width - padRight, subTop - subGap / 2 + 0.5);
    ctx.stroke();

    // Bollinger Bands shaded fill
    if (overlays.bollinger) {
      ctx.save();
      ctx.beginPath();
      let started = false;
      const lowerPoints: { x: number; y: number }[] = [];
      for (let i = startIdx; i < endIdx; i++) {
        const up = analysis.series.bbUpper[i];
        const lo = analysis.series.bbLower[i];
        if (up === null || lo === null) continue;
        const x = idxToX(i);
        if (!started) {
          ctx.moveTo(x, priceToY(up));
          started = true;
        } else {
          ctx.lineTo(x, priceToY(up));
        }
        lowerPoints.push({ x, y: priceToY(lo) });
      }
      if (started && lowerPoints.length > 0) {
        for (let j = lowerPoints.length - 1; j >= 0; j--) {
          ctx.lineTo(lowerPoints[j].x, lowerPoints[j].y);
        }
        ctx.closePath();
        ctx.fillStyle = 'rgba(59, 130, 246, 0.08)';
        ctx.fill();
      }
      ctx.restore();

      const drawLine = (vals: (number | null)[], color: string, lineWidth = 1) => {
        ctx.strokeStyle = color;
        ctx.lineWidth = lineWidth;
        ctx.beginPath();
        let active = false;
        for (let i = startIdx; i < endIdx; i++) {
          const v = vals[i];
          if (v === null) {
            active = false;
            continue;
          }
          const x = idxToX(i);
          const y = priceToY(v);
          if (!active) {
            ctx.moveTo(x, y);
            active = true;
          } else {
            ctx.lineTo(x, y);
          }
        }
        ctx.stroke();
      };
      drawLine(analysis.series.bbUpper, 'rgba(96, 165, 250, 0.45)', 1);
      drawLine(analysis.series.bbMiddle, 'rgba(148, 163, 184, 0.4)', 1);
      drawLine(analysis.series.bbLower, 'rgba(96, 165, 250, 0.45)', 1);
    }

    // Active Trade Plan horizontal levels (Entry band, Stop Loss, TP)
    if (showActiveLevels) {
      const levelStartX = Math.max(padLeft, idxToX(Math.max(startIdx, candles.length - 36)));
      const levelEndX = width - padRight;

      const drawLevelLine = (price: number, color: string, label: string, dash: number[] = [4, 4]) => {
        const y = priceToY(price);
        if (y < padTop || y > padTop + mainHeight) return;
        ctx.save();
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.25;
        ctx.setLineDash(dash);
        ctx.beginPath();
        ctx.moveTo(levelStartX, y);
        ctx.lineTo(levelEndX, y);
        ctx.stroke();
        ctx.restore();

        // Clean right-axis tag
        ctx.font = '600 10px "JetBrains Mono", monospace';
        ctx.fillStyle = color;
        ctx.fillRect(levelEndX + 2, y - 8, padRight - 4, 16);
        ctx.fillStyle = '#0B0F14';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, levelEndX + 6, y);
      };

      if (drawOptimalLevels && opt) {
        if (tp) {
          const yEntryTop = priceToY(tp.entryHigh);
          const yEntryBot = priceToY(tp.entryLow);
          ctx.fillStyle =
            opt.projectedAction === 'LONG' ? 'rgba(16, 185, 129, 0.14)' : 'rgba(244, 63, 94, 0.14)';
          ctx.fillRect(
            levelStartX,
            Math.min(yEntryTop, yEntryBot),
            levelEndX - levelStartX,
            Math.max(3, Math.abs(yEntryBot - yEntryTop)),
          );
        }
        drawLevelLine(opt.stopLoss, '#F43F5E', `SL ${formatPrice(opt.stopLoss, decimals)}`);
        drawLevelLine(opt.takeProfit, '#10B981', `TP ${formatPrice(opt.takeProfit, decimals)}`, [3, 3]);
      } else if (drawStandardLevels && tp) {
        // Entry zone band
        const yEntryTop = priceToY(tp.entryHigh);
        const yEntryBot = priceToY(tp.entryLow);
        ctx.fillStyle =
          tp.action === 'LONG' ? 'rgba(16, 185, 129, 0.14)' : 'rgba(244, 63, 94, 0.14)';
        ctx.fillRect(
          levelStartX,
          Math.min(yEntryTop, yEntryBot),
          levelEndX - levelStartX,
          Math.max(3, Math.abs(yEntryBot - yEntryTop)),
        );
        drawLevelLine(tp.stopLoss, '#F43F5E', `SL ${formatPrice(tp.stopLoss, decimals)}`);
        drawLevelLine(tp.tp1, '#10B981', `TP1 ${formatPrice(tp.tp1, decimals)}`, [3, 3]);
        drawLevelLine(tp.tp2, '#34D399', `TP2 ${formatPrice(tp.tp2, decimals)}`, [2, 4]);
      }
    }

    // Draw Candlesticks
    for (let i = startIdx; i < endIdx; i++) {
      const c = candles[i];
      const x = idxToX(i);
      const isBull = c.close >= c.open;
      const color = isBull ? '#10B981' : '#F43F5E';

      const yHigh = priceToY(c.high);
      const yLow = priceToY(c.low);
      const yOpen = priceToY(c.open);
      const yClose = priceToY(c.close);

      // Wick
      ctx.strokeStyle = color;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(Math.round(x) + 0.5, yHigh);
      ctx.lineTo(Math.round(x) + 0.5, yLow);
      ctx.stroke();

      // Body
      const bodyTop = Math.min(yOpen, yClose);
      const bodyH = Math.max(1.5, Math.abs(yClose - yOpen));
      ctx.fillStyle = color;
      ctx.fillRect(x - candleWidth / 2, bodyTop, candleWidth, bodyH);
    }

    // EMA lines
    if (overlays.ema) {
      const drawEma = (seriesArr: (number | null)[], color: string, lineWidth = 1.4) => {
        ctx.strokeStyle = color;
        ctx.lineWidth = lineWidth;
        ctx.beginPath();
        let active = false;
        for (let i = startIdx; i < endIdx; i++) {
          const v = seriesArr[i];
          if (v === null) {
            active = false;
            continue;
          }
          const x = idxToX(i);
          const y = priceToY(v);
          if (!active) {
            ctx.moveTo(x, y);
            active = true;
          } else {
            ctx.lineTo(x, y);
          }
        }
        ctx.stroke();
      };
      drawEma(analysis.series.ema21, '#38BDF8', 1.5);
      drawEma(analysis.series.ema50, '#F59E0B', 1.4);
      drawEma(analysis.series.ema200, '#A78BFA', 1.35);
    }

    // Historical LONG / SHORT entry markers
    if (overlays.markers) {
      for (const m of analysis.markers) {
        if (m.index < startIdx || m.index >= endIdx) continue;
        const x = idxToX(m.index);
        const c = candles[m.index];
        if (m.action === 'LONG') {
          const y = Math.min(padTop + mainHeight - 10, priceToY(c.low) + 12);
          ctx.fillStyle = '#10B981';
          ctx.beginPath();
          ctx.moveTo(x, y - 7);
          ctx.lineTo(x - 5.5, y + 3);
          ctx.lineTo(x + 5.5, y + 3);
          ctx.closePath();
          ctx.fill();
        } else {
          const y = Math.max(padTop + 10, priceToY(c.high) - 12);
          ctx.fillStyle = '#F43F5E';
          ctx.beginPath();
          ctx.moveTo(x, y + 7);
          ctx.lineTo(x - 5.5, y - 3);
          ctx.lineTo(x + 5.5, y - 3);
          ctx.closePath();
          ctx.fill();
        }
      }
    }

    // Current price horizontal line & axis label
    const lastBar = candles[candles.length - 1];
    const lastY = priceToY(lastBar.close);
    if (lastY >= padTop && lastY <= padTop + mainHeight) {
      const priceColor = lastBar.close >= lastBar.open ? '#10B981' : '#F43F5E';
      ctx.save();
      ctx.strokeStyle = priceColor;
      ctx.globalAlpha = 0.55;
      ctx.setLineDash([2, 3]);
      ctx.beginPath();
      ctx.moveTo(padLeft, lastY);
      ctx.lineTo(width - padRight, lastY);
      ctx.stroke();
      ctx.restore();

      ctx.fillStyle = '#E2E8F0';
      ctx.fillRect(width - padRight + 2, lastY - 9, padRight - 4, 18);
      ctx.fillStyle = '#0B0F14';
      ctx.font = '600 10.5px "JetBrains Mono", monospace';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(formatPrice(lastBar.close, decimals), width - padRight + 6, lastY);
    }

    // === Sub-Panel Rendering ===
    ctx.font = '10px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';

    if (subPanel === 'rsi') {
      const rsiToY = (v: number) => subTop + ((100 - v) / 100) * subHeight;

      // 30-70 band shading
      ctx.fillStyle = 'rgba(148, 163, 184, 0.05)';
      ctx.fillRect(padLeft, rsiToY(70), plotWidth, rsiToY(30) - rsiToY(70));

      [70, 50, 30].forEach((lvl) => {
        const y = rsiToY(lvl);
        ctx.save();
        ctx.strokeStyle = lvl === 50 ? '#1E2733' : '#2C3849';
        ctx.setLineDash(lvl === 50 ? [2, 4] : [3, 3]);
        ctx.beginPath();
        ctx.moveTo(padLeft, y);
        ctx.lineTo(width - padRight, y);
        ctx.stroke();
        ctx.restore();

        ctx.fillStyle = '#64748B';
        ctx.fillText(String(lvl), width - padRight + 8, y);
      });

      ctx.strokeStyle = '#60A5FA';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      let started = false;
      for (let i = startIdx; i < endIdx; i++) {
        const v = analysis.series.rsi14[i];
        if (v === null) {
          started = false;
          continue;
        }
        const x = idxToX(i);
        const y = rsiToY(v);
        if (!started) {
          ctx.moveTo(x, y);
          started = true;
        } else {
          ctx.lineTo(x, y);
        }
      }
      ctx.stroke();

      ctx.fillStyle = '#94A3B8';
      ctx.fillText('RSI (14)', padLeft + 4, subTop + 8);
    } else if (subPanel === 'macd') {
      let maxAbs = 1e-6;
      for (let i = startIdx; i < endIdx; i++) {
        const m = analysis.series.macdLine[i];
        const s = analysis.series.macdSignal[i];
        const h = analysis.series.macdHistogram[i];
        if (m !== null) maxAbs = Math.max(maxAbs, Math.abs(m));
        if (s !== null) maxAbs = Math.max(maxAbs, Math.abs(s));
        if (h !== null) maxAbs = Math.max(maxAbs, Math.abs(h));
      }
      const zeroY = subTop + subHeight / 2;
      const macdToY = (v: number) => zeroY - (v / (maxAbs * 1.15)) * (subHeight / 2);

      ctx.strokeStyle = '#243040';
      ctx.beginPath();
      ctx.moveTo(padLeft, zeroY);
      ctx.lineTo(width - padRight, zeroY);
      ctx.stroke();

      // Histogram bars
      for (let i = startIdx; i < endIdx; i++) {
        const h = analysis.series.macdHistogram[i];
        if (h === null) continue;
        const x = idxToX(i);
        const y = macdToY(h);
        ctx.fillStyle = h >= 0 ? 'rgba(16, 185, 129, 0.55)' : 'rgba(244, 63, 94, 0.55)';
        ctx.fillRect(x - candleWidth / 2, Math.min(zeroY, y), candleWidth, Math.max(1, Math.abs(y - zeroY)));
      }

      const drawMacdLine = (arr: (number | null)[], color: string) => {
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        let active = false;
        for (let i = startIdx; i < endIdx; i++) {
          const v = arr[i];
          if (v === null) {
            active = false;
            continue;
          }
          const x = idxToX(i);
          const y = macdToY(v);
          if (!active) {
            ctx.moveTo(x, y);
            active = true;
          } else {
            ctx.lineTo(x, y);
          }
        }
        ctx.stroke();
      };
      drawMacdLine(analysis.series.macdLine, '#38BDF8');
      drawMacdLine(analysis.series.macdSignal, '#F59E0B');

      ctx.fillStyle = '#64748B';
      ctx.fillText(maxAbs.toPrecision(2), width - padRight + 8, subTop + 10);
      ctx.fillText('0', width - padRight + 8, zeroY);
      ctx.fillStyle = '#94A3B8';
      ctx.fillText('MACD (12, 26, 9)', padLeft + 4, subTop + 8);
    } else {
      let maxVol = 1;
      for (let i = startIdx; i < endIdx; i++) {
        if (candles[i].volume > maxVol) maxVol = candles[i].volume;
      }
      for (let i = startIdx; i < endIdx; i++) {
        const c = candles[i];
        const x = idxToX(i);
        const h = (c.volume / maxVol) * (subHeight - 10);
        const y = subTop + subHeight - h;
        ctx.fillStyle = c.close >= c.open ? 'rgba(16, 185, 129, 0.48)' : 'rgba(244, 63, 94, 0.48)';
        ctx.fillRect(x - candleWidth / 2, y, candleWidth, h);
      }

      ctx.fillStyle = '#64748B';
      ctx.fillText(formatCompactNumber(maxVol), width - padRight + 8, subTop + 10);
      ctx.fillStyle = '#94A3B8';
      ctx.fillText('Volume', padLeft + 4, subTop + 8);
    }

    // Hover Crosshair
    if (hoverIdx !== null && hoverIdx >= startIdx && hoverIdx < endIdx) {
      const hx = idxToX(hoverIdx);
      const hc = candles[hoverIdx];
      const hy = priceToY(hc.close);

      ctx.save();
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(hx, padTop);
      ctx.lineTo(hx, subTop + subHeight);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(padLeft, hy);
      ctx.lineTo(width - padRight, hy);
      ctx.stroke();
      ctx.restore();

      // Highlight dot
      ctx.fillStyle = '#F8FAFC';
      ctx.beginPath();
      ctx.arc(hx, hy, 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }, [candles, analysis, chartSize, startIdx, endIdx, subPanel, overlays, hoverIdx, decimals, timeframe, safeRightOffset, useOptimalPlan]);

  const activeIdx = hoverIdx !== null && hoverIdx < candles.length ? hoverIdx : candles.length - 1;
  const activeCandle = candles[activeIdx];
  const activeEma21 = analysis.series.ema21[activeIdx];
  const activeEma50 = analysis.series.ema50[activeIdx];
  const activeEma200 = analysis.series.ema200[activeIdx];
  const activeRsi = analysis.series.rsi14[activeIdx];
  const activeMarker = markerByIndex.get(activeIdx);

  const handlePointerMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const padLeft = 12;
    const padRight = chartSize.width < 520 ? 78 : 92;
    const plotWidth = Math.max(100, chartSize.width - padLeft - padRight);
    const sliceLen = endIdx - startIdx;
    if (sliceLen <= 0) return;

    if (dragRef.current.active) {
      const dx = e.clientX - dragRef.current.startX;
      const barsDelta = Math.round((dx / plotWidth) * sliceLen);
      setRightOffset(Math.min(maxRightOffset, Math.max(0, dragRef.current.startOffset + barsDelta)));
      return;
    }

    const rel = (x - padLeft) / plotWidth;
    if (rel < 0 || rel > 1) {
      setHoverIdx(null);
      return;
    }
    const idx = Math.min(endIdx - 1, Math.max(startIdx, startIdx + Math.floor(rel * sliceLen)));
    setHoverIdx(idx);
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const delta = e.deltaY > 0 ? 14 : -14;
    setVisibleCount((prev) => Math.min(Math.max(30, prev + delta), Math.max(30, candles.length)));
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startOffset: safeRightOffset,
    };
  };

  const handleMouseUpOrLeave = () => {
    dragRef.current.active = false;
    setHoverIdx(null);
  };

  const toggleOverlay = (key: keyof OverlayState) => {
    setOverlays((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  return (
    <div className="bg-[#111720] border border-[#1E2733] rounded-lg overflow-hidden">
      {/* Chart Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-[#1E2733]">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { key: 'ema', label: 'EMAs' },
              { key: 'bollinger', label: 'Bollinger' },
              { key: 'levels', label: 'SL / TP' },
              { key: 'markers', label: 'Signals' },
            ] as { key: keyof OverlayState; label: string }[]
          ).map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => toggleOverlay(item.key)}
              aria-pressed={overlays[item.key]}
              className={`px-2.5 py-1 text-xs font-medium rounded border transition-colors whitespace-nowrap shrink-0 ${
                overlays[item.key]
                  ? 'bg-[#1B2636] border-[#33465E] text-slate-100'
                  : 'bg-transparent border-transparent text-slate-400 hover:text-slate-200 hover:bg-[#171F2B]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center p-0.5 bg-[#0B0F14] rounded border border-[#1E2733]">
            {(
              [
                { key: 'rsi', label: 'RSI' },
                { key: 'macd', label: 'MACD' },
                { key: 'volume', label: 'Vol' },
              ] as { key: SubPanelMode; label: string }[]
            ).map((mode) => (
              <button
                key={mode.key}
                type="button"
                onClick={() => setSubPanel(mode.key)}
                className={`px-2.5 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                  subPanel === mode.key
                    ? 'bg-[#1D2736] text-slate-100'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {mode.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              aria-label="Zoom in chart"
              onClick={() => setVisibleCount((v) => Math.max(30, v - 22))}
              className="p-1.5 rounded text-slate-400 hover:text-slate-100 hover:bg-[#1A2330] transition-colors"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              aria-label="Zoom out chart"
              onClick={() =>
                setVisibleCount((v) => Math.min(Math.max(30, candles.length), v + 22))
              }
              className="p-1.5 rounded text-slate-400 hover:text-slate-100 hover:bg-[#1A2330] transition-colors"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              aria-label="Reset chart zoom"
              onClick={() => {
                setVisibleCount(Math.min(110, Math.max(30, candles.length)));
                setRightOffset(0);
              }}
              className="p-1.5 rounded text-slate-400 hover:text-slate-100 hover:bg-[#1A2330] transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Live OHLC Crosshair Legend Bar */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2 text-[11px] font-mono tabular-nums bg-[#0B0F14] border-b border-[#18202C] text-slate-400">
        {activeCandle && (
          <>
            <span className="text-slate-300">{formatCandleTime(activeCandle.time, timeframe)} UTC</span>
            <span>
              O <span className="text-slate-200">{formatPrice(activeCandle.open, decimals)}</span>
            </span>
            <span>
              H <span className="text-slate-200">{formatPrice(activeCandle.high, decimals)}</span>
            </span>
            <span>
              L <span className="text-slate-200">{formatPrice(activeCandle.low, decimals)}</span>
            </span>
            <span>
              C{' '}
              <span
                className={
                  activeCandle.close >= activeCandle.open ? 'text-emerald-400' : 'text-rose-400'
                }
              >
                {formatPrice(activeCandle.close, decimals)}
              </span>
            </span>
            <span>
              V <span className="text-slate-200">{formatCompactNumber(activeCandle.volume)}</span>
            </span>
          </>
        )}
        {overlays.ema && (
          <>
            <span className="text-sky-400">
              EMA21 {activeEma21 !== null ? formatPrice(activeEma21, decimals) : '—'}
            </span>
            <span className="text-amber-400">
              EMA50 {activeEma50 !== null ? formatPrice(activeEma50, decimals) : '—'}
            </span>
            {activeEma200 !== null && (
              <span className="text-violet-400">
                EMA200 {formatPrice(activeEma200, decimals)}
              </span>
            )}
          </>
        )}
        {activeRsi !== null && (
          <span className="text-slate-300">RSI {activeRsi.toFixed(1)}</span>
        )}
        {activeMarker && (
          <span
            className={
              activeMarker.action === 'LONG' ? 'text-emerald-400 font-semibold' : 'text-rose-400 font-semibold'
            }
          >
            {activeMarker.action} signal ({activeMarker.score > 0 ? '+' : ''}
            {activeMarker.score})
          </span>
        )}
      </div>

      {/* Canvas Container */}
      <div ref={containerRef} className="relative w-full select-none">
        <canvas
          ref={canvasRef}
          data-testid="market-chart"
          aria-label={`Interactive candlestick and technical analysis chart for ${displaySymbol} on the ${timeframe} timeframe`}
          style={{ width: `${chartSize.width}px`, height: `${chartSize.height}px` }}
          className="block cursor-crosshair active:cursor-grabbing"
          onMouseMove={handlePointerMove}
          onMouseDown={handleMouseDown}
          onMouseUp={handleMouseUpOrLeave}
          onMouseLeave={handleMouseUpOrLeave}
          onWheel={handleWheel}
        />
      </div>
    </div>
  );
}

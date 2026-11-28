import React, { useState } from 'react';

interface EquityPoint {
  label?: string;
  step?: string;
  equity: number;
}

interface EquityChartProps {
  data: EquityPoint[];
  accentColor?: string;
  height?: number;
}

export const EquityChart: React.FC<EquityChartProps> = ({
  data,
  accentColor = '#FF5A1F',
  height = 220,
}) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const uid = React.useId().replace(/:/g, '');

  if (data.length === 0) {
    return (
      <div
        className="flex items-center justify-center rounded-lg border border-dashed border-white/10 bg-[#0D0F14]/70 px-4 text-center text-xs text-gray-500"
        style={{ height }}
      >
        No account equity snapshots recorded yet. Connect a trading account or run paper trades to chart equity.
      </div>
    );
  }

  const width = 680;
  const padL = 56;
  const padR = 16;
  const padT = 18;
  const padB = 28;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const values = data.map((d) => d.equity);
  const minVal = Math.min(...values);
  const maxVal = Math.max(...values);
  const span = Math.max(maxVal - minVal, 500);
  const yMin = minVal - span * 0.12;
  const yMax = maxVal + span * 0.12;

  const getX = (i: number) =>
    padL + (i / Math.max(data.length - 1, 1)) * plotW;
  const getY = (val: number) =>
    padT + ((yMax - val) / (yMax - yMin)) * plotH;

  const points = data.map((d, i) => ({
    x: getX(i),
    y: getY(d.equity),
    label: d.label ?? d.step ?? `#${i + 1}`,
    equity: d.equity,
  }));

  const linePath = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ');

  const areaPath = `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${(padT + plotH).toFixed(1)} L ${points[0].x.toFixed(1)} ${(padT + plotH).toFixed(1)} Z`;

  const gridVals = [0, 0.33, 0.66, 1].map((t) => yMin + (yMax - yMin) * t);
  const active = hoverIdx !== null ? points[hoverIdx] : points[points.length - 1];

  return (
    <div className="relative w-full">
      <div className="mb-2 flex items-center justify-between text-xs">
        <span className="text-gray-400">
          {active.label} ·{' '}
          <span className="font-mono-tabular font-semibold text-white">
            ${active.equity.toLocaleString()}
          </span>
        </span>
        <span className="text-[11px] text-gray-500">Account Equity Curve</span>
      </div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full overflow-visible"
        onMouseMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const relX = ((e.clientX - rect.left) / rect.width) * width;
          const ratio = (relX - padL) / plotW;
          const idx = Math.round(ratio * (points.length - 1));
          if (idx >= 0 && idx < points.length) setHoverIdx(idx);
          else setHoverIdx(null);
        }}
        onMouseLeave={() => setHoverIdx(null)}
      >
        <defs>
          <linearGradient id={`eq-${uid}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={accentColor} stopOpacity="0.28" />
            <stop offset="100%" stopColor={accentColor} stopOpacity="0.0" />
          </linearGradient>
        </defs>

        {gridVals.map((val, i) => {
          const y = getY(val);
          return (
            <g key={i}>
              <line
                x1={padL}
                y1={y}
                x2={width - padR}
                y2={y}
                stroke="rgba(255,255,255,0.06)"
                strokeDasharray="3 3"
              />
              <text
                x={padL - 8}
                y={y + 3.5}
                textAnchor="end"
                fill="#6B7280"
                fontSize="10"
                fontFamily="JetBrains Mono, monospace"
              >
                ${Math.round(val / 1000)}k
              </text>
            </g>
          );
        })}

        <path d={areaPath} fill={`url(#eq-${uid})`} />
        <path d={linePath} fill="none" stroke={accentColor} strokeWidth="2.2" strokeLinejoin="round" />

        {points.map((p, i) => {
          const showTick = data.length <= 10 || i % Math.ceil(data.length / 6) === 0;
          return (
            <g key={i}>
              {showTick && (
                <text
                  x={p.x}
                  y={height - 6}
                  textAnchor="middle"
                  fill="#6B7280"
                  fontSize="10"
                >
                  {p.label}
                </text>
              )}
              {hoverIdx === i && (
                <g>
                  <line
                    x1={p.x}
                    y1={padT}
                    x2={p.x}
                    y2={padT + plotH}
                    stroke="rgba(255,255,255,0.2)"
                    strokeDasharray="3 3"
                  />
                  <circle cx={p.x} cy={p.y} r="4.5" fill={accentColor} stroke="#0B0C0F" strokeWidth="2" />
                </g>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
};

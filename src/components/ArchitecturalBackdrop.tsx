import React from 'react';

export const ArchitecturalBackdrop: React.FC = () => {
  const cols = 8;
  const rows = 9;
  const colSpacing = 72;
  const rowSpacing = 62;
  const gridWidth = (cols - 1) * colSpacing;
  const gridHeight = (rows - 1) * rowSpacing;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-[#F7F8FA]"
    >
      {/* Crisp white studio illumination */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 50% 42%, #FFFFFF 0%, #F4F5F7 68%, #EAECEF 100%)',
        }}
      />

      {/* Centered dashed technical dot-matrix grid */}
      <div className="absolute inset-0 flex items-center justify-center opacity-75">
        <svg
          width={gridWidth + 120}
          height={gridHeight + 120}
          viewBox={`-60 -60 ${gridWidth + 120} ${gridHeight + 120}`}
          className="max-w-full max-h-full"
        >
          {/* Horizontal dashed lines */}
          {Array.from({ length: rows }).map((_, r) => {
            const y = r * rowSpacing;
            return (
              <line
                key={`h-${r}`}
                x1={-40}
                y1={y}
                x2={gridWidth + 40}
                y2={y}
                stroke="#1E293B"
                strokeOpacity="0.22"
                strokeWidth="1"
                strokeDasharray="4 4"
              />
            );
          })}

          {/* Vertical dashed lines */}
          {Array.from({ length: cols }).map((_, c) => {
            const x = c * colSpacing;
            return (
              <line
                key={`v-${c}`}
                x1={x}
                y1={-40}
                x2={x}
                y2={gridHeight + 40}
                stroke="#1E293B"
                strokeOpacity="0.22"
                strokeWidth="1"
                strokeDasharray="4 4"
              />
            );
          })}

          {/* Intersection nodes */}
          {Array.from({ length: rows }).map((_, r) =>
            Array.from({ length: cols }).map((__, c) => (
              <circle
                key={`dot-${r}-${c}`}
                cx={c * colSpacing}
                cy={r * rowSpacing}
                r="2.3"
                fill="#1E293B"
                fillOpacity="0.34"
              />
            ))
          )}
        </svg>
      </div>

      {/* Diagonal blurred architectural window light & shadow beams */}
      <div
        className="absolute -inset-32 opacity-75"
        style={{
          filter: 'blur(18px)',
        }}
      >
        {/* Left-to-right diagonal shadow bands */}
        <div
          className="absolute left-[14%] -top-[20%] h-[160%] w-[52px] rotate-[-26deg] bg-black/[0.11]"
        />
        <div
          className="absolute left-[46%] -top-[20%] h-[160%] w-[54px] rotate-[-26deg] bg-black/[0.12]"
        />
        <div
          className="absolute left-[80%] -top-[20%] h-[160%] w-[56px] rotate-[-26deg] bg-black/[0.11]"
        />
        {/* Crossbars */}
        <div
          className="absolute -left-[10%] top-[24%] h-[54px] w-[140%] rotate-[22deg] bg-black/[0.12]"
        />
        <div
          className="absolute -left-[10%] top-[68%] h-[48px] w-[140%] rotate-[22deg] bg-black/[0.08]"
        />
      </div>

      {/* Corner tilted '#' hash marks */}
      <div
        className="absolute -bottom-12 -left-4 select-none font-display text-[220px] sm:text-[270px] font-bold leading-none text-[#111317] opacity-85"
        style={{
          transform: 'rotate(16deg)',
          filter: 'blur(3.5px)',
        }}
      >
        #
      </div>
      <div
        className="absolute -top-14 -right-6 select-none font-display text-[190px] sm:text-[230px] font-bold leading-none text-[#111317] opacity-85"
        style={{
          transform: 'rotate(16deg)',
          filter: 'blur(3px)',
        }}
      >
        #
      </div>

      {/* Subtle bottom-right monochrome barcode stamp */}
      <div className="absolute right-6 bottom-5 hidden sm:flex items-stretch gap-[2px] h-7 opacity-40">
        {[3, 1, 2, 1, 4, 1, 2, 2, 1, 3, 1, 1, 3, 2, 1, 4, 1, 2, 1, 3, 2, 1, 2, 3].map(
          (w, idx) => (
            <span
              key={idx}
              className="block bg-[#111317]"
              style={{ width: `${w}px` }}
            />
          )
        )}
      </div>
    </div>
  );
};

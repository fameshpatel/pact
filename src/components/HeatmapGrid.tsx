import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { CheckIn, HabitColor } from '../types';
import { buildHeatmapWeeks, getIntensityLevel, toDateKey } from '../utils/dates';

interface HeatmapGridProps {
  checkIns: CheckIn[];
  rangeDays: 'month' | 90 | 365;
  color?: HabitColor | 'all';
  compact?: boolean;
  onSelectDay?: (dateKey: string, dayCheckIns: CheckIn[]) => void;
}

const COLOR_SCALES: Record<HabitColor | 'all', string[]> = {
  all: [
    'bg-slate-800/70 border-white/[0.04]',
    'bg-emerald-950/90 border-emerald-800/40',
    'bg-emerald-700/80 border-emerald-500/40',
    'bg-emerald-500 border-emerald-400/50',
    'bg-gradient-to-br from-emerald-400 to-cyan-400 border-cyan-300/60 shadow-[0_0_8px_rgba(16,185,129,0.45)]',
  ],
  emerald: [
    'bg-slate-800/70 border-white/[0.04]',
    'bg-emerald-950/90 border-emerald-800/40',
    'bg-emerald-700/80 border-emerald-500/40',
    'bg-emerald-500 border-emerald-400/50',
    'bg-emerald-400 border-emerald-300/60 shadow-[0_0_8px_rgba(52,211,153,0.4)]',
  ],
  cyan: [
    'bg-slate-800/70 border-white/[0.04]',
    'bg-cyan-950/90 border-cyan-800/40',
    'bg-cyan-700/80 border-cyan-500/40',
    'bg-cyan-500 border-cyan-400/50',
    'bg-cyan-400 border-cyan-300/60 shadow-[0_0_8px_rgba(34,211,238,0.4)]',
  ],
  amber: [
    'bg-slate-800/70 border-white/[0.04]',
    'bg-amber-950/90 border-amber-800/40',
    'bg-amber-700/80 border-amber-500/40',
    'bg-amber-500 border-amber-400/50',
    'bg-amber-400 border-amber-300/60 shadow-[0_0_8px_rgba(251,191,36,0.4)]',
  ],
  violet: [
    'bg-slate-800/70 border-white/[0.04]',
    'bg-violet-950/90 border-violet-800/40',
    'bg-violet-700/80 border-violet-500/40',
    'bg-violet-500 border-violet-400/50',
    'bg-violet-400 border-violet-300/60 shadow-[0_0_8px_rgba(167,139,250,0.4)]',
  ],
  rose: [
    'bg-slate-800/70 border-white/[0.04]',
    'bg-rose-950/90 border-rose-800/40',
    'bg-rose-700/80 border-rose-500/40',
    'bg-rose-500 border-rose-400/50',
    'bg-rose-400 border-rose-300/60 shadow-[0_0_8px_rgba(251,113,133,0.4)]',
  ],
  orange: [
    'bg-slate-800/70 border-white/[0.04]',
    'bg-orange-950/90 border-orange-800/40',
    'bg-orange-700/80 border-orange-500/40',
    'bg-orange-500 border-orange-400/50',
    'bg-orange-400 border-orange-300/60 shadow-[0_0_8px_rgba(251,146,60,0.4)]',
  ],
  sky: [
    'bg-slate-800/70 border-white/[0.04]',
    'bg-sky-950/90 border-sky-800/40',
    'bg-sky-700/80 border-sky-500/40',
    'bg-sky-500 border-sky-400/50',
    'bg-sky-400 border-sky-300/60 shadow-[0_0_8px_rgba(56,189,248,0.4)]',
  ],
  pink: [
    'bg-slate-800/70 border-white/[0.04]',
    'bg-pink-950/90 border-pink-800/40',
    'bg-pink-700/80 border-pink-500/40',
    'bg-pink-500 border-pink-400/50',
    'bg-pink-400 border-pink-300/60 shadow-[0_0_8px_rgba(244,114,182,0.4)]',
  ],
};

export const HeatmapGrid: React.FC<HeatmapGridProps> = ({
  checkIns,
  rangeDays,
  color = 'all',
  compact = false,
  onSelectDay,
}) => {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [monthOffset, setMonthOffset] = useState(0);

  const weeks = useMemo(
    () => (rangeDays === 'month' ? [] : buildHeatmapWeeks(rangeDays)),
    [rangeDays]
  );

  const monthData = useMemo(() => {
    if (rangeDays !== 'month') return null;
    const now = new Date();
    const viewDate = new Date(now.getFullYear(), now.getMonth() + monthOffset, 1);
    const year = viewDate.getFullYear();
    const month = viewDate.getMonth();
    const firstWeekday = viewDate.getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const label = viewDate.toLocaleDateString(undefined, {
      month: 'long',
      year: 'numeric',
    });

    const cells: Array<{ dateKey: string; dayNum: number } | null> = [];
    for (let i = 0; i < firstWeekday; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({
        dateKey: toDateKey(new Date(year, month, d)),
        dayNum: d,
      });
    }
    return { label, cells };
  }, [rangeDays, monthOffset]);

  const byDate = useMemo(() => {
    const map = new Map<string, CheckIn[]>();
    for (const c of checkIns) {
      const list = map.get(c.dateKey);
      if (list) list.push(c);
      else map.set(c.dateKey, [c]);
    }
    return map;
  }, [checkIns]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollLeft = scrollRef.current.scrollWidth;
    }
  }, [rangeDays, weeks.length]);

  const scale = COLOR_SCALES[color] ?? COLOR_SCALES.all;
  const cellSize = compact ? 'h-2.5 w-2.5 rounded-[2px]' : 'h-3.5 w-3.5 rounded-[3px]';
  const gapSize = compact ? 'gap-[3px]' : 'gap-1';

  if (rangeDays === 'month' && monthData) {
    return (
      <div className="w-full space-y-2.5">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => setMonthOffset((m) => m - 1)}
            className="rounded-lg border border-white/[0.08] bg-[#0B0F17] p-1.5 text-slate-300 hover:text-white"
            aria-label="Previous month"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>
          <span className="text-xs font-semibold text-white">
            {monthData.label}
          </span>
          <button
            type="button"
            disabled={monthOffset >= 0}
            onClick={() => setMonthOffset((m) => m + 1)}
            className="rounded-lg border border-white/[0.08] bg-[#0B0F17] p-1.5 text-slate-300 hover:text-white disabled:opacity-30"
            aria-label="Next month"
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-7 gap-1.5 text-center text-[10px] text-slate-500">
          {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => (
            <div key={i}>{d}</div>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-1.5">
          {monthData.cells.map((cell, idx) => {
            if (!cell) return <div key={`empty-${idx}`} className="h-9" />;
            const dayCheckIns = byDate.get(cell.dateKey) ?? [];
            const level = getIntensityLevel(dayCheckIns);
            return (
              <button
                key={cell.dateKey}
                type="button"
                onClick={() => onSelectDay?.(cell.dateKey, dayCheckIns)}
                className={`flex h-9 flex-col items-center justify-center rounded-xl border text-[11px] font-medium transition active:scale-95 ${scale[level]} ${
                  level >= 3 ? 'text-slate-950 font-bold' : 'text-slate-200'
                }`}
              >
                {cell.dayNum}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className="w-full">
      <div
        ref={scrollRef}
        className="w-full overflow-x-auto no-scrollbar pb-1"
      >
        <div className={`inline-flex ${gapSize}`}>
          {weeks.map((week, wIdx) => (
            <div key={wIdx} className={`flex flex-col ${gapSize}`}>
              {week.map((dateKey, dIdx) => {
                if (!dateKey) {
                  return <div key={dIdx} className={cellSize} />;
                }
                const dayCheckIns = byDate.get(dateKey) ?? [];
                const level = getIntensityLevel(dayCheckIns);
                return (
                  <button
                    key={dateKey}
                    type="button"
                    disabled={!onSelectDay}
                    title={`${dateKey}: ${dayCheckIns.length} check-in${
                      dayCheckIns.length === 1 ? '' : 's'
                    }`}
                    onClick={() => onSelectDay?.(dateKey, dayCheckIns)}
                    className={`${cellSize} border transition-transform ${
                      scale[level]
                    } ${
                      onSelectDay
                        ? 'cursor-pointer hover:scale-125 active:scale-95'
                        : 'cursor-default'
                    }`}
                  />
                );
              })}
            </div>
          ))}
        </div>
      </div>

      {!compact && (
        <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500">
          <span>{rangeDays}d window</span>
          <div className="flex items-center gap-1">
            <span>Less</span>
            {scale.map((cls, i) => (
              <span
                key={i}
                className={`inline-block h-2.5 w-2.5 rounded-[2px] border ${cls}`}
              />
            ))}
            <span>More</span>
          </div>
        </div>
      )}
    </div>
  );
};

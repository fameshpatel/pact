import React, { useMemo, useState } from 'react';
import { BarChart3, Camera, Flame, TrendingUp, X } from 'lucide-react';
import type { CheckIn, Habit } from '../types';
import { addDays, calculateStreak, toDateKey } from '../utils/dates';

interface StatsPanelProps {
  checkIns: CheckIn[];
  selectedHabit: Habit | null;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export const StatsPanel: React.FC<StatsPanelProps> = ({
  checkIns,
  selectedHabit,
}) => {
  const todayKey = toDateKey();
  const [zoomPhoto, setZoomPhoto] = useState<{ url: string; label: string } | null>(null);

  const stats = useMemo(() => {
    const uniqueDays = new Set(checkIns.map((c) => c.dateKey));
    const cutoff30 = addDays(todayKey, -29);
    const activeLast30 = Array.from(uniqueDays).filter(
      (d) => d >= cutoff30 && d <= todayKey
    ).length;
    const completion30Pct = Math.round((activeLast30 / 30) * 100);

    // Best streak calculation
    const sortedDates = Array.from(uniqueDays).sort();
    let bestStreak = 0;
    let run = 0;
    let prev: string | null = null;
    for (const d of sortedDates) {
      if (prev && addDays(prev, 1) === d) {
        run++;
      } else {
        run = 1;
      }
      if (run > bestStreak) bestStreak = run;
      prev = d;
    }

    // Last 8 weeks bar chart
    const weeklyBars: Array<{ label: string; count: number }> = [];
    for (let w = 7; w >= 0; w--) {
      const endD = addDays(todayKey, -w * 7);
      const startD = addDays(endD, -6);
      const count = checkIns.filter(
        (c) => c.dateKey >= startD && c.dateKey <= endD
      ).length;
      weeklyBars.push({
        label: w === 0 ? 'Now' : `-${w}w`,
        count,
      });
    }

    // Day-of-week distribution
    const byWeekday = [0, 0, 0, 0, 0, 0, 0];
    for (const c of checkIns) {
      const [y, m, d] = c.dateKey.split('-').map(Number);
      const dayIdx = new Date(y, m - 1, d).getDay();
      byWeekday[dayIdx]++;
    }

    // Numeric metric trend (for weight, pages, reps, etc.)
    const metricPoints = checkIns
      .filter((c) => typeof c.value === 'number' && Number.isFinite(c.value))
      .sort((a, b) => a.timestamp - b.timestamp)
      .slice(-24);

    const photos = checkIns
      .filter((c) => Boolean(c.photoDataUrl))
      .sort((a, b) => b.timestamp - a.timestamp);

    return {
      currentStreak: calculateStreak(checkIns, selectedHabit?.activeDays),
      bestStreak,
      activeLast30,
      completion30Pct,
      weeklyBars,
      byWeekday,
      metricPoints,
      photos,
    };
  }, [checkIns, todayKey, selectedHabit?.activeDays]);

  const maxWeekly = Math.max(1, ...stats.weeklyBars.map((b) => b.count));
  const maxWeekday = Math.max(1, ...stats.byWeekday);

  // Build SVG polyline for metric trend
  const metricChart = useMemo(() => {
    const pts = stats.metricPoints;
    if (pts.length < 2) return null;

    const vals = pts.map((p) => p.value as number);
    const min = Math.min(...vals);
    const max = Math.max(...vals);
    const span = max - min || 1;
    const width = 280;
    const height = 96;
    const pad = 8;

    const coords = pts.map((p, idx) => {
      const x =
        pad + (idx / (pts.length - 1)) * (width - pad * 2);
      const y =
        height -
        pad -
        (((p.value as number) - min) / span) * (height - pad * 2);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    });

    const latest = vals[vals.length - 1];
    const first = vals[0];
    const delta = Number((latest - first).toFixed(2));

    return {
      polyline: coords.join(' '),
      width,
      height,
      min,
      max,
      latest,
      delta,
    };
  }, [stats.metricPoints]);

  return (
    <div className="space-y-4">
      {/* KPI Cards */}
      <div className="grid grid-cols-3 gap-2.5">
        <div className="rounded-2xl border border-white/[0.08] bg-[#131A26] p-3 text-center">
          <div className="text-lg font-bold text-emerald-400">
            {stats.completion30Pct}%
          </div>
          <div className="text-[10px] text-slate-400">
            30d Rate ({stats.activeLast30}/30)
          </div>
        </div>
        <div className="rounded-2xl border border-white/[0.08] bg-[#131A26] p-3 text-center">
          <div className="flex items-center justify-center gap-1 text-lg font-bold text-amber-300">
            <Flame className="h-4 w-4" />
            {stats.currentStreak}d
          </div>
          <div className="text-[10px] text-slate-400">Current Streak</div>
        </div>
        <div className="rounded-2xl border border-white/[0.08] bg-[#131A26] p-3 text-center">
          <div className="text-lg font-bold text-cyan-300">
            {stats.bestStreak}d
          </div>
          <div className="text-[10px] text-slate-400">Best Streak</div>
        </div>
      </div>

      {/* Numeric Metric Trend Graph (if habit tracks numbers like weight/pages) */}
      {(selectedHabit?.unit || stats.metricPoints.length > 0) && (
        <div className="rounded-3xl border border-white/[0.08] bg-[#131A26] p-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-semibold text-white">
              <TrendingUp className="h-4 w-4 text-cyan-400" />
              <span>
                {selectedHabit?.name ?? 'Metric'} Trend{' '}
                {selectedHabit?.unit ? `(${selectedHabit.unit})` : ''}
              </span>
            </div>
            {metricChart && (
              <span
                className={`rounded-full px-2 py-0.5 font-mono text-[11px] font-semibold ${
                  metricChart.delta >= 0
                    ? 'bg-emerald-500/15 text-emerald-300'
                    : 'bg-cyan-500/15 text-cyan-300'
                }`}
              >
                {metricChart.delta >= 0 ? '+' : ''}
                {metricChart.delta} {selectedHabit?.unit ?? ''}
              </span>
            )}
          </div>

          {metricChart ? (
            <div className="mt-3">
              <svg
                viewBox={`0 0 ${metricChart.width} ${metricChart.height}`}
                className="h-28 w-full overflow-visible"
              >
                <polyline
                  fill="none"
                  stroke="#22d3ee"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  points={metricChart.polyline}
                />
              </svg>
              <div className="mt-1 flex items-center justify-between font-mono text-[11px] text-slate-400">
                <span>Min: {metricChart.min}</span>
                <span className="text-white font-semibold">
                  Latest: {metricChart.latest} {selectedHabit?.unit ?? ''}
                </span>
                <span>Max: {metricChart.max}</span>
              </div>
            </div>
          ) : (
            <p className="mt-2 text-xs text-slate-400">
              Log at least 2 numeric entries to see your trend line graph.
            </p>
          )}
        </div>
      )}

      {/* Last 8 Weeks Bar Chart */}
      <div className="rounded-3xl border border-white/[0.08] bg-[#131A26] p-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-semibold text-white">
            <BarChart3 className="h-4 w-4 text-emerald-400" />
            <span>Last 8 Weeks</span>
          </div>
          <span className="text-[11px] text-slate-400">Check-ins / wk</span>
        </div>

        <div className="mt-4 flex h-28 items-end gap-2">
          {stats.weeklyBars.map((bar) => {
            const heightPct = Math.max(
              6,
              Math.round((bar.count / maxWeekly) * 100)
            );
            return (
              <div
                key={bar.label}
                className="flex flex-1 flex-col items-center gap-1"
              >
                <span className="font-mono text-[10px] text-slate-400">
                  {bar.count}
                </span>
                <div className="flex h-16 w-full items-end">
                  <div
                    className="w-full rounded-t-lg bg-gradient-to-t from-emerald-600 to-cyan-400 transition-all"
                    style={{ height: `${heightPct}%` }}
                  />
                </div>
                <span className="text-[10px] text-slate-500">{bar.label}</span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Day of Week Breakdown */}
      <div className="rounded-3xl border border-white/[0.08] bg-[#131A26] p-4">
        <div className="text-xs font-semibold text-white">
          Best Days of the Week
        </div>
        <div className="mt-3 grid grid-cols-7 gap-1.5">
          {WEEKDAYS.map((day, idx) => {
            const count = stats.byWeekday[idx];
            const pct = Math.max(8, Math.round((count / maxWeekday) * 100));
            return (
              <div key={day} className="flex flex-col items-center gap-1">
                <div className="flex h-14 w-full items-end rounded-lg bg-[#0B0F17] p-1">
                  <div
                    className="w-full rounded bg-emerald-500/80"
                    style={{ height: `${pct}%` }}
                  />
                </div>
                <span className="text-[10px] text-slate-400">{day}</span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Progress Photo Gallery */}
      {stats.photos.length > 0 && (
        <div className="rounded-3xl border border-white/[0.08] bg-[#131A26] p-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-semibold text-white">
              <Camera className="h-4 w-4 text-cyan-400" />
              <span>Progress Photos ({stats.photos.length})</span>
            </div>
            <span className="text-[11px] text-slate-400">Tap to zoom</span>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2.5">
            {stats.photos.slice(0, 12).map((ci) => (
              <button
                key={ci.id}
                type="button"
                onClick={() =>
                  setZoomPhoto({
                    url: ci.photoDataUrl!,
                    label: `${ci.habitName} · ${ci.dateKey}${
                      typeof ci.value === 'number' ? ` (${ci.value})` : ''
                    }`,
                  })
                }
                className="group relative overflow-hidden rounded-2xl border border-white/[0.08] bg-[#0B0F17] text-left"
              >
                <img
                  src={ci.photoDataUrl}
                  alt={ci.habitName}
                  className="h-32 w-full object-cover transition group-hover:scale-105"
                />
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent px-2.5 py-1.5 text-[10px] text-white">
                  <div className="font-semibold truncate">{ci.habitName}</div>
                  <div className="text-slate-300">
                    {ci.dateKey}
                    {typeof ci.value === 'number' ? ` · ${ci.value}` : ''}
                  </div>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {zoomPhoto && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm"
          onClick={() => setZoomPhoto(null)}
        >
          <div
            className="w-full max-w-md rounded-3xl border border-white/[0.1] bg-[#131A26] p-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-2 flex items-center justify-between px-1">
              <span className="text-xs font-medium text-slate-200">
                {zoomPhoto.label}
              </span>
              <button
                type="button"
                onClick={() => setZoomPhoto(null)}
                className="rounded-full p-1 text-slate-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <img
              src={zoomPhoto.url}
              alt={zoomPhoto.label}
              className="max-h-[70vh] w-full rounded-2xl bg-black object-contain"
            />
          </div>
        </div>
      )}
    </div>
  );
};

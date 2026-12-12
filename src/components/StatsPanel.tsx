import React, { useMemo, useState } from 'react';
import { BarChart3, Camera, Clock, Flame, Layers, TrendingUp, X } from 'lucide-react';
import type { CheckIn, Habit, HabitColor } from '../types';
import { addDays, calculateStreak, toDateKey } from '../utils/dates';

interface StatsPanelProps {
  checkIns: CheckIn[];
  selectedHabit: Habit | null;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const STROKE_COLORS: Record<HabitColor, string> = {
  emerald: '#34d399',
  cyan: '#22d3ee',
  amber: '#fbbf24',
  violet: '#a78bfa',
  rose: '#fb7185',
  orange: '#fb923c',
  sky: '#38bdf8',
  pink: '#f472b6',
};

function buildLineChart(points: Array<{ label: string; value: number }>) {
  if (points.length < 2) return null;
  const vals = points.map((p) => p.value);
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  const span = max - min || 1;
  const width = 280;
  const height = 92;
  const pad = 8;

  const coords = points.map((p, idx) => {
    const x = pad + (idx / (points.length - 1)) * (width - pad * 2);
    const y =
      height - pad - ((p.value - min) / span) * (height - pad * 2);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });

  const latest = vals[vals.length - 1];
  const first = vals[0];
  const delta = Number((latest - first).toFixed(2));
  return { polyline: coords.join(' '), width, height, min, max, latest, delta };
}

export const StatsPanel: React.FC<StatsPanelProps> = ({
  checkIns,
  selectedHabit,
}) => {
  const todayKey = toDateKey();
  const [selectedSubTag, setSelectedSubTag] = useState<string>('all');
  const [zoomPhoto, setZoomPhoto] = useState<{ url: string; label: string } | null>(null);

  const subTags = useMemo(() => {
    const set = new Set<string>();
    for (const c of checkIns) {
      if (c.subTag) set.add(c.subTag);
    }
    return Array.from(set);
  }, [checkIns]);

  const scopedCheckIns = useMemo(() => {
    if (selectedSubTag === 'all') return checkIns;
    return checkIns.filter((c) => c.subTag === selectedSubTag);
  }, [checkIns, selectedSubTag]);

  const stats = useMemo(() => {
    const uniqueDays = new Set(scopedCheckIns.map((c) => c.dateKey));
    const cutoff30 = addDays(todayKey, -29);
    const activeLast30 = Array.from(uniqueDays).filter(
      (d) => d >= cutoff30 && d <= todayKey
    ).length;
    const completion30Pct = Math.round((activeLast30 / 30) * 100);

    const sortedDates = Array.from(uniqueDays).sort();
    let bestStreak = 0;
    let run = 0;
    let prev: string | null = null;
    for (const d of sortedDates) {
      if (prev && addDays(prev, 1) === d) run++;
      else run = 1;
      if (run > bestStreak) bestStreak = run;
      prev = d;
    }

    const totalMinutes = scopedCheckIns.reduce(
      (sum, c) => sum + (c.durationMinutes ?? 0),
      0
    );

    const weeklyBars: Array<{ label: string; count: number }> = [];
    for (let w = 7; w >= 0; w--) {
      const endD = addDays(todayKey, -w * 7);
      const startD = addDays(endD, -6);
      const count = scopedCheckIns.filter(
        (c) => c.dateKey >= startD && c.dateKey <= endD
      ).length;
      weeklyBars.push({ label: w === 0 ? 'Now' : `-${w}w`, count });
    }

    const byWeekday = [0, 0, 0, 0, 0, 0, 0];
    for (const c of scopedCheckIns) {
      const [y, m, d] = c.dateKey.split('-').map(Number);
      byWeekday[new Date(y, m - 1, d).getDay()]++;
    }

    // Sub-tag counts (across all checkIns of this habit)
    const tagCounts = new Map<string, number>();
    for (const c of checkIns) {
      if (c.subTag) {
        tagCounts.set(c.subTag, (tagCounts.get(c.subTag) ?? 0) + 1);
      }
    }

    // Build metric series for every tracked metric key + duration
    const seriesMap = new Map<
      string,
      { label: string; unit: string; points: Array<{ label: string; value: number }> }
    >();

    const sortedChrono = [...scopedCheckIns].sort(
      (a, b) => a.timestamp - b.timestamp
    );

    for (const c of sortedChrono) {
      if (c.metrics) {
        for (const [k, v] of Object.entries(c.metrics)) {
          if (typeof v !== 'number' || !Number.isFinite(v)) continue;
          const fieldMeta = selectedHabit?.metricFields?.find((f) => f.key === k);
          const entry = seriesMap.get(k) ?? {
            label: fieldMeta?.label || k,
            unit: fieldMeta?.unit || k,
            points: [],
          };
          entry.points.push({ label: c.dateKey, value: v });
          seriesMap.set(k, entry);
        }
      } else if (typeof c.value === 'number' && Number.isFinite(c.value)) {
        const u = selectedHabit?.unit || 'value';
        const entry = seriesMap.get(u) ?? {
          label: selectedHabit?.name || 'Metric',
          unit: u,
          points: [],
        };
        entry.points.push({ label: c.dateKey, value: c.value });
        seriesMap.set(u, entry);
      }

      if (c.exercises) {
        for (const ex of c.exercises) {
          if (typeof ex.weight === 'number' && Number.isFinite(ex.weight)) {
            const exKey = `ex:${ex.name.trim().toLowerCase()}`;
            const entry = seriesMap.get(exKey) ?? {
              label: ex.name.trim(),
              unit: 'lbs',
              points: [],
            };
            entry.points.push({ label: c.dateKey, value: ex.weight });
            seriesMap.set(exKey, entry);
          }
        }
      }
    }

    const photos = scopedCheckIns
      .filter((c) => Boolean(c.photoDataUrl))
      .sort((a, b) => b.timestamp - a.timestamp);

    return {
      currentStreak: calculateStreak(scopedCheckIns, selectedHabit?.activeDays),
      bestStreak,
      activeLast30,
      completion30Pct,
      totalMinutes,
      weeklyBars,
      byWeekday,
      tagCounts: Array.from(tagCounts.entries()).sort((a, b) => b[1] - a[1]),
      metricSeries: Array.from(seriesMap.entries()).map(([key, val]) => ({
        key,
        ...val,
        chart: buildLineChart(val.points.slice(-30)),
      })),
      photos,
    };
  }, [scopedCheckIns, checkIns, todayKey, selectedHabit]);

  const maxWeekly = Math.max(1, ...stats.weeklyBars.map((b) => b.count));
  const maxWeekday = Math.max(1, ...stats.byWeekday);
  const strokeColor = selectedHabit
    ? STROKE_COLORS[selectedHabit.color] ?? '#22d3ee'
    : '#22d3ee';

  return (
    <div className="space-y-4">
      {/* Sub-Tag / Gym Split Filter */}
      {subTags.length > 0 && (
        <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          <button
            type="button"
            onClick={() => setSelectedSubTag('all')}
            className={`shrink-0 rounded-full border px-3 py-1 text-[11px] font-medium transition ${
              selectedSubTag === 'all'
                ? 'border-cyan-400/60 bg-cyan-500/15 text-cyan-300'
                : 'border-white/[0.08] bg-[#131A26] text-slate-400'
            }`}
          >
            All Types
          </button>
          {subTags.map((tag) => (
            <button
              key={tag}
              type="button"
              onClick={() => setSelectedSubTag(tag)}
              className={`shrink-0 rounded-full border px-3 py-1 text-[11px] font-medium transition ${
                selectedSubTag === tag
                  ? 'border-cyan-400/60 bg-cyan-500/15 text-cyan-300'
                  : 'border-white/[0.08] bg-[#131A26] text-slate-400'
              }`}
            >
              {tag}
            </button>
          ))}
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-4 gap-2">
        <div className="rounded-2xl border border-white/[0.08] bg-[#131A26] p-2.5 text-center">
          <div className="text-base font-bold text-emerald-400">
            {stats.completion30Pct}%
          </div>
          <div className="text-[10px] text-slate-400">30d Rate</div>
        </div>
        <div className="rounded-2xl border border-white/[0.08] bg-[#131A26] p-2.5 text-center">
          <div className="flex items-center justify-center gap-0.5 text-base font-bold text-amber-300">
            <Flame className="h-3.5 w-3.5" />
            {stats.currentStreak}d
          </div>
          <div className="text-[10px] text-slate-400">Streak</div>
        </div>
        <div className="rounded-2xl border border-white/[0.08] bg-[#131A26] p-2.5 text-center">
          <div className="text-base font-bold text-cyan-300">
            {stats.bestStreak}d
          </div>
          <div className="text-[10px] text-slate-400">Best</div>
        </div>
        <div className="rounded-2xl border border-white/[0.08] bg-[#131A26] p-2.5 text-center">
          <div className="flex items-center justify-center gap-0.5 text-base font-bold text-violet-300">
            <Clock className="h-3.5 w-3.5" />
            {Math.round((stats.totalMinutes / 60) * 10) / 10}h
          </div>
          <div className="text-[10px] text-slate-400">Time</div>
        </div>
      </div>

      {/* Line Graphs for Every Tracked Metric */}
      {stats.metricSeries.map((series) => (
        <div
          key={series.key}
          className="rounded-3xl border border-white/[0.08] bg-[#131A26] p-4"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-semibold text-white">
              <TrendingUp className="h-4 w-4" style={{ color: strokeColor }} />
              <span>
                {series.label} ({series.unit})
              </span>
            </div>
            {series.chart && (
              <span
                className={`rounded-full px-2 py-0.5 font-mono text-[11px] font-semibold ${
                  series.chart.delta >= 0
                    ? 'bg-emerald-500/15 text-emerald-300'
                    : 'bg-cyan-500/15 text-cyan-300'
                }`}
              >
                {series.chart.delta >= 0 ? '+' : ''}
                {series.chart.delta} {series.unit}
              </span>
            )}
          </div>

          {series.chart ? (
            <div className="mt-3">
              <svg
                viewBox={`0 0 ${series.chart.width} ${series.chart.height}`}
                className="h-28 w-full overflow-visible"
              >
                <polyline
                  fill="none"
                  stroke={strokeColor}
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  points={series.chart.polyline}
                />
              </svg>
              <div className="mt-1 flex items-center justify-between font-mono text-[11px] text-slate-400">
                <span>Min: {series.chart.min}</span>
                <span className="font-semibold text-white">
                  Latest: {series.chart.latest} {series.unit}
                </span>
                <span>Max: {series.chart.max}</span>
              </div>
            </div>
          ) : (
            <p className="mt-2 text-xs text-slate-400">
              Log at least 2 entries with {series.unit} to plot the line graph.
            </p>
          )}
        </div>
      ))}

      {/* Sub-Tag / Gym Split Breakdown */}
      {stats.tagCounts.length > 0 && (
        <div className="rounded-3xl border border-white/[0.08] bg-[#131A26] p-4 space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-white">
            <Layers className="h-4 w-4 text-emerald-400" />
            <span>Split / Type Breakdown</span>
          </div>
          <div className="space-y-2">
            {stats.tagCounts.map(([tag, count]) => {
              const maxTag = stats.tagCounts[0][1];
              const pct = Math.round((count / maxTag) * 100);
              return (
                <div key={tag} className="space-y-1 text-xs">
                  <div className="flex justify-between">
                    <span className="text-slate-200">{tag}</span>
                    <span className="font-mono text-slate-400">{count}</span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-[#0B0F17]">
                    <div
                      className="h-full rounded-full"
                      style={{ width: `${pct}%`, backgroundColor: strokeColor }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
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
                    className="w-full rounded-t-lg transition-all"
                    style={{
                      height: `${heightPct}%`,
                      backgroundColor: strokeColor,
                    }}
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
                    className="w-full rounded"
                    style={{
                      height: `${pct}%`,
                      backgroundColor: strokeColor,
                      opacity: 0.85,
                    }}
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
                  <div className="truncate font-semibold">{ci.habitName}</div>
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

import React, { useMemo, useState } from 'react';
import { Archive, ArchiveRestore, Calendar, Edit3, Flame, MapPin, Plus, ShieldCheck, Swords, Trash2 } from 'lucide-react';
import type { CheckIn, Habit, HabitColor, Wager } from '../types';
import { HeatmapGrid } from './HeatmapGrid';
import { DayDetailDrawer } from './DayDetailDrawer';
import { StatsPanel } from './StatsPanel';
import { ConfirmModal } from './ConfirmModal';
import { calculateStreak } from '../utils/dates';
import { deleteHabitEverywhere, toggleArchiveHabit } from '../db/database';

const PILL_DOTS: Record<HabitColor, string> = {
  emerald: 'bg-emerald-400',
  cyan: 'bg-cyan-400',
  amber: 'bg-amber-400',
  violet: 'bg-violet-400',
  rose: 'bg-rose-400',
  orange: 'bg-orange-400',
  sky: 'bg-sky-400',
  pink: 'bg-pink-400',
};

const PILL_ACTIVE: Record<HabitColor, string> = {
  emerald: 'border-emerald-400/60 bg-emerald-500/15 text-emerald-300',
  cyan: 'border-cyan-400/60 bg-cyan-500/15 text-cyan-300',
  amber: 'border-amber-400/60 bg-amber-500/15 text-amber-300',
  violet: 'border-violet-400/60 bg-violet-500/15 text-violet-300',
  rose: 'border-rose-400/60 bg-rose-500/15 text-rose-300',
  orange: 'border-orange-400/60 bg-orange-500/15 text-orange-300',
  sky: 'border-sky-400/60 bg-sky-500/15 text-sky-300',
  pink: 'border-pink-400/60 bg-pink-500/15 text-pink-300',
};

interface HeatmapsViewProps {
  habits: Habit[];
  checkIns: CheckIn[];
  wagers?: Wager[];
  profileId?: string;
  onNewHabit: () => void;
  onEditHabit: (habit: Habit) => void;
  onAfterMutate?: () => void;
}

export const HeatmapsView: React.FC<HeatmapsViewProps> = ({
  habits,
  checkIns,
  wagers = [],
  profileId,
  onNewHabit,
  onEditHabit,
  onAfterMutate,
}) => {
  const [selectedHabitId, setSelectedHabitId] = useState<string>('all');
  const [viewMode, setViewMode] = useState<'heatmap' | 'stats'>('heatmap');
  const [rangeDays, setRangeDays] = useState<'month' | 90 | 365>('month');
  const [drawerDateKey, setDrawerDateKey] = useState<string | null>(null);
  const [confirmDeleteHabit, setConfirmDeleteHabit] = useState<Habit | null>(null);

  const activeHabits = useMemo(
    () => habits.filter((h) => !h.archived),
    [habits]
  );
  const archivedHabits = useMemo(
    () => habits.filter((h) => Boolean(h.archived)),
    [habits]
  );

  const selectedHabit = useMemo(
    () => habits.find((h) => h.id === selectedHabitId) ?? null,
    [habits, selectedHabitId]
  );

  const filteredCheckIns = useMemo(() => {
    if (selectedHabitId === 'all') return checkIns;
    return checkIns.filter((c) => c.habitId === selectedHabitId);
  }, [checkIns, selectedHabitId]);

  const streak = useMemo(
    () => calculateStreak(filteredCheckIns),
    [filteredCheckIns]
  );

  const geoVerifiedCount = useMemo(
    () => filteredCheckIns.filter((c) => c.geo?.verified).length,
    [filteredCheckIns]
  );

  const handleDeleteHabit = async (habit: Habit) => {
    await deleteHabitEverywhere(habit.id);
    if (selectedHabitId === habit.id) setSelectedHabitId('all');
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-white">
            Activity Heatmaps
          </h1>
          <p className="text-xs text-slate-400">
            Tap any day cell to inspect proof &amp; reactions
          </p>
        </div>

        {/* Heatmap / Stats + 90d / 365d Toggle */}
        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-xl border border-white/[0.08] bg-[#131A26] p-1 text-xs">
            <button
              type="button"
              onClick={() => setViewMode('heatmap')}
              className={`rounded-lg px-2.5 py-1 font-medium transition ${
                viewMode === 'heatmap'
                  ? 'bg-emerald-500 text-slate-950'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Grid
            </button>
            <button
              type="button"
              onClick={() => setViewMode('stats')}
              className={`rounded-lg px-2.5 py-1 font-medium transition ${
                viewMode === 'stats'
                  ? 'bg-cyan-400 text-slate-950'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Stats
            </button>
          </div>

          {viewMode === 'heatmap' && (
            <div className="inline-flex rounded-xl border border-white/[0.08] bg-[#131A26] p-1 text-xs">
              <button
                type="button"
                onClick={() => setRangeDays('month')}
                className={`rounded-lg px-2 py-1 font-medium transition ${
                  rangeDays === 'month'
                    ? 'bg-emerald-500 text-slate-950'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Mo
              </button>
              <button
                type="button"
                onClick={() => setRangeDays(90)}
                className={`rounded-lg px-2 py-1 font-medium transition ${
                  rangeDays === 90
                    ? 'bg-emerald-500 text-slate-950'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                90d
              </button>
              <button
                type="button"
                onClick={() => setRangeDays(365)}
                className={`rounded-lg px-2 py-1 font-medium transition ${
                  rangeDays === 365
                    ? 'bg-emerald-500 text-slate-950'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                1Y
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Habit Filter Pills */}
      <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
        <button
          type="button"
          onClick={() => setSelectedHabitId('all')}
          className={`shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-medium transition ${
            selectedHabitId === 'all'
              ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-300'
              : 'border-white/[0.08] bg-[#131A26] text-slate-400 hover:text-white'
          }`}
        >
          All Habits
        </button>
        {habits.map((h) => (
          <button
            key={h.id}
            type="button"
            onClick={() => setSelectedHabitId(h.id)}
            className={`shrink-0 inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-medium transition ${
              selectedHabitId === h.id
                ? PILL_ACTIVE[h.color] ?? PILL_ACTIVE.emerald
                : 'border-white/[0.08] bg-[#131A26] text-slate-400 hover:text-white'
            }`}
          >
            <span className={`h-2 w-2 rounded-full ${PILL_DOTS[h.color] ?? 'bg-emerald-400'}`} />
            <span>{h.icon}</span>
            <span>{h.name}</span>
          </button>
        ))}
      </div>

      {viewMode === 'stats' ? (
        <StatsPanel
          checkIns={filteredCheckIns}
          selectedHabit={selectedHabit}
        />
      ) : (
        <div className="rounded-3xl border border-white/[0.08] bg-[#131A26] p-4">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
              <Calendar className="h-4 w-4 text-emerald-400" />
              <span>
                {selectedHabit
                  ? `${selectedHabit.icon} ${selectedHabit.name}`
                  : 'Combined Contributions'}
              </span>
            </div>
            <span className="text-[11px] text-slate-400">
              {filteredCheckIns.length} logs
            </span>
          </div>

          <HeatmapGrid
            checkIns={filteredCheckIns}
            rangeDays={rangeDays}
            color={selectedHabit?.color ?? 'all'}
            onSelectDay={(dateKey) => setDrawerDateKey(dateKey)}
          />

          {/* Stats Row */}
          <div className="mt-4 grid grid-cols-3 gap-2 border-t border-white/[0.06] pt-3">
            <div className="rounded-xl bg-[#0B0F17]/70 p-2.5 text-center">
              <div className="flex items-center justify-center gap-1 text-sm font-bold text-white">
                <Flame className="h-3.5 w-3.5 text-amber-400" />
                {streak}d
              </div>
              <div className="text-[10px] text-slate-400">Streak</div>
            </div>
            <div className="rounded-xl bg-[#0B0F17]/70 p-2.5 text-center">
              <div className="text-sm font-bold text-emerald-400">
                {filteredCheckIns.length}
              </div>
              <div className="text-[10px] text-slate-400">Total Logs</div>
            </div>
            <div className="rounded-xl bg-[#0B0F17]/70 p-2.5 text-center">
              <div className="flex items-center justify-center gap-1 text-sm font-bold text-cyan-400">
                <ShieldCheck className="h-3.5 w-3.5" />
                {geoVerifiedCount}
              </div>
              <div className="text-[10px] text-slate-400">GPS Proof</div>
            </div>
          </div>
        </div>
      )}

      {/* Active Wagers Snapshot */}
      {wagers.filter((w) => w.status === 'active').length > 0 && (
        <div className="rounded-2xl border border-amber-500/20 bg-amber-500/5 p-3.5 space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-300">
            <Swords className="h-3.5 w-3.5" />
            <span>Active Wagers</span>
          </div>
          {wagers
            .filter((w) => w.status === 'active')
            .map((w) => (
              <div
                key={w.id}
                className="flex items-center justify-between text-xs text-slate-300"
              >
                <span className="truncate font-medium">
                  {w.title} ({w.habitName})
                </span>
                <span className="shrink-0 text-[11px] text-amber-200/80">
                  vs {w.opponentName} · {w.targetPerWeek}x/wk
                </span>
              </div>
            ))}
        </div>
      )}

      {/* Habits & Geofences Manager */}
      <div className="space-y-3">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Habits &amp; Geofences
          </h2>
          <button
            type="button"
            onClick={onNewHabit}
            className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/15 px-2.5 py-1 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/25"
          >
            <Plus className="h-3.5 w-3.5" />
            New Habit
          </button>
        </div>

        {activeHabits.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-white/[0.08] bg-[#131A26]/50 p-5 text-center text-xs text-slate-400">
            No active habits yet. Tap &ldquo;New Habit&rdquo; to set up a habit and optional GPS geofence.
          </div>
        ) : (
          <div className="space-y-2.5">
            {activeHabits.map((habit) => (
              <div
                key={habit.id}
                className="flex items-center justify-between rounded-2xl border border-white/[0.08] bg-[#131A26] p-3.5 transition hover:border-white/[0.14]"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#0B0F17] text-lg">
                    {habit.icon}
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 truncate text-sm font-semibold text-white">
                      <span className="truncate">{habit.name}</span>
                      {habit.isPrivate && (
                        <span className="rounded-full bg-violet-500/15 px-1.5 py-0.5 text-[9px] text-violet-300">
                          Private
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                      <span>{habit.weeklyGoal}x/wk</span>
                      {habit.geofence && (
                        <span className="inline-flex items-center gap-1 text-emerald-400">
                          <MapPin className="h-3 w-3" />
                          {habit.geofence.name} ({habit.geofence.radiusMeters}m)
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => onEditHabit(habit)}
                    className="rounded-lg border border-white/[0.08] bg-[#0B0F17] p-2 text-slate-300 hover:text-white"
                    aria-label={`Edit ${habit.name}`}
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await toggleArchiveHabit(habit.id, true);
                      onAfterMutate?.();
                    }}
                    className="rounded-lg border border-white/[0.08] bg-[#0B0F17] p-2 text-slate-400 hover:text-amber-300"
                    aria-label={`Archive ${habit.name}`}
                    title="Archive habit"
                  >
                    <Archive className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteHabit(habit)}
                    className="rounded-lg border border-white/[0.08] bg-[#0B0F17] p-2 text-slate-400 hover:text-rose-400"
                    aria-label={`Delete ${habit.name}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Archived Habits (Private & Shared) */}
        {archivedHabits.length > 0 && (
          <div className="space-y-2 pt-2">
            <h3 className="px-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Archived Habits ({archivedHabits.length})
            </h3>
            {archivedHabits.map((habit) => (
              <div
                key={habit.id}
                className="flex items-center justify-between rounded-2xl border border-white/[0.05] bg-[#131A26]/60 p-3 opacity-80"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="text-base">{habit.icon}</span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 truncate text-xs font-semibold text-slate-200">
                      <span className="truncate">{habit.name}</span>
                      <span className="rounded-full bg-white/[0.06] px-1.5 py-0.5 text-[9px] text-slate-400">
                        {habit.isPrivate ? 'Private' : 'Shared'}
                      </span>
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={async () => {
                      await toggleArchiveHabit(habit.id, false);
                      onAfterMutate?.();
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-semibold text-emerald-300 hover:bg-emerald-500/20"
                  >
                    <ArchiveRestore className="h-3 w-3" />
                    Unarchive
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteHabit(habit)}
                    className="rounded-lg border border-white/[0.08] p-1.5 text-slate-500 hover:text-rose-400"
                    aria-label={`Delete ${habit.name}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <DayDetailDrawer
        dateKey={drawerDateKey}
        checkIns={
          drawerDateKey
            ? filteredCheckIns.filter((c) => c.dateKey === drawerDateKey)
            : []
        }
        habits={habits}
        profileId={profileId}
        onMutated={onAfterMutate}
        onClose={() => setDrawerDateKey(null)}
      />

      {confirmDeleteHabit && (
        <ConfirmModal
          title={`Delete "${confirmDeleteHabit.name}"?`}
          message="This removes the habit from Today and Heatmaps. You can restore it anytime from Squad → Recently Deleted."
          onConfirm={async () => {
            await handleDeleteHabit(confirmDeleteHabit);
            setConfirmDeleteHabit(null);
          }}
          onCancel={() => setConfirmDeleteHabit(null)}
        />
      )}
    </div>
  );
};

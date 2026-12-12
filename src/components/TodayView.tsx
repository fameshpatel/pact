import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Crosshair,
  Edit3,
  Flame,
  Loader2,
  Lock,
  MapPin,
  Pause,
  Play,
  Plus,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type { CheckIn, Habit, UserProfile, Wager } from '../types';
import {
  formatDistance,
  getCurrentPositionAsync,
  haversineDistanceMeters,
  type Coordinates,
} from '../utils/geo';
import { calculateStreak, toDateKey } from '../utils/dates';
import { deleteHabitEverywhere, seedDemoData } from '../db/database';
import { ConfirmModal } from './ConfirmModal';
import { CheckInModal } from './CheckInModal';

interface TodayViewProps {
  profile: UserProfile;
  habits: Habit[];
  checkIns: CheckIn[];
  wagers?: Wager[];
  activeTimer?: { habitId: string; startedAt: number | null } | null;
  timerDisplay?: string;
  onToggleTimer?: (habit: Habit) => void;
  onClearTimer?: () => void;
  getTimerElapsedMinutes?: (habitId: string) => number | null;
  onOpenNewHabit: () => void;
  onEditHabit?: (habit: Habit) => void;
  onAfterCheckIn?: () => void;
}

export const TodayView: React.FC<TodayViewProps> = ({
  profile,
  habits,
  checkIns,
  wagers = [],
  activeTimer,
  timerDisplay,
  onToggleTimer,
  onClearTimer,
  getTimerElapsedMinutes,
  onOpenNewHabit,
  onEditHabit,
  onAfterCheckIn,
}) => {
  const [coords, setCoords] = useState<Coordinates | null>(null);
  const [gpsStatus, setGpsStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [confirmDeleteHabit, setConfirmDeleteHabit] = useState<Habit | null>(null);
  const [checkInTargetHabit, setCheckInTargetHabit] = useState<Habit | null>(null);

  const todayKey = toDateKey();
  const streak = useMemo(() => calculateStreak(checkIns), [checkIns]);
  const todayCheckIns = useMemo(
    () => checkIns.filter((c) => c.dateKey === todayKey),
    [checkIns, todayKey]
  );

  const refreshGps = async () => {
    setGpsStatus('loading');
    setGpsError(null);
    try {
      const pos = await getCurrentPositionAsync();
      setCoords(pos);
      setGpsStatus('ready');
    } catch (err) {
      setGpsStatus('error');
      setGpsError(err instanceof Error ? err.message : 'GPS unavailable');
    }
  };

  useEffect(() => {
    if (habits.some((h) => h.geofence)) {
      refreshGps();
    }
  }, [habits.length]);

  const getMatchingWagers = (habit: Habit) => {
    const cleanName = habit.name.replace(/\s*\(Private\)$/i, '').toLowerCase();
    return wagers.filter(
      (w) =>
        w.status === 'active' &&
        w.habitName.replace(/\s*\(Private\)$/i, '').toLowerCase() === cleanName
    );
  };

  return (
    <div className="space-y-5">
      {/* Top Hero Card */}
      <div className="relative overflow-hidden rounded-3xl border border-white/[0.08] bg-gradient-to-br from-[#131A26] via-[#131A26] to-emerald-950/30 p-5">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
              {new Date().toLocaleDateString(undefined, {
                weekday: 'long',
                month: 'short',
                day: 'numeric',
              })}
            </p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-white">
              Today&apos;s Pact
            </h1>
          </div>

          <div className="flex items-center gap-2 rounded-2xl border border-amber-500/25 bg-amber-500/10 px-3.5 py-2">
            <Flame className="h-5 w-5 text-amber-400" />
            <div className="text-right">
              <div className="text-lg font-bold leading-none text-amber-300">
                {streak}d
              </div>
              <div className="text-[10px] text-amber-200/70">Streak</div>
            </div>
          </div>
        </div>

        {/* GPS Bar */}
        <div className="mt-4 flex items-center justify-between rounded-2xl border border-white/[0.06] bg-[#0B0F17]/70 px-3.5 py-2.5 text-xs">
          <div className="flex items-center gap-2 truncate pr-2">
            {gpsStatus === 'loading' ? (
              <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-cyan-400" />
            ) : (
              <MapPin
                className={`h-3.5 w-3.5 shrink-0 ${
                  gpsStatus === 'ready'
                    ? 'text-emerald-400'
                    : gpsStatus === 'error'
                    ? 'text-rose-400'
                    : 'text-slate-400'
                }`}
              />
            )}
            <span className="truncate text-slate-300">
              {gpsStatus === 'loading' && 'Locking GPS coordinates…'}
              {gpsStatus === 'ready' &&
                coords &&
                `GPS Locked (${coords.lat.toFixed(4)}, ${coords.lng.toFixed(4)})`}
              {gpsStatus === 'error' && (gpsError || 'GPS unavailable')}
              {gpsStatus === 'idle' && 'Tap refresh to lock GPS'}
            </span>
          </div>
          <button
            type="button"
            onClick={refreshGps}
            className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-white/[0.08] bg-white/[0.04] px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:bg-white/[0.08]"
          >
            <Crosshair className="h-3 w-3" />
            Refresh
          </button>
        </div>
      </div>

      {new Date().getHours() >= 18 &&
        streak > 0 &&
        todayCheckIns.length === 0 && (
          <div className="flex items-center gap-2.5 rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
            <span>
              Your <strong>{streak}-day streak</strong> is at risk today—log a
              habit before midnight!
            </span>
          </div>
        )}

      {toast && (
        <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs font-medium text-emerald-200">
          {toast}
        </div>
      )}

      {/* Habits List */}
      {habits.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-white/[0.1] bg-[#131A26]/60 p-7 text-center">
          <Sparkles className="mx-auto h-8 w-8 text-emerald-400" />
          <h3 className="mt-3 text-base font-semibold text-white">
            No habits tracked yet
          </h3>
          <p className="mt-1 text-xs text-slate-400">
            Create your first habit or load demo data to explore heatmaps,
            metrics, and head-to-head wagers.
          </p>
          <div className="mt-5 flex flex-col gap-2.5 sm:flex-row sm:justify-center">
            <button
              type="button"
              onClick={onOpenNewHabit}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 px-4 py-2.5 text-xs font-semibold text-slate-950"
            >
              <Plus className="h-4 w-4" />
              Create Habit
            </button>
            <button
              type="button"
              onClick={() => seedDemoData()}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/[0.1] bg-white/[0.04] px-4 py-2.5 text-xs font-semibold text-slate-200 hover:bg-white/[0.08]"
            >
              Load Demo Data
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Daily Check-Ins ({todayCheckIns.length} today)
            </h2>
            <button
              type="button"
              onClick={onOpenNewHabit}
              className="inline-flex items-center gap-1 text-xs font-medium text-emerald-400 hover:text-emerald-300"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Habit
            </button>
          </div>

          {habits.map((habit) => {
            const doneToday = todayCheckIns.filter((c) => c.habitId === habit.id);
            const isCheckedToday = doneToday.length > 0;
            const todayApprovals = doneToday.flatMap((c) => c.approvals ?? []);

            let distanceMeters: number | null = null;
            let inZone = true;
            if (habit.geofence) {
              if (coords) {
                distanceMeters = haversineDistanceMeters(
                  coords.lat,
                  coords.lng,
                  habit.geofence.lat,
                  habit.geofence.lng
                );
                inZone = distanceMeters <= habit.geofence.radiusMeters;
              } else {
                inZone = false;
              }
            }

            const isLocked = Boolean(habit.geofence?.required && !inZone);

            return (
              <div
                key={habit.id}
                className="rounded-2xl border border-white/[0.08] bg-[#131A26] p-4 transition hover:border-white/[0.14]"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-white/[0.08] bg-[#0B0F17] text-xl">
                      {habit.icon}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <h3 className="truncate text-sm font-semibold text-white">
                          {habit.name}
                        </h3>
                        {habit.isPrivate && (
                          <span className="rounded-full border border-violet-500/30 bg-violet-500/15 px-1.5 py-0.5 text-[9px] font-semibold text-violet-300">
                            Private
                          </span>
                        )}
                        {isCheckedToday && (
                          <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                            <Check className="h-3 w-3" />
                            Done ({doneToday.length})
                          </span>
                        )}
                        {todayApprovals.length > 0 && (
                          <span
                            title={`Approved by ${todayApprovals.map((a) => a.byName).join(', ')}`}
                            className="inline-flex items-center gap-0.5 rounded-full border border-emerald-400/40 bg-emerald-500/20 px-2 py-0.5 text-[10px] font-semibold text-emerald-300"
                          >
                            <Check className="h-3 w-3 stroke-[3] text-emerald-400" />
                            {todayApprovals[0].byName}
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 truncate text-xs text-slate-400">
                        Goal: {habit.weeklyGoal}x / week
                        {habit.geofence ? ` · ${habit.geofence.name}` : ''}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={isLocked}
                    onClick={() => setCheckInTargetHabit(habit)}
                    className={`shrink-0 inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition active:scale-95 ${
                      isLocked
                        ? 'cursor-not-allowed border border-white/[0.06] bg-slate-800/70 text-slate-500'
                        : isCheckedToday
                        ? 'border border-emerald-500/30 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                        : 'bg-gradient-to-r from-emerald-500 to-cyan-500 text-slate-950 shadow-md shadow-emerald-500/15'
                    }`}
                  >
                    {isLocked ? (
                      <Lock className="h-3.5 w-3.5" />
                    ) : (
                      <ShieldCheck className="h-3.5 w-3.5" />
                    )}
                    {isLocked ? 'Locked' : isCheckedToday ? '+1 Log' : 'Check In'}
                  </button>
                </div>

                {/* Secondary Action Row */}
                <div className="mt-2.5 flex items-center gap-1.5 border-t border-white/[0.05] pt-2.5">
                  <button
                    type="button"
                    onClick={() => onToggleTimer?.(habit)}
                    aria-label={`Timer for ${habit.name}`}
                    className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[11px] font-mono transition active:scale-95 ${
                      activeTimer?.habitId === habit.id
                        ? 'border-amber-400/50 bg-amber-500/15 text-amber-300'
                        : 'border-white/[0.08] bg-[#0B0F17] text-slate-300 hover:text-white'
                    }`}
                  >
                    {activeTimer?.habitId === habit.id ? (
                      <>
                        {activeTimer.startedAt ? (
                          <Pause className="h-3 w-3" />
                        ) : (
                          <Play className="h-3 w-3" />
                        )}
                        {timerDisplay}
                      </>
                    ) : (
                      <>
                        <Play className="h-3 w-3" />
                        <span>Timer</span>
                      </>
                    )}
                  </button>

                  <div className="ml-auto flex items-center gap-1.5">
                    {onEditHabit && (
                      <button
                        type="button"
                        onClick={() => onEditHabit(habit)}
                        aria-label={`Edit ${habit.name}`}
                        className="rounded-xl border border-white/[0.08] bg-[#0B0F17] p-1.5 text-slate-400 hover:text-white transition active:scale-95"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setConfirmDeleteHabit(habit)}
                      aria-label={`Delete ${habit.name}`}
                      className="rounded-xl border border-white/[0.08] bg-[#0B0F17] p-1.5 text-slate-500 hover:text-rose-400 transition active:scale-95"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {/* Real-time distance feedback */}
                {habit.geofence && (
                  <div className="mt-2.5 flex items-center justify-between rounded-xl border border-white/[0.05] bg-[#0B0F17]/70 px-3 py-2 text-[11px]">
                    <span
                      className={`font-medium ${
                        distanceMeters === null
                          ? 'text-slate-400'
                          : inZone
                          ? 'text-emerald-400'
                          : 'text-amber-300'
                      }`}
                    >
                      {distanceMeters === null
                        ? `Waiting for GPS (${habit.geofence.radiusMeters}m radius)`
                        : inZone
                        ? `You are ${formatDistance(distanceMeters)} from ${
                            habit.geofence.name
                          } — Ready to verify`
                        : `${formatDistance(distanceMeters)} away — Move within ${
                            habit.geofence.radiusMeters
                          }m to unlock`}
                    </span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {checkInTargetHabit && (
        <CheckInModal
          profile={profile}
          title={checkInTargetHabit.name}
          icon={checkInTargetHabit.icon}
          habit={checkInTargetHabit}
          matchingWagers={getMatchingWagers(checkInTargetHabit)}
          defaultSavePrivate={Boolean(checkInTargetHabit.isPrivate)}
          defaultCountWager={
            !checkInTargetHabit.isPrivate ||
            getMatchingWagers(checkInTargetHabit).some((w) =>
              w.optedInPrivateUserIds?.includes(profile.id)
            )
          }
          metricFields={
            checkInTargetHabit.metricFields && checkInTargetHabit.metricFields.length > 0
              ? checkInTargetHabit.metricFields
              : checkInTargetHabit.unit
              ? [
                  {
                    key: checkInTargetHabit.unit.toLowerCase(),
                    label: checkInTargetHabit.unit,
                    unit: checkInTargetHabit.unit,
                  },
                ]
              : []
          }
          presets={checkInTargetHabit.presets ?? []}
          coords={coords}
          elapsedMinutes={getTimerElapsedMinutes?.(checkInTargetHabit.id) ?? null}
          onSuccess={(msg) => {
            if (activeTimer?.habitId === checkInTargetHabit.id) {
              onClearTimer?.();
            }
            onAfterCheckIn?.();
            setToast(msg);
            window.setTimeout(() => setToast(null), 3200);
          }}
          onClose={() => setCheckInTargetHabit(null)}
        />
      )}

      {confirmDeleteHabit && (
        <ConfirmModal
          title={`Delete "${confirmDeleteHabit.name}"?`}
          message="This removes the habit from Today and Heatmaps. You can restore it anytime from Squad → Recently Deleted."
          onConfirm={async () => {
            await deleteHabitEverywhere(confirmDeleteHabit.id);
            setToast(`Deleted ${confirmDeleteHabit.name} (recoverable in Squad).`);
            setConfirmDeleteHabit(null);
            window.setTimeout(() => setToast(null), 3000);
          }}
          onCancel={() => setConfirmDeleteHabit(null)}
        />
      )}
    </div>
  );
};

import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Crosshair,
  Flame,
  Loader2,
  Lock,
  MapPin,
  Plus,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type { CheckIn, Habit, UserProfile } from '../types';
import {
  formatDistance,
  getCurrentPositionAsync,
  haversineDistanceMeters,
  type Coordinates,
} from '../utils/geo';
import { calculateStreak, toDateKey } from '../utils/dates';
import { generateId, shortSignature, signCheckIn } from '../utils/crypto';
import { db, seedDemoData } from '../db/database';

interface TodayViewProps {
  profile: UserProfile;
  habits: Habit[];
  checkIns: CheckIn[];
  onOpenNewHabit: () => void;
  onAfterCheckIn?: () => void;
}

export const TodayView: React.FC<TodayViewProps> = ({
  profile,
  habits,
  checkIns,
  onOpenNewHabit,
  onAfterCheckIn,
}) => {
  const [coords, setCoords] = useState<Coordinates | null>(null);
  const [gpsStatus, setGpsStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [checkingId, setCheckingId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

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

  const handleCheckIn = async (habit: Habit) => {
    setCheckingId(habit.id);
    try {
      const timestamp = Date.now();
      let geoProof: CheckIn['geo'] = null;
      let lat: number | null = coords?.lat ?? null;
      let lng: number | null = coords?.lng ?? null;

      if (habit.geofence) {
        if (!coords) {
          throw new Error('Acquire GPS location first to verify this geofence.');
        }
        const dist = haversineDistanceMeters(
          coords.lat,
          coords.lng,
          habit.geofence.lat,
          habit.geofence.lng
        );
        const inside = dist <= habit.geofence.radiusMeters;
        if (habit.geofence.required && !inside) {
          throw new Error(
            `You are ${formatDistance(dist)} from ${habit.geofence.name}. Move within ${habit.geofence.radiusMeters}m.`
          );
        }
        geoProof = {
          lat: coords.lat,
          lng: coords.lng,
          distanceMeters: dist,
          zoneName: habit.geofence.name,
          verified: inside,
        };
      }

      const signature = await signCheckIn({
        timestamp,
        lat,
        lng,
        habitId: habit.id,
        ownerId: profile.id,
      });

      const entry: CheckIn = {
        id: generateId('ci'),
        habitId: habit.id,
        habitName: habit.name,
        ownerId: profile.id,
        dateKey: todayKey,
        timestamp,
        durationMinutes: 45,
        intensity: 2,
        geo: geoProof,
        signature,
        reactions: [],
      };

      await db.checkIns.put(entry);
      onAfterCheckIn?.();
      setToast(`Checked in to ${habit.name} · ${shortSignature(signature)}`);
      window.setTimeout(() => setToast(null), 3200);
    } catch (err) {
      setToast(err instanceof Error ? err.message : 'Check-in failed.');
      window.setTimeout(() => setToast(null), 3500);
    } finally {
      setCheckingId(null);
    }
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
            Create your first geolocked habit or load demo data to explore heatmaps,
            GPS proof, and head-to-head wagers.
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
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-white/[0.08] bg-[#0B0F17] text-xl">
                      {habit.icon}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <h3 className="truncate text-sm font-semibold text-white">
                          {habit.name}
                        </h3>
                        {isCheckedToday && (
                          <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                            <Check className="h-3 w-3" />
                            Done ({doneToday.length})
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-xs text-slate-400">
                        Goal: {habit.weeklyGoal}x / week
                        {habit.geofence ? ` · ${habit.geofence.name}` : ''}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={isLocked || checkingId === habit.id}
                    onClick={() => handleCheckIn(habit)}
                    className={`shrink-0 inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition active:scale-95 ${
                      isLocked
                        ? 'cursor-not-allowed border border-white/[0.06] bg-slate-800/70 text-slate-500'
                        : isCheckedToday
                        ? 'border border-emerald-500/30 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                        : 'bg-gradient-to-r from-emerald-500 to-cyan-500 text-slate-950 shadow-md shadow-emerald-500/15'
                    }`}
                  >
                    {checkingId === habit.id ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : isLocked ? (
                      <Lock className="h-3.5 w-3.5" />
                    ) : (
                      <ShieldCheck className="h-3.5 w-3.5" />
                    )}
                    {isLocked ? 'Locked' : isCheckedToday ? '+1 Log' : 'Check In'}
                  </button>
                </div>

                {/* Real-time distance feedback */}
                {habit.geofence && (
                  <div className="mt-3 flex items-center justify-between rounded-xl border border-white/[0.05] bg-[#0B0F17]/70 px-3 py-2 text-[11px]">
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
                    {habit.geofence.required && (
                      <span className="ml-2 shrink-0 rounded bg-white/[0.06] px-1.5 py-0.5 text-[10px] text-slate-400">
                        Geolock
                      </span>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

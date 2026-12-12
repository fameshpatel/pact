import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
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
  X,
} from 'lucide-react';
import type { CheckIn, ExerciseEntry, Habit, UserProfile, Wager } from '../types';
import {
  formatDistance,
  getCurrentPositionAsync,
  haversineDistanceMeters,
  type Coordinates,
} from '../utils/geo';
import { calculateStreak, toDateKey } from '../utils/dates';
import { generateId, shortSignature, signCheckIn } from '../utils/crypto';
import { compressImageFile } from '../utils/image';
import { db, deleteHabitEverywhere, seedDemoData } from '../db/database';
import { ConfirmModal } from './ConfirmModal';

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
  const [checkingId, setCheckingId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [pendingPhotos, setPendingPhotos] = useState<Record<string, string>>({});
  const [metricInputs, setMetricInputs] = useState<Record<string, Record<string, string>>>({});
  const [subTagInputs, setSubTagInputs] = useState<Record<string, string>>({});
  const [exerciseInputs, setExerciseInputs] = useState<Record<string, ExerciseEntry[]>>({});
  const [showExercises, setShowExercises] = useState<Record<string, boolean>>({});
  const [routeModes, setRouteModes] = useState<
    Record<string, 'default' | 'private' | 'wager' | 'both' | 'neither'>
  >({});
  const [noteInputs, setNoteInputs] = useState<Record<string, string>>({});
  const [photoTargetHabitId, setPhotoTargetHabitId] = useState<string | null>(null);
  const [confirmDeleteHabit, setConfirmDeleteHabit] = useState<Habit | null>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);

  const handleOpenPhotoPicker = (habitId: string) => {
    setPhotoTargetHabitId(habitId);
    photoInputRef.current?.click();
  };

  const handlePhotoSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const targetId = photoTargetHabitId;
    e.target.value = '';
    if (!file || !targetId) return;

    try {
      const dataUrl = await compressImageFile(file);
      setPendingPhotos((prev) => ({ ...prev, [targetId]: dataUrl }));
    } catch (err) {
      setToast(
        err instanceof Error ? err.message : 'Could not process photo.'
      );
      window.setTimeout(() => setToast(null), 3000);
    }
  };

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
        if (coords) {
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
        } else if (habit.geofence.required) {
          throw new Error('Acquire GPS location first to verify this geofence.');
        }
      }

      const signature = await signCheckIn({
        timestamp,
        lat,
        lng,
        habitId: habit.id,
        ownerId: profile.id,
      });

      const photoDataUrl = pendingPhotos[habit.id];
      if (habit.requirePhoto && !photoDataUrl) {
        throw new Error(`Add a photo proof first to verify ${habit.name}.`);
      }

      const fields =
        habit.metricFields && habit.metricFields.length > 0
          ? habit.metricFields
          : habit.unit
          ? [{ key: habit.unit.toLowerCase(), label: habit.unit, unit: habit.unit }]
          : [];

      const habitMetricsRaw = metricInputs[habit.id] ?? {};
      const parsedMetrics: Record<string, number> = {};
      for (const f of fields) {
        const raw = habitMetricsRaw[f.key];
        if (raw !== undefined && raw.trim() !== '') {
          const num = Number(raw);
          if (Number.isFinite(num)) {
            parsedMetrics[f.key] = num;
          }
        }
      }
      const primaryValue =
        fields.length > 0 && parsedMetrics[fields[0].key] !== undefined
          ? parsedMetrics[fields[0].key]
          : undefined;

      const timerMins = getTimerElapsedMinutes?.(habit.id) ?? null;
      const minsFromMetric = parsedMetrics['mins'];
      const elapsedMins =
        timerMins ?? (typeof minsFromMetric === 'number' ? minsFromMetric : 45);
      const noteText = noteInputs[habit.id]?.trim() || undefined;
      const subTagText = subTagInputs[habit.id]?.trim() || undefined;
      const cleanExercises = (exerciseInputs[habit.id] ?? []).filter(
        (ex) => ex.name.trim() !== ''
      );

      const route = routeModes[habit.id] ?? 'default';
      const isPrivateLog =
        route === 'private'
          ? true
          : route === 'wager'
          ? false
          : route === 'both'
          ? true
          : Boolean(habit.isPrivate);
      const includeInWagers = route === 'both' || route === 'wager';
      const excludeFromWagers = route === 'neither' || route === 'private';

      const entry: CheckIn = {
        id: generateId('ci'),
        habitId: habit.id,
        habitName: habit.name,
        ownerId: profile.id,
        dateKey: todayKey,
        timestamp,
        durationMinutes: elapsedMins,
        intensity: 2,
        value: primaryValue,
        metrics: Object.keys(parsedMetrics).length > 0 ? parsedMetrics : undefined,
        exercises: cleanExercises.length > 0 ? cleanExercises : undefined,
        subTag: subTagText,
        isPrivate: isPrivateLog,
        includeInWagers: includeInWagers || undefined,
        excludeFromWagers: excludeFromWagers || undefined,
        note: noteText,
        photoDataUrl,
        geo: geoProof,
        signature,
        reactions: [],
      };

      await db.checkIns.put(entry);
      if (fields.length > 0) {
        setMetricInputs((prev) => ({ ...prev, [habit.id]: {} }));
      }
      if (cleanExercises.length > 0) {
        setExerciseInputs((prev) => ({ ...prev, [habit.id]: [] }));
        setShowExercises((prev) => ({ ...prev, [habit.id]: false }));
      }
      if (subTagText) {
        setSubTagInputs((prev) => ({ ...prev, [habit.id]: '' }));
      }
      if (noteText) {
        setNoteInputs((prev) => ({ ...prev, [habit.id]: '' }));
      }
      if (activeTimer?.habitId === habit.id) {
        onClearTimer?.();
      }
      if (photoDataUrl) {
        setPendingPhotos((prev) => {
          const next = { ...prev };
          delete next[habit.id];
          return next;
        });
      }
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
                    disabled={
                      isLocked ||
                      checkingId === habit.id ||
                      Boolean(habit.requirePhoto && !pendingPhotos[habit.id])
                    }
                    onClick={() => handleCheckIn(habit)}
                    className={`shrink-0 inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition active:scale-95 ${
                      isLocked || (habit.requirePhoto && !pendingPhotos[habit.id])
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
                    {isLocked
                      ? 'Locked'
                      : habit.requirePhoto && !pendingPhotos[habit.id]
                      ? 'Photo Req'
                      : isCheckedToday
                      ? '+1 Log'
                      : 'Check In'}
                  </button>
                </div>

                {/* Secondary Action Row (No Overlap on Mobile) */}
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

                  <button
                    type="button"
                    onClick={() => handleOpenPhotoPicker(habit.id)}
                    aria-label={`Add photo proof for ${habit.name}`}
                    className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[11px] transition active:scale-95 ${
                      pendingPhotos[habit.id]
                        ? 'border-cyan-400/50 bg-cyan-500/15 text-cyan-300'
                        : 'border-white/[0.08] bg-[#0B0F17] text-slate-300 hover:text-white'
                    }`}
                  >
                    <Camera className="h-3.5 w-3.5" />
                    <span>Photo</span>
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

                {/* Optional Split / Sub-Tag Pills (e.g. Push / Pull / Legs or Book Title) */}
                {(habit.presets?.length || habit.name.toLowerCase().includes('read') || habit.name.toLowerCase().includes('gym')) && (
                  <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                    {(habit.presets ?? []).map((preset) => {
                      const active = subTagInputs[habit.id] === preset;
                      return (
                        <button
                          key={preset}
                          type="button"
                          onClick={() =>
                            setSubTagInputs((prev) => ({
                              ...prev,
                              [habit.id]: active ? '' : preset,
                            }))
                          }
                          className={`rounded-full border px-2.5 py-0.5 text-[10px] font-medium transition ${
                            active
                              ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-300'
                              : 'border-white/[0.08] bg-[#0B0F17] text-slate-400 hover:text-white'
                          }`}
                        >
                          {preset}
                        </button>
                      );
                    })}
                    <input
                      type="text"
                      value={subTagInputs[habit.id] ?? ''}
                      onChange={(e) =>
                        setSubTagInputs((prev) => ({
                          ...prev,
                          [habit.id]: e.target.value,
                        }))
                      }
                      placeholder={
                        habit.name.toLowerCase().includes('read')
                          ? 'Book title (optional)…'
                          : 'Type / split (optional)…'
                      }
                      className="min-w-[110px] flex-1 rounded-full border border-white/[0.06] bg-[#0B0F17]/60 px-2.5 py-1 text-[10px] text-white placeholder-slate-500 focus:outline-none"
                    />
                  </div>
                )}

                {/* Optional Numeric Inputs for Tracked Metrics */}
                {(() => {
                  const fields =
                    habit.metricFields && habit.metricFields.length > 0
                      ? habit.metricFields
                      : habit.unit
                      ? [{ key: habit.unit.toLowerCase(), label: habit.unit, unit: habit.unit }]
                      : [];
                  if (fields.length === 0) return null;
                  return (
                    <div className="mt-2.5 grid grid-cols-2 gap-2">
                      {fields.map((f) => (
                        <div
                          key={f.key}
                          className="flex items-center gap-1.5 rounded-xl border border-white/[0.06] bg-[#0B0F17]/70 px-2.5 py-1.5"
                        >
                          <input
                            type="number"
                            step="any"
                            value={metricInputs[habit.id]?.[f.key] ?? ''}
                            onChange={(e) =>
                              setMetricInputs((prev) => ({
                                ...prev,
                                [habit.id]: {
                                  ...(prev[habit.id] ?? {}),
                                  [f.key]: e.target.value,
                                },
                              }))
                            }
                            placeholder={f.label || f.unit}
                            className="w-full bg-transparent font-mono text-xs text-white placeholder-slate-500 focus:outline-none"
                          />
                          <span className="shrink-0 text-[10px] font-medium text-emerald-400">
                            {f.unit}
                          </span>
                        </div>
                      ))}
                    </div>
                  );
                })()}

                {/* Optional Private vs Wager Routing when an active wager exists */}
                {wagers.some((w) => w.status === 'active') && (
                  <div className="mt-2.5 flex flex-wrap items-center gap-1 text-[10px]">
                    <span className="text-slate-500 mr-1">Log to:</span>
                    {(
                      [
                        { id: 'private', label: 'Private' },
                        { id: 'wager', label: 'Wager' },
                        { id: 'both', label: 'Both' },
                        { id: 'neither', label: 'Neither' },
                      ] as const
                    ).map((opt) => {
                      const active = (routeModes[habit.id] ?? 'default') === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() =>
                            setRouteModes((prev) => ({
                              ...prev,
                              [habit.id]: active ? 'default' : opt.id,
                            }))
                          }
                          className={`rounded-full border px-2 py-0.5 font-medium transition ${
                            active
                              ? 'border-cyan-400/60 bg-cyan-500/20 text-cyan-300'
                              : 'border-white/[0.06] bg-[#0B0F17] text-slate-400 hover:text-white'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Optional Per-Exercise Weight & Reps (for Gym / Workout habits) */}
                {(habit.name.toLowerCase().includes('gym') ||
                  habit.name.toLowerCase().includes('lift') ||
                  habit.name.toLowerCase().includes('workout') ||
                  Boolean(habit.presets?.length)) && (
                  <div className="mt-2">
                    <button
                      type="button"
                      onClick={() => {
                        setShowExercises((prev) => ({
                          ...prev,
                          [habit.id]: !prev[habit.id],
                        }));
                        if (
                          !showExercises[habit.id] &&
                          (exerciseInputs[habit.id]?.length ?? 0) === 0
                        ) {
                          setExerciseInputs((prev) => ({
                            ...prev,
                            [habit.id]: [{ name: '', weight: undefined, reps: undefined }],
                          }));
                        }
                      }}
                      className="text-[11px] font-medium text-emerald-400 hover:text-emerald-300"
                    >
                      {showExercises[habit.id]
                        ? '− Hide Exercises'
                        : `+ Log Exercises (${(exerciseInputs[habit.id] ?? []).filter((e) => e.name).length || 'Bench, Flys…'})`}
                    </button>

                    {showExercises[habit.id] && (
                      <div className="mt-2 space-y-1.5 rounded-xl border border-white/[0.06] bg-[#0B0F17]/60 p-2.5">
                        {(exerciseInputs[habit.id] ?? []).map((ex, idx) => (
                          <div key={idx} className="grid grid-cols-12 gap-1.5">
                            <input
                              type="text"
                              value={ex.name}
                              onChange={(e) =>
                                setExerciseInputs((prev) => ({
                                  ...prev,
                                  [habit.id]: (prev[habit.id] ?? []).map((item, i) =>
                                    i === idx ? { ...item, name: e.target.value } : item
                                  ),
                                }))
                              }
                              placeholder="Exercise (Bench Press)"
                              className="col-span-6 rounded-lg border border-white/[0.08] bg-[#131A26] px-2 py-1 text-[11px] text-white placeholder-slate-500 focus:outline-none"
                            />
                            <input
                              type="number"
                              step="any"
                              value={ex.weight ?? ''}
                              onChange={(e) =>
                                setExerciseInputs((prev) => ({
                                  ...prev,
                                  [habit.id]: (prev[habit.id] ?? []).map((item, i) =>
                                    i === idx
                                      ? {
                                          ...item,
                                          weight:
                                            e.target.value === ''
                                              ? undefined
                                              : Number(e.target.value),
                                        }
                                      : item
                                  ),
                                }))
                              }
                              placeholder="lbs"
                              className="col-span-3 rounded-lg border border-white/[0.08] bg-[#131A26] px-2 py-1 font-mono text-[11px] text-white placeholder-slate-500 focus:outline-none"
                            />
                            <input
                              type="number"
                              value={ex.reps ?? ''}
                              onChange={(e) =>
                                setExerciseInputs((prev) => ({
                                  ...prev,
                                  [habit.id]: (prev[habit.id] ?? []).map((item, i) =>
                                    i === idx
                                      ? {
                                          ...item,
                                          reps:
                                            e.target.value === ''
                                              ? undefined
                                              : Number(e.target.value),
                                        }
                                      : item
                                  ),
                                }))
                              }
                              placeholder="reps"
                              className="col-span-2 rounded-lg border border-white/[0.08] bg-[#131A26] px-1.5 py-1 font-mono text-[11px] text-white placeholder-slate-500 focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                setExerciseInputs((prev) => ({
                                  ...prev,
                                  [habit.id]: (prev[habit.id] ?? []).filter(
                                    (_, i) => i !== idx
                                  ),
                                }))
                              }
                              className="col-span-1 text-xs text-slate-500 hover:text-rose-400"
                            >
                              ×
                            </button>
                          </div>
                        ))}
                        <button
                          type="button"
                          onClick={() =>
                            setExerciseInputs((prev) => ({
                              ...prev,
                              [habit.id]: [
                                ...(prev[habit.id] ?? []),
                                { name: '', weight: undefined, reps: undefined },
                              ],
                            }))
                          }
                          className="text-[11px] font-semibold text-cyan-300 hover:text-cyan-200"
                        >
                          + Add Exercise
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* Optional Check-In Note */}
                <div className="mt-2.5">
                  <input
                    type="text"
                    value={noteInputs[habit.id] ?? ''}
                    onChange={(e) =>
                      setNoteInputs((prev) => ({
                        ...prev,
                        [habit.id]: e.target.value,
                      }))
                    }
                    placeholder="Add note (optional, e.g. Hit PR / Ch. 4)…"
                    className="w-full rounded-xl border border-white/[0.05] bg-[#0B0F17]/50 px-3 py-1.5 text-[11px] text-slate-200 placeholder-slate-500 focus:border-emerald-500/40 focus:outline-none"
                  />
                </div>

                {/* Attached Photo Proof Preview */}
                {pendingPhotos[habit.id] && (
                  <div className="mt-3 flex items-center justify-between rounded-xl border border-cyan-500/30 bg-cyan-500/5 p-2">
                    <div className="flex items-center gap-2.5">
                      <img
                        src={pendingPhotos[habit.id]}
                        alt="Proof preview"
                        className="h-10 w-10 rounded-lg object-cover border border-white/10"
                      />
                      <span className="text-xs font-medium text-cyan-200">
                        Photo proof ready
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setPendingPhotos((prev) => {
                          const next = { ...prev };
                          delete next[habit.id];
                          return next;
                        })
                      }
                      className="rounded-lg p-1 text-slate-400 hover:text-white"
                      aria-label="Remove photo"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                )}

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
      <input
        ref={photoInputRef}
        type="file"
        accept="image/*"
        onChange={handlePhotoSelected}
        className="hidden"
      />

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

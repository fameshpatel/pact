import React, { useRef, useState } from 'react';
import {
  Camera,
  Loader2,
  Lock,
  ShieldCheck,
  Swords,
  X,
} from 'lucide-react';
import type {
  CheckIn,
  ExerciseEntry,
  Habit,
  MetricField,
  UserProfile,
  Wager,
} from '../types';
import { generateId, shortSignature, signCheckIn } from '../utils/crypto';
import { compressImageFile } from '../utils/image';
import { toDateKey } from '../utils/dates';
import {
  formatDistance,
  haversineDistanceMeters,
  type Coordinates,
} from '../utils/geo';
import { db } from '../db/database';

interface CheckInModalProps {
  profile: UserProfile;
  title: string;
  icon?: string;
  habit: Habit | null;
  matchingWagers: Wager[];
  defaultSavePrivate: boolean;
  defaultCountWager: boolean;
  metricFields: MetricField[];
  presets: string[];
  coords: Coordinates | null;
  elapsedMinutes: number | null;
  onSuccess: (message: string) => void;
  onClose: () => void;
}

export const CheckInModal: React.FC<CheckInModalProps> = ({
  profile,
  title,
  icon = '⚡',
  habit,
  matchingWagers,
  defaultSavePrivate,
  defaultCountWager,
  metricFields,
  presets,
  coords,
  elapsedMinutes,
  onSuccess,
  onClose,
}) => {
  const [subTag, setSubTag] = useState('');
  const [metricsRaw, setMetricsRaw] = useState<Record<string, string>>({});
  const [exercises, setExercises] = useState<ExerciseEntry[]>([]);
  const [showExercises, setShowExercises] = useState(false);
  const [note, setNote] = useState('');
  const [photoDataUrl, setPhotoDataUrl] = useState<string | undefined>(undefined);
  const [saveToPrivate, setSaveToPrivate] = useState(defaultSavePrivate);
  const [selectedWagerIds, setSelectedWagerIds] = useState<string[]>(() =>
    defaultCountWager ? matchingWagers.map((w) => w.id) : []
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);

  const isGymLike =
    /\b(gym|lift|lifting|workout|weights|strength)\b/i.test(title);

  const handlePhotoPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const compressed = await compressImageFile(file);
      setPhotoDataUrl(compressed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read image.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (habit?.requirePhoto && !photoDataUrl) {
      setError(`Photo proof is required for ${title}.`);
      return;
    }

    setSaving(true);
    try {
      const timestamp = Date.now();
      const todayKey = toDateKey();
      let geoProof: CheckIn['geo'] = null;
      const lat = coords?.lat ?? null;
      const lng = coords?.lng ?? null;

      if (habit?.geofence) {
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

      const parsedMetrics: Record<string, number> = {};
      for (const f of metricFields) {
        const raw = metricsRaw[f.key];
        if (raw !== undefined && raw.trim() !== '') {
          const n = Number(raw);
          if (Number.isFinite(n)) parsedMetrics[f.key] = n;
        }
      }

      const primaryValue =
        metricFields.length > 0 && parsedMetrics[metricFields[0].key] !== undefined
          ? parsedMetrics[metricFields[0].key]
          : undefined;

      const minsFromMetric = parsedMetrics['mins'];
      const durationMinutes =
        elapsedMinutes ??
        (typeof minsFromMetric === 'number' ? minsFromMetric : 45);

      const cleanExercises = exercises.filter((ex) => ex.name.trim() !== '');

      const sig = await signCheckIn({
        timestamp,
        lat,
        lng,
        habitId: habit?.id ?? `wager-${title.toLowerCase()}`,
        ownerId: profile.id,
      });

      const isPrivateLog = saveToPrivate;
      const includeInWagers = selectedWagerIds.length > 0;
      const excludeFromWagers = selectedWagerIds.length === 0;

      const entry: CheckIn = {
        id: generateId('ci'),
        habitId: habit?.id ?? `wager-${title.toLowerCase()}`,
        habitName: habit?.name ?? title,
        ownerId: profile.id,
        dateKey: todayKey,
        timestamp,
        durationMinutes,
        intensity: 2,
        value: primaryValue,
        metrics: Object.keys(parsedMetrics).length > 0 ? parsedMetrics : undefined,
        exercises: cleanExercises.length > 0 ? cleanExercises : undefined,
        subTag: subTag.trim() || undefined,
        isPrivate: isPrivateLog,
        includeInWagers: includeInWagers || undefined,
        excludeFromWagers: excludeFromWagers || undefined,
        targetWagerIds:
          selectedWagerIds.length > 0 ? selectedWagerIds : undefined,
        note: note.trim() || undefined,
        photoDataUrl,
        geo: geoProof,
        signature: sig,
        reactions: [],
      };

      await db.checkIns.put(entry);
      onSuccess(`Logged ${title} · ${shortSignature(sig)}`);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Check-in failed.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 backdrop-blur-sm sm:items-center"
      onClick={onClose}
    >
      <div
        className="animate-sheet-up w-full max-w-md max-h-[90vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl border border-white/[0.1] bg-[#131A26] p-5 pb-8 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#0B0F17] text-lg">
              {icon}
            </span>
            <div>
              <h2 className="text-base font-bold text-white">
                Check In: {title}
              </h2>
              <p className="text-[11px] text-slate-400">
                Add details &amp; choose where this log counts
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full border border-white/[0.08] bg-white/[0.04] p-2 text-slate-400 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
          {/* Split / Sub-Tag / Book Title */}
          <div>
            <label className="block text-xs font-medium text-slate-400">
              {title.toLowerCase().includes('read')
                ? 'Book Title / Topic (optional)'
                : 'Split / Type (optional)'}
            </label>
            {presets.length > 0 && (
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {presets.map((p) => {
                  const active = subTag === p;
                  return (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setSubTag(active ? '' : p)}
                      className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                        active
                          ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-300'
                          : 'border-white/[0.08] bg-[#0B0F17] text-slate-400 hover:text-white'
                      }`}
                    >
                      {p}
                    </button>
                  );
                })}
              </div>
            )}
            <input
              type="text"
              value={subTag}
              onChange={(e) => setSubTag(e.target.value)}
              placeholder={
                title.toLowerCase().includes('read')
                  ? 'e.g. Atomic Habits'
                  : 'e.g. Push, Pull, Chest Day…'
              }
              className="mt-1.5 w-full rounded-xl border border-white/[0.1] bg-[#0B0F17] px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
            />
          </div>

          {/* Metric Fields */}
          {metricFields.length > 0 && (
            <div className="grid grid-cols-2 gap-2">
              {metricFields.map((f) => (
                <div
                  key={f.key}
                  className="flex items-center gap-1.5 rounded-xl border border-white/[0.08] bg-[#0B0F17] px-3 py-2"
                >
                  <input
                    type="number"
                    step="any"
                    value={metricsRaw[f.key] ?? ''}
                    onChange={(e) =>
                      setMetricsRaw((prev) => ({
                        ...prev,
                        [f.key]: e.target.value,
                      }))
                    }
                    placeholder={f.label || f.unit}
                    className="w-full bg-transparent font-mono text-xs text-white placeholder-slate-500 focus:outline-none"
                  />
                  <span className="shrink-0 text-[11px] font-medium text-emerald-400">
                    {f.unit}
                  </span>
                </div>
              ))}
            </div>
          )}

          {/* Per-Exercise Weight & Reps (for Gym/Workouts) */}
          {isGymLike && (
            <div className="rounded-2xl border border-white/[0.08] bg-[#0B0F17]/70 p-3">
              <button
                type="button"
                onClick={() => {
                  setShowExercises((v) => !v);
                  if (!showExercises && exercises.length === 0) {
                    setExercises([{ name: '', weight: undefined, reps: undefined }]);
                  }
                }}
                className="text-xs font-semibold text-emerald-400 hover:text-emerald-300"
              >
                {showExercises
                  ? '− Hide Exercises'
                  : '+ Add Exercises (Bench Press, Flys…)'}
              </button>

              {showExercises && (
                <div className="mt-2.5 space-y-2">
                  {exercises.map((ex, idx) => (
                    <div key={idx} className="grid grid-cols-12 gap-1.5">
                      <input
                        type="text"
                        value={ex.name}
                        onChange={(e) =>
                          setExercises((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, name: e.target.value } : item
                            )
                          )
                        }
                        placeholder="Exercise"
                        className="col-span-6 rounded-lg border border-white/[0.08] bg-[#131A26] px-2 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none"
                      />
                      <input
                        type="number"
                        step="any"
                        value={ex.weight ?? ''}
                        onChange={(e) =>
                          setExercises((prev) =>
                            prev.map((item, i) =>
                              i === idx
                                ? {
                                    ...item,
                                    weight:
                                      e.target.value === ''
                                        ? undefined
                                        : Number(e.target.value),
                                  }
                                : item
                            )
                          )
                        }
                        placeholder="lbs"
                        className="col-span-3 rounded-lg border border-white/[0.08] bg-[#131A26] px-2 py-1.5 font-mono text-xs text-white placeholder-slate-500 focus:outline-none"
                      />
                      <input
                        type="number"
                        value={ex.reps ?? ''}
                        onChange={(e) =>
                          setExercises((prev) =>
                            prev.map((item, i) =>
                              i === idx
                                ? {
                                    ...item,
                                    reps:
                                      e.target.value === ''
                                        ? undefined
                                        : Number(e.target.value),
                                  }
                                : item
                            )
                          )
                        }
                        placeholder="reps"
                        className="col-span-2 rounded-lg border border-white/[0.08] bg-[#131A26] px-1.5 py-1.5 font-mono text-xs text-white placeholder-slate-500 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setExercises((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="col-span-1 text-sm text-slate-500 hover:text-rose-400"
                      >
                        ×
                      </button>
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={() =>
                      setExercises((prev) => [
                        ...prev,
                        { name: '', weight: undefined, reps: undefined },
                      ])
                    }
                    className="text-xs font-semibold text-cyan-300"
                  >
                    + Add Another Exercise
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Note + Photo Proof */}
          <div className="flex gap-2">
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Note (optional)…"
              className="flex-1 rounded-xl border border-white/[0.1] bg-[#0B0F17] px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => photoInputRef.current?.click()}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                photoDataUrl
                  ? 'border-cyan-400/50 bg-cyan-500/15 text-cyan-300'
                  : 'border-white/[0.1] bg-[#0B0F17] text-slate-300 hover:text-white'
              }`}
            >
              <Camera className="h-4 w-4" />
              {photoDataUrl ? 'Photo ✓' : 'Photo'}
            </button>
            <input
              ref={photoInputRef}
              type="file"
              accept="image/*"
              onChange={handlePhotoPick}
              className="hidden"
            />
          </div>

          {photoDataUrl && (
            <div className="flex items-center justify-between rounded-xl border border-cyan-500/30 bg-cyan-500/5 p-2">
              <img
                src={photoDataUrl}
                alt="Proof"
                className="h-12 w-12 rounded-lg object-cover"
              />
              <button
                type="button"
                onClick={() => setPhotoDataUrl(undefined)}
                className="text-xs text-rose-300 hover:text-rose-200 px-2"
              >
                Remove Photo
              </button>
            </div>
          )}

          {/* Bidirectional Routing: Private Habit & Active Wager */}
          <div className="space-y-2 rounded-2xl border border-white/[0.08] bg-[#0B0F17]/80 p-3.5">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Where should this check-in count?
            </div>

            <label className="flex items-center justify-between text-xs text-slate-200">
              <span className="flex items-center gap-2">
                <Lock className="h-3.5 w-3.5 text-violet-400" />
                Save to Private Habit ({title})
              </span>
              <input
                type="checkbox"
                checked={saveToPrivate}
                onChange={(e) => setSaveToPrivate(e.target.checked)}
                className="h-4 w-4 accent-violet-500"
              />
            </label>

            {matchingWagers.length > 0 && (
              <div className="space-y-1.5 border-t border-white/[0.06] pt-2">
                <div className="text-[11px] font-medium text-amber-300">
                  Count toward specific wager(s):
                </div>
                {matchingWagers.map((mw) => {
                  const checked = selectedWagerIds.includes(mw.id);
                  const counts = [
                    { name: mw.challengerName, count: mw.participantCounts?.[mw.challengerId] ?? 0 },
                    { name: mw.opponentName, count: mw.participantCounts?.[mw.opponentId] ?? 0 },
                    ...(mw.extraParticipants ?? []).map((ep) => ({
                      name: ep.name,
                      count: mw.participantCounts?.[ep.id] ?? 0,
                    })),
                  ].sort((a, b) => b.count - a.count);
                  const top = counts[0];
                  return (
                    <label
                      key={mw.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-white/[0.06] bg-[#131A26]/70 px-2.5 py-2 text-xs text-slate-200"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 truncate font-medium">
                          <Swords className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                          <span className="truncate">{mw.title}</span>
                        </div>
                        <div className="text-[10px] text-slate-400">
                          vs {mw.opponentName}
                          {mw.extraParticipants?.length
                            ? ` +${mw.extraParticipants.length}`
                            : ''}
                          {top ? ` · Top: ${top.name} (${top.count})` : ''}
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setSelectedWagerIds((prev) =>
                            checked
                              ? prev.filter((id) => id !== mw.id)
                              : [...prev, mw.id]
                          )
                        }
                        className="h-4 w-4 shrink-0 accent-amber-500"
                      />
                    </label>
                  );
                })}
              </div>
            )}

            {!saveToPrivate && selectedWagerIds.length === 0 && (
              <p className="text-[11px] text-slate-400">
                Saved as a general public habit log only.
              </p>
            )}
          </div>

          {error && (
            <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={saving}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 py-3 text-sm font-semibold text-slate-950 shadow-lg shadow-emerald-500/20 transition active:scale-[0.98] disabled:opacity-50"
          >
            {saving ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <ShieldCheck className="h-4 w-4" />
            )}
            {saving ? 'Logging…' : 'Confirm Check-In'}
          </button>
        </form>
      </div>
    </div>
  );
};

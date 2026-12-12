import React, { useState } from 'react';
import { Check, Clock, MapPin, Plus, ShieldCheck, Trash2, X } from 'lucide-react';
import type { CheckIn, Habit } from '../types';
import { formatReadableDate, formatTime } from '../utils/dates';
import { generateId, shortSignature, signCheckIn } from '../utils/crypto';
import { db, deleteCheckInEverywhere } from '../db/database';

interface DayDetailDrawerProps {
  dateKey: string | null;
  checkIns: CheckIn[];
  habits?: Habit[];
  profileId?: string;
  onMutated?: () => void;
  onClose: () => void;
}

export const DayDetailDrawer: React.FC<DayDetailDrawerProps> = ({
  dateKey,
  checkIns,
  habits = [],
  profileId,
  onMutated,
  onClose,
}) => {
  const [selectedHabitId, setSelectedHabitId] = useState(habits[0]?.id ?? '');
  const [metricVal, setMetricVal] = useState('');
  const [noteVal, setNoteVal] = useState('');
  const [adding, setAdding] = useState(false);

  if (!dateKey) return null;

  const chosenHabit =
    habits.find((h) => h.id === selectedHabitId) ?? habits[0] ?? null;

  const handleDeleteCheckIn = async (id: string) => {
    await deleteCheckInEverywhere(id);
    onMutated?.();
  };

  const handleAddMissedCheckIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chosenHabit || !profileId) return;
    setAdding(true);
    try {
      const ts = new Date(`${dateKey}T12:00:00`).getTime();
      const sig = await signCheckIn({
        timestamp: ts,
        lat: null,
        lng: null,
        habitId: chosenHabit.id,
        ownerId: profileId,
      });

      const primaryField = chosenHabit.metricFields?.[0];
      const num =
        metricVal.trim() !== '' && Number.isFinite(Number(metricVal))
          ? Number(metricVal)
          : undefined;

      const entry: CheckIn = {
        id: generateId('ci'),
        habitId: chosenHabit.id,
        habitName: chosenHabit.name,
        ownerId: profileId,
        dateKey,
        timestamp: ts,
        durationMinutes: 45,
        intensity: 2,
        value: num,
        metrics:
          num !== undefined && primaryField
            ? { [primaryField.key]: num }
            : undefined,
        isPrivate: Boolean(chosenHabit.isPrivate),
        note: noteVal.trim() || undefined,
        geo: null,
        signature: sig,
        reactions: [],
      };
      await db.checkIns.put(entry);
      setMetricVal('');
      setNoteVal('');
      onMutated?.();
    } finally {
      setAdding(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="animate-sheet-up w-full max-w-md rounded-t-3xl border-t border-white/[0.1] bg-[#131A26] p-5 pb-8 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-slate-700" />
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-base font-semibold text-white">
              {formatReadableDate(dateKey)}
            </h3>
            <p className="text-xs text-slate-400">
              {checkIns.length} verified{' '}
              {checkIns.length === 1 ? 'check-in' : 'check-ins'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full border border-white/[0.08] bg-white/[0.04] p-2 text-slate-400 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 max-h-[45vh] space-y-3 overflow-y-auto pr-1">
          {checkIns.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-white/[0.08] bg-[#0B0F17]/60 p-5 text-center text-xs text-slate-400">
              No check-ins recorded on this day.
            </div>
          ) : (
            checkIns.map((ci) => (
              <div
                key={ci.id}
                className="rounded-2xl border border-white/[0.08] bg-[#0B0F17]/80 p-3.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-100">
                    {ci.habitName}
                    {ci.subTag && (
                      <span className="ml-2 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] text-emerald-300">
                        {ci.subTag}
                      </span>
                    )}
                    {typeof ci.value === 'number' && !ci.metrics && (
                      <span className="ml-2 rounded-full bg-cyan-500/15 px-2 py-0.5 font-mono text-xs text-cyan-300">
                        {ci.value}
                      </span>
                    )}
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="flex items-center gap-1 text-xs text-slate-400">
                      <Clock className="h-3.5 w-3.5" />
                      {formatTime(ci.timestamp)}
                      {ci.durationMinutes ? ` · ${ci.durationMinutes}m` : ''}
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleDeleteCheckIn(ci.id)}
                      className="rounded-lg p-1 text-slate-500 hover:text-rose-400"
                      aria-label="Delete check-in"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {ci.metrics && Object.keys(ci.metrics).length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {Object.entries(ci.metrics).map(([k, v]) => (
                      <span
                        key={k}
                        className="rounded-full bg-cyan-500/15 px-2.5 py-0.5 font-mono text-[11px] text-cyan-300"
                      >
                        {v} {k}
                      </span>
                    ))}
                  </div>
                )}

                {ci.exercises && ci.exercises.length > 0 && (
                  <div className="mt-2 space-y-1 rounded-xl border border-white/[0.06] bg-[#131A26]/70 p-2.5">
                    {ci.exercises.map((ex, idx) => (
                      <div
                        key={idx}
                        className="flex items-center justify-between text-xs"
                      >
                        <span className="font-medium text-slate-200">
                          {ex.name}
                        </span>
                        <span className="font-mono text-[11px] text-emerald-300">
                          {ex.weight !== undefined ? `${ex.weight} lbs` : ''}
                          {ex.weight !== undefined && ex.reps !== undefined
                            ? ' × '
                            : ''}
                          {ex.reps !== undefined ? `${ex.reps} reps` : ''}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {ci.note && (
                  <p className="mt-2 rounded-xl bg-white/[0.03] px-3 py-2 text-xs text-slate-300">
                    {ci.note}
                  </p>
                )}

                {ci.photoDataUrl && (
                  <img
                    src={ci.photoDataUrl}
                    alt={`${ci.habitName} proof`}
                    className="mt-2.5 max-h-56 w-full rounded-xl border border-white/[0.08] object-cover"
                  />
                )}

                {ci.geo && (
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                    <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-emerald-300">
                      <MapPin className="h-3 w-3" />
                      {ci.geo.zoneName} ({ci.geo.distanceMeters}m)
                    </span>
                  </div>
                )}

                <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500">
                  <span className="inline-flex items-center gap-1 font-mono text-cyan-400/80">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    SHA-256: {shortSignature(ci.signature)}
                  </span>
                </div>

                {ci.approvals && ci.approvals.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {ci.approvals.map((a) => (
                      <span
                        key={a.byId}
                        className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300"
                      >
                        <Check className="h-3 w-3 stroke-[3] text-emerald-400" />
                        Approved by {a.byName}
                      </span>
                    ))}
                  </div>
                )}

                {ci.reactions && ci.reactions.length > 0 && (
                  <div className="mt-2.5 flex flex-wrap gap-1.5 border-t border-white/[0.06] pt-2">
                    {ci.reactions.map((r) => (
                      <span
                        key={r.id}
                        className="inline-flex items-center gap-1 rounded-full bg-white/[0.06] px-2 py-0.5 text-xs text-slate-200"
                      >
                        <span>{r.emoji}</span>
                        <span className="text-[11px] text-slate-400">
                          {r.fromName}
                        </span>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ))
          )}
        </div>

        {/* Log Missed Habit Retroactively */}
        {habits.length > 0 && profileId && (
          <form
            onSubmit={handleAddMissedCheckIn}
            className="mt-4 space-y-2 border-t border-white/[0.08] pt-3"
          >
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Log Missed Habit on This Day
            </div>
            <div className="flex gap-2">
              <select
                value={chosenHabit?.id ?? ''}
                onChange={(e) => setSelectedHabitId(e.target.value)}
                className="flex-1 rounded-xl border border-white/[0.1] bg-[#0B0F17] px-2.5 py-2 text-xs text-white focus:outline-none"
              >
                {habits.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.icon} {h.name}
                  </option>
                ))}
              </select>
              {(chosenHabit?.metricFields?.[0] || chosenHabit?.unit) && (
                <input
                  type="number"
                  step="any"
                  value={metricVal}
                  onChange={(e) => setMetricVal(e.target.value)}
                  placeholder={
                    chosenHabit?.metricFields?.[0]?.unit || chosenHabit?.unit
                  }
                  className="w-24 rounded-xl border border-white/[0.1] bg-[#0B0F17] px-2.5 py-2 font-mono text-xs text-white placeholder-slate-500 focus:outline-none"
                />
              )}
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={noteVal}
                onChange={(e) => setNoteVal(e.target.value)}
                placeholder="Note (optional)…"
                className="flex-1 rounded-xl border border-white/[0.1] bg-[#0B0F17] px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={adding}
                className="inline-flex items-center gap-1 rounded-xl bg-emerald-500 px-3 py-2 text-xs font-semibold text-slate-950 disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Log
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};

import React, { useState } from 'react';
import { Swords, X } from 'lucide-react';
import type { Habit, Partner, SettlementInterval, UserProfile, Wager } from '../types';
import { addDays, toDateKey } from '../utils/dates';
import { generateId } from '../utils/crypto';

interface WagerModalProps {
  profile: UserProfile;
  habits: Habit[];
  partners: Partner[];
  initialWager?: Wager | null;
  onSave: (wager: Wager) => Promise<void>;
  onClose: () => void;
}

const DURATION_PRESETS = [
  { label: '7 Days', amount: 7, unit: 'days' as const },
  { label: '1 Month', amount: 1, unit: 'months' as const },
  { label: '7 Months', amount: 7, unit: 'months' as const },
  { label: '1 Year', amount: 365, unit: 'days' as const },
];

const CHECK_FREQUENCIES: Array<{ id: SettlementInterval; label: string }> = [
  { id: 'end', label: 'At End' },
  { id: 'daily', label: 'Daily' },
  { id: 'weekly', label: 'Weekly' },
  { id: 'monthly', label: 'Monthly' },
];

const STAKES_SUGGESTIONS = [
  'Loser buys dinner',
  '$20 smoothie run',
  'Winner picks next workout',
  'Loser buys coffee all week',
];

export const WagerModal: React.FC<WagerModalProps> = ({
  profile,
  habits,
  partners,
  initialWager,
  onSave,
  onClose,
}) => {
  const allHabitNames = Array.from(
    new Set(habits.map((h) => h.name.replace(/\s*\(Private\)$/i, '')))
  );
  const [title, setTitle] = useState(initialWager?.title ?? '');
  const [partnerId, setPartnerId] = useState(
    initialWager?.opponentId ?? partners[0]?.id ?? ''
  );
  const [habitName, setHabitName] = useState(
    initialWager?.habitName ?? allHabitNames[0] ?? 'Any Habit'
  );
  const [optInPrivate, setOptInPrivate] = useState(
    Boolean(initialWager?.optedInPrivateUserIds?.includes(profile.id))
  );
  const [settlementInterval, setSettlementInterval] = useState<SettlementInterval>(
    initialWager?.settlementInterval ?? 'end'
  );
  const [targetPerWeek, setTargetPerWeek] = useState(
    initialWager?.targetPerWeek ?? 4
  );
  const [durationAmount, setDurationAmount] = useState(
    initialWager
      ? initialWager.durationDays % 30 === 0
        ? initialWager.durationDays / 30
        : initialWager.durationDays
      : 7
  );
  const [durationUnit, setDurationUnit] = useState<'days' | 'weeks' | 'months'>(
    initialWager && initialWager.durationDays % 30 === 0 ? 'months' : 'days'
  );
  const [stakes, setStakes] = useState(
    initialWager?.stakes ?? 'Loser buys dinner'
  );
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const computedDays = Math.max(
    1,
    Math.min(
      730,
      durationUnit === 'months'
        ? (Number(durationAmount) || 1) * 30
        : durationUnit === 'weeks'
        ? (Number(durationAmount) || 1) * 7
        : Number(durationAmount) || 7
    )
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const partner = partners.find((p) => p.id === partnerId);
    if (!partner && !initialWager) {
      setError('Link an accountability partner in Squad first.');
      return;
    }

    if (!stakes.trim()) {
      setError('Enter the stakes for this wager.');
      return;
    }

    const startDate = initialWager?.startDate ?? toDateKey();
    const endDate = addDays(startDate, computedDays - 1);

    const existingOptIns = initialWager?.optedInPrivateUserIds ?? [];
    const nextOptIns = optInPrivate
      ? Array.from(new Set([...existingOptIns, profile.id]))
      : existingOptIns.filter((id) => id !== profile.id);

    setSaving(true);
    try {
      await onSave({
        id: initialWager?.id ?? generateId('wager'),
        title: title.trim() || `${computedDays}-Day ${habitName} Pact`,
        habitName,
        targetPerWeek,
        durationDays: computedDays,
        startDate,
        endDate,
        stakes: stakes.trim(),
        challengerId: initialWager?.challengerId ?? profile.id,
        challengerName: initialWager?.challengerName ?? (profile.name || 'You'),
        opponentId: partner?.id ?? initialWager!.opponentId,
        opponentName: partner?.name ?? initialWager!.opponentName,
        status: initialWager?.status ?? 'active',
        settlementInterval,
        optedInPrivateUserIds: nextOptIns,
        participantCounts: initialWager?.participantCounts,
        winnerId: initialWager?.winnerId ?? null,
        settledAt: initialWager?.settledAt ?? null,
        createdAt: initialWager?.createdAt ?? Date.now(),
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save wager.');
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
        className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl border border-white/[0.1] bg-[#131A26] p-5 pb-8 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Swords className="h-5 w-5 text-amber-400" />
            <h2 className="text-lg font-semibold text-white">
              {initialWager ? 'Edit Wager' : 'New Wager'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full border border-white/[0.08] bg-white/[0.04] p-2 text-slate-400 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-400">
              Opponent
            </label>
            {partners.length === 0 ? (
              <p className="mt-1.5 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
                No partners paired yet. Pair a friend in the Squad tab or load Demo Data.
              </p>
            ) : (
              <select
                value={partnerId}
                onChange={(e) => setPartnerId(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-white/[0.1] bg-[#0B0F17] px-3.5 py-2.5 text-sm text-white focus:border-emerald-500 focus:outline-none"
              >
                {partners.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.avatarEmoji} {p.name}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-400">
                Habit / Goal
              </label>
              <select
                value={habitName}
                onChange={(e) => setHabitName(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-white/[0.1] bg-[#0B0F17] px-3 py-2.5 text-sm text-white focus:border-emerald-500 focus:outline-none"
              >
                <option value="Any Habit">Any Habit</option>
                {allHabitNames.map((hName) => (
                  <option key={hName} value={hName}>
                    {hName}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-400">
                Target ({targetPerWeek}x / wk)
              </label>
              <input
                type="range"
                min={1}
                max={7}
                value={targetPerWeek}
                onChange={(e) => setTargetPerWeek(Number(e.target.value))}
                className="mt-4 w-full accent-amber-400"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-400">
              Challenge Title (optional)
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., 30-Day Iron Pact"
              className="mt-1.5 w-full rounded-xl border border-white/[0.1] bg-[#0B0F17] px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div>
            <div className="flex items-center justify-between">
              <label className="block text-xs font-medium text-slate-400">
                Duration (daily check-ins)
              </label>
              <span className="font-mono text-[11px] text-amber-300">
                {computedDays} days total
              </span>
            </div>
            <div className="mt-1.5 grid grid-cols-4 gap-1.5">
              {DURATION_PRESETS.map((p) => {
                const active =
                  durationAmount === p.amount && durationUnit === p.unit;
                return (
                  <button
                    key={p.label}
                    type="button"
                    onClick={() => {
                      setDurationAmount(p.amount);
                      setDurationUnit(p.unit);
                    }}
                    className={`rounded-xl border py-2 text-[11px] font-medium transition ${
                      active
                        ? 'border-amber-400/60 bg-amber-500/15 text-amber-300'
                        : 'border-white/[0.08] bg-[#0B0F17] text-slate-400'
                    }`}
                  >
                    {p.label}
                  </button>
                );
              })}
            </div>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <input
                type="number"
                min={1}
                max={365}
                value={durationAmount}
                onChange={(e) => setDurationAmount(Math.max(1, Number(e.target.value) || 1))}
                className="rounded-xl border border-white/[0.08] bg-[#0B0F17] px-3 py-2 text-xs text-white focus:border-amber-400 focus:outline-none"
              />
              <select
                value={durationUnit}
                onChange={(e) =>
                  setDurationUnit(e.target.value as 'days' | 'weeks' | 'months')
                }
                className="rounded-xl border border-white/[0.08] bg-[#0B0F17] px-3 py-2 text-xs text-white focus:border-amber-400 focus:outline-none"
              >
                <option value="days">Days</option>
                <option value="weeks">Weeks</option>
                <option value="months">Months</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-400">
              Check Who Lost &amp; Notify Every
            </label>
            <div className="mt-1.5 grid grid-cols-4 gap-1.5">
              {CHECK_FREQUENCIES.map((freq) => (
                <button
                  key={freq.id}
                  type="button"
                  onClick={() => setSettlementInterval(freq.id)}
                  className={`rounded-xl border py-2 text-[11px] font-medium transition ${
                    settlementInterval === freq.id
                      ? 'border-cyan-400/60 bg-cyan-500/15 text-cyan-300'
                      : 'border-white/[0.08] bg-[#0B0F17] text-slate-400'
                  }`}
                >
                  {freq.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-400">
              Stakes
            </label>
            <input
              type="text"
              value={stakes}
              onChange={(e) => setStakes(e.target.value)}
              placeholder="e.g., Loser buys dinner"
              className="mt-1.5 w-full rounded-xl border border-white/[0.1] bg-[#0B0F17] px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
            />
            <div className="mt-2 flex flex-wrap gap-1.5">
              {STAKES_SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setStakes(s)}
                  className="rounded-full border border-white/[0.06] bg-white/[0.03] px-2.5 py-1 text-[11px] text-slate-400 hover:text-white"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>

          <label className="flex items-center gap-2.5 rounded-2xl border border-white/[0.08] bg-[#0B0F17]/70 px-3 py-2.5 text-xs text-slate-200">
            <input
              type="checkbox"
              checked={optInPrivate}
              onChange={(e) => setOptInPrivate(e.target.checked)}
              className="h-4 w-4 accent-emerald-500"
            />
            <span>
              Proactively count my private logs for &ldquo;{habitName}&rdquo; in this wager
            </span>
          </label>

          {error && (
            <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={saving || (partners.length === 0 && !initialWager)}
            className="w-full rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 py-3 text-sm font-semibold text-slate-950 shadow-lg shadow-amber-500/20 transition active:scale-[0.98] disabled:opacity-50"
          >
            {saving
              ? 'Saving…'
              : initialWager
              ? 'Save Wager Changes'
              : 'Lock In Wager'}
          </button>
        </form>
      </div>
    </div>
  );
};

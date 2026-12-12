import React, { useState } from 'react';
import { Hash, Lock, Swords, X } from 'lucide-react';
import type {
  Habit,
  HabitColor,
  MetricField,
  Partner,
  SettlementInterval,
  UserProfile,
  Wager,
} from '../types';
import { addDays, toDateKey } from '../utils/dates';
import { generateId } from '../utils/crypto';

export interface WagerSaveOptions {
  createPrivateHabit: boolean;
  habitColor: HabitColor;
}

interface WagerModalProps {
  profile: UserProfile;
  habits: Habit[];
  partners: Partner[];
  initialWager?: Wager | null;
  onSave: (wager: Wager, options: WagerSaveOptions) => Promise<void>;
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

const WAGER_TEMPLATES: Array<{
  label: string;
  name: string;
  icon: string;
  color: HabitColor;
  presets: string[];
  metrics: MetricField[];
}> = [
  {
    label: '🏋️ Gym',
    name: 'Gym',
    icon: '🏋️',
    color: 'emerald',
    presets: ['Push', 'Pull', 'Legs', 'Cardio'],
    metrics: [
      { key: 'lbs', label: 'Top Weight', unit: 'lbs' },
      { key: 'mins', label: 'Duration', unit: 'mins' },
    ],
  },
  {
    label: '🏃 Running',
    name: 'Running',
    icon: '🏃',
    color: 'cyan',
    presets: ['Easy Run', 'Intervals', 'Long Run'],
    metrics: [
      { key: 'miles', label: 'Distance', unit: 'miles' },
      { key: 'mins', label: 'Time', unit: 'mins' },
    ],
  },
  {
    label: '📚 Reading',
    name: 'Reading',
    icon: '📚',
    color: 'amber',
    presets: [],
    metrics: [
      { key: 'pages', label: 'Pages', unit: 'pages' },
      { key: 'mins', label: 'Time', unit: 'mins' },
    ],
  },
  {
    label: '⚡ Focus',
    name: 'Deep Work',
    icon: '⚡',
    color: 'violet',
    presets: ['Coding', 'Study', 'Writing'],
    metrics: [{ key: 'mins', label: 'Focus Time', unit: 'mins' }],
  },
];

export const WagerModal: React.FC<WagerModalProps> = ({
  profile,
  habits,
  partners,
  initialWager,
  onSave,
  onClose,
}) => {
  const existingNames = Array.from(
    new Set(habits.map((h) => h.name.replace(/\s*\(Private\)$/i, '')))
  );

  const initialMatch = initialWager
    ? habits.find(
        (h) =>
          h.name.replace(/\s*\(Private\)$/i, '').toLowerCase() ===
          initialWager.habitName.toLowerCase()
      )
    : habits[0];

  const [title, setTitle] = useState(initialWager?.title ?? '');
  const [partnerId, setPartnerId] = useState(
    initialWager?.opponentId ?? partners[0]?.id ?? ''
  );
  const [extraParticipants, setExtraParticipants] = useState<
    Array<{ id: string; name: string }>
  >(initialWager?.extraParticipants ?? []);
  const [habitName, setHabitName] = useState(
    initialWager?.habitName ?? existingNames[0] ?? 'Running'
  );
  const [icon, setIcon] = useState(
    initialWager?.icon ?? initialMatch?.icon ?? '🏃'
  );
  const [habitColor, setHabitColor] = useState<HabitColor>(
    initialMatch?.color ?? 'cyan'
  );
  const [presetsText, setPresetsText] = useState(
    (initialWager?.presets ?? initialMatch?.presets ?? []).join(', ')
  );
  const [metricFields, setMetricFields] = useState<MetricField[]>(
    initialWager?.metricFields ?? initialMatch?.metricFields ?? []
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
  const [optInPrivate, setOptInPrivate] = useState(
    initialWager
      ? Boolean(initialWager.optedInPrivateUserIds?.includes(profile.id))
      : true
  );
  const [createPrivateHabit, setCreatePrivateHabit] = useState(!initialWager);
  const [settlementInterval, setSettlementInterval] = useState<SettlementInterval>(
    initialWager?.settlementInterval ?? 'end'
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

  const applyTemplate = (tpl: (typeof WAGER_TEMPLATES)[number]) => {
    setHabitName(tpl.name);
    setIcon(tpl.icon);
    setHabitColor(tpl.color);
    setPresetsText(tpl.presets.join(', '));
    setMetricFields(tpl.metrics);
  };

  const applyExistingHabit = (selectedName: string) => {
    setHabitName(selectedName);
    const match = habits.find(
      (h) =>
        h.name.replace(/\s*\(Private\)$/i, '').toLowerCase() ===
        selectedName.toLowerCase()
    );
    if (match) {
      setIcon(match.icon);
      setHabitColor(match.color);
      setPresetsText((match.presets ?? []).join(', '));
      setMetricFields(match.metricFields ?? []);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const partner = partners.find((p) => p.id === partnerId);
    if (!partner && !initialWager) {
      setError('Link an accountability partner in Squad first.');
      return;
    }

    if (!habitName.trim()) {
      setError('Enter an activity / habit name for this wager.');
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

    const parsedPresets = presetsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const cleanMetrics = metricFields
      .filter((m) => m.unit.trim() !== '')
      .map((m) => ({
        key: m.key || m.unit.trim().toLowerCase().replace(/\s+/g, '_'),
        label: m.label.trim() || m.unit.trim(),
        unit: m.unit.trim(),
      }));

    setSaving(true);
    try {
      await onSave(
        {
          id: initialWager?.id ?? generateId('wager'),
          title: title.trim() || `${computedDays}-Day ${habitName.trim()} Pact`,
          habitName: habitName.trim(),
          icon,
          metricFields: cleanMetrics.length > 0 ? cleanMetrics : undefined,
          presets: parsedPresets.length > 0 ? parsedPresets : undefined,
          targetPerWeek,
          durationDays: computedDays,
          startDate,
          endDate,
          stakes: stakes.trim(),
          challengerId: initialWager?.challengerId ?? profile.id,
          challengerName:
            initialWager?.challengerName ?? (profile.name || 'You'),
          opponentId: partner?.id ?? initialWager!.opponentId,
          opponentName: partner?.name ?? initialWager!.opponentName,
          extraParticipants:
            extraParticipants.length > 0 ? extraParticipants : undefined,
          status: initialWager?.status ?? 'active',
          settlementInterval,
          optedInPrivateUserIds: nextOptIns,
          participantCounts: initialWager?.participantCounts,
          winnerId: initialWager?.winnerId ?? null,
          settledAt: initialWager?.settledAt ?? null,
          createdAt: initialWager?.createdAt ?? Date.now(),
        },
        { createPrivateHabit, habitColor }
      );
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
        className="animate-sheet-up w-full max-w-md max-h-[90vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl border border-white/[0.1] bg-[#131A26] p-5 pb-8 shadow-2xl"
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
          {/* Quick Activity Templates */}
          <div>
            <label className="block text-xs font-medium text-slate-400">
              Activity Templates
            </label>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setHabitName('');
                  setIcon('✨');
                  setHabitColor('emerald');
                  setPresetsText('');
                  setMetricFields([]);
                }}
                className={`rounded-full border px-3 py-1 text-xs transition ${
                  habitName === ''
                    ? 'border-amber-400/60 bg-amber-500/15 text-amber-300'
                    : 'border-white/[0.08] bg-[#0B0F17] text-slate-200 hover:border-amber-500/40'
                }`}
              >
                ✨ Blank
              </button>
              {WAGER_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.name}
                  type="button"
                  onClick={() => applyTemplate(tpl)}
                  className={`rounded-full border px-3 py-1 text-xs transition ${
                    habitName.toLowerCase() === tpl.name.toLowerCase()
                      ? 'border-amber-400/60 bg-amber-500/15 text-amber-300'
                      : 'border-white/[0.08] bg-[#0B0F17] text-slate-200 hover:border-amber-500/40'
                  }`}
                >
                  {tpl.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-400">
              Opponent
            </label>
            {partners.length === 0 && !initialWager ? (
              <p className="mt-1.5 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
                No partners paired yet. Pair a friend in the Squad tab or load Demo Data.
              </p>
            ) : (
              <select
                value={partnerId}
                disabled={Boolean(initialWager)}
                onChange={(e) => setPartnerId(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-white/[0.1] bg-[#0B0F17] px-3.5 py-2.5 text-sm text-white focus:border-emerald-500 focus:outline-none disabled:opacity-60"
              >
                {partners.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.avatarEmoji} {p.name}
                  </option>
                ))}
              </select>
            )}

            {partners.filter((p) => p.id !== partnerId).length > 0 && (
              <div className="mt-2">
                <div className="text-[11px] text-slate-400">
                  Add extra friends to this challenge (optional)
                </div>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {partners
                    .filter((p) => p.id !== partnerId)
                    .map((p) => {
                      const added = extraParticipants.some((ep) => ep.id === p.id);
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() =>
                            setExtraParticipants((prev) =>
                              added
                                ? prev.filter((ep) => ep.id !== p.id)
                                : [...prev, { id: p.id, name: p.name }]
                            )
                          }
                          className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                            added
                              ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-300'
                              : 'border-white/[0.08] bg-[#0B0F17] text-slate-400 hover:text-white'
                          }`}
                        >
                          {added ? '✓ ' : '+ '}
                          {p.avatarEmoji} {p.name}
                        </button>
                      );
                    })}
                </div>
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-400">
                Activity / Habit
              </label>
              {existingNames.length > 0 && (
                <select
                  value={existingNames.includes(habitName) ? habitName : ''}
                  onChange={(e) => {
                    if (e.target.value) applyExistingHabit(e.target.value);
                  }}
                  className="mt-1.5 w-full rounded-xl border border-white/[0.1] bg-[#0B0F17] px-3 py-2 text-xs text-white focus:border-emerald-500 focus:outline-none"
                >
                  <option value="">Pick existing habit…</option>
                  {existingNames.map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              )}
              <input
                type="text"
                value={habitName}
                onChange={(e) => setHabitName(e.target.value)}
                placeholder="Or type activity name"
                className="mt-1.5 w-full rounded-xl border border-white/[0.1] bg-[#0B0F17] px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
              />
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
                className="mt-6 w-full accent-amber-400"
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
              placeholder={`e.g., ${habitName || 'Running'} Showdown`}
              className="mt-1.5 w-full rounded-xl border border-white/[0.1] bg-[#0B0F17] px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
            />
          </div>

          {/* Tracked Metrics & Split Tags inside Wager */}
          <div className="rounded-2xl border border-white/[0.08] bg-[#0B0F17]/80 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Hash className="h-4 w-4 text-emerald-400" />
                <span className="text-xs font-semibold text-slate-200">
                  Tracked Numbers &amp; Splits (optional)
                </span>
              </div>
              <button
                type="button"
                onClick={() =>
                  setMetricFields((prev) => [
                    ...prev,
                    { key: `m_${Date.now()}`, label: '', unit: '' },
                  ])
                }
                className="rounded-lg bg-emerald-500/15 px-2 py-1 text-[11px] font-semibold text-emerald-300"
              >
                + Add Metric
              </button>
            </div>

            {metricFields.map((mf, idx) => (
              <div key={mf.key + idx} className="grid grid-cols-5 gap-1.5">
                <input
                  type="text"
                  value={mf.label}
                  onChange={(e) =>
                    setMetricFields((prev) =>
                      prev.map((item, i) =>
                        i === idx ? { ...item, label: e.target.value } : item
                      )
                    )
                  }
                  placeholder="Label"
                  className="col-span-2 rounded-xl border border-white/[0.08] bg-[#131A26] px-2.5 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none"
                />
                <input
                  type="text"
                  value={mf.unit}
                  onChange={(e) =>
                    setMetricFields((prev) =>
                      prev.map((item, i) =>
                        i === idx ? { ...item, unit: e.target.value } : item
                      )
                    )
                  }
                  placeholder="Unit (miles, lbs)"
                  className="col-span-2 rounded-xl border border-white/[0.08] bg-[#131A26] px-2.5 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() =>
                    setMetricFields((prev) => prev.filter((_, i) => i !== idx))
                  }
                  className="rounded-xl border border-white/[0.08] bg-[#131A26] text-xs text-slate-400 hover:text-rose-400"
                >
                  ×
                </button>
              </div>
            ))}

            <input
              type="text"
              value={presetsText}
              onChange={(e) => setPresetsText(e.target.value)}
              placeholder="Split / sub-tags (e.g. Push, Pull, Legs or Book title)"
              className="w-full rounded-xl border border-white/[0.08] bg-[#131A26] px-3 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none"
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
                onChange={(e) =>
                  setDurationAmount(Math.max(1, Number(e.target.value) || 1))
                }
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

          {/* Bidirectional Private Habit Creation & Linking */}
          <div className="space-y-2 rounded-2xl border border-white/[0.08] bg-[#0B0F17]/80 p-3.5">
            <label className="flex items-center gap-2.5 text-xs text-slate-200">
              <input
                type="checkbox"
                checked={createPrivateHabit}
                onChange={(e) => setCreatePrivateHabit(e.target.checked)}
                className="h-4 w-4 accent-violet-500"
              />
              <span className="flex items-center gap-1.5">
                <Lock className="h-3.5 w-3.5 text-violet-400" />
                Create / sync matching Private Habit ({habitName || 'Habit'})
              </span>
            </label>

            <label className="flex items-center gap-2.5 text-xs text-slate-200">
              <input
                type="checkbox"
                checked={optInPrivate}
                onChange={(e) => setOptInPrivate(e.target.checked)}
                className="h-4 w-4 accent-emerald-500"
              />
              <span>
                Auto-count my private &ldquo;{habitName || 'Habit'}&rdquo; logs in this wager
              </span>
            </label>
          </div>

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

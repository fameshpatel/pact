import React, { useState } from 'react';
import { Camera, Crosshair, EyeOff, Hash, Loader2, MapPin, ShieldAlert, X } from 'lucide-react';
import type { Habit, HabitColor, MetricField } from '../types';
import { getCurrentPositionAsync } from '../utils/geo';
import { generateId } from '../utils/crypto';

interface HabitModalProps {
  initialHabit?: Habit | null;
  onSave: (habit: Habit) => Promise<void>;
  onClose: () => void;
}

const ICONS = ['🏋️', '🏃', '📚', '⚡', '🧘', '🚴', '🎸', '💧', '✍️', '🥊'];
const COLORS: Array<{ id: HabitColor; swatch: string }> = [
  { id: 'emerald', swatch: 'bg-emerald-500' },
  { id: 'cyan', swatch: 'bg-cyan-500' },
  { id: 'amber', swatch: 'bg-amber-500' },
  { id: 'violet', swatch: 'bg-violet-500' },
  { id: 'rose', swatch: 'bg-rose-500' },
  { id: 'orange', swatch: 'bg-orange-500' },
  { id: 'sky', swatch: 'bg-sky-500' },
  { id: 'pink', swatch: 'bg-pink-500' },
];

const HABIT_TEMPLATES: Array<{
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

export const HabitModal: React.FC<HabitModalProps> = ({
  initialHabit,
  onSave,
  onClose,
}) => {
  const [name, setName] = useState(initialHabit?.name ?? '');
  const [icon, setIcon] = useState(initialHabit?.icon ?? '🏋️');
  const [color, setColor] = useState<HabitColor>(
    initialHabit?.color ?? 'emerald'
  );
  const [weeklyGoal, setWeeklyGoal] = useState(initialHabit?.weeklyGoal ?? 4);
  const [activeDays, setActiveDays] = useState<number[]>(
    initialHabit?.activeDays && initialHabit.activeDays.length > 0
      ? initialHabit.activeDays
      : [0, 1, 2, 3, 4, 5, 6]
  );

  const [hasGeofence, setHasGeofence] = useState(Boolean(initialHabit?.geofence));
  const [zoneName, setZoneName] = useState(initialHabit?.geofence?.name ?? '');
  const [lat, setLat] = useState(
    initialHabit?.geofence ? String(initialHabit.geofence.lat) : ''
  );
  const [lng, setLng] = useState(
    initialHabit?.geofence ? String(initialHabit.geofence.lng) : ''
  );
  const [radiusMeters, setRadiusMeters] = useState(
    initialHabit?.geofence?.radiusMeters ?? 150
  );
  const [geoRequired, setGeoRequired] = useState(
    initialHabit?.geofence?.required ?? false
  );
  const [requirePhoto, setRequirePhoto] = useState(
    initialHabit?.requirePhoto ?? false
  );
  const [isPrivate, setIsPrivate] = useState(
    initialHabit?.isPrivate ?? false
  );
  const [presetsText, setPresetsText] = useState(
    (initialHabit?.presets ?? []).join(', ')
  );
  const [metricFields, setMetricFields] = useState<MetricField[]>(
    initialHabit?.metricFields && initialHabit.metricFields.length > 0
      ? initialHabit.metricFields
      : initialHabit?.unit
      ? [{ key: initialHabit.unit.toLowerCase(), label: initialHabit.unit, unit: initialHabit.unit }]
      : []
  );
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const handleCaptureGps = async () => {
    setLocating(true);
    setError(null);
    try {
      const coords = await getCurrentPositionAsync();
      setLat(String(coords.lat));
      setLng(String(coords.lng));
      if (!zoneName.trim()) {
        setZoneName(name.trim() ? `${name.trim()} Zone` : 'Current Location');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to get GPS.');
    } finally {
      setLocating(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!name.trim()) {
      setError('Please enter a habit name.');
      return;
    }

    let geofence: Habit['geofence'] = null;
    if (hasGeofence) {
      const parsedLat = Number(lat);
      const parsedLng = Number(lng);
      if (
        !Number.isFinite(parsedLat) ||
        !Number.isFinite(parsedLng) ||
        lat.trim() === '' ||
        lng.trim() === ''
      ) {
        setError('Enter valid latitude & longitude or tap Use Current GPS.');
        return;
      }
      geofence = {
        name: zoneName.trim() || 'Target Zone',
        lat: parsedLat,
        lng: parsedLng,
        radiusMeters: Math.max(25, Math.min(5000, Number(radiusMeters) || 150)),
        required: geoRequired,
      };
    }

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
      await onSave({
        id: initialHabit?.id ?? generateId('habit'),
        name: name.trim(),
        icon,
        color,
        weeklyGoal: Math.max(1, Math.min(7, Number(weeklyGoal) || 4)),
        activeDays: activeDays.length === 7 ? undefined : activeDays,
        geofence,
        requirePhoto,
        isPrivate,
        unit: cleanMetrics[0]?.unit,
        metricFields: cleanMetrics.length > 0 ? cleanMetrics : undefined,
        presets: parsedPresets.length > 0 ? parsedPresets : undefined,
        createdAt: initialHabit?.createdAt ?? Date.now(),
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save habit.');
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
          <h2 className="text-lg font-semibold text-white">
            {initialHabit ? 'Edit Habit' : 'New Habit'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full border border-white/[0.08] bg-white/[0.04] p-2 text-slate-400 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          {!initialHabit && (
            <div>
              <label className="block text-xs font-medium text-slate-400">
                Quick Templates (optional)
              </label>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setName('');
                    setIcon('✨');
                    setColor('emerald');
                    setPresetsText('');
                    setMetricFields([]);
                  }}
                  className="rounded-full border border-white/[0.08] bg-[#0B0F17] px-3 py-1 text-xs text-slate-200 hover:border-emerald-500/40"
                >
                  ✨ Blank
                </button>
                {HABIT_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.name}
                    type="button"
                    onClick={() => {
                      setName(tpl.name);
                      setIcon(tpl.icon);
                      setColor(tpl.color);
                      setPresetsText(tpl.presets.join(', '));
                      setMetricFields(tpl.metrics);
                    }}
                    className="rounded-full border border-white/[0.08] bg-[#0B0F17] px-3 py-1 text-xs text-slate-200 hover:border-emerald-500/40"
                  >
                    {tpl.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-400">
              Habit Name
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Gym, Running, Library Study"
              className="mt-1.5 w-full rounded-xl border border-white/[0.1] bg-[#0B0F17] px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-400">
              Icon
            </label>
            <div className="mt-1.5 flex flex-wrap gap-2">
              {ICONS.map((em) => (
                <button
                  key={em}
                  type="button"
                  onClick={() => setIcon(em)}
                  className={`flex h-10 w-10 items-center justify-center rounded-xl border text-lg transition ${
                    icon === em
                      ? 'border-emerald-400 bg-emerald-500/20'
                      : 'border-white/[0.08] bg-[#0B0F17] hover:border-white/20'
                  }`}
                >
                  {em}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-400">
                Heatmap Accent
              </label>
              <div className="mt-2 flex items-center gap-2.5">
                {COLORS.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setColor(c.id)}
                    className={`h-7 w-7 rounded-full ${c.swatch} transition ${
                      color === c.id
                        ? 'ring-2 ring-white ring-offset-2 ring-offset-[#131A26] scale-110'
                        : 'opacity-60 hover:opacity-100'
                    }`}
                  />
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-400">
                Weekly Goal ({weeklyGoal}x / wk)
              </label>
              <input
                type="range"
                min={1}
                max={7}
                value={weeklyGoal}
                onChange={(e) => setWeeklyGoal(Number(e.target.value))}
                className="mt-3 w-full accent-emerald-500"
              />
            </div>
          </div>

          {/* Scheduled Active Days (Rest days won't break streak) */}
          <div>
            <label className="block text-xs font-medium text-slate-400">
              Scheduled Days (unselected = rest days)
            </label>
            <div className="mt-1.5 grid grid-cols-7 gap-1.5">
              {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((lbl, idx) => {
                const active = activeDays.includes(idx);
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() =>
                      setActiveDays((prev) =>
                        prev.includes(idx)
                          ? prev.length > 1
                            ? prev.filter((d) => d !== idx)
                            : prev
                          : [...prev, idx].sort()
                      )
                    }
                    className={`rounded-xl border py-2 text-xs font-semibold transition ${
                      active
                        ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                        : 'border-white/[0.06] bg-[#0B0F17] text-slate-500'
                    }`}
                  >
                    {lbl}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Geofence Section */}
          <div className="rounded-2xl border border-white/[0.08] bg-[#0B0F17]/80 p-3.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <MapPin className="h-4 w-4 text-emerald-400" />
                <span className="text-sm font-medium text-slate-200">
                  Geofenced Location
                </span>
              </div>
              <button
                type="button"
                onClick={() => setHasGeofence((v) => !v)}
                className={`relative h-6 w-11 rounded-full transition-colors ${
                  hasGeofence ? 'bg-emerald-500' : 'bg-slate-700'
                }`}
              >
                <span
                  className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white transition-transform ${
                    hasGeofence ? 'translate-x-5' : ''
                  }`}
                />
              </button>
            </div>

            {hasGeofence && (
              <div className="mt-3.5 space-y-3 border-t border-white/[0.06] pt-3">
                <button
                  type="button"
                  onClick={handleCaptureGps}
                  disabled={locating}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 py-2 text-xs font-semibold text-emerald-300 transition hover:bg-emerald-500/20 disabled:opacity-50"
                >
                  {locating ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Crosshair className="h-3.5 w-3.5" />
                  )}
                  {locating ? 'Reading GPS…' : 'Use Current GPS Coordinates'}
                </button>

                <div>
                  <label className="block text-[11px] text-slate-400">
                    Zone Name
                  </label>
                  <input
                    type="text"
                    value={zoneName}
                    onChange={(e) => setZoneName(e.target.value)}
                    placeholder="e.g., LA Fitness, City Library"
                    className="mt-1 w-full rounded-xl border border-white/[0.08] bg-[#131A26] px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] text-slate-400">
                      Latitude
                    </label>
                    <input
                      type="number"
                      step="any"
                      value={lat}
                      onChange={(e) => setLat(e.target.value)}
                      placeholder="37.7749"
                      className="mt-1 w-full rounded-xl border border-white/[0.08] bg-[#131A26] px-3 py-2 font-mono text-xs text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400">
                      Longitude
                    </label>
                    <input
                      type="number"
                      step="any"
                      value={lng}
                      onChange={(e) => setLng(e.target.value)}
                      placeholder="-122.4194"
                      className="mt-1 w-full rounded-xl border border-white/[0.08] bg-[#131A26] px-3 py-2 font-mono text-xs text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span>Allowed Radius</span>
                    <span className="font-mono text-emerald-400">
                      {radiusMeters}m
                    </span>
                  </div>
                  <input
                    type="range"
                    min={50}
                    max={500}
                    step={25}
                    value={radiusMeters}
                    onChange={(e) => setRadiusMeters(Number(e.target.value))}
                    className="mt-1.5 w-full accent-emerald-500"
                  />
                </div>

                <label className="flex items-center justify-between rounded-xl border border-white/[0.06] bg-[#131A26]/70 px-3 py-2 text-xs">
                  <span className="flex items-center gap-1.5 text-slate-300">
                    <ShieldAlert className="h-3.5 w-3.5 text-amber-400" />
                    Strict Geolock (block check-in outside zone)
                  </span>
                  <input
                    type="checkbox"
                    checked={geoRequired}
                    onChange={(e) => setGeoRequired(e.target.checked)}
                    className="h-4 w-4 accent-emerald-500"
                  />
                </label>

                {lat.trim() !== '' &&
                  lng.trim() !== '' &&
                  Number.isFinite(Number(lat)) &&
                  Number.isFinite(Number(lng)) && (
                    <div className="overflow-hidden rounded-xl border border-white/[0.08]">
                      <iframe
                        title="Geofence location preview"
                        className="h-32 w-full border-0"
                        loading="lazy"
                        src={`https://www.openstreetmap.org/export/embed.html?bbox=${
                          Number(lng) - 0.004
                        },${Number(lat) - 0.003},${Number(lng) + 0.004},${
                          Number(lat) + 0.003
                        }&layer=mapnik&marker=${Number(lat)},${Number(lng)}`}
                      />
                    </div>
                  )}
              </div>
            )}
          </div>

          {/* Numeric / Metric Fields (optional, supports multiple) */}
          <div className="rounded-2xl border border-white/[0.08] bg-[#0B0F17]/80 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Hash className="h-4 w-4 text-emerald-400" />
                <span className="text-sm font-medium text-slate-200">
                  Tracked Numbers / Metrics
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
                className="rounded-lg bg-emerald-500/15 px-2 py-1 text-[11px] font-semibold text-emerald-300 hover:bg-emerald-500/25"
              >
                + Add Metric
              </button>
            </div>

            {metricFields.length === 0 ? (
              <p className="text-[11px] text-slate-500">
                Optional: track miles, weight (lbs), pages, time (mins), etc.
              </p>
            ) : (
              <div className="space-y-2">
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
                      placeholder="Label (e.g. Weight)"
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
                      placeholder="Unit (lbs, miles)"
                      className="col-span-2 rounded-xl border border-white/[0.08] bg-[#131A26] px-2.5 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setMetricFields((prev) =>
                          prev.filter((_, i) => i !== idx)
                        )
                      }
                      className="rounded-xl border border-white/[0.08] bg-[#131A26] text-xs text-slate-400 hover:text-rose-400"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="pt-1 border-t border-white/[0.06]">
              <label className="block text-[11px] text-slate-400">
                Optional Split / Sub-Tags (e.g. Push, Pull, Legs or Book titles)
              </label>
              <input
                type="text"
                value={presetsText}
                onChange={(e) => setPresetsText(e.target.value)}
                placeholder="Push, Pull, Legs, Cardio"
                className="mt-1 w-full rounded-xl border border-white/[0.08] bg-[#131A26] px-3 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none"
              />
            </div>
          </div>

          {/* Photo Proof Requirement */}
          <div className="flex items-center justify-between rounded-2xl border border-white/[0.08] bg-[#0B0F17]/80 p-3.5">
            <div className="flex items-center gap-2">
              <Camera className="h-4 w-4 text-cyan-400" />
              <span className="text-sm font-medium text-slate-200">
                Require Photo Proof
              </span>
            </div>
            <button
              type="button"
              onClick={() => setRequirePhoto((v) => !v)}
              className={`relative h-6 w-11 rounded-full transition-colors ${
                requirePhoto ? 'bg-cyan-500' : 'bg-slate-700'
              }`}
            >
              <span
                className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white transition-transform ${
                  requirePhoto ? 'translate-x-5' : ''
                }`}
              />
            </button>
          </div>

          {/* Private Habit Toggle */}
          <div className="flex items-center justify-between rounded-2xl border border-white/[0.08] bg-[#0B0F17]/80 p-3.5">
            <div className="flex items-center gap-2">
              <EyeOff className="h-4 w-4 text-violet-400" />
              <div>
                <div className="text-sm font-medium text-slate-200">
                  Private Habit
                </div>
                <div className="text-[11px] text-slate-400">
                  Hidden from partners, synced only to your devices
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setIsPrivate((v) => !v)}
              className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${
                isPrivate ? 'bg-violet-500' : 'bg-slate-700'
              }`}
            >
              <span
                className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white transition-transform ${
                  isPrivate ? 'translate-x-5' : ''
                }`}
              />
            </button>
          </div>

          {error && (
            <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={saving}
            className="w-full rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 py-3 text-sm font-semibold text-slate-950 shadow-lg shadow-emerald-500/20 transition active:scale-[0.98] disabled:opacity-50"
          >
            {saving ? 'Saving…' : initialHabit ? 'Save Changes' : 'Create Habit'}
          </button>
        </form>
      </div>
    </div>
  );
};

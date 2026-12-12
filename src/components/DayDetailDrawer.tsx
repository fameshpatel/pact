import React from 'react';
import { Check, Clock, MapPin, ShieldCheck, X } from 'lucide-react';
import type { CheckIn } from '../types';
import { formatReadableDate, formatTime } from '../utils/dates';
import { shortSignature } from '../utils/crypto';

interface DayDetailDrawerProps {
  dateKey: string | null;
  checkIns: CheckIn[];
  onClose: () => void;
}

export const DayDetailDrawer: React.FC<DayDetailDrawerProps> = ({
  dateKey,
  checkIns,
  onClose,
}) => {
  if (!dateKey) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-t-3xl border-t border-white/[0.1] bg-[#131A26] p-5 pb-8 shadow-2xl"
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

        <div className="mt-4 max-h-[55vh] space-y-3 overflow-y-auto pr-1">
          {checkIns.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-white/[0.08] bg-[#0B0F17]/60 p-6 text-center text-sm text-slate-400">
              No check-ins recorded on this day.
            </div>
          ) : (
            checkIns.map((ci) => (
              <div
                key={ci.id}
                className="rounded-2xl border border-white/[0.08] bg-[#0B0F17]/80 p-3.5"
              >
                <div className="flex items-center justify-between">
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
                  <span className="flex items-center gap-1 text-xs text-slate-400">
                    <Clock className="h-3.5 w-3.5" />
                    {formatTime(ci.timestamp)}
                    {ci.durationMinutes ? ` · ${ci.durationMinutes}m` : ''}
                  </span>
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
      </div>
    </div>
  );
};

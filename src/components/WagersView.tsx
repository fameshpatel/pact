import React, { useState } from 'react';
import { Award, Bell, Clock, Edit3, Lock, Plus, ShieldCheck, Swords, Trash2, Trophy, UserPlus } from 'lucide-react';
import type { CheckIn, Habit, Partner, UserProfile, Wager } from '../types';
import { daysBetween, toDateKey } from '../utils/dates';
import { getWagerCheckpoints } from '../utils/wagerCheckpoints';
import {
  computeLocalWagerCount,
  db,
  deleteWagerEverywhere,
  shouldCountCheckInForWager,
} from '../db/database';
import { pushAllToCloud } from '../sync/cloud';
import { ConfirmModal } from './ConfirmModal';
import { CheckInModal } from './CheckInModal';

interface WagersViewProps {
  profile: UserProfile;
  habits: Habit[];
  wagers: Wager[];
  checkIns: CheckIn[];
  partners: Partner[];
  onNewWager: () => void;
  onEditWager: (wager: Wager) => void;
  onAfterMutate?: () => void;
}

export const WagersView: React.FC<WagersViewProps> = ({
  profile,
  habits,
  wagers,
  checkIns,
  partners,
  onNewWager,
  onEditWager,
  onAfterMutate,
}) => {
  const todayKey = toDateKey();
  const [confirmDeleteWager, setConfirmDeleteWager] = useState<Wager | null>(null);
  const [checkInWager, setCheckInWager] = useState<Wager | null>(null);
  const [statusToast, setStatusToast] = useState<string | null>(null);
  const [notifPermission, setNotifPermission] = useState<string>(() =>
    typeof Notification !== 'undefined' ? Notification.permission : 'unsupported'
  );

  const handleRequestAlerts = async () => {
    if (typeof Notification === 'undefined') return;
    const res = await Notification.requestPermission();
    setNotifPermission(res);
  };

  const countParticipantCheckIns = (wager: Wager, participantId: string) => {
    const source =
      participantId === profile.id
        ? checkIns.filter((c) => c.ownerId === profile.id)
        : partners.find((p) => p.id === participantId)?.recentCheckIns ?? [];

    const computed = source.filter((c) => {
      const inRange = c.dateKey >= wager.startDate && c.dateKey <= wager.endDate;
      return (
        inRange &&
        shouldCountCheckInForWager(
          c,
          wager.habitName,
          wager.optedInPrivateUserIds,
          wager.id
        )
      );
    }).length;

    const syncedCount = wager.participantCounts?.[participantId] ?? 0;
    return participantId === profile.id
      ? computed
      : Math.max(computed, syncedCount);
  };

  const handleTogglePrivateOptIn = async (wager: Wager) => {
    const existing = wager.optedInPrivateUserIds ?? [];
    const isOptedIn = existing.includes(profile.id);
    const nextOptIns = isOptedIn
      ? existing.filter((id) => id !== profile.id)
      : [...existing, profile.id];

    const updatedWager: Wager = {
      ...wager,
      optedInPrivateUserIds: nextOptIns,
    };
    const nextCount = await computeLocalWagerCount(updatedWager, profile.id);
    updatedWager.participantCounts = {
      ...(wager.participantCounts ?? {}),
      [profile.id]: nextCount,
    };
    await db.wagers.put(updatedWager);
    try {
      await pushAllToCloud(profile.id);
    } catch {
      // Ignore offline sync
    }
  };

  const activeWagers = wagers.filter((w) => w.status === 'active');
  const completedWagers = wagers.filter((w) => w.status === 'completed');

  const winsCount = completedWagers.filter(
    (w) => w.winnerId === profile.id
  ).length;
  const lossesCount = completedWagers.filter(
    (w) => w.winnerId && w.winnerId !== 'tie' && w.winnerId !== profile.id
  ).length;

  const handleConfirmDeleteWager = async (saveLogsToPrivate: boolean) => {
    if (!confirmDeleteWager) return;
    try {
      const transferred = await deleteWagerEverywhere(confirmDeleteWager.id, {
        saveLogsToPrivate,
        localUserId: profile.id,
      });
      setConfirmDeleteWager(null);
      if (transferred > 0) {
        setStatusToast(
          `Wager deleted & ${transferred} log${transferred === 1 ? '' : 's'} saved to a private habit.`
        );
      } else {
        setStatusToast('Wager deleted (recoverable in Squad → Recently Deleted).');
      }
    } catch (err) {
      setConfirmDeleteWager(null);
      setStatusToast(
        err instanceof Error ? err.message : 'Could not delete wager from cloud.'
      );
    }
    window.setTimeout(() => setStatusToast(null), 4000);
  };

  return (
    <div className="space-y-5">
      {statusToast && (
        <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-200">
          {statusToast}
        </div>
      )}
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-white">
            Head-to-Head Wagers
          </h1>
          <p className="text-xs text-slate-400">
            Record: {winsCount}W – {lossesCount}L
          </p>
        </div>
        <div className="flex items-center gap-2">
          {notifPermission === 'default' && (
            <button
              type="button"
              onClick={() => void handleRequestAlerts()}
              className="inline-flex items-center gap-1 rounded-xl border border-cyan-500/30 bg-cyan-500/10 px-2.5 py-2 text-[11px] font-semibold text-cyan-300"
            >
              <Bell className="h-3.5 w-3.5" />
              Alerts
            </button>
          )}
          <button
            type="button"
            onClick={onNewWager}
            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 px-3.5 py-2 text-xs font-semibold text-slate-950 shadow-md shadow-amber-500/20"
          >
            <Plus className="h-3.5 w-3.5" />
            New Wager
          </button>
        </div>
      </div>

      {/* Active Wagers */}
      <div className="space-y-3">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400 px-1">
          Active Challenges ({activeWagers.length})
        </h2>

        {activeWagers.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-white/[0.1] bg-[#131A26]/60 p-6 text-center">
            <Swords className="mx-auto h-7 w-7 text-amber-400" />
            <p className="mt-2 text-sm font-medium text-white">
              No active wagers
            </p>
            <p className="mt-1 text-xs text-slate-400">
              Challenge a paired partner to a 7-day or 30-day habit showdown.
            </p>
          </div>
        ) : (
          activeWagers.map((w) => {
            const targetTotal = Math.max(
              1,
              Math.ceil((w.durationDays / 7) * w.targetPerWeek)
            );
            const daysLeft = Math.max(0, daysBetween(todayKey, w.endDate) + 1);

            const participants = [
              { id: w.challengerId, name: w.challengerName },
              { id: w.opponentId, name: w.opponentName },
              ...(w.extraParticipants ?? []),
            ].map((p) => {
              const count = countParticipantCheckIns(w, p.id);
              const pct = Math.min(100, Math.round((count / targetTotal) * 100));
              return { ...p, count, pct };
            });

            const sorted = [...participants].sort((a, b) => b.count - a.count);
            const topParticipant = sorted[0];
            const leaderText =
              sorted.length >= 2 && sorted[0].count > sorted[1].count
                ? `${sorted[0].name} leads (+${sorted[0].count - sorted[1].count})`
                : 'Tied at the top';

            return (
              <div
                key={w.id}
                className="rounded-3xl border border-white/[0.08] bg-[#131A26] p-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-sm font-semibold text-white">
                        {w.title}
                      </h3>
                      <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                        {w.habitName} · {w.targetPerWeek}x/wk
                      </span>
                      {topParticipant && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                          <Trophy className="h-2.5 w-2.5" />
                          Top: {topParticipant.name} ({topParticipant.count})
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-emerald-300 font-medium">
                      Stakes: {w.stakes}
                    </p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => setCheckInWager(w)}
                      className="inline-flex items-center gap-1 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 px-2.5 py-1.5 text-[11px] font-semibold text-slate-950 shadow-sm active:scale-95"
                    >
                      <ShieldCheck className="h-3.5 w-3.5" />
                      Check In
                    </button>
                    <button
                      type="button"
                      onClick={() => onEditWager(w)}
                      className="rounded-lg p-1.5 text-slate-400 hover:text-white"
                      aria-label="Edit wager"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteWager(w)}
                      className="rounded-lg p-1.5 text-slate-500 hover:text-rose-400"
                      aria-label="Delete wager"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {/* Multi-Participant Comparison Bars */}
                <div className="mt-4 space-y-3 rounded-2xl border border-white/[0.06] bg-[#0B0F17]/80 p-3.5">
                  {participants.map((p, idx) => (
                    <div key={p.id}>
                      <div className="flex items-center justify-between text-xs">
                        <span
                          className={`font-semibold ${
                            idx === 0
                              ? 'text-emerald-300'
                              : idx === 1
                              ? 'text-amber-300'
                              : 'text-cyan-300'
                          }`}
                        >
                          {p.name}
                        </span>
                        <span className="font-mono text-slate-300">
                          {p.count} / {targetTotal}
                        </span>
                      </div>
                      <div className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full bg-slate-800">
                        <div
                          className={`h-full rounded-full transition-all duration-500 ${
                            idx === 0
                              ? 'bg-gradient-to-r from-emerald-500 to-cyan-400'
                              : idx === 1
                              ? 'bg-gradient-to-r from-amber-500 to-orange-400'
                              : 'bg-gradient-to-r from-cyan-500 to-violet-400'
                          }`}
                          style={{ width: `${p.pct}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
                  <span className="font-medium text-slate-200">{leaderText}</span>
                  <div className="flex items-center gap-1.5">
                    {partners.length > 1 && (
                      <button
                        type="button"
                        onClick={() => onEditWager(w)}
                        className="inline-flex items-center gap-1 rounded-full border border-white/[0.08] bg-[#0B0F17] px-2 py-0.5 text-[10px] font-medium text-cyan-300 hover:border-cyan-400/40"
                      >
                        <UserPlus className="h-2.5 w-2.5" />
                        Add Friend
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleTogglePrivateOptIn(w)}
                      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium transition ${
                        w.optedInPrivateUserIds?.includes(profile.id)
                          ? 'border-violet-400/50 bg-violet-500/15 text-violet-300'
                          : 'border-white/[0.08] bg-[#0B0F17] text-slate-400 hover:text-white'
                      }`}
                    >
                      <Lock className="h-2.5 w-2.5" />
                      {w.optedInPrivateUserIds?.includes(profile.id)
                        ? 'Private Linked'
                        : '+ Link Private'}
                    </button>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3 w-3" />
                      {daysLeft}d left
                    </span>
                  </div>
                </div>

                {/* Recurring Checkpoint History (Daily / Weekly / Monthly) */}
                {w.settlementInterval && w.settlementInterval !== 'end' && (() => {
                  const { currentPeriod, completedPeriods } = getWagerCheckpoints(
                    w,
                    checkIns,
                    partners,
                    profile.id
                  );
                  return (
                    <div className="mt-3 space-y-2 border-t border-white/[0.06] pt-2.5 text-[11px]">
                      <div className="flex items-center justify-between text-cyan-300">
                        <span className="font-semibold uppercase tracking-wider text-[10px]">
                          {w.settlementInterval} Checkpoints
                        </span>
                        {currentPeriod && (
                          <span className="font-mono text-slate-300">
                            {currentPeriod.label}: {currentPeriod.challengerCount}–{currentPeriod.opponentCount}
                          </span>
                        )}
                      </div>
                      {completedPeriods.slice(0, 4).map((cp) => (
                        <div
                          key={cp.key}
                          className="flex items-center justify-between rounded-xl bg-[#0B0F17]/60 px-2.5 py-1.5"
                        >
                          <span className="text-slate-300">
                            {cp.label} ({cp.challengerCount}–{cp.opponentCount})
                          </span>
                          <span
                            className={`font-semibold ${
                              cp.winnerId === 'tie'
                                ? 'text-slate-400'
                                : cp.winnerId === profile.id
                                ? 'text-emerald-400'
                                : 'text-rose-300'
                            }`}
                          >
                            {cp.winnerId === 'tie'
                              ? 'Tie'
                              : `${cp.loserName} lost (${w.stakes})`}
                          </span>
                        </div>
                      ))}
                    </div>
                  );
                })()}
              </div>
            );
          })
        )}
      </div>

      {/* Settlement Ledger */}
      <div className="space-y-3">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400 px-1">
          Settlement Log ({completedWagers.length})
        </h2>

        {completedWagers.length === 0 ? (
          <div className="rounded-2xl border border-white/[0.06] bg-[#131A26]/50 p-4 text-center text-xs text-slate-500">
            Completed wagers will automatically settle here at their deadline.
          </div>
        ) : (
          <div className="space-y-2.5">
            {completedWagers.map((w) => {
              const userWon = w.winnerId === profile.id;
              const isTie = w.winnerId === 'tie';
              return (
                <div
                  key={w.id}
                  className="flex items-center justify-between rounded-2xl border border-white/[0.08] bg-[#131A26] p-3.5"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                        userWon
                          ? 'bg-emerald-500/15 text-emerald-400'
                          : isTie
                          ? 'bg-slate-700/50 text-slate-300'
                          : 'bg-rose-500/15 text-rose-400'
                      }`}
                    >
                      {userWon ? (
                        <Trophy className="h-4 w-4" />
                      ) : (
                        <Award className="h-4 w-4" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold text-white">
                        {w.title}
                      </div>
                      <div className="truncate text-[11px] text-slate-400">
                        {w.stakes} · vs {w.opponentName}
                      </div>
                    </div>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-bold uppercase ${
                      userWon
                        ? 'bg-emerald-500/15 text-emerald-300'
                        : isTie
                        ? 'bg-slate-700 text-slate-300'
                        : 'bg-rose-500/15 text-rose-300'
                    }`}
                  >
                    {userWon ? 'Won' : isTie ? 'Tie' : 'Lost'}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>
      {checkInWager && (() => {
        const cleanWagerHabit = checkInWager.habitName
          .replace(/\s*\(Private\)$/i, '')
          .toLowerCase();
        const matchedHabit =
          habits.find(
            (h) =>
              h.name.replace(/\s*\(Private\)$/i, '').toLowerCase() ===
              cleanWagerHabit
          ) ?? null;

        return (
          <CheckInModal
            profile={profile}
            title={checkInWager.habitName}
            icon={checkInWager.icon ?? matchedHabit?.icon ?? '⚔️'}
            habit={matchedHabit}
            matchingWagers={[checkInWager]}
            defaultSavePrivate={Boolean(matchedHabit?.isPrivate)}
            defaultCountWager
            metricFields={
              checkInWager.metricFields && checkInWager.metricFields.length > 0
                ? checkInWager.metricFields
                : matchedHabit?.metricFields ?? []
            }
            presets={checkInWager.presets ?? matchedHabit?.presets ?? []}
            coords={null}
            elapsedMinutes={null}
            onSuccess={(msg) => {
              onAfterMutate?.();
              setStatusToast(msg);
              window.setTimeout(() => setStatusToast(null), 3200);
            }}
            onClose={() => setCheckInWager(null)}
          />
        );
      })()}

      {confirmDeleteWager && (
        <ConfirmModal
          title={`Delete "${confirmDeleteWager.title}"?`}
          message="This removes the wager from both you and your partner. You can restore it anytime from Squad → Recently Deleted."
          checkboxLabel="Save untracked wager logs to a private habit"
          defaultChecked
          onConfirm={(checked) => void handleConfirmDeleteWager(checked)}
          onCancel={() => setConfirmDeleteWager(null)}
        />
      )}
    </div>
  );
};

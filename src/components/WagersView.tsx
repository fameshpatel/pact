import React from 'react';
import { Award, Clock, Plus, Swords, Trash2, Trophy } from 'lucide-react';
import type { CheckIn, Partner, UserProfile, Wager } from '../types';
import { daysBetween, toDateKey } from '../utils/dates';
import { db } from '../db/database';

interface WagersViewProps {
  profile: UserProfile;
  wagers: Wager[];
  checkIns: CheckIn[];
  partners: Partner[];
  onNewWager: () => void;
}

export const WagersView: React.FC<WagersViewProps> = ({
  profile,
  wagers,
  checkIns,
  partners,
  onNewWager,
}) => {
  const todayKey = toDateKey();

  const countParticipantCheckIns = (wager: Wager, participantId: string) => {
    const source =
      participantId === profile.id
        ? checkIns.filter((c) => c.ownerId === profile.id)
        : partners.find((p) => p.id === participantId)?.recentCheckIns ?? [];

    return source.filter((c) => {
      const inRange = c.dateKey >= wager.startDate && c.dateKey <= wager.endDate;
      const matchesHabit =
        wager.habitName === 'Any Habit' ||
        c.habitName.toLowerCase() === wager.habitName.toLowerCase();
      return inRange && matchesHabit;
    }).length;
  };

  const activeWagers = wagers.filter((w) => w.status === 'active');
  const completedWagers = wagers.filter((w) => w.status === 'completed');

  const winsCount = completedWagers.filter(
    (w) => w.winnerId === profile.id
  ).length;
  const lossesCount = completedWagers.filter(
    (w) => w.winnerId && w.winnerId !== 'tie' && w.winnerId !== profile.id
  ).length;

  const handleDeleteWager = async (id: string) => {
    await db.wagers.delete(id);
  };

  return (
    <div className="space-y-5">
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
        <button
          type="button"
          onClick={onNewWager}
          className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 px-3.5 py-2 text-xs font-semibold text-slate-950 shadow-md shadow-amber-500/20"
        >
          <Plus className="h-3.5 w-3.5" />
          New Wager
        </button>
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
            const myCount = countParticipantCheckIns(w, w.challengerId);
            const oppCount = countParticipantCheckIns(w, w.opponentId);
            const targetTotal = Math.max(
              1,
              Math.ceil((w.durationDays / 7) * w.targetPerWeek)
            );
            const myPct = Math.min(100, Math.round((myCount / targetTotal) * 100));
            const oppPct = Math.min(100, Math.round((oppCount / targetTotal) * 100));
            const daysLeft = Math.max(0, daysBetween(todayKey, w.endDate) + 1);

            const leaderText =
              myCount > oppCount
                ? `${w.challengerName} leads (+${myCount - oppCount})`
                : oppCount > myCount
                ? `${w.opponentName} leads (+${oppCount - myCount})`
                : 'Tied head-to-head';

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
                    </div>
                    <p className="mt-1 text-xs text-emerald-300 font-medium">
                      Stakes: {w.stakes}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteWager(w.id)}
                    className="rounded-lg p-1.5 text-slate-500 hover:text-rose-400"
                    aria-label="Delete wager"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>

                {/* Side-by-Side Comparison Bars */}
                <div className="mt-4 space-y-3 rounded-2xl border border-white/[0.06] bg-[#0B0F17]/80 p-3.5">
                  <div>
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-emerald-300">
                        {w.challengerName}
                      </span>
                      <span className="font-mono text-slate-300">
                        {myCount} / {targetTotal}
                      </span>
                    </div>
                    <div className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full bg-slate-800">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-cyan-400 transition-all duration-500"
                        style={{ width: `${myPct}%` }}
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-amber-300">
                        {w.opponentName}
                      </span>
                      <span className="font-mono text-slate-300">
                        {oppCount} / {targetTotal}
                      </span>
                    </div>
                    <div className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full bg-slate-800">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-amber-500 to-orange-400 transition-all duration-500"
                        style={{ width: `${oppPct}%` }}
                      />
                    </div>
                  </div>
                </div>

                <div className="mt-3 flex items-center justify-between text-[11px] text-slate-400">
                  <span className="font-medium text-slate-200">{leaderText}</span>
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3 w-3" />
                    {daysLeft}d left
                  </span>
                </div>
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
    </div>
  );
};

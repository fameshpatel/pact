import type { CheckIn, Partner, Wager } from '../types';
import { addDays, toDateKey } from './dates';
import { shouldCountCheckInForWager } from '../db/database';

export interface WagerCheckpoint {
  key: string;
  label: string;
  startDate: string;
  endDate: string;
  challengerCount: number;
  opponentCount: number;
  winnerId: string | 'tie';
  loserName: string | null;
  isComplete: boolean;
}

export function getWagerCheckpoints(
  wager: Wager,
  allCheckIns: CheckIn[],
  partners: Partner[],
  localUserId: string
): {
  currentPeriod: WagerCheckpoint | null;
  completedPeriods: WagerCheckpoint[];
} {
  const interval = wager.settlementInterval ?? 'end';
  if (interval === 'end') {
    return { currentPeriod: null, completedPeriods: [] };
  }

  const stepDays = interval === 'daily' ? 1 : interval === 'weekly' ? 7 : 30;
  const prefix = interval === 'daily' ? 'Day' : interval === 'weekly' ? 'Week' : 'Month';
  const todayKey = toDateKey();

  const getSource = (participantId: string): CheckIn[] => {
    if (participantId === localUserId) {
      return allCheckIns.filter((c) => c.ownerId === localUserId);
    }
    return partners.find((p) => p.id === participantId)?.recentCheckIns ?? [];
  };

  const challengerSource = getSource(wager.challengerId);
  const opponentSource = getSource(wager.opponentId);

  const countInRange = (source: CheckIn[], start: string, end: string) =>
    source.filter(
      (c) =>
        c.dateKey >= start &&
        c.dateKey <= end &&
        shouldCountCheckInForWager(
          c,
          wager.habitName,
          wager.optedInPrivateUserIds,
          wager.id
        )
    ).length;

  const completedPeriods: WagerCheckpoint[] = [];
  let currentPeriod: WagerCheckpoint | null = null;

  let cursor = wager.startDate;
  let index = 1;

  while (cursor <= wager.endDate && index <= 400) {
    const rawEnd = addDays(cursor, stepDays - 1);
    const periodEnd = rawEnd < wager.endDate ? rawEnd : wager.endDate;
    const isComplete = periodEnd < todayKey;

    if (cursor > todayKey) break;

    const cCount = countInRange(challengerSource, cursor, periodEnd);
    const oCount = countInRange(opponentSource, cursor, periodEnd);

    let winnerId: string | 'tie' = 'tie';
    let loserName: string | null = null;
    if (cCount > oCount) {
      winnerId = wager.challengerId;
      loserName = wager.opponentName;
    } else if (oCount > cCount) {
      winnerId = wager.opponentId;
      loserName = wager.challengerName;
    }

    const cp: WagerCheckpoint = {
      key: `${wager.id}:${cursor}`,
      label: `${prefix} ${index}`,
      startDate: cursor,
      endDate: periodEnd,
      challengerCount: cCount,
      opponentCount: oCount,
      winnerId,
      loserName,
      isComplete,
    };

    if (isComplete) {
      completedPeriods.push(cp);
    } else {
      currentPeriod = cp;
    }

    cursor = addDays(periodEnd, 1);
    index++;
  }

  return {
    currentPeriod,
    completedPeriods: completedPeriods.reverse(),
  };
}

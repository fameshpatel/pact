import type { CheckIn } from '../types';

export function toDateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDays(dateKey: string, days: number): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + days);
  return toDateKey(dt);
}

export function formatReadableDate(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function formatTime(timestamp: number): string {
  return new Date(timestamp).toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function daysBetween(startDateKey: string, endDateKey: string): number {
  const [y1, m1, d1] = startDateKey.split('-').map(Number);
  const [y2, m2, d2] = endDateKey.split('-').map(Number);
  const t1 = Date.UTC(y1, m1 - 1, d1);
  const t2 = Date.UTC(y2, m2 - 1, d2);
  return Math.round((t2 - t1) / 86400000);
}

/**
 * Generates an array of dateKeys ending today, aligned to full weeks (Sunday -> Saturday)
 * for a GitHub-style contribution grid.
 */
export function buildHeatmapWeeks(totalDays: 90 | 365): string[][] {
  const today = new Date();
  const end = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const start = new Date(end);
  start.setDate(end.getDate() - (totalDays - 1));

  // Align start backwards to Sunday (0)
  const startDay = start.getDay();
  start.setDate(start.getDate() - startDay);

  const weeks: string[][] = [];
  const cursor = new Date(start);

  while (cursor <= end) {
    const week: string[] = [];
    for (let i = 0; i < 7; i++) {
      if (cursor <= end) {
        week.push(toDateKey(cursor));
      } else {
        week.push('');
      }
      cursor.setDate(cursor.getDate() + 1);
    }
    weeks.push(week);
  }
  return weeks;
}

/**
 * Calculates current active streak (consecutive active days up to today or yesterday).
 * If activeDays (0..6) is provided, unscheduled rest days do not break the streak.
 */
export function calculateStreak(
  checkIns: CheckIn[],
  activeDays?: number[]
): number {
  if (checkIns.length === 0) return 0;
  const dates = new Set(checkIns.map((c) => c.dateKey));
  const todayKey = toDateKey();
  const yesterdayKey = addDays(todayKey, -1);

  const isScheduled = (dKey: string): boolean => {
    if (!activeDays || activeDays.length === 0 || activeDays.length === 7) {
      return true;
    }
    const [y, m, d] = dKey.split('-').map(Number);
    const day = new Date(y, m - 1, d).getDay();
    return activeDays.includes(day);
  };

  // Start from today if checked in, otherwise walk back from yesterday skipping rest days
  let cursor: string | null = dates.has(todayKey)
    ? todayKey
    : dates.has(yesterdayKey)
    ? yesterdayKey
    : null;

  if (!cursor) {
    // Check if yesterday was a rest day and user checked in on the most recent scheduled day
    let probe = yesterdayKey;
    for (let i = 0; i < 6; i++) {
      if (dates.has(probe)) {
        cursor = probe;
        break;
      }
      if (isScheduled(probe)) break;
      probe = addDays(probe, -1);
    }
  }
  if (!cursor) return 0;

  let streak = 0;
  for (let i = 0; i < 400 && cursor; i++) {
    if (dates.has(cursor)) {
      streak++;
      cursor = addDays(cursor, -1);
    } else if (!isScheduled(cursor)) {
      cursor = addDays(cursor, -1);
    } else {
      break;
    }
  }
  return streak;
}

/**
 * Computes heatmap intensity level (0..4) for a single day's check-ins.
 */
export function getIntensityLevel(dayCheckIns: CheckIn[]): 0 | 1 | 2 | 3 | 4 {
  if (dayCheckIns.length === 0) return 0;
  const score = dayCheckIns.reduce((acc, c) => {
    const base = c.intensity ?? 1;
    const durBonus = c.durationMinutes && c.durationMinutes >= 45 ? 1 : 0;
    return acc + base + durBonus;
  }, 0);
  if (score <= 1) return 1;
  if (score === 2) return 2;
  if (score <= 4) return 3;
  return 4;
}

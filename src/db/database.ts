import Dexie, { type Table } from 'dexie';
import type {
  BackupData,
  CheckIn,
  Habit,
  Partner,
  UserProfile,
  Wager,
} from '../types';
import { addDays, calculateStreak, toDateKey } from '../utils/dates';
import { generateId, signCheckIn } from '../utils/crypto';
import { getSupabaseClient } from '../sync/supabaseConfig';

export class PactDatabase extends Dexie {
  profile!: Table<UserProfile, string>;
  habits!: Table<Habit, string>;
  checkIns!: Table<CheckIn, string>;
  partners!: Table<Partner, string>;
  wagers!: Table<Wager, string>;

  constructor() {
    super('pact_local_db');
    this.version(1).stores({
      profile: 'id',
      habits: 'id, name, createdAt',
      checkIns: 'id, habitId, ownerId, dateKey, timestamp',
      partners: 'id, linkedAt',
      wagers: 'id, status, createdAt',
    });
  }
}

export const db = new PactDatabase();

export async function ensureUserProfile(): Promise<UserProfile> {
  const existing = await db.profile.toCollection().first();
  if (existing) return existing;

  const created: UserProfile = {
    id: generateId('pact'),
    name: 'You',
    avatarEmoji: '⚡',
    createdAt: Date.now(),
    demoModeEnabled: false,
  };
  await db.profile.put(created);
  return created;
}

export async function updateUserProfile(
  patch: Partial<Pick<UserProfile, 'name' | 'avatarEmoji' | 'demoModeEnabled'>>
): Promise<UserProfile> {
  const current = await ensureUserProfile();
  const updated = { ...current, ...patch };
  await db.profile.put(updated);
  return updated;
}

const DELETED_HABITS_KEY = 'pact_deleted_habits_v1';
const DELETED_WAGERS_KEY = 'pact_deleted_wagers_v1';
const DELETED_WAGER_IDS_KEY = 'pact_deleted_wager_ids_v1';

export function getDeletedWagerIds(): string[] {
  try {
    return JSON.parse(localStorage.getItem(DELETED_WAGER_IDS_KEY) || '[]') as string[];
  } catch {
    return [];
  }
}

export function addDeletedWagerId(id: string) {
  const next = Array.from(new Set([id, ...getDeletedWagerIds()])).slice(0, 100);
  localStorage.setItem(DELETED_WAGER_IDS_KEY, JSON.stringify(next));
}

export function removeDeletedWagerId(id: string) {
  const next = getDeletedWagerIds().filter((x) => x !== id);
  localStorage.setItem(DELETED_WAGER_IDS_KEY, JSON.stringify(next));
}

export function getDeletedHabits(): Habit[] {
  try {
    return JSON.parse(localStorage.getItem(DELETED_HABITS_KEY) || '[]') as Habit[];
  } catch {
    return [];
  }
}

export function getDeletedWagers(): Wager[] {
  try {
    return JSON.parse(localStorage.getItem(DELETED_WAGERS_KEY) || '[]') as Wager[];
  } catch {
    return [];
  }
}

export async function toggleArchiveHabit(
  habitId: string,
  archived: boolean
): Promise<void> {
  await db.habits.update(habitId, { archived });
}

export async function deleteHabitEverywhere(habitId: string): Promise<void> {
  const existing = await db.habits.get(habitId);
  if (existing) {
    const list = [existing, ...getDeletedHabits().filter((h) => h.id !== habitId)].slice(0, 10);
    localStorage.setItem(DELETED_HABITS_KEY, JSON.stringify(list));
  }
  await db.habits.delete(habitId);
  const supabase = getSupabaseClient();
  if (supabase) {
    try {
      await supabase.from('pact_habits').delete().eq('id', habitId);
    } catch {
      // Ignore offline delete error
    }
  }
}

export async function deleteCheckInEverywhere(checkInId: string): Promise<void> {
  await db.checkIns.delete(checkInId);
  const supabase = getSupabaseClient();
  if (supabase) {
    try {
      await supabase.from('pact_check_ins').delete().eq('id', checkInId);
    } catch {
      // Ignore offline delete error
    }
  }
}

export async function restoreDeletedHabit(habitId: string): Promise<Habit | null> {
  const list = getDeletedHabits();
  const target = list.find((h) => h.id === habitId);
  if (!target) return null;
  await db.habits.put(target);
  localStorage.setItem(
    DELETED_HABITS_KEY,
    JSON.stringify(list.filter((h) => h.id !== habitId))
  );
  return target;
}

export async function transferWagerLogsToPrivateHabit(
  wager: Wager,
  localUserId: string
): Promise<number> {
  const allCheckIns = await db.checkIns
    .where('ownerId')
    .equals(localUserId)
    .toArray();

  const matching = allCheckIns.filter(
    (c) =>
      c.dateKey >= wager.startDate &&
      c.dateKey <= wager.endDate &&
      !c.isPrivate &&
      shouldCountCheckInForWager(c, wager.habitName)
  );

  if (matching.length === 0) return 0;

  const baseName =
    wager.habitName === 'Any Habit' ? wager.title : wager.habitName;
  const privateHabitName = `${baseName} (Private)`;

  const existingHabits = await db.habits.toArray();
  let targetHabit = existingHabits.find(
    (h) => h.isPrivate && h.name.toLowerCase() === privateHabitName.toLowerCase()
  );

  if (!targetHabit) {
    targetHabit = {
      id: generateId('habit'),
      name: privateHabitName,
      icon: '🔒',
      color: 'violet',
      weeklyGoal: wager.targetPerWeek,
      geofence: null,
      isPrivate: true,
      createdAt: Date.now(),
    };
    await db.habits.put(targetHabit);
  }

  const copies: CheckIn[] = matching.map((c) => ({
    ...c,
    id: generateId('ci'),
    habitId: targetHabit!.id,
    habitName: targetHabit!.name,
    isPrivate: true,
    excludeFromWagers: true,
    includeInWagers: false,
  }));

  await db.checkIns.bulkPut(copies);
  return copies.length;
}

export async function deleteWagerEverywhere(
  wagerId: string,
  options?: { saveLogsToPrivate?: boolean; localUserId?: string }
): Promise<number> {
  const existing = await db.wagers.get(wagerId);
  let transferred = 0;

  if (existing) {
    if (options?.saveLogsToPrivate && options.localUserId) {
      transferred = await transferWagerLogsToPrivateHabit(
        existing,
        options.localUserId
      );
    }
    const list = [existing, ...getDeletedWagers().filter((w) => w.id !== wagerId)].slice(0, 10);
    localStorage.setItem(DELETED_WAGERS_KEY, JSON.stringify(list));
  }

  addDeletedWagerId(wagerId);
  await db.wagers.delete(wagerId);
  const supabase = getSupabaseClient();
  if (supabase) {
    const { error } = await supabase
      .from('pact_wagers')
      .delete()
      .eq('id', wagerId);
    if (error) {
      throw new Error(`Cloud delete failed: ${error.message}`);
    }
  }
  return transferred;
}

export async function restoreDeletedWager(wagerId: string): Promise<Wager | null> {
  const list = getDeletedWagers();
  const target = list.find((w) => w.id === wagerId);
  if (!target) return null;
  removeDeletedWagerId(wagerId);
  await db.wagers.put(target);
  localStorage.setItem(
    DELETED_WAGERS_KEY,
    JSON.stringify(list.filter((w) => w.id !== wagerId))
  );
  return target;
}

export function shouldCountCheckInForWager(
  c: CheckIn,
  wagerHabitName: string,
  optedInPrivateUserIds?: string[],
  wagerId?: string
): boolean {
  if (c.excludeFromWagers) return false;
  if (c.targetWagerIds && wagerId && !c.targetWagerIds.includes(wagerId)) {
    return false;
  }
  const normalizedCheckInHabit = c.habitName
    .replace(/\s*\(Private\)$/i, '')
    .toLowerCase();
  const normalizedWagerHabit = wagerHabitName
    .replace(/\s*\(Private\)$/i, '')
    .toLowerCase();
  const matchesHabit =
    wagerHabitName === 'Any Habit' ||
    normalizedCheckInHabit === normalizedWagerHabit;
  if (!matchesHabit) return false;

  if (c.isPrivate) {
    return (
      Boolean(c.includeInWagers) ||
      Boolean(optedInPrivateUserIds?.includes(c.ownerId))
    );
  }
  return true;
}

export async function computeLocalWagerCount(
  wager: Wager,
  localUserId: string
): Promise<number> {
  const myCheckIns = await db.checkIns
    .where('ownerId')
    .equals(localUserId)
    .toArray();
  return myCheckIns.filter(
    (c) =>
      c.dateKey >= wager.startDate &&
      c.dateKey <= wager.endDate &&
      shouldCountCheckInForWager(
        c,
        wager.habitName,
        wager.optedInPrivateUserIds,
        wager.id
      )
  ).length;
}

export async function getWagerProgress(wager: Wager, localUserId: string) {
  const allCheckIns = await db.checkIns.toArray();
  const partners = await db.partners.toArray();

  const countForParticipant = (participantId: string): number => {
    let source: CheckIn[] = [];
    if (participantId === localUserId) {
      source = allCheckIns.filter((c) => c.ownerId === localUserId);
    } else {
      const partner = partners.find((p) => p.id === participantId);
      source = partner?.recentCheckIns ?? [];
    }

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
    return participantId === localUserId
      ? computed
      : Math.max(computed, syncedCount);
  };

  const challengerCount = countForParticipant(wager.challengerId);
  const opponentCount = countForParticipant(wager.opponentId);
  const targetTotal = Math.max(
    1,
    Math.ceil((wager.durationDays / 7) * wager.targetPerWeek)
  );

  return {
    challengerCount,
    opponentCount,
    targetTotal,
  };
}

export async function settleExpiredWagers(): Promise<void> {
  const profile = await ensureUserProfile();
  const todayKey = toDateKey();
  const activeWagers = await db.wagers.where('status').equals('active').toArray();

  for (const wager of activeWagers) {
    if (wager.endDate < todayKey) {
      const { challengerCount, opponentCount } = await getWagerProgress(
        wager,
        profile.id
      );
      let winnerId: string | 'tie' = 'tie';
      if (challengerCount > opponentCount) {
        winnerId = wager.challengerId;
      } else if (opponentCount > challengerCount) {
        winnerId = wager.opponentId;
      }
      await db.wagers.update(wager.id, {
        status: 'completed',
        winnerId,
        settledAt: Date.now(),
      });
    }
  }
}

export async function exportBackupJson(): Promise<string> {
  const [profile, habits, checkIns, partners, wagers] = await Promise.all([
    db.profile.toCollection().first(),
    db.habits.toArray(),
    db.checkIns.toArray(),
    db.partners.toArray(),
    db.wagers.toArray(),
  ]);

  const backup: BackupData = {
    version: 1,
    exportedAt: Date.now(),
    profile: profile ?? null,
    habits,
    checkIns,
    partners,
    wagers,
  };
  return JSON.stringify(backup, null, 2);
}

export async function importBackupJson(rawJson: string): Promise<void> {
  const parsed = JSON.parse(rawJson) as BackupData;
  if (!parsed || parsed.version !== 1 || !Array.isArray(parsed.habits)) {
    throw new Error('Invalid Pact backup file format.');
  }

  await db.transaction(
    'rw',
    [db.profile, db.habits, db.checkIns, db.partners, db.wagers],
    async () => {
      await db.habits.clear();
      await db.checkIns.clear();
      await db.partners.clear();
      await db.wagers.clear();

      if (parsed.profile) {
        await db.profile.clear();
        await db.profile.put(parsed.profile);
      }
      if (parsed.habits.length) await db.habits.bulkPut(parsed.habits);
      if (parsed.checkIns?.length) await db.checkIns.bulkPut(parsed.checkIns);
      if (parsed.partners?.length) await db.partners.bulkPut(parsed.partners);
      if (parsed.wagers?.length) await db.wagers.bulkPut(parsed.wagers);
    }
  );
}

export async function clearAllData(): Promise<void> {
  const current = await ensureUserProfile();
  await db.transaction(
    'rw',
    [db.habits, db.checkIns, db.partners, db.wagers, db.profile],
    async () => {
      await db.habits.clear();
      await db.checkIns.clear();
      await db.partners.clear();
      await db.wagers.clear();
      await db.profile.put({ ...current, demoModeEnabled: false });
    }
  );
}

export async function seedDemoData(): Promise<void> {
  const profile = await ensureUserProfile();
  const todayKey = toDateKey();
  const partnerId = 'pact-maya8842';

  const demoHabits: Habit[] = [
    {
      id: 'demo-habit-gym',
      name: 'Gym',
      icon: '🏋️',
      color: 'emerald',
      weeklyGoal: 4,
      geofence: {
        name: 'Ironworks Athletic',
        lat: 37.7749,
        lng: -122.4194,
        radiusMeters: 150,
        required: true,
      },
      createdAt: Date.now() - 86400000 * 180,
    },
    {
      id: 'demo-habit-run',
      name: 'Running',
      icon: '🏃',
      color: 'cyan',
      weeklyGoal: 3,
      geofence: {
        name: 'Embarcadero Track',
        lat: 37.7955,
        lng: -122.3937,
        radiusMeters: 250,
        required: false,
      },
      createdAt: Date.now() - 86400000 * 150,
    },
    {
      id: 'demo-habit-read',
      name: 'Reading',
      icon: '📚',
      color: 'amber',
      weeklyGoal: 5,
      geofence: null,
      createdAt: Date.now() - 86400000 * 120,
    },
    {
      id: 'demo-habit-code',
      name: 'Deep Code',
      icon: '⚡',
      color: 'violet',
      weeklyGoal: 5,
      geofence: null,
      createdAt: Date.now() - 86400000 * 90,
    },
  ];

  // Deterministic pseudo-random helper so demo data looks organic
  const pseudo = (seed: number) => {
    const x = Math.sin(seed * 9301 + 49297) * 233280;
    return x - Math.floor(x);
  };

  const demoCheckIns: CheckIn[] = [];
  for (let offset = 210; offset >= 1; offset--) {
    const dKey = addDays(todayKey, -offset);
    for (let hIdx = 0; hIdx < demoHabits.length; hIdx++) {
      const habit = demoHabits[hIdx];
      const chance = offset < 14 ? 0.62 : 0.42;
      if (pseudo(offset * 13 + hIdx * 7) < chance) {
        const ts = new Date(`${dKey}T08:15:00`).getTime() + hIdx * 3600000;
        const lat = habit.geofence ? habit.geofence.lat : null;
        const lng = habit.geofence ? habit.geofence.lng : null;
        const sig = await signCheckIn({
          timestamp: ts,
          lat,
          lng,
          habitId: habit.id,
          ownerId: profile.id,
        });
        demoCheckIns.push({
          id: `demo-ci-${offset}-${hIdx}`,
          habitId: habit.id,
          habitName: habit.name,
          ownerId: profile.id,
          dateKey: dKey,
          timestamp: ts,
          durationMinutes: hIdx === 0 ? 55 : hIdx === 1 ? 35 : 40,
          intensity: ((offset + hIdx) % 3 + 1) as 1 | 2 | 3,
          geo: habit.geofence
            ? {
                lat: habit.geofence.lat,
                lng: habit.geofence.lng,
                distanceMeters: 28 + ((offset * 7) % 45),
                zoneName: habit.geofence.name,
                verified: true,
              }
            : null,
          signature: sig,
          reactions:
            offset <= 3 && hIdx === 0
              ? [
                  {
                    id: `react-${offset}`,
                    fromPeerId: partnerId,
                    fromName: 'Maya Lin',
                    emoji: '🔥',
                    createdAt: ts + 1800000,
                  },
                ]
              : [],
        });
      }
    }
  }

  // Partner check-ins for Maya Lin
  const partnerCheckIns: CheckIn[] = [];
  for (let offset = 60; offset >= 0; offset--) {
    const dKey = addDays(todayKey, -offset);
    if (offset < 8 || pseudo(offset * 19 + 3) < 0.55) {
      const ts = new Date(`${dKey}T07:45:00`).getTime();
      const sig = await signCheckIn({
        timestamp: ts,
        lat: 37.7751,
        lng: -122.4189,
        habitId: 'maya-gym',
        ownerId: partnerId,
      });
      partnerCheckIns.push({
        id: `maya-ci-${offset}`,
        habitId: 'maya-gym',
        habitName: 'Gym',
        ownerId: partnerId,
        dateKey: dKey,
        timestamp: ts,
        durationMinutes: 50,
        intensity: 2,
        geo: {
          lat: 37.7751,
          lng: -122.4189,
          distanceMeters: 19,
          zoneName: 'Equinox SoMa',
          verified: true,
        },
        signature: sig,
      });
    }
  }

  const demoPartner: Partner = {
    id: partnerId,
    name: 'Maya Lin',
    avatarEmoji: '🦊',
    linkedAt: Date.now() - 86400000 * 30,
    lastSyncedAt: Date.now() - 1000 * 60 * 14,
    currentStreak: calculateStreak(partnerCheckIns),
    habitsSummary: [
      { id: 'maya-gym', name: 'Gym', icon: '🏋️', color: 'emerald' },
      { id: 'maya-run', name: 'Running', icon: '🏃', color: 'cyan' },
    ],
    recentCheckIns: partnerCheckIns,
  };

  const activeWager: Wager = {
    id: 'demo-wager-active',
    title: '30-Day Iron Pact',
    habitName: 'Gym',
    targetPerWeek: 4,
    durationDays: 30,
    startDate: addDays(todayKey, -12),
    endDate: addDays(todayKey, 18),
    stakes: 'Loser buys ramen + matcha',
    challengerId: profile.id,
    challengerName: profile.name || 'You',
    opponentId: partnerId,
    opponentName: 'Maya Lin',
    status: 'active',
    winnerId: null,
    settledAt: null,
    createdAt: Date.now() - 86400000 * 12,
  };

  const settledWager: Wager = {
    id: 'demo-wager-past',
    title: '7-Day Sprint Week',
    habitName: 'Running',
    targetPerWeek: 4,
    durationDays: 7,
    startDate: addDays(todayKey, -24),
    endDate: addDays(todayKey, -17),
    stakes: '$20 smoothie run',
    challengerId: profile.id,
    challengerName: profile.name || 'You',
    opponentId: partnerId,
    opponentName: 'Maya Lin',
    status: 'completed',
    winnerId: profile.id,
    settledAt: Date.now() - 86400000 * 17,
    createdAt: Date.now() - 86400000 * 24,
  };

  await db.transaction(
    'rw',
    [db.profile, db.habits, db.checkIns, db.partners, db.wagers],
    async () => {
      await db.habits.clear();
      await db.checkIns.clear();
      await db.partners.clear();
      await db.wagers.clear();

      await db.profile.put({ ...profile, demoModeEnabled: true });
      await db.habits.bulkPut(demoHabits);
      await db.checkIns.bulkPut(demoCheckIns);
      await db.partners.put(demoPartner);
      await db.wagers.bulkPut([activeWager, settledWager]);
    }
  );
}

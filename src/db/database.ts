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

export async function deleteHabitEverywhere(habitId: string): Promise<void> {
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

export async function deleteWagerEverywhere(wagerId: string): Promise<void> {
  await db.wagers.delete(wagerId);
  const supabase = getSupabaseClient();
  if (supabase) {
    try {
      await supabase.from('pact_wagers').delete().eq('id', wagerId);
    } catch {
      // Ignore offline delete error
    }
  }
}

export function shouldCountCheckInForWager(c: CheckIn, wagerHabitName: string): boolean {
  if (c.excludeFromWagers) return false;
  if (c.isPrivate && !c.includeInWagers) return false;
  return (
    wagerHabitName === 'Any Habit' ||
    c.habitName.toLowerCase() === wagerHabitName.toLowerCase()
  );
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

    return source.filter((c) => {
      const inRange = c.dateKey >= wager.startDate && c.dateKey <= wager.endDate;
      return inRange && shouldCountCheckInForWager(c, wager.habitName);
    }).length;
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

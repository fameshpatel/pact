import {
  computeLocalWagerCount,
  db,
  ensureUserProfile,
  getDeletedWagerIds,
} from '../db/database';
import type { CheckIn, Habit, Partner, PartnerHabitSummary, Wager } from '../types';
import { addDays, calculateStreak, toDateKey } from '../utils/dates';
import { getSupabaseClient } from './supabaseConfig';

export interface CloudUser {
  id: string;
  email: string;
}

export interface FriendRequest {
  requesterId: string;
  name: string;
  avatarEmoji: string;
  createdAt: string;
}

export interface IncomingNudge {
  id: string;
  fromName: string;
  message: string;
  createdAt: string;
}

export async function getCurrentCloudUser(): Promise<CloudUser | null> {
  const supabase = getSupabaseClient();
  if (!supabase) return null;
  const { data } = await supabase.auth.getUser();
  if (!data.user) return null;
  return {
    id: data.user.id,
    email: data.user.email ?? '',
  };
}

async function adoptAccountIdLocally(accountId: string, displayName?: string) {
  const current = await ensureUserProfile();
  const oldId = current.id;

  const updatedProfile = {
    ...current,
    id: accountId,
    name: displayName?.trim() || current.name,
  };

  await db.transaction(
    'rw',
    [db.profile, db.checkIns, db.wagers],
    async () => {
      if (oldId !== accountId) {
        await db.profile.delete(oldId);
      }
      await db.profile.put(updatedProfile);

      if (oldId !== accountId) {
        const myCheckIns = await db.checkIns.where('ownerId').equals(oldId).toArray();
        for (const ci of myCheckIns) {
          await db.checkIns.update(ci.id, { ownerId: accountId });
        }
        const allWagers = await db.wagers.toArray();
        for (const w of allWagers) {
          if (w.challengerId === oldId || w.opponentId === oldId) {
            await db.wagers.update(w.id, {
              challengerId: w.challengerId === oldId ? accountId : w.challengerId,
              opponentId: w.opponentId === oldId ? accountId : w.opponentId,
            });
          }
        }
      }
    }
  );
}

export async function signUpWithEmail(
  email: string,
  password: string,
  name: string
): Promise<CloudUser> {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error('Supabase is not configured yet.');

  const { data, error } = await supabase.auth.signUp({
    email: email.trim(),
    password,
  });
  if (error) throw error;
  if (!data.user) throw new Error('Could not create account.');

  await adoptAccountIdLocally(data.user.id, name);
  await pushAllToCloud(data.user.id);

  return { id: data.user.id, email: data.user.email ?? email.trim() };
}

export async function signInWithEmail(
  email: string,
  password: string
): Promise<CloudUser> {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error('Supabase is not configured yet.');

  const { data, error } = await supabase.auth.signInWithPassword({
    email: email.trim(),
    password,
  });
  if (error) throw error;
  if (!data.user) throw new Error('Sign in failed.');

  await adoptAccountIdLocally(data.user.id);
  await pullFromCloud(data.user.id);
  await pushAllToCloud(data.user.id);

  return { id: data.user.id, email: data.user.email ?? email.trim() };
}

export async function signOutCloud(): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) return;
  await supabase.auth.signOut();
}

export async function pushAllToCloud(userId: string): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) return;

  const [profile, habits, checkIns, wagers] = await Promise.all([
    ensureUserProfile(),
    db.habits.toArray(),
    db.checkIns.where('ownerId').equals(userId).toArray(),
    db.wagers.toArray(),
  ]);

  const habitsSummary: PartnerHabitSummary[] = habits
    .filter((h) => !h.archived && !h.isPrivate)
    .map((h) => ({ id: h.id, name: h.name, icon: h.icon, color: h.color }));

  const { error: profErr } = await supabase.from('pact_profiles').upsert({
    id: userId,
    name: profile.name,
    avatar_emoji: profile.avatarEmoji,
    habits_summary: habitsSummary,
    current_streak: calculateStreak(checkIns),
    updated_at: new Date().toISOString(),
  });
  if (profErr) throw profErr;

  if (habits.length > 0) {
    await supabase.from('pact_habits').upsert(
      habits.map((h) => ({
        id: h.id,
        user_id: userId,
        data: h,
        updated_at: new Date().toISOString(),
      }))
    );
  }

  if (checkIns.length > 0) {
    await supabase.from('pact_check_ins').upsert(
      checkIns.map((ci) => ({
        id: ci.id,
        user_id: userId,
        date_key: ci.dateKey,
        data: ci,
      }))
    );
  }

  const deletedWagerSet = new Set(getDeletedWagerIds());
  const myWagers = wagers.filter(
    (w) =>
      !deletedWagerSet.has(w.id) &&
      (w.challengerId === userId ||
        w.opponentId === userId ||
        w.extraParticipants?.some((ep) => ep.id === userId))
  );
  if (myWagers.length > 0) {
    const updatedWagers = await Promise.all(
      myWagers.map(async (w) => {
        const myCount = await computeLocalWagerCount(w, userId);
        return {
          ...w,
          participantCounts: {
            ...(w.participantCounts ?? {}),
            [userId]: myCount,
          },
        };
      })
    );
    await db.wagers.bulkPut(updatedWagers);
    await supabase.from('pact_wagers').upsert(
      updatedWagers.map((w) => ({
        id: w.id,
        challenger_id: w.challengerId,
        opponent_id: w.opponentId,
        data: w,
        updated_at: new Date().toISOString(),
      }))
    );
  }
}

export async function pullFromCloud(userId: string): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) return;

  // 1. Profile
  const { data: profRow } = await supabase
    .from('pact_profiles')
    .select('*')
    .eq('id', userId)
    .maybeSingle();

  if (profRow) {
    const current = await ensureUserProfile();
    await db.profile.put({
      ...current,
      id: userId,
      name: profRow.name || current.name,
      avatarEmoji: profRow.avatar_emoji || current.avatarEmoji,
    });
  }

  // 2. Habits
  const { data: habitRows } = await supabase
    .from('pact_habits')
    .select('data')
    .eq('user_id', userId);
  if (habitRows && habitRows.length > 0) {
    await db.habits.bulkPut(habitRows.map((r) => r.data as Habit));
  }

  // 3. Own Check-Ins
  const { data: ciRows } = await supabase
    .from('pact_check_ins')
    .select('data')
    .eq('user_id', userId);
  if (ciRows && ciRows.length > 0) {
    await db.checkIns.bulkPut(ciRows.map((r) => r.data as CheckIn));
  }

  // 4. Wagers (as challenger, opponent, or extra participant) + remove deleted
  const { data: wagerRows, error: wagerErr } = await supabase
    .from('pact_wagers')
    .select('data');
  if (!wagerErr && wagerRows) {
    const deletedSet = new Set(getDeletedWagerIds());
    const cloudWagers = (wagerRows.map((r) => r.data as Wager)).filter(
      (w) => !deletedSet.has(w.id)
    );
    const cloudIds = new Set(cloudWagers.map((w) => w.id));
    if (cloudWagers.length > 0) {
      await db.wagers.bulkPut(cloudWagers);
    }
    const localWagers = await db.wagers.toArray();
    for (const lw of localWagers) {
      const isParticipant =
        lw.challengerId === userId ||
        lw.opponentId === userId ||
        lw.extraParticipants?.some((ep) => ep.id === userId);
      if (
        !lw.id.startsWith('demo-') &&
        isParticipant &&
        !cloudIds.has(lw.id)
      ) {
        await db.wagers.delete(lw.id);
      }
    }
  }

  // 5. Accepted partners + their recent check-ins
  const { data: partnerLinks } = await supabase
    .from('pact_partners')
    .select('user_id, partner_id')
    .eq('status', 'accepted')
    .or(`user_id.eq.${userId},partner_id.eq.${userId}`);

  if (partnerLinks && partnerLinks.length > 0) {
    const partnerIds = Array.from(
      new Set(
        partnerLinks.map((p) =>
          p.user_id === userId ? (p.partner_id as string) : (p.user_id as string)
        )
      )
    );
    const cutoff = addDays(toDateKey(), -120);

    const [{ data: partnerProfiles }, { data: partnerCheckIns }] =
      await Promise.all([
        supabase.from('pact_profiles').select('*').in('id', partnerIds),
        supabase
          .from('pact_check_ins')
          .select('user_id, data')
          .in('user_id', partnerIds)
          .gte('date_key', cutoff),
      ]);

    for (const pProf of partnerProfiles ?? []) {
      const pId = pProf.id as string;
      const existing = await db.partners.get(pId);
      const recent = (partnerCheckIns ?? [])
        .filter((row) => row.user_id === pId)
        .map((row) => row.data as CheckIn)
        .sort((a, b) => b.timestamp - a.timestamp);

      const updatedPartner: Partner = {
        id: pId,
        name: (pProf.name as string) || 'Partner',
        avatarEmoji: (pProf.avatar_emoji as string) || '🤝',
        linkedAt: existing?.linkedAt ?? Date.now(),
        lastSyncedAt: Date.now(),
        currentStreak: (pProf.current_streak as number) ?? calculateStreak(recent),
        habitsSummary: (pProf.habits_summary as PartnerHabitSummary[]) ?? [],
        recentCheckIns: recent,
      };
      await db.partners.put(updatedPartner);
    }
  }
}

export async function getIncomingFriendRequests(
  myUserId: string
): Promise<FriendRequest[]> {
  const supabase = getSupabaseClient();
  if (!supabase) return [];

  const { data: pendingRows } = await supabase
    .from('pact_partners')
    .select('user_id, created_at')
    .eq('partner_id', myUserId)
    .eq('status', 'pending');

  if (!pendingRows || pendingRows.length === 0) return [];

  const requesterIds = pendingRows.map((r) => r.user_id as string);
  const { data: profiles } = await supabase
    .from('pact_profiles')
    .select('id, name, avatar_emoji')
    .in('id', requesterIds);

  return pendingRows.map((row) => {
    const prof = (profiles ?? []).find((p) => p.id === row.user_id);
    return {
      requesterId: row.user_id as string,
      name: (prof?.name as string) || 'Friend',
      avatarEmoji: (prof?.avatar_emoji as string) || '🤝',
      createdAt: row.created_at as string,
    };
  });
}

export async function linkPartnerByAccountId(
  myUserId: string,
  partnerUserId: string
): Promise<string> {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error('Supabase is not configured.');

  const trimmed = partnerUserId.replace(/^id:\s*/i, '').trim();
  const uuidRegex =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!uuidRegex.test(trimmed)) {
    throw new Error('Invalid Account ID format. Paste the full UUID.');
  }
  if (trimmed === myUserId) {
    throw new Error('You cannot add your own Account ID.');
  }

  const { data: profiles, error: profErr } = await supabase.rpc(
    'lookup_profile_by_id',
    { target_id: trimmed }
  );
  if (profErr) throw new Error(profErr.message);

  const targetProfile = Array.isArray(profiles) ? profiles[0] : profiles;
  if (!targetProfile) {
    throw new Error('No account found with that ID. Have them sign in first.');
  }

  const { data: existing } = await supabase
    .from('pact_partners')
    .select('user_id, status')
    .or(
      `and(user_id.eq.${myUserId},partner_id.eq.${trimmed}),and(user_id.eq.${trimmed},partner_id.eq.${myUserId})`
    )
    .maybeSingle();

  if (existing?.status === 'accepted') {
    await pullFromCloud(myUserId);
    return (targetProfile.name as string) || 'Partner';
  }
  if (existing?.status === 'pending') {
    if (existing.user_id === trimmed) {
      await acceptFriendRequest(myUserId, trimmed);
      return (targetProfile.name as string) || 'Partner';
    }
    throw new Error('Friend request already pending.');
  }

  const { error: linkErr } = await supabase.from('pact_partners').insert({
    user_id: myUserId,
    partner_id: trimmed,
    status: 'pending',
  });
  if (linkErr) throw new Error(linkErr.message);

  return (targetProfile.name as string) || 'Partner';
}

export async function acceptFriendRequest(
  myUserId: string,
  requesterId: string
): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) return;

  const { error } = await supabase
    .from('pact_partners')
    .update({ status: 'accepted' })
    .eq('user_id', requesterId)
    .eq('partner_id', myUserId);
  if (error) throw error;

  await pullFromCloud(myUserId);
}

export async function declineFriendRequest(
  myUserId: string,
  requesterId: string
): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) return;

  const { error } = await supabase
    .from('pact_partners')
    .delete()
    .eq('user_id', requesterId)
    .eq('partner_id', myUserId);
  if (error) throw error;
}

export async function approvePartnerCheckIn(
  myUserId: string,
  myName: string,
  partnerId: string,
  checkInId: string
): Promise<void> {
  const supabase = getSupabaseClient();
  if (supabase) {
    const { error } = await supabase.rpc('approve_partner_checkin', {
      checkin_id: checkInId,
    });
    if (error) throw error;
  }

  // Update local partner cache immediately
  const partner = await db.partners.get(partnerId);
  if (partner) {
    const updated = partner.recentCheckIns.map((ci) => {
      if (ci.id !== checkInId) return ci;
      const existing = ci.approvals ?? [];
      if (existing.some((a) => a.byId === myUserId)) return ci;
      return {
        ...ci,
        approvals: [
          ...existing,
          { byId: myUserId, byName: myName || 'Partner', at: Date.now() },
        ],
      };
    });
    await db.partners.update(partnerId, { recentCheckIns: updated });
  }
}

export async function sendPartnerNudge(
  myUserId: string,
  myName: string,
  partnerId: string,
  message = "Don't forget to log today's habit!"
): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error('Sign in to Cloud Sync to send nudges.');

  const { error } = await supabase.from('pact_nudges').insert({
    id: `nudge-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    from_id: myUserId,
    from_name: myName || 'Partner',
    to_id: partnerId,
    message,
  });
  if (error) throw new Error(error.message);
}

export async function getIncomingNudges(
  myUserId: string
): Promise<IncomingNudge[]> {
  const supabase = getSupabaseClient();
  if (!supabase) return [];

  const { data } = await supabase
    .from('pact_nudges')
    .select('id, from_name, message, created_at')
    .eq('to_id', myUserId)
    .order('created_at', { ascending: false })
    .limit(5);

  return (data ?? []).map((row) => ({
    id: row.id as string,
    fromName: (row.from_name as string) || 'Partner',
    message: row.message as string,
    createdAt: row.created_at as string,
  }));
}

export async function dismissNudge(nudgeId: string): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) return;
  await supabase.from('pact_nudges').delete().eq('id', nudgeId);
}

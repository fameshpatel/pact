import LZString from 'lz-string';
import { db, ensureUserProfile } from '../db/database';
import type { Partner, PartnerHabitSummary, SyncPayload } from '../types';
import { addDays, calculateStreak, toDateKey } from '../utils/dates';

export async function buildSyncPayload(): Promise<SyncPayload> {
  const profile = await ensureUserProfile();
  const [habits, allCheckIns, wagers] = await Promise.all([
    db.habits.toArray(),
    db.checkIns.where('ownerId').equals(profile.id).toArray(),
    db.wagers.toArray(),
  ]);

  const cutoff = addDays(toDateKey(), -120);
  const recentCheckIns = allCheckIns.filter(
    (c) => c.dateKey >= cutoff && !c.isPrivate
  );
  const habitsSummary: PartnerHabitSummary[] = habits
    .filter((h) => !h.archived && !h.isPrivate)
    .map((h) => ({
      id: h.id,
      name: h.name,
      icon: h.icon,
      color: h.color,
    }));

  return {
    version: 1,
    sender: {
      id: profile.id,
      name: profile.name,
      avatarEmoji: profile.avatarEmoji,
      currentStreak: calculateStreak(allCheckIns),
      habitsSummary,
    },
    checkIns: recentCheckIns,
    wagers,
    reactions: [],
    generatedAt: Date.now(),
  };
}

export function encodeSyncPayload(payload: SyncPayload): string {
  return LZString.compressToEncodedURIComponent(JSON.stringify(payload));
}

export function buildSyncUrl(payload: SyncPayload): string {
  const encoded = encodeSyncPayload(payload);
  const base =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}`
      : 'https://pact.app/';
  return `${base}#sync=${encoded}`;
}

export function decodeSyncInput(raw: string): SyncPayload {
  const trimmed = raw.trim();
  let encoded = trimmed;

  const hashIdx = trimmed.indexOf('#sync=');
  if (hashIdx !== -1) {
    encoded = trimmed.slice(hashIdx + 6);
  } else if (trimmed.startsWith('sync=')) {
    encoded = trimmed.slice(5);
  }

  const json = LZString.decompressFromEncodedURIComponent(encoded);
  if (!json) {
    throw new Error('Could not decode sync payload. Check that the full link/code was copied.');
  }
  const parsed = JSON.parse(json) as SyncPayload;
  if (!parsed || parsed.version !== 1 || !parsed.sender?.id) {
    throw new Error('Invalid Pact sync payload.');
  }
  return parsed;
}

export async function applyIncomingSyncPayload(payload: SyncPayload): Promise<{
  partnerName: string;
  checkInsSynced: number;
  wagersSynced: number;
}> {
  const localProfile = await ensureUserProfile();
  if (payload.sender.id === localProfile.id) {
    return {
      partnerName: payload.sender.name,
      checkInsSynced: 0,
      wagersSynced: 0,
    };
  }

  const existingPartner = await db.partners.get(payload.sender.id);
  const existingMap = new Map(
    (existingPartner?.recentCheckIns ?? []).map((c) => [c.id, c])
  );

  for (const ci of payload.checkIns) {
    existingMap.set(ci.id, ci);
  }

  const mergedCheckIns = Array.from(existingMap.values()).sort(
    (a, b) => b.timestamp - a.timestamp
  );

  const updatedPartner: Partner = {
    id: payload.sender.id,
    name: payload.sender.name,
    avatarEmoji: payload.sender.avatarEmoji || '🤝',
    linkedAt: existingPartner?.linkedAt ?? Date.now(),
    lastSyncedAt: Date.now(),
    currentStreak: payload.sender.currentStreak,
    habitsSummary: payload.sender.habitsSummary ?? [],
    recentCheckIns: mergedCheckIns,
  };

  await db.partners.put(updatedPartner);

  // Merge wagers involving the local user
  let wagersSynced = 0;
  for (const w of payload.wagers ?? []) {
    if (
      w.challengerId === localProfile.id ||
      w.opponentId === localProfile.id
    ) {
      const existingWager = await db.wagers.get(w.id);
      if (!existingWager) {
        await db.wagers.put(w);
        wagersSynced++;
      } else if (w.status === 'completed' && existingWager.status === 'active') {
        await db.wagers.put(w);
        wagersSynced++;
      }
    }
  }

  // Apply reactions targeting local check-ins
  for (const item of payload.reactions ?? []) {
    const target = await db.checkIns.get(item.checkInId);
    if (target) {
      const existingReactions = target.reactions ?? [];
      if (!existingReactions.some((r) => r.id === item.reaction.id)) {
        await db.checkIns.update(target.id, {
          reactions: [...existingReactions, item.reaction],
        });
      }
    }
  }

  return {
    partnerName: updatedPartner.name,
    checkInsSynced: payload.checkIns.length,
    wagersSynced,
  };
}

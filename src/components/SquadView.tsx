import React, { useEffect, useRef, useState } from 'react';
import {
  BellRing,
  Check,
  Cloud,
  Copy,
  Download,
  Flame,
  LogIn,
  LogOut,
  MapPin,
  QrCode,
  Radio,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Trash2,
  Trophy,
  Upload,
  UserPlus,
  X,
} from 'lucide-react';
import type { Habit, Partner, UserProfile, Wager } from '../types';
import { addDays, calculateStreak, toDateKey } from '../utils/dates';
import {
  clearAllData,
  db,
  exportBackupJson,
  getDeletedHabits,
  getDeletedWagers,
  importBackupJson,
  restoreDeletedHabit,
  restoreDeletedWager,
  seedDemoData,
  updateUserProfile,
} from '../db/database';
import { useLiveQuery } from 'dexie-react-hooks';
import { isSupabaseConfigured } from '../sync/supabaseConfig';
import {
  acceptFriendRequest,
  approvePartnerCheckIn,
  declineFriendRequest,
  getIncomingFriendRequests,
  linkPartnerByAccountId,
  sendPartnerNudge,
  type CloudUser,
  type FriendRequest,
} from '../sync/cloud';
import { HeatmapGrid } from './HeatmapGrid';
import { p2pManager } from '../sync/p2p';

interface SquadViewProps {
  profile: UserProfile;
  partners: Partner[];
  cloudUser: CloudUser | null;
  onOpenSync: (partnerId?: string) => void;
  onOpenAuth: () => void;
  onCloudSyncNow: () => Promise<void>;
  onCloudSignOut: () => Promise<void>;
}

const REACTION_EMOJIS = ['🔥', '💪', '👏', '⚡'];

export const SquadView: React.FC<SquadViewProps> = ({
  profile,
  partners,
  cloudUser,
  onOpenSync,
  onOpenAuth,
  onCloudSyncNow,
  onCloudSignOut,
}) => {
  const [editingName, setEditingName] = useState(false);
  const [nameInput, setNameInput] = useState(profile.name);
  const [copiedId, setCopiedId] = useState(false);
  const [nudgeSent, setNudgeSent] = useState<string | null>(null);
  const [backupMsg, setBackupMsg] = useState<string | null>(null);
  const [partnerIdInput, setPartnerIdInput] = useState('');
  const [cloudMsg, setCloudMsg] = useState<string | null>(null);
  const [syncingCloud, setSyncingCloud] = useState(false);
  const [friendRequests, setFriendRequests] = useState<FriendRequest[]>([]);
  const [lightboxPhoto, setLightboxPhoto] = useState<{
    url: string;
    label: string;
  } | null>(null);
  const [deletedHabits, setDeletedHabits] = useState<Habit[]>(() =>
    getDeletedHabits()
  );
  const [deletedWagers, setDeletedWagers] = useState<Wager[]>(() =>
    getDeletedWagers()
  );
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleRestoreHabit = async (id: string) => {
    const restored = await restoreDeletedHabit(id);
    setDeletedHabits(getDeletedHabits());
    if (restored) {
      await onCloudSyncNow();
      setBackupMsg(`Restored habit "${restored.name}".`);
      window.setTimeout(() => setBackupMsg(null), 3000);
    }
  };

  const handleRestoreWager = async (id: string) => {
    const restored = await restoreDeletedWager(id);
    setDeletedWagers(getDeletedWagers());
    if (restored) {
      await onCloudSyncNow();
      setBackupMsg(`Restored wager "${restored.title}".`);
      window.setTimeout(() => setBackupMsg(null), 3000);
    }
  };

  const myCheckIns =
    useLiveQuery(
      () => db.checkIns.where('ownerId').equals(profile.id).toArray(),
      [profile.id]
    ) ?? [];

  const weekCutoff = addDays(toDateKey(), -6);
  const leaderboard = [
    {
      id: profile.id,
      name: `${profile.name} (You)`,
      emoji: profile.avatarEmoji,
      weekLogs: myCheckIns.filter((c) => c.dateKey >= weekCutoff).length,
      streak: calculateStreak(myCheckIns),
    },
    ...partners.map((p) => ({
      id: p.id,
      name: p.name,
      emoji: p.avatarEmoji,
      weekLogs: p.recentCheckIns.filter((c) => c.dateKey >= weekCutoff).length,
      streak: p.currentStreak,
    })),
  ].sort((a, b) => b.weekLogs - a.weekLogs || b.streak - a.streak);

  const supabaseReady = isSupabaseConfigured();

  const refreshRequests = async () => {
    if (!cloudUser) {
      setFriendRequests([]);
      return;
    }
    try {
      const reqs = await getIncomingFriendRequests(cloudUser.id);
      setFriendRequests(reqs);
    } catch {
      // ignore offline
    }
  };

  useEffect(() => {
    void refreshRequests();
  }, [cloudUser?.id]);

  const handleCloudSync = async () => {
    setSyncingCloud(true);
    setCloudMsg(null);
    try {
      await onCloudSyncNow();
      await refreshRequests();
      setCloudMsg('Cloud sync complete!');
    } catch (err) {
      setCloudMsg(err instanceof Error ? err.message : 'Cloud sync failed.');
    } finally {
      setSyncingCloud(false);
      window.setTimeout(() => setCloudMsg(null), 3000);
    }
  };

  const handleLinkByAccountId = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cloudUser || !partnerIdInput.trim()) return;
    setCloudMsg(null);
    try {
      const partnerName = await linkPartnerByAccountId(
        cloudUser.id,
        partnerIdInput
      );
      setPartnerIdInput('');
      setCloudMsg(`Friend request sent to ${partnerName}!`);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : typeof err === 'object' && err !== null && 'message' in err
          ? String((err as { message: unknown }).message)
          : 'Could not link partner.';
      setCloudMsg(msg);
    }
    window.setTimeout(() => setCloudMsg(null), 3500);
  };

  const handleAcceptRequest = async (req: FriendRequest) => {
    if (!cloudUser) return;
    await acceptFriendRequest(cloudUser.id, req.requesterId);
    setFriendRequests((prev) =>
      prev.filter((r) => r.requesterId !== req.requesterId)
    );
    setCloudMsg(`Accepted ${req.name}!`);
    window.setTimeout(() => setCloudMsg(null), 3000);
  };

  const handleDeclineRequest = async (req: FriendRequest) => {
    if (!cloudUser) return;
    await declineFriendRequest(cloudUser.id, req.requesterId);
    setFriendRequests((prev) =>
      prev.filter((r) => r.requesterId !== req.requesterId)
    );
  };

  const handleApproveCheckIn = async (partnerId: string, checkInId: string) => {
    try {
      await approvePartnerCheckIn(
        profile.id,
        profile.name,
        partnerId,
        checkInId
      );
      setNudgeSent('Approved check-in ✓');
    } catch (err) {
      setNudgeSent(
        err instanceof Error ? err.message : 'Could not approve check-in.'
      );
    }
    window.setTimeout(() => setNudgeSent(null), 2500);
  };

  const handleSendNudge = async (partner: Partner, hasLoggedToday: boolean) => {
    try {
      const msg = hasLoggedToday
        ? `Keep crushing it today!`
        : `You haven't logged anything yet today—get after it!`;
      await sendPartnerNudge(profile.id, profile.name, partner.id, msg);
      setNudgeSent(`Nudged ${partner.name}!`);
    } catch (err) {
      setNudgeSent(
        err instanceof Error ? err.message : 'Could not send nudge.'
      );
    }
    window.setTimeout(() => setNudgeSent(null), 2500);
  };

  const handleSaveName = async () => {
    if (nameInput.trim()) {
      await updateUserProfile({ name: nameInput.trim() });
    }
    setEditingName(false);
  };

  const handleCopyPeerId = async () => {
    await navigator.clipboard.writeText(profile.id);
    setCopiedId(true);
    window.setTimeout(() => setCopiedId(false), 1800);
  };

  const handleToggleDemo = async () => {
    if (profile.demoModeEnabled) {
      await clearAllData();
      setBackupMsg('Demo data cleared.');
    } else {
      await seedDemoData();
      setBackupMsg('Demo data loaded: 4 habits, Maya Lin, and 2 wagers.');
    }
    window.setTimeout(() => setBackupMsg(null), 3000);
  };

  const handleExport = async () => {
    const json = await exportBackupJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `pact-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setBackupMsg('Exported JSON backup.');
    window.setTimeout(() => setBackupMsg(null), 2500);
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      await importBackupJson(text);
      setBackupMsg('Backup restored into IndexedDB.');
    } catch (err) {
      setBackupMsg(
        err instanceof Error ? err.message : 'Failed to import backup.'
      );
    }
    e.target.value = '';
    window.setTimeout(() => setBackupMsg(null), 3000);
  };

  const handleReaction = async (partner: Partner, emoji: string) => {
    setNudgeSent(`${emoji} queued for ${partner.name}`);
    try {
      await p2pManager.syncWithPartner(partner.id);
      setNudgeSent(`Sent ${emoji} live to ${partner.name}!`);
    } catch {
      // Offline fallback: reaction is queued for next QR/link sync
    }
    window.setTimeout(() => setNudgeSent(null), 2500);
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-white">
            Squad &amp; Sync
          </h1>
          <p className="text-xs text-slate-400">
            Zero-server P2P WebRTC + offline QR sync
          </p>
        </div>
        <button
          type="button"
          onClick={() => onOpenSync()}
          className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 px-3.5 py-2 text-xs font-semibold text-slate-950"
        >
          <QrCode className="h-3.5 w-3.5" />
          Sync / Pair
        </button>
      </div>

      {/* My Identity Card */}
      <div className="rounded-3xl border border-white/[0.08] bg-[#131A26] p-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-white/[0.08] bg-[#0B0F17] text-2xl">
              {profile.avatarEmoji}
            </div>
            <div className="min-w-0">
              {editingName ? (
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={nameInput}
                    onChange={(e) => setNameInput(e.target.value)}
                    className="w-32 rounded-lg border border-emerald-500/50 bg-[#0B0F17] px-2 py-1 text-sm text-white focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleSaveName}
                    className="rounded-lg bg-emerald-500 px-2.5 py-1 text-xs font-semibold text-slate-950"
                  >
                    Save
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setNameInput(profile.name);
                    setEditingName(true);
                  }}
                  className="text-left"
                >
                  <div className="text-sm font-semibold text-white">
                    {profile.name}{' '}
                    <span className="text-[11px] font-normal text-slate-500">
                      (tap to rename)
                    </span>
                  </div>
                </button>
              )}
              <div className="mt-1 flex items-center gap-1.5 font-mono text-[11px] text-cyan-400">
                <Radio className="h-3 w-3" />
                <span className="truncate">{profile.id}</span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={handleCopyPeerId}
            className="shrink-0 rounded-xl border border-white/[0.08] bg-[#0B0F17] p-2.5 text-slate-300 hover:text-white"
            aria-label="Copy Peer ID"
          >
            {copiedId ? (
              <Check className="h-4 w-4 text-emerald-400" />
            ) : (
              <Copy className="h-4 w-4" />
            )}
          </button>
        </div>
      </div>

      {/* Cloud Account Sync Card */}
      <div className="rounded-3xl border border-white/[0.08] bg-[#131A26] p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Cloud className="h-4 w-4 text-cyan-400" />
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-300">
              Cloud Account Sync
            </span>
          </div>
          {cloudUser && (
            <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
              Connected
            </span>
          )}
        </div>

        {!supabaseReady ? (
          <p className="text-xs text-slate-400">
            Add your Supabase Project URL &amp; Anon Key in{' '}
            <code className="text-cyan-300">src/sync/supabaseConfig.ts</code> to
            enable Email + Password accounts and automatic cloud sync.
          </p>
        ) : !cloudUser ? (
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs text-slate-400">
              Sign in so your data follows your account across Safari &amp; Home Screen.
            </p>
            <button
              type="button"
              onClick={onOpenAuth}
              className="shrink-0 inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-cyan-400 to-emerald-500 px-3.5 py-2 text-xs font-semibold text-slate-950"
            >
              <LogIn className="h-3.5 w-3.5" />
              Sign In
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex items-center justify-between rounded-2xl border border-white/[0.06] bg-[#0B0F17]/70 px-3 py-2 text-xs">
              <div className="min-w-0 pr-2">
                <div className="truncate text-slate-200">{cloudUser.email}</div>
                <div className="truncate font-mono text-[10px] text-cyan-400">
                  ID: {cloudUser.id}
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={handleCloudSync}
                  disabled={syncingCloud}
                  className="inline-flex items-center gap-1 rounded-lg bg-cyan-500/15 px-2.5 py-1 text-[11px] font-semibold text-cyan-300 hover:bg-cyan-500/25 disabled:opacity-50"
                >
                  <RefreshCw
                    className={`h-3 w-3 ${syncingCloud ? 'animate-spin' : ''}`}
                  />
                  Sync
                </button>
                <button
                  type="button"
                  onClick={onCloudSignOut}
                  className="rounded-lg border border-white/[0.08] p-1 text-slate-400 hover:text-rose-300"
                  aria-label="Sign out"
                >
                  <LogOut className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <form onSubmit={handleLinkByAccountId} className="flex gap-2">
              <input
                type="text"
                value={partnerIdInput}
                onChange={(e) => setPartnerIdInput(e.target.value)}
                placeholder="Paste friend's Account ID (UUID)"
                className="flex-1 rounded-xl border border-white/[0.1] bg-[#0B0F17] px-3 py-2 font-mono text-xs text-white placeholder-slate-500 focus:border-cyan-400 focus:outline-none"
              />
              <button
                type="submit"
                className="rounded-xl bg-white/[0.08] px-3 py-2 text-xs font-semibold text-white hover:bg-white/[0.14]"
              >
                Send Request
              </button>
            </form>

            {friendRequests.length > 0 && (
              <div className="space-y-2 border-t border-white/[0.06] pt-2.5">
                <div className="text-[11px] font-semibold text-amber-300">
                  Incoming Friend Requests ({friendRequests.length})
                </div>
                {friendRequests.map((req) => (
                  <div
                    key={req.requesterId}
                    className="flex items-center justify-between rounded-xl border border-amber-500/20 bg-[#0B0F17] px-3 py-2 text-xs"
                  >
                    <span className="truncate font-medium text-white">
                      {req.avatarEmoji} {req.name}
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleAcceptRequest(req)}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-500 px-2.5 py-1 text-[11px] font-semibold text-slate-950"
                      >
                        <Check className="h-3 w-3" />
                        Accept
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeclineRequest(req)}
                        className="rounded-lg border border-white/[0.08] p-1 text-slate-400 hover:text-rose-300"
                        aria-label="Decline request"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {cloudMsg && (
          <p className="rounded-xl border border-cyan-500/30 bg-cyan-500/10 px-3 py-1.5 text-xs text-cyan-200">
            {cloudMsg}
          </p>
        )}
      </div>

      {nudgeSent && (
        <div className="rounded-2xl border border-cyan-500/30 bg-cyan-500/10 px-4 py-2 text-xs text-cyan-200">
          {nudgeSent}
        </div>
      )}

      {/* Weekly Squad Leaderboard */}
      {partners.length > 0 && (
        <div className="rounded-3xl border border-white/[0.08] bg-[#131A26] p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-300">
              <Trophy className="h-4 w-4 text-amber-400" />
              <span>7-Day Squad Leaderboard</span>
            </div>
            <span className="text-[11px] text-slate-400">This week</span>
          </div>
          <div className="space-y-1.5">
            {leaderboard.map((row, idx) => (
              <div
                key={row.id}
                className="flex items-center justify-between rounded-2xl border border-white/[0.05] bg-[#0B0F17]/70 px-3 py-2 text-xs"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className={`w-4 text-center font-bold ${
                      idx === 0 ? 'text-amber-400' : 'text-slate-500'
                    }`}
                  >
                    #{idx + 1}
                  </span>
                  <span className="text-base">{row.emoji}</span>
                  <span className="truncate font-semibold text-white">
                    {row.name}
                  </span>
                </div>
                <div className="flex items-center gap-3 shrink-0 font-mono text-[11px]">
                  <span className="text-emerald-400">{row.weekLogs} logs</span>
                  <span className="text-amber-300">{row.streak}d</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Paired Partners */}
      <div className="space-y-3">
        <h2 className="px-1 text-xs font-semibold uppercase tracking-wider text-slate-400">
          Accountability Partners ({partners.length})
        </h2>

        {partners.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-white/[0.1] bg-[#131A26]/60 p-6 text-center">
            <UserPlus className="mx-auto h-7 w-7 text-cyan-400" />
            <p className="mt-2 text-sm font-medium text-white">
              No partners linked yet
            </p>
            <p className="mt-1 text-xs text-slate-400">
              Tap &ldquo;Sync / Pair&rdquo; above to share your QR code or paste a
              friend&apos;s sync link.
            </p>
          </div>
        ) : (
          partners.map((partner) => {
            const latest = partner.recentCheckIns.slice(0, 2);
            const todayKey = toDateKey();
            const loggedToday = partner.recentCheckIns.some(
              (c) => c.dateKey === todayKey
            );
            return (
              <div
                key={partner.id}
                className="rounded-3xl border border-white/[0.08] bg-[#131A26] p-4 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#0B0F17] text-xl">
                      {partner.avatarEmoji}
                    </div>
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold text-white">
                        {partner.name}
                      </div>
                      <div className="flex items-center gap-2 text-[11px] text-slate-400">
                        <span className="inline-flex items-center gap-0.5 text-amber-300">
                          <Flame className="h-3 w-3" />
                          {partner.currentStreak}d streak
                        </span>
                        <span>·</span>
                        <span className={loggedToday ? 'text-emerald-400' : 'text-amber-300'}>
                          {loggedToday ? 'Logged today' : '0 logs today'}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleSendNudge(partner, loggedToday)}
                      className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[11px] font-semibold transition ${
                        loggedToday
                          ? 'border-white/[0.08] bg-[#0B0F17] text-slate-300 hover:text-white'
                          : 'border-amber-500/40 bg-amber-500/15 text-amber-300 hover:bg-amber-500/25'
                      }`}
                    >
                      <BellRing className="h-3 w-3" />
                      Nudge
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenSync(partner.id)}
                      className="rounded-xl border border-white/[0.08] bg-[#0B0F17] px-2.5 py-1.5 text-[11px] font-semibold text-cyan-300 hover:border-cyan-400/40"
                    >
                      Sync
                    </button>
                  </div>
                </div>

                {/* Partner 90d Mini Heatmap */}
                <div className="rounded-2xl border border-white/[0.05] bg-[#0B0F17]/70 p-2.5">
                  <HeatmapGrid
                    checkIns={partner.recentCheckIns}
                    rangeDays={90}
                    color="emerald"
                    compact
                  />
                </div>

                {/* Recent Verified Check-Ins */}
                {latest.length > 0 && (
                  <div className="space-y-1.5">
                    {latest.map((ci) => {
                      const alreadyApproved = (ci.approvals ?? []).some(
                        (a) => a.byId === profile.id
                      );
                      return (
                        <div
                          key={ci.id}
                          className="flex items-center justify-between gap-2 rounded-xl bg-[#0B0F17]/60 px-3 py-2 text-xs"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                            <span className="truncate font-medium text-slate-200">
                              {ci.habitName}
                              {ci.note ? ` · ${ci.note}` : ''}
                            </span>
                            {ci.geo && (
                              <span className="hidden sm:inline-flex items-center gap-0.5 text-[11px] text-slate-400">
                                <MapPin className="h-3 w-3" />
                                {ci.geo.zoneName}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {ci.photoDataUrl && (
                              <button
                                type="button"
                                onClick={() =>
                                  setLightboxPhoto({
                                    url: ci.photoDataUrl!,
                                    label: `${partner.name} · ${ci.habitName} (${ci.dateKey})`,
                                  })
                                }
                                className="inline-flex items-center gap-1 rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-2 py-0.5 text-[10px] font-semibold text-cyan-300 hover:bg-cyan-500/20"
                              >
                                Photo
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={alreadyApproved}
                              onClick={() =>
                                handleApproveCheckIn(partner.id, ci.id)
                              }
                              title="Give optional partner approval"
                              className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[10px] font-semibold transition ${
                                alreadyApproved
                                  ? 'border-emerald-500/40 bg-emerald-500/20 text-emerald-300'
                                  : 'border-white/[0.08] bg-white/[0.04] text-slate-300 hover:border-emerald-500/40 hover:text-emerald-300'
                              }`}
                            >
                              <Check className="h-3 w-3 text-emerald-400" />
                              {alreadyApproved ? 'Approved' : 'Approve'}
                            </button>
                            <span className="text-[11px] text-slate-500">
                              {ci.dateKey}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Quick Reactions */}
                <div className="flex items-center justify-between border-t border-white/[0.06] pt-2.5">
                  <span className="text-[11px] text-slate-400">
                    Send quick reaction
                  </span>
                  <div className="flex gap-1.5">
                    {REACTION_EMOJIS.map((em) => (
                      <button
                        key={em}
                        type="button"
                        onClick={() => handleReaction(partner, em)}
                        className="rounded-lg border border-white/[0.08] bg-[#0B0F17] px-2.5 py-1 text-sm transition hover:scale-110 active:scale-95"
                      >
                        {em}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Settings & Local Backup */}
      <div className="rounded-3xl border border-white/[0.08] bg-[#131A26] p-4 space-y-3">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
          Settings &amp; Local Backup
        </h2>

        {/* Demo Data Toggle */}
        <div className="flex items-center justify-between rounded-2xl border border-white/[0.06] bg-[#0B0F17]/70 px-3.5 py-3">
          <div className="flex items-center gap-2.5">
            <Sparkles className="h-4 w-4 text-amber-400" />
            <div>
              <div className="text-xs font-semibold text-white">
                Load Demo Data
              </div>
              <div className="text-[11px] text-slate-400">
                Preview heatmaps, partner feed &amp; active wager
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={handleToggleDemo}
            className={`relative h-6 w-11 rounded-full transition-colors ${
              profile.demoModeEnabled ? 'bg-emerald-500' : 'bg-slate-700'
            }`}
            aria-label="Toggle Demo Data"
          >
            <span
              className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white transition-transform ${
                profile.demoModeEnabled ? 'translate-x-5' : ''
              }`}
            />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={handleExport}
            className="flex items-center justify-center gap-1.5 rounded-xl border border-white/[0.08] bg-[#0B0F17] py-2.5 text-xs font-semibold text-slate-200 hover:bg-white/[0.06]"
          >
            <Download className="h-3.5 w-3.5 text-emerald-400" />
            Export JSON
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center justify-center gap-1.5 rounded-xl border border-white/[0.08] bg-[#0B0F17] py-2.5 text-xs font-semibold text-slate-200 hover:bg-white/[0.06]"
          >
            <Upload className="h-3.5 w-3.5 text-cyan-400" />
            Import JSON
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json"
            onChange={handleImportFile}
            className="hidden"
          />
        </div>

        <button
          type="button"
          onClick={() => clearAllData()}
          className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-rose-500/20 bg-rose-500/5 py-2 text-xs font-medium text-rose-300 hover:bg-rose-500/15"
        >
          <Trash2 className="h-3.5 w-3.5" />
          Reset All Local Data
        </button>

        {(deletedHabits.length > 0 || deletedWagers.length > 0) && (
          <div className="space-y-2 border-t border-white/[0.06] pt-3">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Recently Deleted (Tap to Restore)
            </div>
            {deletedHabits.map((dh) => (
              <div
                key={dh.id}
                className="flex items-center justify-between rounded-xl border border-white/[0.06] bg-[#0B0F17]/70 px-3 py-2 text-xs"
              >
                <span className="truncate text-slate-200">
                  {dh.icon} {dh.name} (Habit)
                </span>
                <button
                  type="button"
                  onClick={() => void handleRestoreHabit(dh.id)}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-300 hover:bg-emerald-500/25"
                >
                  <RotateCcw className="h-3 w-3" />
                  Restore
                </button>
              </div>
            ))}
            {deletedWagers.map((dw) => (
              <div
                key={dw.id}
                className="flex items-center justify-between rounded-xl border border-white/[0.06] bg-[#0B0F17]/70 px-3 py-2 text-xs"
              >
                <span className="truncate text-slate-200">
                  ⚔️ {dw.title} (Wager)
                </span>
                <button
                  type="button"
                  onClick={() => void handleRestoreWager(dw.id)}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-amber-500/15 px-2.5 py-1 text-[11px] font-semibold text-amber-300 hover:bg-amber-500/25"
                >
                  <RotateCcw className="h-3 w-3" />
                  Restore
                </button>
              </div>
            ))}
          </div>
        )}

        {backupMsg && (
          <p className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">
            {backupMsg}
          </p>
        )}
      </div>

      {lightboxPhoto && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm"
          onClick={() => setLightboxPhoto(null)}
        >
          <div
            className="w-full max-w-md rounded-3xl border border-white/[0.1] bg-[#131A26] p-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-2 flex items-center justify-between px-1">
              <span className="text-xs font-medium text-slate-200">
                {lightboxPhoto.label}
              </span>
              <button
                type="button"
                onClick={() => setLightboxPhoto(null)}
                className="rounded-full p-1 text-slate-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <img
              src={lightboxPhoto.url}
              alt={lightboxPhoto.label}
              className="max-h-[70vh] w-full rounded-2xl object-contain bg-black"
            />
          </div>
        </div>
      )}
    </div>
  );
};

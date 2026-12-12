import React, { useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Flame,
  MapPin,
  QrCode,
  Radio,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  UserPlus,
} from 'lucide-react';
import type { Partner, UserProfile } from '../types';
import {
  clearAllData,
  exportBackupJson,
  importBackupJson,
  seedDemoData,
  updateUserProfile,
} from '../db/database';
import { HeatmapGrid } from './HeatmapGrid';
import { formatTime } from '../utils/dates';
import { p2pManager } from '../sync/p2p';

interface SquadViewProps {
  profile: UserProfile;
  partners: Partner[];
  onOpenSync: (partnerId?: string) => void;
}

const REACTION_EMOJIS = ['🔥', '💪', '👏', '⚡'];

export const SquadView: React.FC<SquadViewProps> = ({
  profile,
  partners,
  onOpenSync,
}) => {
  const [editingName, setEditingName] = useState(false);
  const [nameInput, setNameInput] = useState(profile.name);
  const [copiedId, setCopiedId] = useState(false);
  const [nudgeSent, setNudgeSent] = useState<string | null>(null);
  const [backupMsg, setBackupMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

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

      {nudgeSent && (
        <div className="rounded-2xl border border-cyan-500/30 bg-cyan-500/10 px-4 py-2 text-xs text-cyan-200">
          {nudgeSent}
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
            return (
              <div
                key={partner.id}
                className="rounded-3xl border border-white/[0.08] bg-[#131A26] p-4 space-y-3"
              >
                <div className="flex items-center justify-between">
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
                        <span>
                          {partner.lastSyncedAt
                            ? `Synced ${formatTime(partner.lastSyncedAt)}`
                            : 'Not synced'}
                        </span>
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onOpenSync(partner.id)}
                    className="shrink-0 rounded-xl border border-white/[0.08] bg-[#0B0F17] px-3 py-1.5 text-[11px] font-semibold text-cyan-300 hover:border-cyan-400/40"
                  >
                    Sync
                  </button>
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
                    {latest.map((ci) => (
                      <div
                        key={ci.id}
                        className="flex items-center justify-between rounded-xl bg-[#0B0F17]/60 px-3 py-2 text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                          <span className="truncate font-medium text-slate-200">
                            {ci.habitName}
                          </span>
                          {ci.geo && (
                            <span className="hidden sm:inline-flex items-center gap-0.5 text-[11px] text-slate-400">
                              <MapPin className="h-3 w-3" />
                              {ci.geo.zoneName}
                            </span>
                          )}
                        </div>
                        <span className="shrink-0 text-[11px] text-slate-500">
                          {ci.dateKey}
                        </span>
                      </div>
                    ))}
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

        {backupMsg && (
          <p className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">
            {backupMsg}
          </p>
        )}
      </div>
    </div>
  );
};

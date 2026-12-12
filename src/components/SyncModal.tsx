import React, { useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  Check,
  Copy,
  Link2,
  Loader2,
  QrCode,
  Radio,
  Wifi,
  X,
} from 'lucide-react';
import type { Partner, UserProfile } from '../types';
import {
  applyIncomingSyncPayload,
  buildSyncPayload,
  buildSyncUrl,
  decodeSyncInput,
} from '../sync/delta';
import { p2pManager, type PeerStatus } from '../sync/p2p';

interface SyncModalProps {
  profile: UserProfile;
  partners: Partner[];
  initialPartnerId?: string;
  onClose: () => void;
}

export const SyncModal: React.FC<SyncModalProps> = ({
  profile,
  partners,
  initialPartnerId,
  onClose,
}) => {
  const [tab, setTab] = useState<'qr' | 'p2p'>('qr');
  const [syncUrl, setSyncUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);
  const [pasteInput, setPasteInput] = useState('');
  const [targetPeerId, setTargetPeerId] = useState(
    initialPartnerId ?? partners[0]?.id ?? ''
  );
  const [peerState, setPeerState] = useState<{
    status: PeerStatus;
    error: string | null;
  }>(p2pManager.getStatus());
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    buildSyncPayload().then((payload) => {
      setSyncUrl(buildSyncUrl(payload));
    });
    return p2pManager.subscribe(() => {
      setPeerState(p2pManager.getStatus());
    });
  }, []);

  const handleCopyUrl = async () => {
    if (!syncUrl) return;
    await navigator.clipboard.writeText(syncUrl);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  const handleImportSyncCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);
    if (!pasteInput.trim()) return;

    try {
      const payload = decodeSyncInput(pasteInput);
      const res = await applyIncomingSyncPayload(payload);
      setStatusMsg(
        `Synced ${res.checkInsSynced} check-ins & ${res.wagersSynced} wagers from ${res.partnerName}!`
      );
      setPasteInput('');
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Failed to import sync link.'
      );
    }
  };

  const handleLiveP2PSync = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);
    if (!targetPeerId.trim()) {
      setErrorMsg('Enter your partner’s Peer ID.');
      return;
    }
    setBusy(true);
    try {
      const msg = await p2pManager.syncWithPartner(targetPeerId.trim());
      setStatusMsg(msg);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Live P2P sync failed.'
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 backdrop-blur-sm sm:items-center"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl border border-white/[0.1] bg-[#131A26] p-5 pb-8 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-white">Sync &amp; Pair</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full border border-white/[0.08] bg-white/[0.04] p-2 text-slate-400 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Mode Switcher */}
        <div className="mt-4 grid grid-cols-2 gap-2 rounded-2xl border border-white/[0.08] bg-[#0B0F17] p-1">
          <button
            type="button"
            onClick={() => setTab('qr')}
            className={`flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold transition ${
              tab === 'qr'
                ? 'bg-emerald-500 text-slate-950'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <QrCode className="h-3.5 w-3.5" />
            QR / Sync Link
          </button>
          <button
            type="button"
            onClick={() => setTab('p2p')}
            className={`flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold transition ${
              tab === 'p2p'
                ? 'bg-cyan-400 text-slate-950'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Wifi className="h-3.5 w-3.5" />
            Live WebRTC
          </button>
        </div>

        {tab === 'qr' ? (
          <div className="mt-4 space-y-4">
            <div className="flex flex-col items-center rounded-2xl border border-white/[0.08] bg-[#0B0F17] p-4">
              {syncUrl ? (
                <div className="rounded-2xl bg-white p-3">
                  <QRCodeSVG value={syncUrl} size={176} level="M" />
                </div>
              ) : (
                <div className="flex h-44 w-44 items-center justify-center">
                  <Loader2 className="h-6 w-6 animate-spin text-emerald-400" />
                </div>
              )}
              <p className="mt-3 text-center text-[11px] text-slate-400">
                Have your friend scan this QR with their phone camera, or send them
                your compressed sync link.
              </p>
              <button
                type="button"
                onClick={handleCopyUrl}
                className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 py-2.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/20"
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5" />
                    Copied Sync Link!
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    Copy Compressed Sync Link
                  </>
                )}
              </button>
            </div>

            <form onSubmit={handleImportSyncCode} className="space-y-2">
              <label className="block text-xs font-medium text-slate-400">
                Paste Partner&apos;s Sync Link / Code
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={pasteInput}
                  onChange={(e) => setPasteInput(e.target.value)}
                  placeholder="https://...#sync=..."
                  className="flex-1 rounded-xl border border-white/[0.1] bg-[#0B0F17] px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
                />
                <button
                  type="submit"
                  className="inline-flex items-center gap-1 rounded-xl bg-white/[0.08] px-3.5 py-2 text-xs font-semibold text-white hover:bg-white/[0.14]"
                >
                  <Link2 className="h-3.5 w-3.5" />
                  Import
                </button>
              </div>
              <p className="text-[11px] text-slate-500">
                iPhone tip: If you use Pact from your Home Screen, paste your friend&apos;s link here instead of opening it in Safari.
              </p>
            </form>
          </div>
        ) : (
          <div className="mt-4 space-y-4">
            <div className="rounded-2xl border border-white/[0.08] bg-[#0B0F17] p-3.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-400">Your Peer ID</span>
                <span
                  className={`inline-flex items-center gap-1 font-medium ${
                    peerState.status === 'ready'
                      ? 'text-emerald-400'
                      : peerState.status === 'connecting'
                      ? 'text-amber-300'
                      : 'text-rose-400'
                  }`}
                >
                  <Radio className="h-3 w-3" />
                  {peerState.status === 'ready'
                    ? 'Online (WebRTC)'
                    : peerState.status}
                </span>
              </div>
              <div className="mt-1.5 flex items-center justify-between rounded-xl bg-[#131A26] px-3 py-2 font-mono text-xs text-cyan-300">
                <span className="truncate">{profile.id}</span>
                <button
                  type="button"
                  onClick={() => navigator.clipboard.writeText(profile.id)}
                  className="ml-2 text-slate-400 hover:text-white"
                  aria-label="Copy Peer ID"
                >
                  <Copy className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <form onSubmit={handleLiveP2PSync} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-400">
                  Partner Peer ID
                </label>
                <input
                  type="text"
                  value={targetPeerId}
                  onChange={(e) => setTargetPeerId(e.target.value)}
                  placeholder="pact-xxxxxxxx"
                  className="mt-1.5 w-full rounded-xl border border-white/[0.1] bg-[#0B0F17] px-3.5 py-2.5 font-mono text-xs text-white placeholder-slate-500 focus:border-cyan-400 focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={busy || peerState.status !== 'ready'}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-400 to-emerald-500 py-3 text-xs font-semibold text-slate-950 disabled:opacity-50"
              >
                {busy ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Wifi className="h-4 w-4" />
                )}
                {busy ? 'Connecting via WebRTC…' : 'Sync Live Over Internet'}
              </button>
            </form>
          </div>
        )}

        {statusMsg && (
          <p className="mt-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">
            {statusMsg}
          </p>
        )}
        {errorMsg && (
          <p className="mt-3 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
            {errorMsg}
          </p>
        )}
      </div>
    </div>
  );
};

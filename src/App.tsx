import React, { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ShieldCheck } from 'lucide-react';
import {
  db,
  ensureUserProfile,
  settleExpiredWagers,
} from './db/database';
import type { Habit, NavTab, Wager } from './types';
import { BottomNav } from './components/BottomNav';
import { TodayView } from './components/TodayView';
import { HeatmapsView } from './components/HeatmapsView';
import { WagersView } from './components/WagersView';
import { SquadView } from './components/SquadView';
import { HabitModal } from './components/HabitModal';
import { WagerModal } from './components/WagerModal';
import { SyncModal } from './components/SyncModal';
import { p2pManager } from './sync/p2p';
import { applyIncomingSyncPayload, decodeSyncInput } from './sync/delta';

export const App: React.FC = () => {
  const [activeTab, setActiveTab] = useState<NavTab>('today');
  const [habitModalOpen, setHabitModalOpen] = useState(false);
  const [editingHabit, setEditingHabit] = useState<Habit | null>(null);
  const [wagerModalOpen, setWagerModalOpen] = useState(false);
  const [syncModalState, setSyncModalState] = useState<{
    open: boolean;
    partnerId?: string;
  }>({ open: false });
  const [banner, setBanner] = useState<string | null>(null);

  const profile = useLiveQuery(() => db.profile.toCollection().first(), []);
  const habits = useLiveQuery(() => db.habits.orderBy('createdAt').toArray(), []) ?? [];
  const checkIns = useLiveQuery(() => db.checkIns.toArray(), []) ?? [];
  const partners = useLiveQuery(() => db.partners.orderBy('linkedAt').toArray(), []) ?? [];
  const wagers = useLiveQuery(() => db.wagers.orderBy('createdAt').reverse().toArray(), []) ?? [];

  useEffect(() => {
    ensureUserProfile().then((prof) => {
      p2pManager.init(prof.id);
      p2pManager.setOnSyncReceived((msg) => {
        setBanner(msg);
        window.setTimeout(() => setBanner(null), 4000);
      });
    });
    settleExpiredWagers();
  }, []);

  // Auto-import #sync=... URL hash when opened from QR scan or shared link
  useEffect(() => {
    const hash = window.location.hash;
    if (hash && hash.includes('sync=')) {
      try {
        const payload = decodeSyncInput(hash);
        applyIncomingSyncPayload(payload).then((res) => {
          setBanner(
            `Synced ${res.checkInsSynced} check-ins from ${res.partnerName}!`
          );
          window.history.replaceState(null, '', window.location.pathname);
          setActiveTab('squad');
          window.setTimeout(() => setBanner(null), 4500);
        });
      } catch (err) {
        setBanner(
          err instanceof Error ? err.message : 'Invalid sync link in URL.'
        );
        window.setTimeout(() => setBanner(null), 4000);
      }
    }
  }, []);

  const handleSaveHabit = async (habit: Habit) => {
    await db.habits.put(habit);
  };

  const handleSaveWager = async (wager: Wager) => {
    await db.wagers.put(wager);
  };

  if (!profile) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0B0F17] text-slate-400 text-sm">
        Initializing Pact…
      </div>
    );
  }

  const activeWagersCount = wagers.filter((w) => w.status === 'active').length;

  return (
    <div className="min-h-screen w-full overflow-x-hidden bg-[#0B0F17] text-slate-100">
      <div className="mx-auto max-w-md px-4 pt-3 pb-28 safe-top">
        {/* Subtle Brand Header */}
        <header className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-emerald-400 to-cyan-500 text-slate-950 font-black text-sm shadow-sm">
              P
            </div>
            <span className="text-sm font-bold tracking-tight text-white">
              Pact
            </span>
            <span className="rounded-full border border-white/[0.08] bg-white/[0.04] px-2 py-0.5 text-[10px] font-medium text-slate-400">
              Local-First
            </span>
          </div>
          <span className="inline-flex items-center gap-1 text-[11px] text-emerald-400/90">
            <ShieldCheck className="h-3.5 w-3.5" />
            Zero-Server
          </span>
        </header>

        {banner && (
          <div className="mb-4 rounded-2xl border border-cyan-500/30 bg-cyan-500/10 px-4 py-2.5 text-xs font-medium text-cyan-200">
            {banner}
          </div>
        )}

        {activeTab === 'today' && (
          <TodayView
            profile={profile}
            habits={habits}
            checkIns={checkIns.filter((c) => c.ownerId === profile.id)}
            onOpenNewHabit={() => {
              setEditingHabit(null);
              setHabitModalOpen(true);
            }}
          />
        )}

        {activeTab === 'heatmaps' && (
          <HeatmapsView
            habits={habits}
            checkIns={checkIns.filter((c) => c.ownerId === profile.id)}
            onNewHabit={() => {
              setEditingHabit(null);
              setHabitModalOpen(true);
            }}
            onEditHabit={(habit) => {
              setEditingHabit(habit);
              setHabitModalOpen(true);
            }}
          />
        )}

        {activeTab === 'wagers' && (
          <WagersView
            profile={profile}
            wagers={wagers}
            checkIns={checkIns}
            partners={partners}
            onNewWager={() => setWagerModalOpen(true)}
          />
        )}

        {activeTab === 'squad' && (
          <SquadView
            profile={profile}
            partners={partners}
            onOpenSync={(partnerId) =>
              setSyncModalState({ open: true, partnerId })
            }
          />
        )}
      </div>

      <BottomNav
        activeTab={activeTab}
        onSelect={setActiveTab}
        activeWagersCount={activeWagersCount}
      />

      {habitModalOpen && (
        <HabitModal
          initialHabit={editingHabit}
          onSave={handleSaveHabit}
          onClose={() => {
            setHabitModalOpen(false);
            setEditingHabit(null);
          }}
        />
      )}

      {wagerModalOpen && (
        <WagerModal
          profile={profile}
          habits={habits}
          partners={partners}
          onSave={handleSaveWager}
          onClose={() => setWagerModalOpen(false)}
        />
      )}

      {syncModalState.open && (
        <SyncModal
          profile={profile}
          partners={partners}
          initialPartnerId={syncModalState.partnerId}
          onClose={() => setSyncModalState({ open: false })}
        />
      )}
    </div>
  );
};

export default App;

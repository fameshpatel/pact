import React, { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { BellRing, Cloud, HelpCircle, Pause, Play, ShieldCheck, Square, Timer, X } from 'lucide-react';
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
import { WagerModal, type WagerSaveOptions } from './components/WagerModal';
import { SyncModal } from './components/SyncModal';
import { AuthModal } from './components/AuthModal';
import { TutorialModal } from './components/TutorialModal';
import { p2pManager } from './sync/p2p';
import { applyIncomingSyncPayload, decodeSyncInput } from './sync/delta';
import { getWagerCheckpoints } from './utils/wagerCheckpoints';
import { generateId } from './utils/crypto';
import {
  dismissNudge,
  getCurrentCloudUser,
  getIncomingNudges,
  pullFromCloud,
  pushAllToCloud,
  signOutCloud,
  type CloudUser,
  type IncomingNudge,
} from './sync/cloud';
import { isSupabaseConfigured } from './sync/supabaseConfig';

export const App: React.FC = () => {
  const [activeTab, setActiveTab] = useState<NavTab>('today');
  const [habitModalOpen, setHabitModalOpen] = useState(false);
  const [editingHabit, setEditingHabit] = useState<Habit | null>(null);
  const [wagerModalOpen, setWagerModalOpen] = useState(false);
  const [editingWager, setEditingWager] = useState<Wager | null>(null);
  const [syncModalState, setSyncModalState] = useState<{
    open: boolean;
    partnerId?: string;
  }>({ open: false });
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [tutorialOpen, setTutorialOpen] = useState<boolean>(() => {
    try {
      return !localStorage.getItem('pact_tutorial_seen_v1');
    } catch {
      return false;
    }
  });
  const [cloudUser, setCloudUser] = useState<CloudUser | null>(null);
  const [nudges, setNudges] = useState<IncomingNudge[]>([]);
  const [checkpointAlert, setCheckpointAlert] = useState<{
    key: string;
    text: string;
  } | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [activeTimer, setActiveTimer] = useState<{
    habitId: string;
    habitName: string;
    accumulatedMs: number;
    startedAt: number | null;
  } | null>(null);
  const [timerNow, setTimerNow] = useState(() => Date.now());

  useEffect(() => {
    if (!activeTimer?.startedAt) return;
    const id = window.setInterval(() => setTimerNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [activeTimer?.startedAt]);

  const getTimerElapsedMs = (habitId?: string) => {
    if (!activeTimer) return 0;
    if (habitId && activeTimer.habitId !== habitId) return 0;
    return (
      activeTimer.accumulatedMs +
      (activeTimer.startedAt ? Math.max(0, timerNow - activeTimer.startedAt) : 0)
    );
  };

  const formatMs = (ms: number) => {
    const secs = Math.floor(ms / 1000);
    const m = String(Math.floor(secs / 60)).padStart(2, '0');
    const s = String(secs % 60).padStart(2, '0');
    return `${m}:${s}`;
  };

  const handleToggleTimerForHabit = (habit: Habit) => {
    if (!activeTimer || activeTimer.habitId !== habit.id) {
      setTimerNow(Date.now());
      setActiveTimer({
        habitId: habit.id,
        habitName: habit.name,
        accumulatedMs: 0,
        startedAt: Date.now(),
      });
      return;
    }
    if (activeTimer.startedAt) {
      const elapsed = Math.max(0, Date.now() - activeTimer.startedAt);
      setActiveTimer({
        ...activeTimer,
        accumulatedMs: activeTimer.accumulatedMs + elapsed,
        startedAt: null,
      });
    } else {
      setTimerNow(Date.now());
      setActiveTimer({ ...activeTimer, startedAt: Date.now() });
    }
  };

  const handleStopGlobalTimer = () => {
    setActiveTimer(null);
  };

  const profile = useLiveQuery(() => db.profile.toCollection().first(), []);
  const habits = useLiveQuery(() => db.habits.orderBy('createdAt').toArray(), []) ?? [];
  const checkIns = useLiveQuery(() => db.checkIns.toArray(), []) ?? [];
  const partners = useLiveQuery(() => db.partners.orderBy('linkedAt').toArray(), []) ?? [];
  const wagers = useLiveQuery(() => db.wagers.orderBy('createdAt').reverse().toArray(), []) ?? [];

  const triggerAutoSync = async (overrideUserId?: string) => {
    const uid = overrideUserId ?? cloudUser?.id;
    if (uid) {
      try {
        await pullFromCloud(uid);
        await pushAllToCloud(uid);
        const incoming = await getIncomingNudges(uid);
        setNudges(incoming);
      } catch {
        // Ignore offline cloud sync errors
      }
    }
    const currentPartners = await db.partners.toArray();
    if (currentPartners.length > 0) {
      void p2pManager.syncAllPartnersSilent(currentPartners.map((p) => p.id));
    }
  };

  useEffect(() => {
    getCurrentCloudUser().then((user) => {
      if (user) {
        setCloudUser(user);
        void triggerAutoSync(user.id);
      }
    });

    let wasReady = false;
    const unsubscribe = p2pManager.subscribe(() => {
      const { status } = p2pManager.getStatus();
      if (status === 'ready' && !wasReady) {
        wasReady = true;
        void triggerAutoSync();
      } else if (status !== 'ready') {
        wasReady = false;
      }
    });

    ensureUserProfile().then((prof) => {
      p2pManager.init(prof.id);
      p2pManager.setOnSyncReceived((msg) => {
        setBanner(msg);
        window.setTimeout(() => setBanner(null), 4000);
      });
    });
    settleExpiredWagers();

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void triggerAutoSync();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      unsubscribe();
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);

  // Check for newly completed Daily/Weekly/Monthly wager checkpoints
  useEffect(() => {
    if (!profile) return;
    const seenKey = 'pact_seen_checkpoints_v1';
    let seen: string[] = [];
    try {
      seen = JSON.parse(localStorage.getItem(seenKey) || '[]') as string[];
    } catch {
      seen = [];
    }

    for (const w of wagers) {
      if (w.status !== 'active' || !w.settlementInterval || w.settlementInterval === 'end') {
        continue;
      }
      const { completedPeriods } = getWagerCheckpoints(
        w,
        checkIns,
        partners,
        profile.id
      );
      const latest = completedPeriods[0];
      if (latest && !seen.includes(latest.key)) {
        const msg =
          latest.winnerId === 'tie'
            ? `${w.title} (${latest.label}): Tied ${latest.challengerCount}–${latest.opponentCount}`
            : `${w.title} (${latest.label}): ${latest.loserName} lost (${latest.challengerCount}–${latest.opponentCount}) · ${w.stakes}`;
        setCheckpointAlert({ key: latest.key, text: msg });
        if (
          typeof Notification !== 'undefined' &&
          Notification.permission === 'granted'
        ) {
          try {
            new Notification('Pact Wager Checkpoint', { body: msg });
          } catch {
            // ignore on unsupported iOS contexts
          }
        }
        break;
      }
    }
  }, [profile?.id, wagers, checkIns, partners]);

  // Auto-import #sync=... URL hash when opened from QR scan or shared link
  useEffect(() => {
    const hash = window.location.hash;
    if (hash && hash.includes('sync=')) {
      try {
        const payload = decodeSyncInput(hash);
        applyIncomingSyncPayload(payload).then((res) => {
          setBanner(
            `Synced ${res.checkInsSynced} check-ins & ${res.wagersSynced} wagers from ${res.partnerName}!`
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
    void triggerAutoSync();
  };

  const handleSaveWager = async (wager: Wager, options?: WagerSaveOptions) => {
    if (options?.createPrivateHabit) {
      const cleanName = wager.habitName.replace(/\s*\(Private\)$/i, '').toLowerCase();
      const existingMatch = habits.find(
        (h) =>
          h.name.replace(/\s*\(Private\)$/i, '').toLowerCase() === cleanName
      );
      if (!existingMatch) {
        const newPrivateHabit: Habit = {
          id: generateId('habit'),
          name: wager.habitName,
          icon: wager.icon ?? '⚡',
          color: options.habitColor ?? 'cyan',
          weeklyGoal: wager.targetPerWeek,
          geofence: null,
          isPrivate: true,
          metricFields: wager.metricFields,
          unit: wager.metricFields?.[0]?.unit,
          presets: wager.presets,
          createdAt: Date.now(),
        };
        await db.habits.put(newPrivateHabit);
      }
    }
    await db.wagers.put(wager);
    if (cloudUser?.id) {
      await pushAllToCloud(cloudUser.id).catch(() => {});
    }
    void triggerAutoSync();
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
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setTutorialOpen(true)}
              className="rounded-full border border-white/[0.08] bg-white/[0.04] p-1.5 text-slate-400 hover:text-white"
              aria-label="Open tutorial"
              title="How to use Pact"
            >
              <HelpCircle className="h-3.5 w-3.5" />
            </button>
            {isSupabaseConfigured() ? (
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="inline-flex items-center gap-1 rounded-full border border-white/[0.08] bg-white/[0.04] px-2.5 py-1 text-[11px] text-cyan-300 hover:bg-white/[0.08]"
              >
                <Cloud className="h-3.5 w-3.5" />
                {cloudUser ? 'Cloud Synced' : 'Sign In'}
              </button>
            ) : (
              <span className="inline-flex items-center gap-1 text-[11px] text-emerald-400/90">
                <ShieldCheck className="h-3.5 w-3.5" />
                Zero-Server
              </span>
            )}
          </div>
        </header>

        {/* Global Floating Timer Pill */}
        {activeTimer && (
          <div className="mb-3 flex items-center justify-between rounded-full border border-amber-500/35 bg-[#131A26]/95 px-3.5 py-2 shadow-lg backdrop-blur-xl animate-fade-up">
            <div className="flex items-center gap-2 min-w-0">
              <Timer className="h-4 w-4 shrink-0 text-amber-400" />
              <span className="truncate text-xs font-semibold text-white">
                {activeTimer.habitName}
              </span>
              <span className="rounded-full bg-amber-500/15 px-2 py-0.5 font-mono text-xs font-bold text-amber-300">
                {formatMs(getTimerElapsedMs())}
              </span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  const h = habits.find((x) => x.id === activeTimer.habitId);
                  if (h) handleToggleTimerForHabit(h);
                }}
                className="rounded-full border border-white/[0.1] bg-[#0B0F17] p-1.5 text-amber-300 hover:text-white"
                aria-label={activeTimer.startedAt ? 'Pause timer' : 'Resume timer'}
              >
                {activeTimer.startedAt ? (
                  <Pause className="h-3.5 w-3.5" />
                ) : (
                  <Play className="h-3.5 w-3.5" />
                )}
              </button>
              <button
                type="button"
                onClick={handleStopGlobalTimer}
                className="rounded-full border border-white/[0.1] bg-[#0B0F17] p-1.5 text-rose-400 hover:text-rose-300"
                aria-label="Stop timer"
              >
                <Square className="h-3.5 w-3.5 fill-current" />
              </button>
            </div>
          </div>
        )}

        {checkpointAlert && (
          <div className="mb-3 flex items-center justify-between gap-2 rounded-2xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
            <span className="truncate font-medium">{checkpointAlert.text}</span>
            <button
              type="button"
              onClick={() => {
                const seenKey = 'pact_seen_checkpoints_v1';
                let seen: string[] = [];
                try {
                  seen = JSON.parse(localStorage.getItem(seenKey) || '[]') as string[];
                } catch {
                  seen = [];
                }
                localStorage.setItem(
                  seenKey,
                  JSON.stringify([...seen, checkpointAlert.key].slice(-50))
                );
                setCheckpointAlert(null);
              }}
              className="shrink-0 rounded-lg p-1 text-rose-300/70 hover:text-white"
              aria-label="Dismiss checkpoint alert"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {nudges.map((n) => (
          <div
            key={n.id}
            className="mb-3 flex items-center justify-between gap-2 rounded-2xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200"
          >
            <div className="flex items-center gap-2 min-w-0">
              <BellRing className="h-4 w-4 shrink-0 text-amber-400" />
              <span className="truncate">
                <strong>{n.fromName}:</strong> {n.message}
              </span>
            </div>
            <button
              type="button"
              onClick={async () => {
                setNudges((prev) => prev.filter((item) => item.id !== n.id));
                await dismissNudge(n.id);
              }}
              className="shrink-0 rounded-lg p-1 text-amber-300/70 hover:text-white"
              aria-label="Dismiss nudge"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}

        {banner && (
          <div className="mb-4 rounded-2xl border border-cyan-500/30 bg-cyan-500/10 px-4 py-2.5 text-xs font-medium text-cyan-200">
            {banner}
          </div>
        )}

        {activeTab === 'today' && (
          <TodayView
            profile={profile}
            habits={habits.filter((h) => !h.archived)}
            checkIns={checkIns.filter((c) => c.ownerId === profile.id)}
            wagers={wagers}
            activeTimer={activeTimer}
            timerDisplay={
              activeTimer ? formatMs(getTimerElapsedMs()) : undefined
            }
            onToggleTimer={handleToggleTimerForHabit}
            onClearTimer={handleStopGlobalTimer}
            getTimerElapsedMinutes={(habitId) => {
              const ms = getTimerElapsedMs(habitId);
              return ms > 0 ? Math.max(1, Math.round(ms / 60000)) : null;
            }}
            onOpenNewHabit={() => {
              setEditingHabit(null);
              setHabitModalOpen(true);
            }}
            onEditHabit={(habit) => {
              setEditingHabit(habit);
              setHabitModalOpen(true);
            }}
            onAfterCheckIn={() => void triggerAutoSync()}
          />
        )}

        {activeTab === 'heatmaps' && (
          <HeatmapsView
            habits={habits}
            checkIns={checkIns.filter((c) => c.ownerId === profile.id)}
            wagers={wagers}
            profileId={profile.id}
            onNewHabit={() => {
              setEditingHabit(null);
              setHabitModalOpen(true);
            }}
            onEditHabit={(habit) => {
              setEditingHabit(habit);
              setHabitModalOpen(true);
            }}
            onAfterMutate={() => void triggerAutoSync()}
          />
        )}

        {activeTab === 'wagers' && (
          <WagersView
            profile={profile}
            habits={habits}
            wagers={wagers}
            checkIns={checkIns}
            partners={partners}
            onNewWager={() => {
              setEditingWager(null);
              setWagerModalOpen(true);
            }}
            onEditWager={(wager) => {
              setEditingWager(wager);
              setWagerModalOpen(true);
            }}
            onAfterMutate={() => void triggerAutoSync()}
          />
        )}

        {activeTab === 'squad' && (
          <SquadView
            profile={profile}
            partners={partners}
            cloudUser={cloudUser}
            onOpenSync={(partnerId) =>
              setSyncModalState({ open: true, partnerId })
            }
            onOpenAuth={() => setAuthModalOpen(true)}
            onCloudSyncNow={() => triggerAutoSync()}
            onCloudSignOut={async () => {
              await signOutCloud();
              setCloudUser(null);
            }}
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
          initialWager={editingWager}
          onSave={handleSaveWager}
          onClose={() => {
            setWagerModalOpen(false);
            setEditingWager(null);
          }}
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

      {authModalOpen && (
        <AuthModal
          onSuccess={(user) => {
            setCloudUser(user);
            setBanner(`Signed in as ${user.email}`);
            window.setTimeout(() => setBanner(null), 3500);
          }}
          onClose={() => setAuthModalOpen(false)}
        />
      )}

      {tutorialOpen && (
        <TutorialModal
          onClose={() => {
            try {
              localStorage.setItem('pact_tutorial_seen_v1', '1');
            } catch {
              // ignore storage error
            }
            setTutorialOpen(false);
          }}
        />
      )}
    </div>
  );
};

export default App;

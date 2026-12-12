import React from 'react';
import { CalendarDays, CheckCircle2, Swords, Users } from 'lucide-react';
import type { NavTab } from '../types';

interface BottomNavProps {
  activeTab: NavTab;
  onSelect: (tab: NavTab) => void;
  activeWagersCount: number;
}

const TABS: Array<{
  id: NavTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'today', label: 'Today', icon: CheckCircle2 },
  { id: 'heatmaps', label: 'Heatmaps', icon: CalendarDays },
  { id: 'wagers', label: 'Wagers', icon: Swords },
  { id: 'squad', label: 'Squad', icon: Users },
];

export const BottomNav: React.FC<BottomNavProps> = ({
  activeTab,
  onSelect,
  activeWagersCount,
}) => {
  const activeIndex = Math.max(
    0,
    TABS.findIndex((t) => t.id === activeTab)
  );

  return (
    <nav
      aria-label="Primary navigation"
      className="pointer-events-none fixed inset-x-0 bottom-0 z-40 px-4 pb-[max(env(safe-area-inset-bottom),12px)]"
    >
      <div className="pointer-events-auto relative mx-auto grid max-w-sm grid-cols-4 items-center rounded-full border border-white/[0.12] bg-[#131A26]/85 p-1.5 shadow-[0_12px_40px_rgba(0,0,0,0.65)] backdrop-blur-2xl">
        {/* Sliding Apple-style Active Pill */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-1.5 left-1.5 w-[calc((100%-12px)/4)] rounded-full bg-white/[0.14] shadow-inner transition-transform duration-300 ease-[cubic-bezier(0.32,0.72,0,1)]"
          style={{ transform: `translateX(${activeIndex * 100}%)` }}
        />

        {TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onSelect(tab.id)}
              className={`relative z-10 flex flex-col items-center justify-center gap-0.5 rounded-full py-2 text-[10px] font-semibold transition-colors duration-200 active:scale-95 ${
                isActive
                  ? 'text-emerald-400'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <div className="relative">
                <Icon
                  className={`h-4 w-4 transition-transform duration-200 ${
                    isActive ? 'scale-110' : ''
                  }`}
                />
                {tab.id === 'wagers' && activeWagersCount > 0 && (
                  <span className="absolute -right-2 -top-1 flex h-3.5 min-w-[14px] items-center justify-center rounded-full bg-amber-500 px-1 text-[9px] font-bold text-slate-950">
                    {activeWagersCount}
                  </span>
                )}
              </div>
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};

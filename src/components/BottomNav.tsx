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
  return (
    <nav
      aria-label="Primary navigation"
      className="fixed bottom-0 inset-x-0 z-40 border-t border-white/[0.08] bg-[#0B0F17]/90 backdrop-blur-xl safe-bottom"
    >
      <div className="mx-auto flex max-w-md items-center justify-around px-2 pt-2">
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onSelect(tab.id)}
              className={`relative flex flex-1 flex-col items-center justify-center gap-1 rounded-xl py-1.5 text-[11px] font-medium transition-all active:scale-95 ${
                isActive
                  ? 'text-emerald-400'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <div className="relative">
                <Icon
                  className={`h-5 w-5 transition-transform ${
                    isActive ? 'scale-110' : ''
                  }`}
                />
                {tab.id === 'wagers' && activeWagersCount > 0 && (
                  <span className="absolute -right-2 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-amber-500 px-1 text-[9px] font-bold text-slate-950">
                    {activeWagersCount}
                  </span>
                )}
              </div>
              <span>{tab.label}</span>
              {isActive && (
                <span className="absolute -top-2 h-0.5 w-8 rounded-full bg-gradient-to-r from-emerald-400 to-cyan-400" />
              )}
            </button>
          );
        })}
      </div>
    </nav>
  );
};

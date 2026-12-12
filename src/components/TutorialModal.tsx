import React, { useState } from 'react';
import {
  BarChart3,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Sparkles,
  Swords,
  Users,
  X,
} from 'lucide-react';

interface TutorialModalProps {
  onClose: () => void;
}

const SLIDES: Array<{
  title: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
  accent: string;
  bullets: string[];
}> = [
  {
    title: 'Welcome to Pact',
    subtitle: 'Local-first habits, metrics & peer wagers',
    icon: Sparkles,
    accent: 'text-emerald-400 bg-emerald-500/15 border-emerald-500/30',
    bullets: [
      'Your data saves locally on your device first and works offline.',
      'Sign in with Email + Password (top-right) to sync across Safari, Home Screen, and Android.',
      'Install to your Home Screen: Safari → Share → Add to Home Screen, or Chrome → Install.',
    ],
  },
  {
    title: 'Today: Check-Ins, Timer & Proof',
    subtitle: 'Log habits, numbers, splits & exercises',
    icon: CheckCircle2,
    accent: 'text-cyan-400 bg-cyan-500/15 border-cyan-500/30',
    bullets: [
      'Tap Timer to start a floating stopwatch that stays pinned at the top across all tabs.',
      'Tap Photo anytime to attach optional camera/library proof—even when not required.',
      'For Gym or Running, log splits (Push/Pull/Legs), exercises (Bench, Flys), miles, or weight.',
      'Use "Log to: Private | Wager | Both | Neither" when you have an active wager.',
    ],
  },
  {
    title: 'Heatmaps & Stats',
    subtitle: 'Calendar editing, line graphs & archives',
    icon: BarChart3,
    accent: 'text-violet-400 bg-violet-500/15 border-violet-500/30',
    bullets: [
      'Switch between Monthly calendar (Mo), 90-day (90d), and 1-Year (1Y) grids.',
      'Tap any calendar day to delete an accidental check-in or backfill a missed habit.',
      'Tap Stats (top right) for completion rates, line graphs per metric/exercise, and progress photos.',
      'Archive finished habits anytime without losing their history.',
    ],
  },
  {
    title: 'Head-to-Head Wagers',
    subtitle: 'Days, months & recurring loser alerts',
    icon: Swords,
    accent: 'text-amber-400 bg-amber-500/15 border-amber-500/30',
    bullets: [
      'Set total duration in Days, Weeks, or Months (up to 1+ year).',
      'Choose how often Pact checks who lost (At End, Daily, Weekly, or Monthly).',
      'Tap "+ Link Private" on any wager card if you want a private habit to count toward that wager.',
      'Deleting a wager lets you save its untracked logs into a private habit.',
    ],
  },
  {
    title: 'Squad & Partner Sync',
    subtitle: 'Private by default, shared by choice',
    icon: Users,
    accent: 'text-emerald-400 bg-emerald-500/15 border-emerald-500/30',
    bullets: [
      'Share your Account ID (UUID) in Squad → Cloud Account Sync to send & accept friend requests.',
      'Private habits and other squads are always hidden from partners.',
      'Tap Nudge to remind a friend who has 0 logs today, or Approve to give a green checkmark.',
    ],
  },
];

export const TutorialModal: React.FC<TutorialModalProps> = ({ onClose }) => {
  const [step, setStep] = useState(0);
  const slide = SLIDES[step];
  const Icon = slide.icon;
  const isLast = step === SLIDES.length - 1;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-4 backdrop-blur-sm sm:items-center"
      onClick={onClose}
    >
      <div
        className="animate-sheet-up w-full max-w-md rounded-3xl border border-white/[0.1] bg-[#131A26] p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div
              className={`flex h-9 w-9 items-center justify-center rounded-xl border ${slide.accent}`}
            >
              <Icon className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white">{slide.title}</h2>
              <p className="text-[11px] text-slate-400">{slide.subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full border border-white/[0.08] bg-white/[0.04] p-1.5 text-slate-400 hover:text-white"
            aria-label="Close tutorial"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <ul className="mt-4 space-y-2.5 rounded-2xl border border-white/[0.06] bg-[#0B0F17]/75 p-4">
          {slide.bullets.map((b, i) => (
            <li key={i} className="flex items-start gap-2.5 text-xs leading-relaxed text-slate-200">
              <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400" />
              <span>{b}</span>
            </li>
          ))}
        </ul>

        {/* Progress Dots */}
        <div className="mt-4 flex items-center justify-center gap-1.5">
          {SLIDES.map((_, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => setStep(idx)}
              className={`h-1.5 rounded-full transition-all ${
                idx === step ? 'w-6 bg-emerald-400' : 'w-1.5 bg-slate-700'
              }`}
              aria-label={`Slide ${idx + 1}`}
            />
          ))}
        </div>

        <div className="mt-4 flex items-center justify-between gap-2">
          <button
            type="button"
            disabled={step === 0}
            onClick={() => setStep((s) => Math.max(0, s - 1))}
            className="inline-flex items-center gap-1 rounded-xl border border-white/[0.1] bg-[#0B0F17] px-3.5 py-2 text-xs font-semibold text-slate-300 hover:text-white disabled:opacity-30"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
            Back
          </button>

          <button
            type="button"
            onClick={onClose}
            className="text-xs font-medium text-slate-400 hover:text-white"
          >
            Skip
          </button>

          {isLast ? (
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950"
            >
              Get Started
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setStep((s) => Math.min(SLIDES.length - 1, s + 1))}
              className="inline-flex items-center gap-1 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950"
            >
              Next
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

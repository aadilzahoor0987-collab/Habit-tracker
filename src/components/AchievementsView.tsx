import {
  CheckCircle2,
  Crown,
  Flame,
  Layers,
  Lock,
  Sparkles,
  Star,
  Trophy,
  Zap,
} from 'lucide-react';
import type { AchievementStatus, AppMode } from '../types';

interface AchievementsViewProps {
  achievements: AchievementStatus[];
  mode?: AppMode;
}

const ICON_MAP: Record<string, typeof Trophy> = {
  Sparkles,
  Flame,
  Trophy,
  CheckCircle2,
  Zap,
  Crown,
  Star,
  Layers,
};

const ACCENT_CLASSES: Record<
  AchievementStatus['accent'],
  { icon: string; bar: string; label: string }
> = {
  emerald: {
    icon: 'bg-emerald-500/20 text-emerald-300',
    bar: 'bg-emerald-400',
    label: 'text-emerald-300',
  },
  violet: {
    icon: 'bg-violet-500/20 text-violet-300',
    bar: 'bg-violet-400',
    label: 'text-violet-300',
  },
  amber: {
    icon: 'bg-amber-500/20 text-amber-300',
    bar: 'bg-amber-400',
    label: 'text-amber-300',
  },
};

export function AchievementsView({ achievements, mode = 'habit' }: AchievementsViewProps) {
  const unlockedCount = achievements.filter((a) => a.unlocked).length;
  const isStudy = mode === 'study';

  return (
    <div
      className="space-y-6"
      data-testid={isStudy ? 'study-achievements-view' : 'habit-achievements-view'}
    >
      <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
            {isStudy ? 'Study Achievements' : 'Achievements'}
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            {isStudy
              ? 'Unlock milestones as your focus sessions, study minutes, and streaks climb.'
              : 'Unlock badges as your daily streaks and XP level climb.'}
          </p>
        </div>
        <p className="font-mono text-sm font-semibold text-amber-300 tabular-nums">
          {unlockedCount} / {achievements.length} unlocked
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {achievements.map((item) => {
          const Icon = ICON_MAP[item.icon] ?? Trophy;
          const accent = ACCENT_CLASSES[item.accent];
          const pct = Math.min(100, Math.round((item.progress / item.target) * 100));

          return (
            <article
              key={item.id}
              data-testid={`achievement-${item.id}`}
              className={`flex flex-col justify-between rounded-2xl border p-5 transition-colors ${
                isStudy
                  ? item.unlocked
                    ? 'border-[#10B981]/40 bg-[#161B18]/95'
                    : 'border-[#232B26] bg-[#121614]/90 opacity-85'
                  : item.unlocked
                    ? 'border-white/[0.14] bg-[#131823]'
                    : 'border-white/[0.06] bg-[#10141E] opacity-80'
              }`}
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div
                    className={`flex h-11 w-11 items-center justify-center rounded-xl ${
                      item.unlocked
                        ? isStudy
                          ? 'bg-[#10B981]/18 text-[#A7F3D0]'
                          : accent.icon
                        : isStudy
                          ? 'bg-[#1A221E] text-[#64748B]'
                          : 'bg-white/[0.05] text-slate-500'
                    }`}
                  >
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </div>
                  {!item.unlocked && (
                    <Lock className="h-4 w-4 text-slate-600" aria-label="Locked" />
                  )}
                </div>

                <h2 className="mt-4 font-display text-base font-semibold text-[#F8FAFC]">
                  {item.title}
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-[#94A3B8]">
                  {item.description}
                </p>
              </div>

              <div className="mt-5">
                <div className="mb-1.5 flex items-center justify-between text-xs">
                  <span
                    className={
                      item.unlocked
                        ? `font-semibold ${isStudy ? 'text-[#10B981]' : accent.label}`
                        : 'text-slate-500'
                    }
                  >
                    {item.unlocked ? 'Unlocked' : 'In progress'}
                  </span>
                  <span className="font-mono text-[#94A3B8] tabular-nums">
                    {item.progress}/{item.target}
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      item.unlocked
                        ? isStudy
                          ? 'bg-gradient-to-r from-[#10B981] to-[#34D399]'
                          : accent.bar
                        : isStudy
                          ? 'bg-[#2A352F]'
                          : 'bg-slate-600'
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}

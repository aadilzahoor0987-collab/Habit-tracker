import type {
  AchievementStatus,
  AppState,
  DayChartDatum,
  Habit,
  HabitCategory,
  HabitDifficulty,
  ProofRecord,
  ProofStatus,
  ProofVerdict,
  TimeOfDaySection,
} from '../types';
import { DEFAULT_DAILY_AI_PROOF_LIMIT } from './trialGate';

export const XP_PER_LEVEL = 200;

export const DIFFICULTY_XP: Record<HabitDifficulty, number> = {
  Easy: 10,
  Medium: 25,
  Hard: 50,
};

export interface TimeOfDayMeta {
  id: TimeOfDaySection;
  label: string;
  shortLabel: string;
  timeRange: string;
  accent: 'amber' | 'emerald' | 'violet' | 'indigo';
}

export const TIME_OF_DAY_SECTIONS: TimeOfDayMeta[] = [
  {
    id: 'morning',
    label: 'Morning',
    shortLabel: 'Morning',
    timeRange: '5:00 AM – 11:59 AM',
    accent: 'amber',
  },
  {
    id: 'afternoon',
    label: 'Afternoon',
    shortLabel: 'Afternoon',
    timeRange: '12:00 PM – 4:59 PM',
    accent: 'emerald',
  },
  {
    id: 'evening',
    label: 'Evening',
    shortLabel: 'Evening',
    timeRange: '5:00 PM – 8:59 PM',
    accent: 'violet',
  },
  {
    id: 'night',
    label: 'Night & Midnight Routine',
    shortLabel: 'Night',
    timeRange: '9:00 PM – 12:00 AM',
    accent: 'indigo',
  },
];

export const VALID_TIME_OF_DAY: TimeOfDaySection[] = ['morning', 'afternoon', 'evening', 'night'];

/** Returns a habit's exact XP reward (supporting custom per-habit schedule XP like +15, +20, +30, +40). */
export function getHabitXp(habit: Pick<Habit, 'difficulty' | 'xpReward'>): number {
  if (typeof habit.xpReward === 'number' && Number.isFinite(habit.xpReward) && habit.xpReward > 0) {
    return Math.round(habit.xpReward);
  }
  return DIFFICULTY_XP[habit.difficulty];
}

export function inferTimeOfDay(habit: Partial<Pick<Habit, 'timeOfDay' | 'name'>>): TimeOfDaySection {
  if (habit.timeOfDay && VALID_TIME_OF_DAY.includes(habit.timeOfDay)) {
    return habit.timeOfDay;
  }
  const lower = (habit.name ?? '').toLowerCase();
  if (lower.includes('sleep') || lower.includes('night') || lower.includes('phone away') || lower.includes('journal')) {
    return 'night';
  }
  if (lower.includes('evening') || lower.includes('dinner') || lower.includes('tidy') || lower.includes('family')) {
    return 'evening';
  }
  if (lower.includes('afternoon') || lower.includes('lunch') || lower.includes('deep study')) {
    return 'afternoon';
  }
  return 'morning';
}

export const HABIT_CATEGORIES: HabitCategory[] = [
  'Study',
  'Fitness',
  'Coding',
  'Health',
  'Custom',
];

export const HABIT_DIFFICULTIES: HabitDifficulty[] = ['Easy', 'Medium', 'Hard'];

export const EMOJI_CHOICES = [
  '📚',
  '💻',
  '🏋️',
  '💧',
  '🏃',
  '🧘',
  '🎯',
  '✍️',
  '🧠',
  '🥗',
  '😴',
  '🎸',
  '🚶',
  '☕',
  '🔥',
  '✅',
];

export const STORAGE_KEY = 'streakxp_state_v1';

/** Formats a Date into local YYYY-MM-DD key so streaks align with the user's calendar day. */
export function getDateKey(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function addDays(dateKey: string, deltaDays: number): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + deltaDays);
  return getDateKey(dt);
}

/** Returns 7 local YYYY-MM-DD keys ending at referenceDateKey (oldest -> today). */
export function getLast7Days(referenceDateKey: string = getDateKey()): string[] {
  const days: string[] = [];
  for (let i = 6; i >= 0; i -= 1) {
    days.push(addDays(referenceDateKey, -i));
  }
  return days;
}

export function getShortDayLabel(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString('en-US', { weekday: 'short' }).slice(0, 3);
}

export function getLevelInfo(totalXp: number): {
  level: number;
  currentXp: number;
  xpForNextLevel: number;
  progressPercent: number;
} {
  const safeXp = Math.max(0, Math.floor(totalXp));
  const level = Math.floor(safeXp / XP_PER_LEVEL) + 1;
  const currentXp = safeXp % XP_PER_LEVEL;
  const progressPercent = Math.round((currentXp / XP_PER_LEVEL) * 100);
  return {
    level,
    currentXp,
    xpForNextLevel: XP_PER_LEVEL,
    progressPercent,
  };
}

/** Returns the active real-world time-of-day section for the given local Date. */
export function getCurrentTimeOfDaySection(date: Date = new Date()): TimeOfDaySection {
  const hour = date.getHours();
  if (hour >= 5 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 17) return 'afternoon';
  if (hour >= 17 && hour < 21) return 'evening';
  return 'night';
}

/** Maps player level to a crisp, motivating rank title. */
export function getRankTitle(level: number): string {
  if (level >= 10) return 'Streak Grandmaster';
  if (level >= 7) return 'Discipline Legend';
  if (level >= 5) return 'Consistency Pro';
  if (level >= 3) return 'Habit Architect';
  if (level >= 2) return 'Momentum Builder';
  return 'Day-One Starter';
}

/** Computes earned, remaining, and total available XP across today's habit schedule. */
export function getDailyXpSummary(
  habits: Habit[],
  todayKey: string = getDateKey()
): { earnedTodayXp: number; remainingTodayXp: number; totalPossibleTodayXp: number } {
  let earnedTodayXp = 0;
  let remainingTodayXp = 0;
  for (const habit of habits) {
    const xp = getHabitXp(habit);
    if (habit.history[todayKey]) {
      earnedTodayXp += xp;
    } else {
      remainingTodayXp += xp;
    }
  }
  return {
    earnedTodayXp,
    remainingTodayXp,
    totalPossibleTodayXp: earnedTodayXp + remainingTodayXp,
  };
}

/**
 * Computes active consecutive streak ending today; if today is not yet completed,
 * preserves streak through yesterday so habits don't falsely drop to 0 every morning.
 */
export function calculateStreak(
  history: Record<string, boolean>,
  todayKey: string = getDateKey()
): number {
  let cursor = history[todayKey] ? todayKey : addDays(todayKey, -1);
  let streak = 0;

  while (history[cursor]) {
    streak += 1;
    cursor = addDays(cursor, -1);
  }

  return streak;
}

export function calculateLongestStreakEver(
  habits: Habit[],
  todayKey: string = getDateKey()
): number {
  if (habits.length === 0) return 0;
  let best = 0;
  for (const habit of habits) {
    const active = calculateStreak(habit.history, todayKey);
    const candidate = Math.max(habit.longestStreak || 0, active);
    if (candidate > best) best = candidate;
  }
  return best;
}

export function getCompletionStats(
  habits: Habit[],
  todayKey: string = getDateKey()
): { completedCount: number; totalCount: number; percentage: number } {
  const totalCount = habits.length;
  if (totalCount === 0) {
    return { completedCount: 0, totalCount: 0, percentage: 0 };
  }
  const completedCount = habits.filter((h) => Boolean(h.history[todayKey])).length;
  return {
    completedCount,
    totalCount,
    percentage: Math.round((completedCount / totalCount) * 100),
  };
}

export function getWeeklyChartData(
  habits: Habit[],
  todayKey: string = getDateKey()
): DayChartDatum[] {
  const days = getLast7Days(todayKey);
  const total = habits.length;
  return days.map((dateKey) => {
    const completed = habits.filter((h) => Boolean(h.history[dateKey])).length;
    const percentage = total === 0 ? 0 : Math.round((completed / total) * 100);
    return {
      dateKey,
      dayLabel: getShortDayLabel(dateKey),
      completed,
      total,
      percentage,
      isToday: dateKey === todayKey,
    };
  });
}

export function evaluateAchievements(
  state: AppState,
  todayKey: string = getDateKey()
): AchievementStatus[] {
  const { level } = getLevelInfo(state.totalXp);
  const bestStreak = calculateLongestStreakEver(state.habits, todayKey);
  const todayStats = getCompletionStats(state.habits, todayKey);
  const allDoneToday = todayStats.totalCount > 0 && todayStats.completedCount === todayStats.totalCount;

  return [
    {
      id: 'first-checkin',
      title: 'First Check-in',
      description: 'Complete your first daily habit.',
      icon: 'Sparkles',
      accent: 'emerald',
      unlocked: state.totalCheckIns >= 1,
      progress: Math.min(1, state.totalCheckIns),
      target: 1,
    },
    {
      id: 'streak-3',
      title: '3-Day Streak',
      description: 'Keep any habit going for 3 days straight.',
      icon: 'Flame',
      accent: 'amber',
      unlocked: bestStreak >= 3,
      progress: Math.min(3, bestStreak),
      target: 3,
    },
    {
      id: 'streak-7',
      title: '7-Day Streak',
      description: 'Lock in a full week on a single habit.',
      icon: 'Trophy',
      accent: 'amber',
      unlocked: bestStreak >= 7,
      progress: Math.min(7, bestStreak),
      target: 7,
    },
    {
      id: 'perfect-day',
      title: 'Perfect Day',
      description: 'Check off every habit in your list today.',
      icon: 'CheckCircle2',
      accent: 'emerald',
      unlocked: allDoneToday,
      progress: todayStats.completedCount,
      target: Math.max(1, todayStats.totalCount),
    },
    {
      id: 'level-3',
      title: 'Level 3 Rising',
      description: 'Reach Player Level 3 through daily XP.',
      icon: 'Zap',
      accent: 'violet',
      unlocked: level >= 3,
      progress: Math.min(3, level),
      target: 3,
    },
    {
      id: 'level-5',
      title: 'Level 5 Legend',
      description: 'Climb to Player Level 5 with steady effort.',
      icon: 'Crown',
      accent: 'violet',
      unlocked: level >= 5,
      progress: Math.min(5, level),
      target: 5,
    },
    {
      id: 'xp-500',
      title: 'XP Hunter',
      description: 'Earn 500 total XP across all habits.',
      icon: 'Star',
      accent: 'amber',
      unlocked: state.totalXp >= 500,
      progress: Math.min(500, state.totalXp),
      target: 500,
    },
    {
      id: 'builder-6',
      title: 'Routine Builder',
      description: 'Track 6 or more active habits simultaneously.',
      icon: 'Layers',
      accent: 'emerald',
      unlocked: state.habits.length >= 6,
      progress: Math.min(6, state.habits.length),
      target: 6,
    },
  ];
}

export const MAX_STORED_PROOFS = 40;

export function getExpectedProofAction(
  habit: Pick<Habit, 'name' | 'category' | 'expectedAction'>
): string {
  if (habit.expectedAction && habit.expectedAction.trim().length > 0) {
    return habit.expectedAction.trim();
  }
  const lower = habit.name.toLowerCase();
  if (lower.includes('make bed') || lower.includes('wake up')) {
    return 'Show a neatly made bed or straightening blankets and pillows in clear lighting.';
  }
  if (lower.includes('water') || lower.includes('drink')) {
    return 'Show yourself holding or actively drinking from a clear glass or water bottle.';
  }
  if (lower.includes('brush teeth') && lower.includes('skincare')) {
    return 'Show brushing teeth at the sink or applying night skincare product cleanly.';
  }
  if (lower.includes('brush teeth') || lower.includes('freshen up')) {
    return 'Show brushing teeth or freshening up at the bathroom sink with toothbrush/paste visible.';
  }
  if (lower.includes('shower') || lower.includes('get ready')) {
    return 'Show dressed and ready for the day or grooming essentials/towel setup (no nudity).';
  }
  if (lower.includes('breakfast') || lower.includes('lunch') || lower.includes('dinner') || lower.includes('meal')) {
    return 'Show your plated healthy meal clearly visible while eating or ready to eat.';
  }
  if (lower.includes('top 3') || lower.includes('plan')) {
    return 'Show a written task list, notebook, planner, or todo app listing your top 3 priorities.';
  }
  if (lower.includes('pushup') || lower.includes('push-up') || lower.includes('squat') || lower.includes('exercise') || lower.includes('gym') || lower.includes('workout') || lower.includes('sports')) {
    return 'Show full-body or clear exercise movement, reps, gym training, or active sports in good lighting.';
  }
  if (lower.includes('walk') || lower.includes('stretch')) {
    return 'Show yourself actively walking outdoors/indoors or performing stretching movements.';
  }
  if (lower.includes('deep study') || lower.includes('focused work')) {
    return 'Show open textbook, notes, or laptop work/IDE actively being used at your desk.';
  }
  if (lower.includes('tidy') || lower.includes('clean') || lower.includes('desk')) {
    return 'Show a tidy, organized room or desk (or actively putting items away).';
  }
  if (lower.includes('family') || lower.includes('friends') || lower.includes('quality time')) {
    return 'Show a genuine moment spending time with family or friends (conversation, meal, or game).';
  }
  if (lower.includes('journal') || lower.includes('review day') || lower.includes('read') || lower.includes('book') || lower.includes('note') || habit.category === 'Study') {
    return 'Show an open book, e-reader, or journal notebook clearly lit and actively being read or written.';
  }
  if (lower.includes('phone away') || lower.includes('no screens')) {
    return 'Show placing your phone face-down, on a charger away from bed, or inside a drawer.';
  }
  if (lower.includes('sleep') || lower.includes('bedtime')) {
    return 'Show a calm, dimly lit bedroom/bedside ready for sleep with no phone screen in hand.';
  }
  if (lower.includes('code') || lower.includes('leet') || habit.category === 'Coding') {
    return 'Show your code editor, IDE, or terminal screen with active code clearly visible.';
  }
  return `Clearly show yourself performing "${habit.name}" in steady, well-lit framing.`;
}

export function getProofRules(
  category: HabitCategory,
  habitName: string,
  expectedAction?: string
): string[] {
  const lower = habitName.toLowerCase();
  if (lower.includes('make bed') || lower.includes('wake up')) {
    return [
      'Show the neatly made bed or straightening the blankets and pillows.',
      'Keep the full bed visible in clear daylight or room lighting.',
      'Avoid pointing at a wall, floor, or unmade pile of blankets.',
    ];
  }
  if (lower.includes('water') || lower.includes('drink')) {
    return [
      'Show yourself holding or actively drinking from a glass or water bottle.',
      'Keep the container and drinking motion centered in good lighting.',
      'Avoid showing an unrelated cup (like soda) or empty table.',
    ];
  }
  if (lower.includes('brush teeth') || lower.includes('skincare') || lower.includes('freshen up')) {
    return [
      'Show your toothbrush, toothpaste, or skincare item at the sink/mirror.',
      'Capture a brief clip clearly showing the routine in progress.',
      'Keep lighting bright enough to verify the activity clearly.',
    ];
  }
  if (lower.includes('shower') || lower.includes('get ready')) {
    return [
      'Show grooming essentials, towel setup, or yourself dressed and ready.',
      'Keep the clip fully appropriate (no shower nudity required or allowed).',
      'Film in bright, steady framing for 3–10 seconds.',
    ];
  }
  if (lower.includes('breakfast') || lower.includes('lunch') || lower.includes('dinner')) {
    return [
      'Show your plated meal clearly centered in the frame.',
      'Ensure food items are well-lit and recognizable (not blurry close-ups).',
      'Record 3–10 seconds of the meal ready to eat or while eating.',
    ];
  }
  if (lower.includes('top 3') || lower.includes('plan')) {
    return [
      'Show your written top 3 priorities in a notebook, planner, or todo app.',
      'Keep the list legible and steady in frame.',
      'Avoid blank pages or locked screens.',
    ];
  }
  if (lower.includes('phone away') || lower.includes('no screens')) {
    return [
      'Show your phone being placed face-down, on a charger, or inside a drawer.',
      'Keep it clearly away from your bed or pillow.',
      'Avoid filming yourself scrolling or watching videos.',
    ];
  }
  if (lower.includes('sleep') || lower.includes('bedtime')) {
    return [
      'Show your bedside or bedroom setup ready for sleep with lights low.',
      'Keep enough ambient light so the bed is visible (not pitch black).',
      'Keep your phone away from the bed to confirm wind-down.',
    ];
  }
  if (lower.includes('tidy') || lower.includes('desk')) {
    return [
      'Show the clean, organized desk/room or actively putting items away.',
      'Pan slowly in steady lighting so surfaces are clearly visible.',
      'Avoid dark or tightly cropped shots.',
    ];
  }
  if (lower.includes('family') || lower.includes('friends') || lower.includes('quality time')) {
    return [
      'Show a real moment with family or friends (meal, chat, or activity).',
      'Keep the scene respectful, well-lit, and steady.',
      'Avoid filming an empty room or solo phone screen.',
    ];
  }
  if (lower.includes('pushup') || lower.includes('push-up') || lower.includes('squat') || lower.includes('walk') || lower.includes('stretch') || lower.includes('sports') || category === 'Fitness') {
    return [
      'Keep your full body or active movement clearly visible in frame.',
      'Perform clean, controlled reps, walking, or stretching in good lighting.',
      'Avoid pointing the camera at a blank wall, floor, or dark room.',
    ];
  }
  if (lower.includes('read') || lower.includes('book') || lower.includes('journal') || lower.includes('note') || lower.includes('deep study') || category === 'Study') {
    return [
      'Keep the open book, notebook, journal, or study desk clearly visible.',
      'Make sure pages or study material are readable and well-lit.',
      'Show yourself reading, writing, or actively reviewing material.',
    ];
  }
  if (lower.includes('code') || lower.includes('leet') || category === 'Coding') {
    return [
      'Point the camera clearly at your code editor, IDE, or terminal screen.',
      'Keep active code or problem statement visible (avoid locked screens).',
      'Reduce harsh glare so text and layout are recognizable.',
    ];
  }
  if (expectedAction && expectedAction.trim().length > 0) {
    return [
      expectedAction.trim(),
      'Record in a well-lit area with steady framing for 3–10 seconds.',
      'Avoid dark, blurry, or unrelated footage.',
    ];
  }
  return [
    'Clearly show the object, workspace, or action matching your habit.',
    'Record in a well-lit area with steady framing for 3–10 seconds.',
    'Avoid dark, blurry, or unrelated footage.',
  ];
}

export interface ProofCompletionMeta {
  thumbnailDataUrl: string;
  durationSeconds: number;
  source: 'recorded' | 'uploaded';
  proofId?: string;
  verifiedAt?: string;
}

export interface ProofCompletionResult {
  nextState: AppState;
  approved: boolean;
  baseXp: number;
  bonusXp: number;
  totalAwardedXp: number;
  leveledUp: boolean;
  newLevel: number;
  previousLevel: number;
  newlyUnlocked: AchievementStatus[];
  proofRecord: ProofRecord | null;
}

/**
 * Normalizes an API proof verdict so invalid, mismatched, or recapture codes
 * can never accidentally approve a habit or grant bonus XP.
 */
export function normalizeProofVerdict(raw: Partial<ProofVerdict>): ProofVerdict {
  const rawStatus = typeof raw.status === 'string' ? raw.status.trim().toUpperCase() : '';
  let status: ProofStatus =
    rawStatus === 'APPROVED' || rawStatus === 'RECAPTURE' || rawStatus === 'HABIT_MISMATCH'
      ? rawStatus
      : 'RECAPTURE';

  const approved = status === 'APPROVED' && raw.approved === true;
  if (status === 'APPROVED' && !approved) {
    status = 'RECAPTURE';
  }

  const rawConf = typeof raw.confidence === 'number' && Number.isFinite(raw.confidence) ? raw.confidence : 0;
  const confidence = Math.round(Math.max(0, Math.min(100, rawConf)));
  const rawBonus = typeof raw.bonusXp === 'number' && Number.isFinite(raw.bonusXp) ? Math.round(raw.bonusXp) : 0;
  const bonusXp = approved ? Math.max(0, Math.min(20, rawBonus)) : 0;

  const reason =
    typeof raw.reason === 'string' && raw.reason.trim().length > 0
      ? raw.reason.trim()
      : status === 'APPROVED'
        ? 'Proof clearly shows the completed habit.'
        : status === 'HABIT_MISMATCH'
          ? 'The clip shows a different activity than the selected habit.'
          : 'Proof was too unclear or incomplete—please recapture.';

  return { status, approved, confidence, reason, bonusXp };
}

/**
 * Applies an AI video-proof verdict to a habit.
 * Strictly refuses to award XP, increment streaks, or mark completion unless
 * BOTH status === 'APPROVED' AND approved === true.
 */
export function completeHabitWithProof(
  state: AppState,
  habitId: string,
  verdict: ProofVerdict,
  meta: ProofCompletionMeta,
  todayKey: string = getDateKey()
): ProofCompletionResult {
  const targetHabit = state.habits.find((h) => h.id === habitId);
  const previousLevel = getLevelInfo(state.totalXp).level;
  const safeVerdict = normalizeProofVerdict(verdict);

  if (!targetHabit || safeVerdict.status !== 'APPROVED' || !safeVerdict.approved) {
    return {
      nextState: state,
      approved: false,
      baseXp: 0,
      bonusXp: 0,
      totalAwardedXp: 0,
      leveledUp: false,
      newLevel: previousLevel,
      previousLevel,
      newlyUnlocked: [],
      proofRecord: null,
    };
  }

  const prevAchievements = new Set(
    evaluateAchievements(state, todayKey)
      .filter((a) => a.unlocked)
      .map((a) => a.id)
  );

  const alreadyVerifiedToday = Boolean(targetHabit.history[todayKey]);
  const baseXp = alreadyVerifiedToday ? 0 : getHabitXp(targetHabit);
  const bonusXp = alreadyVerifiedToday ? 0 : safeVerdict.bonusXp;
  const totalAwardedXp = baseXp + bonusXp;

  const proofRecord: ProofRecord = {
    id:
      meta.proofId ??
      `proof-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    habitId: targetHabit.id,
    habitName: targetHabit.name,
    habitEmoji: targetHabit.emoji,
    category: targetHabit.category,
    dateKey: todayKey,
    verifiedAt: meta.verifiedAt ?? new Date().toISOString(),
    thumbnailDataUrl: meta.thumbnailDataUrl,
    durationSeconds: Math.max(1, Math.round(meta.durationSeconds || 1)),
    source: meta.source,
    status: 'APPROVED',
    confidence: safeVerdict.confidence,
    reason: safeVerdict.reason,
    baseXp,
    bonusXp,
  };

  const nextHabits = state.habits.map((habit) => {
    if (habit.id !== habitId) return habit;
    const nextHistory = { ...habit.history, [todayKey]: true };
    const nextUnverified = { ...(habit.unverifiedHistory ?? {}) };
    delete nextUnverified[todayKey];
    const activeStreak = calculateStreak(nextHistory, todayKey);
    return {
      ...habit,
      history: nextHistory,
      unverifiedHistory: nextUnverified,
      longestStreak: Math.max(habit.longestStreak || 0, activeStreak),
    };
  });

  const nextTotalXp = state.totalXp + totalAwardedXp;
  const nextTotalCheckIns = state.totalCheckIns + (alreadyVerifiedToday ? 0 : 1);

  const nextState: AppState = {
    ...state,
    habits: nextHabits,
    totalXp: nextTotalXp,
    totalCheckIns: nextTotalCheckIns,
    proofs: [proofRecord, ...state.proofs].slice(0, MAX_STORED_PROOFS),
    lastActiveDate: todayKey,
  };

  const newLevel = getLevelInfo(nextTotalXp).level;
  const leveledUp = totalAwardedXp > 0 && newLevel > previousLevel;
  const newlyUnlocked = evaluateAchievements(nextState, todayKey).filter(
    (a) => a.unlocked && !prevAchievements.has(a.id)
  );

  return {
    nextState,
    approved: true,
    baseXp,
    bonusXp,
    totalAwardedXp,
    leveledUp,
    newLevel,
    previousLevel,
    newlyUnlocked,
    proofRecord,
  };
}

/**
 * Logs an unverified completion ONLY when Strict Mode is OFF.
 * Awards 0 XP and does not touch verified streaks or Proof Vault.
 */
export function markHabitUnverified(
  state: AppState,
  habitId: string,
  todayKey: string = getDateKey()
): AppState {
  if (state.strictMode) return state;
  const targetHabit = state.habits.find((h) => h.id === habitId);
  if (!targetHabit || targetHabit.history[todayKey]) return state;

  return {
    ...state,
    habits: state.habits.map((habit) => {
      if (habit.id !== habitId) return habit;
      return {
        ...habit,
        unverifiedHistory: {
          ...(habit.unverifiedHistory ?? {}),
          [todayKey]: true,
        },
      };
    }),
    lastActiveDate: todayKey,
  };
}

export function undoUnverifiedHabit(
  state: AppState,
  habitId: string,
  todayKey: string = getDateKey()
): AppState {
  return {
    ...state,
    habits: state.habits.map((habit) => {
      if (habit.id !== habitId) return habit;
      const nextUnverified = { ...(habit.unverifiedHistory ?? {}) };
      delete nextUnverified[todayKey];
      return { ...habit, unverifiedHistory: nextUnverified };
    }),
  };
}

export interface ToggleResult {
  nextState: AppState;
  completedNow: boolean;
  xpDelta: number;
  leveledUp: boolean;
  newLevel: number;
  previousLevel: number;
  newlyUnlocked: AchievementStatus[];
}

export function toggleHabitCompletion(
  state: AppState,
  habitId: string,
  todayKey: string = getDateKey()
): ToggleResult {
  const targetHabit = state.habits.find((h) => h.id === habitId);
  if (!targetHabit) {
    const level = getLevelInfo(state.totalXp).level;
    return {
      nextState: state,
      completedNow: false,
      xpDelta: 0,
      leveledUp: false,
      newLevel: level,
      previousLevel: level,
      newlyUnlocked: [],
    };
  }

  const prevAchievements = new Set(
    evaluateAchievements(state, todayKey)
      .filter((a) => a.unlocked)
      .map((a) => a.id)
  );
  const previousLevel = getLevelInfo(state.totalXp).level;
  const wasCompleted = Boolean(targetHabit.history[todayKey]);
  const completedNow = !wasCompleted;
  const xpAmount = getHabitXp(targetHabit);
  const xpDelta = completedNow ? xpAmount : -xpAmount;

  const nextHabits = state.habits.map((habit) => {
    if (habit.id !== habitId) return habit;
    const nextHistory = { ...habit.history };
    if (completedNow) {
      nextHistory[todayKey] = true;
    } else {
      delete nextHistory[todayKey];
    }
    const activeStreak = calculateStreak(nextHistory, todayKey);
    return {
      ...habit,
      history: nextHistory,
      longestStreak: Math.max(habit.longestStreak || 0, activeStreak),
    };
  });

  const nextTotalXp = Math.max(0, state.totalXp + xpDelta);
  const nextTotalCheckIns = Math.max(0, state.totalCheckIns + (completedNow ? 1 : -1));

  const nextState: AppState = {
    ...state,
    habits: nextHabits,
    totalXp: nextTotalXp,
    totalCheckIns: nextTotalCheckIns,
    lastActiveDate: todayKey,
  };

  const newLevel = getLevelInfo(nextTotalXp).level;
  const leveledUp = completedNow && newLevel > previousLevel;
  const newlyUnlocked = completedNow
    ? evaluateAchievements(nextState, todayKey).filter(
        (a) => a.unlocked && !prevAchievements.has(a.id)
      )
    : [];

  return {
    nextState,
    completedNow,
    xpDelta,
    leveledUp,
    newLevel,
    previousLevel,
    newlyUnlocked,
  };
}

export interface NewHabitInput {
  name: string;
  category: HabitCategory;
  difficulty: HabitDifficulty;
  emoji: string;
  timeOfDay?: TimeOfDaySection;
}

export function validateNewHabit(input: NewHabitInput): string | null {
  const trimmed = input.name.trim();
  if (!trimmed) {
    return 'Please enter a habit name.';
  }
  if (trimmed.length > 60) {
    return 'Habit name must be 60 characters or fewer.';
  }
  if (!HABIT_CATEGORIES.includes(input.category)) {
    return 'Please select a valid category.';
  }
  if (!HABIT_DIFFICULTIES.includes(input.difficulty)) {
    return 'Please select a valid difficulty.';
  }
  if (input.timeOfDay && !VALID_TIME_OF_DAY.includes(input.timeOfDay)) {
    return 'Please select a valid time of day section.';
  }
  return null;
}

/**
 * Creates the full-day 20-habit schedule (Morning -> Afternoon -> Evening -> Night & Midnight).
 * Every habit starts strictly uncompleted (history: {}, unverifiedHistory: {}, longestStreak: 0).
 */
export function createFullDayHabitTemplates(todayKey: string = getDateKey()): Habit[] {
  const make = (
    id: string,
    name: string,
    category: HabitCategory,
    difficulty: HabitDifficulty,
    xpReward: number,
    emoji: string,
    timeOfDay: TimeOfDaySection,
    expectedAction: string
  ): Habit => ({
    id,
    name,
    category,
    difficulty,
    xpReward,
    emoji,
    timeOfDay,
    expectedAction,
    history: {},
    unverifiedHistory: {},
    longestStreak: 0,
    createdAt: todayKey,
  });

  return [
    // 1. Morning (5:00 AM – 11:59 AM)
    make(
      'morning-make-bed',
      'Wake Up & Make Bed',
      'Health',
      'Easy',
      10,
      '🛏️',
      'morning',
      'Neatly made bed or straightening blankets and pillows clearly visible in good light.'
    ),
    make(
      'morning-water',
      'Drink Morning Water',
      'Health',
      'Easy',
      10,
      '💧',
      'morning',
      'Person holding or actively drinking from a clear glass or water bottle.'
    ),
    make(
      'morning-brush',
      'Freshen Up & Brush Teeth',
      'Health',
      'Easy',
      10,
      '🪥',
      'morning',
      'Brushing teeth or freshening up at the bathroom sink with toothbrush clearly visible.'
    ),
    make(
      'morning-workout',
      'Exercise / Gym / Pushups',
      'Fitness',
      'Hard',
      50,
      '🏋️',
      'morning',
      'Full-body exercise, pushups, gym training, or workout reps genuinely performed in clear light.'
    ),
    make(
      'morning-shower',
      'Shower & Get Ready',
      'Health',
      'Easy',
      10,
      '🚿',
      'morning',
      'Dressed and ready for the day or grooming/towel setup (fully clothed, no nudity).'
    ),
    make(
      'morning-breakfast',
      'Healthy Breakfast',
      'Health',
      'Medium',
      20,
      '🍳',
      'morning',
      'Plated healthy breakfast clearly visible on table while eating or ready to eat.'
    ),
    make(
      'morning-plan',
      "Plan Today's Top 3 Tasks",
      'Study',
      'Easy',
      15,
      '📝',
      'morning',
      'Written top 3 tasks in a notebook, planner, or todo app clearly legible.'
    ),

    // 2. Afternoon (12:00 PM – 4:59 PM)
    make(
      'afternoon-deep-work',
      'Deep Study / Focused Work Session',
      'Study',
      'Hard',
      50,
      '📚',
      'afternoon',
      'Open book, notes, laptop work, or IDE/editor actively being used at a study desk.'
    ),
    make(
      'afternoon-water',
      'Drink Afternoon Water',
      'Health',
      'Easy',
      10,
      '💧',
      'afternoon',
      'Person holding or actively drinking from a water bottle or clear glass.'
    ),
    make(
      'afternoon-lunch',
      'Nutritious Lunch',
      'Health',
      'Medium',
      20,
      '🥗',
      'afternoon',
      'Nutritious plated lunch clearly visible in frame while eating or ready to eat.'
    ),
    make(
      'afternoon-walk',
      'Short Post-Lunch Walk / Stretch',
      'Fitness',
      'Medium',
      20,
      '🚶',
      'afternoon',
      'Actively walking outdoors/indoors or performing stretching movements.'
    ),

    // 3. Evening (5:00 PM – 8:59 PM)
    make(
      'evening-workout',
      'Evening Workout / Outdoor Walk / Sports',
      'Fitness',
      'Medium',
      30,
      '🏃',
      'evening',
      'Outdoor walk, evening workout, or sports activity clearly in motion.'
    ),
    make(
      'evening-water',
      'Drink Evening Water',
      'Health',
      'Easy',
      10,
      '💧',
      'evening',
      'Person holding or actively drinking from a glass or bottle of water.'
    ),
    make(
      'evening-dinner',
      'Healthy Dinner',
      'Health',
      'Medium',
      20,
      '🍽️',
      'evening',
      'Healthy plated dinner clearly visible while eating or ready to eat.'
    ),
    make(
      'evening-tidy',
      'Tidy Up Room / Desk',
      'Custom',
      'Easy',
      15,
      '🧹',
      'evening',
      'Organized room/desk surface or actively tidying up clutter and putting items away.'
    ),
    make(
      'evening-family',
      'Family / Friends Quality Time',
      'Custom',
      'Easy',
      15,
      '🤝',
      'evening',
      'Genuine social moment spending quality time with family or friends (chat, meal, or game).'
    ),

    // 4. Night & Midnight Routine (9:00 PM – 12:00 AM)
    make(
      'night-skincare',
      'Brush Teeth & Night Skincare',
      'Health',
      'Easy',
      10,
      '🧴',
      'night',
      'Brushing teeth or applying night skincare at the bathroom sink/mirror.'
    ),
    make(
      'night-read',
      'Read a Book / Journal / Review Day',
      'Study',
      'Medium',
      25,
      '📖',
      'night',
      'Open physical book, e-reader, or journal notebook clearly lit and actively in use.'
    ),
    make(
      'night-no-phone',
      'Put Phone Away (No Screens Before Bed)',
      'Health',
      'Hard',
      40,
      '📵',
      'night',
      'Placing phone face-down, on a charger away from bed, or inside a drawer.'
    ),
    make(
      'night-sleep',
      'Go to Sleep on Time',
      'Health',
      'Hard',
      40,
      '😴',
      'night',
      'Calm, dimly lit bedroom/bedside ready for sleep with lights low and phone put away.'
    ),
  ];
}

export function createSeedState(todayKey: string = getDateKey()): AppState {
  return {
    habits: createFullDayHabitTemplates(todayKey),
    totalXp: 0,
    totalCheckIns: 0,
    proofs: [],
    strictMode: true,
    coachHistory: [],
    lastActiveDate: todayKey,
    trialStartDate: todayKey,
    unlockedDays: [],
    dailyAiProofLimit: DEFAULT_DAILY_AI_PROOF_LIMIT,
    aiProofUsage: {},
  };
}

export const PREVIEW_RESET_KEY = 'streakxp_preview_reset_v3';

export function isPreviewEnvironment(): boolean {
  const isDev =
    typeof import.meta !== 'undefined' &&
    Boolean((import.meta as { env?: { DEV?: boolean } }).env?.DEV);
  if (isDev) return true;
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname.toLowerCase();
  // Allow dev testing controls only inside the dedicated dev preview host, never on shared/prod builds
  return host.startsWith('ais-dev-');
}

/**
 * Produces a clean reset state with XP = 0, Level = 1, streak = 0,
 * completedToday = false, and no checkmarks/badges/proofs completed.
 * Preserves existing habit templates when provided; otherwise uses the full-day 20-habit schedule.
 */
export function createPreviewResetState(
  todayKey: string = getDateKey(),
  existingHabits?: Habit[]
): AppState {
  const sourceHabits =
    existingHabits && existingHabits.length > 0
      ? existingHabits
      : createFullDayHabitTemplates(todayKey);

  const cleanHabits: Habit[] = sourceHabits.map((habit) => ({
    ...habit,
    timeOfDay: inferTimeOfDay(habit),
    history: {},
    unverifiedHistory: {},
    longestStreak: 0,
    createdAt: habit.createdAt || todayKey,
  }));

  return {
    habits: cleanHabits,
    totalXp: 0,
    totalCheckIns: 0,
    proofs: [],
    strictMode: true,
    coachHistory: [],
    lastActiveDate: todayKey,
    trialStartDate: todayKey,
    unlockedDays: [],
    dailyAiProofLimit: DEFAULT_DAILY_AI_PROOF_LIMIT,
    aiProofUsage: {},
  };
}

function sanitizeBooleanHistory(raw: unknown): Record<string, boolean> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const result: Record<string, boolean> = {};
  for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(key) && val === true) {
      result[key] = true;
    }
  }
  return result;
}

function normalizeLoadedHabits(rawHabits: unknown[], todayKey: string): Habit[] {
  const normalized: Habit[] = [];
  for (const item of rawHabits.slice(0, 100)) {
    if (!item || typeof item !== 'object') continue;
    const h = item as Partial<Habit>;
    const id = typeof h.id === 'string' && h.id.trim().length > 0 ? h.id.trim().slice(0, 80) : '';
    const name = typeof h.name === 'string' && h.name.trim().length > 0 ? h.name.trim().slice(0, 80) : '';
    if (!id || !name) continue;
    const category: HabitCategory =
      h.category && HABIT_CATEGORIES.includes(h.category) ? h.category : 'Custom';
    const difficulty: HabitDifficulty =
      h.difficulty && HABIT_DIFFICULTIES.includes(h.difficulty) ? h.difficulty : 'Medium';
    const xpReward =
      typeof h.xpReward === 'number' && Number.isFinite(h.xpReward) && h.xpReward > 0
        ? Math.min(200, Math.round(h.xpReward))
        : undefined;
    normalized.push({
      id,
      name,
      category,
      difficulty,
      xpReward,
      emoji: typeof h.emoji === 'string' && h.emoji.length > 0 ? h.emoji.slice(0, 8) : '✅',
      timeOfDay: inferTimeOfDay({ timeOfDay: h.timeOfDay, name }),
      expectedAction:
        typeof h.expectedAction === 'string' ? h.expectedAction.trim().slice(0, 260) : undefined,
      history: sanitizeBooleanHistory(h.history),
      unverifiedHistory: sanitizeBooleanHistory(h.unverifiedHistory),
      longestStreak:
        typeof h.longestStreak === 'number' && Number.isFinite(h.longestStreak)
          ? Math.max(0, Math.min(3650, Math.floor(h.longestStreak)))
          : 0,
      createdAt:
        typeof h.createdAt === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(h.createdAt)
          ? h.createdAt
          : todayKey,
    });
  }
  return normalized;
}

function normalizeLoadedProofs(rawProofs: unknown): ProofRecord[] {
  if (!Array.isArray(rawProofs)) return [];
  return rawProofs
    .slice(0, MAX_STORED_PROOFS)
    .filter((item): item is ProofRecord => Boolean(item && typeof item === 'object'))
    .map((proof) => ({
      ...proof,
      thumbnailDataUrl:
        typeof proof.thumbnailDataUrl === 'string' &&
        proof.thumbnailDataUrl.startsWith('data:image/')
          ? proof.thumbnailDataUrl
          : '',
      status: 'APPROVED' as const,
      bonusXp:
        typeof proof.bonusXp === 'number' && Number.isFinite(proof.bonusXp)
          ? Math.max(0, Math.min(20, Math.round(proof.bonusXp)))
          : 0,
      baseXp:
        typeof proof.baseXp === 'number' && Number.isFinite(proof.baseXp)
          ? Math.max(0, Math.min(200, Math.round(proof.baseXp)))
          : 0,
      confidence:
        typeof proof.confidence === 'number' && Number.isFinite(proof.confidence)
          ? Math.max(0, Math.min(100, Math.round(proof.confidence)))
          : 0,
    }));
}

export function loadStateFromStorage(
  todayKey: string = getDateKey(),
  options?: { isPreview?: boolean }
): AppState {
  const inPreview = options?.isPreview ?? isPreviewEnvironment();

  if (typeof window === 'undefined') {
    return inPreview ? createPreviewResetState(todayKey) : createSeedState(todayKey);
  }
  try {
    if (inPreview && window.localStorage.getItem(PREVIEW_RESET_KEY) !== '1') {
      const resetState = createPreviewResetState(todayKey);
      window.localStorage.setItem(PREVIEW_RESET_KEY, '1');
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(resetState));
      return resetState;
    }

    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return inPreview ? createPreviewResetState(todayKey) : createSeedState(todayKey);
    }
    const parsed = JSON.parse(raw) as Partial<AppState>;
    if (!Array.isArray(parsed.habits) || typeof parsed.totalXp !== 'number') {
      return inPreview ? createPreviewResetState(todayKey) : createSeedState(todayKey);
    }
    return {
      habits: normalizeLoadedHabits(parsed.habits, todayKey),
      totalXp: Math.max(0, Math.min(1_000_000, Math.floor(parsed.totalXp))),
      totalCheckIns:
        typeof parsed.totalCheckIns === 'number' && Number.isFinite(parsed.totalCheckIns)
          ? Math.max(0, Math.min(100_000, Math.floor(parsed.totalCheckIns)))
          : 0,
      proofs: normalizeLoadedProofs(parsed.proofs),
      strictMode: typeof parsed.strictMode === 'boolean' ? parsed.strictMode : true,
      coachHistory: Array.isArray(parsed.coachHistory) ? parsed.coachHistory.slice(0, 20) : [],
      lastActiveDate: typeof parsed.lastActiveDate === 'string' ? parsed.lastActiveDate : todayKey,
      trialStartDate:
        typeof parsed.trialStartDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(parsed.trialStartDate)
          ? parsed.trialStartDate
          : todayKey,
      unlockedDays: Array.isArray(parsed.unlockedDays)
        ? parsed.unlockedDays.filter((d): d is string => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d))
        : [],
      dailyAiProofLimit:
        typeof parsed.dailyAiProofLimit === 'number' &&
        Number.isFinite(parsed.dailyAiProofLimit) &&
        parsed.dailyAiProofLimit >= 0
          ? Math.min(100, Math.floor(parsed.dailyAiProofLimit))
          : DEFAULT_DAILY_AI_PROOF_LIMIT,
      aiProofUsage:
        parsed.aiProofUsage && typeof parsed.aiProofUsage === 'object' && !Array.isArray(parsed.aiProofUsage)
          ? (parsed.aiProofUsage as Record<string, number>)
          : {},
    };
  } catch {
    return inPreview ? createPreviewResetState(todayKey) : createSeedState(todayKey);
  }
}

export function saveStateToStorage(state: AppState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

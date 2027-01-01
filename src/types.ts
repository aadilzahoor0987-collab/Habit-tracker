export type HabitCategory = 'Study' | 'Fitness' | 'Coding' | 'Health' | 'Custom';

export type HabitDifficulty = 'Easy' | 'Medium' | 'Hard';

export type AppTab = 'today' | 'proofs' | 'stats' | 'achievements';

export type CoachTone = 'motivational' | 'hinglish_roast';

export type TimeOfDaySection = 'morning' | 'afternoon' | 'evening' | 'night';

export interface Habit {
  id: string;
  name: string;
  category: HabitCategory;
  difficulty: HabitDifficulty;
  emoji: string;
  /** Time-of-day section used to group the daily schedule */
  timeOfDay: TimeOfDaySection;
  /** Optional explicit XP reward (overrides default difficulty XP when set) */
  xpReward?: number;
  /** Specific expected visual proof description passed to the AI verifier */
  expectedAction?: string;
  /** Map of YYYY-MM-DD local date keys -> verified completion boolean */
  history: Record<string, boolean>;
  /** Map of YYYY-MM-DD local date keys -> unverified completion (0 XP, Strict Mode OFF) */
  unverifiedHistory?: Record<string, boolean>;
  longestStreak: number;
  createdAt: string;
}

export type ProofStatus = 'APPROVED' | 'RECAPTURE' | 'HABIT_MISMATCH';

export interface ProofVerdict {
  status: ProofStatus;
  approved: boolean;
  confidence: number;
  reason: string;
  bonusXp: number;
}

export interface ProofRecord {
  id: string;
  habitId: string;
  habitName: string;
  habitEmoji: string;
  category: HabitCategory;
  dateKey: string;
  verifiedAt: string;
  thumbnailDataUrl: string;
  durationSeconds: number;
  source: 'recorded' | 'uploaded';
  status?: ProofStatus;
  confidence: number;
  reason: string;
  baseXp: number;
  bonusXp: number;
}

export interface CoachCheckIn {
  dateKey: string;
  tone: CoachTone;
  message: string;
  createdAt: string;
}

export interface AppState {
  habits: Habit[];
  totalXp: number;
  totalCheckIns: number;
  proofs: ProofRecord[];
  strictMode: boolean;
  coachHistory: CoachCheckIn[];
  lastActiveDate: string;
  /** Maximum AI video-proof verification calls allowed per day */
  dailyAiProofLimit: number;
  /** Map of local YYYY-MM-DD keys -> number of AI proof verifications consumed */
  aiProofUsage: Record<string, number>;
}

export interface AchievementStatus {
  id: string;
  title: string;
  description: string;
  icon: string;
  accent: 'emerald' | 'violet' | 'amber';
  unlocked: boolean;
  progress: number;
  target: number;
}

export interface DayChartDatum {
  dateKey: string;
  dayLabel: string;
  completed: number;
  total: number;
  percentage: number;
  isToday: boolean;
}

export type AppMode = 'habit' | 'study';

export type StudySessionStatus = 'completed' | 'interrupted';

export interface StudySession {
  id: string;
  durationMinutes: number;
  durationSeconds?: number;
  plannedMinutes?: number;
  status: StudySessionStatus;
  dateKey: string;
  startedAt?: string;
  completedAt: string;
  note?: string;
  synced?: boolean;
}

export interface ActiveFocusSession {
  sessionId: string;
  plannedMinutes: number;
  remainingSeconds: number;
  elapsedSeconds: number;
  startedAt: string;
  lastTickAt: string;
  note?: string;
  isRunning: boolean;
}

export interface StudyState {
  dailyGoalMinutes: number;
  sessions: StudySession[];
  totalStudyMinutes: number;
  lastActiveDate: string;
  screenTimeByDate?: Record<string, number>;
}

export interface StudyDayChartDatum {
  dateKey: string;
  dayLabel: string;
  minutes: number;
  goalMinutes: number;
  percentage: number;
  isToday: boolean;
}


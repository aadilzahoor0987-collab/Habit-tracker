import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Award, Cpu, Plus, Settings, ShieldAlert, ShieldCheck, Trophy, X } from 'lucide-react';
import type {
  AppMode,
  AppState,
  AppTab,
  CoachCheckIn,
  Habit,
  HabitCategory,
  HabitDifficulty,
  ProofVerdict,
  StudyState,
  TimeOfDaySection,
} from './types';
import {
  calculateLongestStreakEver,
  completeHabitWithProof,
  createPreviewResetState,
  evaluateAchievements,
  getCompletionStats,
  getCurrentTimeOfDaySection,
  getDailyXpSummary,
  getDateKey,
  getExpectedProofAction,
  getHabitXp,
  getLevelInfo,
  isPreviewEnvironment,
  loadStateFromStorage,
  markHabitUnverified,
  saveStateToStorage,
  TIME_OF_DAY_SECTIONS,
  undoUnverifiedHabit,
} from './utils/gamification';
import {
  consumeAiProofQuota,
  getAiProofQuota,
  resetAiProofQuotaToday,
  simulateQuotaReached,
} from './utils/trialGate';
import { TopBar } from './components/TopBar';
import { BottomNav } from './components/BottomNav';
import { DashboardSummaryStrip } from './components/DashboardSummaryStrip';
import { PlayerStatsCard } from './components/PlayerStatsCard';
import { HabitCard } from './components/HabitCard';
import { TimeOfDaySectionGroup } from './components/TimeOfDaySectionGroup';
import { AiCoachCard } from './components/AiCoachCard';
import { AddHabitModal } from './components/AddHabitModal';
import { ProofVerificationModal } from './components/ProofVerificationModal';
import { ProofVaultView } from './components/ProofVaultView';
import { SettingsModal } from './components/SettingsModal';
import { StatsView } from './components/StatsView';
import { AchievementsView } from './components/AchievementsView';
import {
  deleteStudySession,
  evaluateStudyAchievements,
  loadAppModeFromStorage,
  loadStudyStateFromStorage,
  loadStudySyncQueue,
  logStudySession,
  markStudySessionSynced,
  saveAppModeToStorage,
  saveStudyStateToStorage,
  saveStudySyncQueue,
  updateStudyDailyGoal,
} from './utils/study';
import {
  enqueueStudySyncItem,
  getSyncRetryDelayMs,
  MAX_SYNC_RETRIES,
  removeStudySyncItem,
  shouldRetrySyncStatus,
  type StudySyncQueueItem,
  type SyncStudySessionPayload,
} from './utils/studySync';
import { ConfettiBurst, type ConfettiEvent } from './components/ConfettiBurst';
import {
  StudyWorkspaceView,
  type CommitStudySessionInput,
} from './components/StudyWorkspaceView';

type HabitFilter = 'all' | 'pending' | 'done';

interface ToastBanner {
  id: number;
  title: string;
  subtitle: string;
  variant: 'levelup' | 'achievement' | 'verified';
}

export default function App() {
  const todayKey = useMemo(() => getDateKey(), []);
  const todayLabel = useMemo(() => {
    const [y, m, d] = todayKey.split('-').map(Number);
    return new Date(y, m - 1, d).toLocaleDateString('en-US', {
      weekday: 'long',
      month: 'short',
      day: 'numeric',
    });
  }, [todayKey]);

  const isPreview = useMemo(() => isPreviewEnvironment(), []);
  const [mode, setMode] = useState<AppMode>(() => loadAppModeFromStorage());
  const [state, setState] = useState<AppState>(() =>
    loadStateFromStorage(todayKey, { isPreview })
  );
  const [studyState, setStudyState] = useState<StudyState>(() =>
    loadStudyStateFromStorage(todayKey)
  );
  const [activeTab, setActiveTab] = useState<AppTab>('today');
  const [filter, setFilter] = useState<HabitFilter>('all');
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [addModalTimeOfDay, setAddModalTimeOfDay] = useState<TimeOfDaySection>('morning');
  const [expandedSections, setExpandedSections] = useState<Record<TimeOfDaySection, boolean>>({
    morning: true,
    afternoon: true,
    evening: true,
    night: true,
  });
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [proofTargetHabitId, setProofTargetHabitId] = useState<string | null>(null);
  const [sessionVideoUrls, setSessionVideoUrls] = useState<Record<string, string>>({});
  const [confettiEvent, setConfettiEvent] = useState<ConfettiEvent | null>(null);
  const [toast, setToast] = useState<ToastBanner | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const eventCounterRef = useRef(0);
  const sessionUrlsRef = useRef<Record<string, string>>({});

  // Persist habit state automatically to localStorage
  useEffect(() => {
    saveStateToStorage(state);
  }, [state]);

  // Persist Study mode and isolated Study state in separate localStorage keys
  useEffect(() => {
    saveAppModeToStorage(mode);
  }, [mode]);

  useEffect(() => {
    saveStudyStateToStorage(studyState);
  }, [studyState]);

  // Revoke any in-memory session video URLs when app unmounts
  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      Object.values(sessionUrlsRef.current).forEach((url) => URL.revokeObjectURL(url));
    };
  }, []);

  const showToast = useCallback((banner: Omit<ToastBanner, 'id'>) => {
    eventCounterRef.current += 1;
    setToast({ ...banner, id: eventCounterRef.current });
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 4200);
  }, []);

  const levelInfo = useMemo(() => getLevelInfo(state.totalXp), [state.totalXp]);
  const completionStats = useMemo(
    () => getCompletionStats(state.habits, todayKey),
    [state.habits, todayKey]
  );
  const longestStreak = useMemo(
    () => calculateLongestStreakEver(state.habits, todayKey),
    [state.habits, todayKey]
  );
  const achievements = useMemo(
    () => evaluateAchievements(state, todayKey),
    [state, todayKey]
  );
  const aiQuota = useMemo(
    () => getAiProofQuota(state, todayKey),
    [state, todayKey]
  );

  const proofTargetHabit: Habit | null = useMemo(
    () => state.habits.find((h) => h.id === proofTargetHabitId) ?? null,
    [state.habits, proofTargetHabitId]
  );

  const filteredHabits = useMemo(() => {
    if (filter === 'pending') {
      return state.habits.filter((h) => !h.history[todayKey]);
    }
    if (filter === 'done') {
      return state.habits.filter((h) => Boolean(h.history[todayKey]));
    }
    return state.habits;
  }, [state.habits, filter, todayKey]);

  const currentSectionId = useMemo(() => getCurrentTimeOfDaySection(), []);
  const dailyXpSummary = useMemo(
    () => getDailyXpSummary(state.habits, todayKey),
    [state.habits, todayKey]
  );

  const sectionsWithHabits = useMemo(
    () =>
      TIME_OF_DAY_SECTIONS.map((section) => {
        const allInSection = state.habits.filter((h) => h.timeOfDay === section.id);
        const visibleInSection = filteredHabits.filter((h) => h.timeOfDay === section.id);
        const completedInSection = allInSection.filter((h) => Boolean(h.history[todayKey])).length;
        const totalXpInSection = allInSection.reduce((sum, h) => sum + getHabitXp(h), 0);
        return {
          section,
          allCount: allInSection.length,
          completedCount: completedInSection,
          totalXp: totalXpInSection,
          visibleHabits: visibleInSection,
        };
      }),
    [state.habits, filteredHabits, todayKey]
  );

  const currentSectionBundle = useMemo(
    () =>
      sectionsWithHabits.find((entry) => entry.section.id === currentSectionId) ??
      sectionsWithHabits[0],
    [sectionsWithHabits, currentSectionId]
  );

  const allExpanded = useMemo(
    () => TIME_OF_DAY_SECTIONS.every((s) => expandedSections[s.id]),
    [expandedSections]
  );

  const handleToggleSection = useCallback((sectionId: TimeOfDaySection) => {
    setExpandedSections((prev) => ({ ...prev, [sectionId]: !prev[sectionId] }));
  }, []);

  const handleJumpToSection = useCallback((sectionId: TimeOfDaySection) => {
    setFilter('all');
    setExpandedSections((prev) => ({ ...prev, [sectionId]: true }));
    window.setTimeout(() => {
      document.getElementById(`section-${sectionId}`)?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
    }, 60);
  }, []);

  const handleToggleAllSections = useCallback(() => {
    setExpandedSections((prev) => {
      const nextValue = !TIME_OF_DAY_SECTIONS.every((s) => prev[s.id]);
      return {
        morning: nextValue,
        afternoon: nextValue,
        evening: nextValue,
        night: nextValue,
      };
    });
  }, []);

  const handleOpenAddModal = useCallback((sectionId: TimeOfDaySection = 'morning') => {
    setAddModalTimeOfDay(sectionId);
    setIsAddModalOpen(true);
  }, []);

  const handleProofVerified = useCallback(
    (payload: {
      habitId: string;
      verdict: ProofVerdict;
      thumbnailDataUrl: string;
      durationSeconds: number;
      source: 'recorded' | 'uploaded';
      videoBlob: Blob;
    }) => {
      const proofId = `proof-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const result = completeHabitWithProof(
        state,
        payload.habitId,
        payload.verdict,
        {
          proofId,
          thumbnailDataUrl: payload.thumbnailDataUrl,
          durationSeconds: payload.durationSeconds,
          source: payload.source,
        },
        todayKey
      );

      if (!result.approved || !result.proofRecord) return;

      const videoUrl = URL.createObjectURL(payload.videoBlob);
      sessionUrlsRef.current = { ...sessionUrlsRef.current, [proofId]: videoUrl };
      setSessionVideoUrls((prev) => ({ ...prev, [proofId]: videoUrl }));
      setState(result.nextState);

      eventCounterRef.current += 1;
      setConfettiEvent({
        id: eventCounterRef.current,
        x: window.innerWidth / 2,
        y: window.innerHeight * 0.28,
        variant: result.leveledUp ? 'levelup' : 'check',
      });

      if (result.leveledUp) {
        showToast({
          title: `Level Up! You reached Level ${result.newLevel}`,
          subtitle:
            result.newlyUnlocked.length > 0
              ? `Verified +${result.totalAwardedXp} XP · Unlocked: ${result.newlyUnlocked.map((a) => a.title).join(', ')}`
              : `Verified proof awarded +${result.totalAwardedXp} XP.`,
          variant: 'levelup',
        });
      } else if (result.newlyUnlocked.length > 0) {
        showToast({
          title: `Badge Unlocked: ${result.newlyUnlocked[0].title}`,
          subtitle: `Verified proof awarded +${result.totalAwardedXp} XP.`,
          variant: 'achievement',
        });
      } else if (result.totalAwardedXp > 0) {
        showToast({
          title: `Proof Verified (+${result.totalAwardedXp} XP)`,
          subtitle:
            result.bonusXp > 0
              ? `Base +${result.baseXp} XP + AI Bonus +${result.bonusXp} XP saved to Proof Vault.`
              : 'Saved to your Proof Vault.',
          variant: 'verified',
        });
      }
    },
    [state, todayKey, showToast]
  );

  const handleMarkUnverified = useCallback(
    (habitId: string) => {
      setState((prev) => markHabitUnverified(prev, habitId, todayKey));
    },
    [todayKey]
  );

  const handleUndoUnverified = useCallback(
    (habitId: string) => {
      setState((prev) => undoUnverifiedHabit(prev, habitId, todayKey));
    },
    [todayKey]
  );

  const handleToggleStrictMode = useCallback((next: boolean) => {
    setState((prev) => ({ ...prev, strictMode: next }));
  }, []);

  const handleOpenProof = useCallback((habit: Habit) => {
    setProofTargetHabitId(habit.id);
  }, []);

  const handleConsumeAiQuota = useCallback(() => {
    setState((prev) => consumeAiProofQuota(prev, todayKey));
  }, [todayKey]);

  const handleDisableStrictModeAndLog = useCallback(
    (habitId: string) => {
      setState((prev) => {
        const relaxed = prev.strictMode ? { ...prev, strictMode: false } : prev;
        return markHabitUnverified(relaxed, habitId, todayKey);
      });
      showToast({
        title: 'Logged as Unverified (0 XP)',
        subtitle: 'Strict Mode is OFF so you can keep tracking without AI proof.',
        variant: 'verified',
      });
    },
    [todayKey, showToast]
  );

  const handleSimulateQuotaReached = useCallback(() => {
    setState((prev) => simulateQuotaReached(prev, todayKey));
    setIsSettingsOpen(false);
    showToast({
      title: `Simulated ${aiQuota.limit}/${aiQuota.limit} AI proof limit`,
      subtitle: 'Tap any habit to see the budget guardrail and 0 XP fallback.',
      variant: 'verified',
    });
  }, [todayKey, aiQuota.limit, showToast]);

  const handleResetAiProofQuota = useCallback(() => {
    setState((prev) => resetAiProofQuotaToday(prev, todayKey));
    setIsSettingsOpen(false);
    showToast({
      title: 'AI proof quota reset',
      subtitle: `0 / ${aiQuota.limit} AI proofs used today.`,
      variant: 'verified',
    });
  }, [todayKey, aiQuota.limit, showToast]);

  const handleResetPreviewHabits = useCallback(() => {
    Object.values(sessionUrlsRef.current).forEach((url) => URL.revokeObjectURL(url));
    sessionUrlsRef.current = {};
    setSessionVideoUrls({});
    setState((prev) => createPreviewResetState(todayKey, prev.habits));
    setFilter('all');
    setIsSettingsOpen(false);
    showToast({
      title: 'Preview habits reset',
      subtitle: 'All tasks are incomplete, Level 1, 0 XP, and 0/5 AI proofs.',
      variant: 'verified',
    });
  }, [todayKey, showToast]);

  const handleCreateHabit = useCallback(
    (input: {
      name: string;
      category: HabitCategory;
      difficulty: HabitDifficulty;
      emoji: string;
      timeOfDay: TimeOfDaySection;
    }) => {
      const id =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? `habit-${crypto.randomUUID()}`
          : `habit-${Date.now()}`;

      setState((prev) => ({
        ...prev,
        habits: [
          ...prev.habits,
          {
            id,
            name: input.name,
            category: input.category,
            difficulty: input.difficulty,
            emoji: input.emoji,
            timeOfDay: input.timeOfDay,
            expectedAction: getExpectedProofAction({
              name: input.name,
              category: input.category,
            }),
            history: {},
            unverifiedHistory: {},
            longestStreak: 0,
            createdAt: todayKey,
          },
        ],
      }));
      setExpandedSections((prev) => ({ ...prev, [input.timeOfDay]: true }));
      setActiveTab('today');
      if (filter === 'done') setFilter('all');
    },
    [todayKey, filter]
  );

  const handleDeleteHabit = useCallback((habitId: string) => {
    setState((prev) => ({
      ...prev,
      habits: prev.habits.filter((h) => h.id !== habitId),
    }));
  }, []);

  const handleSaveCheckIn = useCallback((checkIn: CoachCheckIn) => {
    setState((prev) => ({
      ...prev,
      coachHistory: [checkIn, ...prev.coachHistory].slice(0, 20),
    }));
  }, []);

  const studyAchievements = useMemo(
    () => evaluateStudyAchievements(studyState, todayKey),
    [studyState, todayKey]
  );

  const handleSelectTab = useCallback(
    (tab: AppTab) => {
      if (mode === 'study' && tab === 'proofs') {
        setActiveTab('stats');
        window.scrollTo({ top: 0 });
        return;
      }
      setActiveTab(tab);
      window.scrollTo({ top: 0 });
    },
    [mode]
  );

  const handleToggleMode = useCallback(() => {
    setMode((prev) => {
      const next: AppMode = prev === 'study' ? 'habit' : 'study';
      if (next === 'study') {
        setActiveTab((tab) => (tab === 'proofs' ? 'stats' : tab));
      }
      return next;
    });
    window.scrollTo({ top: 0 });
  }, []);

  const syncQueueRef = useRef<StudySyncQueueItem[]>(loadStudySyncQueue());
  const syncTimerRef = useRef<number | null>(null);
  const flushingRef = useRef(false);

  const flushStudySyncQueue = useCallback(async () => {
    if (flushingRef.current) return;
    if (syncQueueRef.current.length === 0) return;
    flushingRef.current = true;

    try {
      const now = Date.now();
      let queue = [...syncQueueRef.current];
      let earliestNextRetry = Infinity;

      for (const item of [...queue]) {
        if (item.nextRetryAt > now) {
          earliestNextRetry = Math.min(earliestNextRetry, item.nextRetryAt);
          continue;
        }
        try {
          const response = await fetch('/api/study/sessions', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(item.payload),
          });

          if (response.ok) {
            queue = removeStudySyncItem(queue, item.payload.sessionId);
            setStudyState((prev) => markStudySessionSynced(prev, item.payload.sessionId));
            continue;
          }

          if (!shouldRetrySyncStatus(response.status) || item.attempts >= MAX_SYNC_RETRIES) {
            queue = removeStudySyncItem(queue, item.payload.sessionId);
            continue;
          }

          const delay = getSyncRetryDelayMs(item.attempts, response.headers.get('Retry-After'));
          const nextAt = Date.now() + delay;
          earliestNextRetry = Math.min(earliestNextRetry, nextAt);
          queue = queue.map((q) =>
            q.payload.sessionId === item.payload.sessionId
              ? { ...q, attempts: q.attempts + 1, nextRetryAt: nextAt }
              : q
          );
        } catch {
          if (item.attempts >= MAX_SYNC_RETRIES) {
            queue = removeStudySyncItem(queue, item.payload.sessionId);
            continue;
          }
          const delay = getSyncRetryDelayMs(item.attempts);
          const nextAt = Date.now() + delay;
          earliestNextRetry = Math.min(earliestNextRetry, nextAt);
          queue = queue.map((q) =>
            q.payload.sessionId === item.payload.sessionId
              ? { ...q, attempts: q.attempts + 1, nextRetryAt: nextAt }
              : q
          );
        }
      }

      syncQueueRef.current = queue;
      saveStudySyncQueue(queue);

      if (syncTimerRef.current !== null) {
        window.clearTimeout(syncTimerRef.current);
        syncTimerRef.current = null;
      }
      if (Number.isFinite(earliestNextRetry)) {
        const waitMs = Math.max(500, earliestNextRetry - Date.now());
        syncTimerRef.current = window.setTimeout(() => {
          void flushStudySyncQueue();
        }, waitMs);
      }
    } finally {
      flushingRef.current = false;
    }
  }, []);

  // Flush queued failed syncs on mount and whenever network reconnects
  useEffect(() => {
    void flushStudySyncQueue();
    const onOnline = () => {
      syncQueueRef.current = syncQueueRef.current.map((item) => ({
        ...item,
        nextRetryAt: 0,
      }));
      saveStudySyncQueue(syncQueueRef.current);
      void flushStudySyncQueue();
    };
    window.addEventListener('online', onOnline);
    return () => {
      window.removeEventListener('online', onOnline);
      if (syncTimerRef.current !== null) {
        window.clearTimeout(syncTimerRef.current);
        syncTimerRef.current = null;
      }
    };
  }, [flushStudySyncQueue]);

  const handleCommitStudySession = useCallback(
    (input: CommitStudySessionInput) => {
      setStudyState((prev) => {
        const next = logStudySession(prev, input, todayKey);
        saveStudyStateToStorage(next);
        const beforeUnlocked = new Set(
          evaluateStudyAchievements(prev, todayKey)
            .filter((a) => a.unlocked)
            .map((a) => a.id)
        );
        const newBadge = evaluateStudyAchievements(next, todayKey).find(
          (a) => a.unlocked && !beforeUnlocked.has(a.id)
        );
        if (newBadge) {
          showToast({
            title: `Study Badge: ${newBadge.title}`,
            subtitle: newBadge.description,
            variant: 'achievement',
          });
        }
        return next;
      });

      const syncPayload: SyncStudySessionPayload = {
        sessionId: input.sessionId,
        status: input.status,
        durationMinutes: input.durationMinutes,
        durationSeconds: input.durationSeconds,
        plannedMinutes: input.plannedMinutes,
        dateKey: todayKey,
        startedAt: input.startedAt,
        completedAt: input.completedAt,
        ...(input.note ? { note: input.note } : {}),
      };
      syncQueueRef.current = enqueueStudySyncItem(syncQueueRef.current, syncPayload, 0);
      saveStudySyncQueue(syncQueueRef.current);
      void flushStudySyncQueue();
    },
    [todayKey, showToast, flushStudySyncQueue]
  );

  const handleDeleteStudySession = useCallback((sessionId: string) => {
    setStudyState((prev) => deleteStudySession(prev, sessionId));
    syncQueueRef.current = removeStudySyncItem(syncQueueRef.current, sessionId);
    saveStudySyncQueue(syncQueueRef.current);
    void fetch(`/api/study/sessions/${encodeURIComponent(sessionId)}`, {
      method: 'DELETE',
    }).catch(() => {
      // Safe best-effort backend cleanup
    });
  }, []);

  const handleUpdateStudyDailyGoal = useCallback((minutes: number) => {
    setStudyState((prev) => updateStudyDailyGoal(prev, minutes));
  }, []);

  const handleTopBarPrimaryAction = useCallback(() => {
    if (mode === 'study') return;
    handleOpenAddModal('morning');
  }, [mode, handleOpenAddModal]);

  const pendingCount = completionStats.totalCount - completionStats.completedCount;
  const latestCheckIn = state.coachHistory[0] ?? null;

  return (
    <div className={`min-h-dvh text-[#F8FAFC] ${mode === 'study' ? 'study-obsidian-bg' : ''}`}>
      <ConfettiBurst event={confettiEvent} />

      <TopBar
        mode={mode}
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        onPrimaryAction={handleTopBarPrimaryAction}
      />

      {/* Celebratory Level-Up / Badge / Verified Toast */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          data-testid="celebration-toast"
          className={`animate-toast-in fixed left-1/2 top-[72px] z-50 w-[calc(100%-2rem)] max-w-md -translate-x-1/2 rounded-2xl border bg-[#191B26]/95 p-3.5 shadow-2xl backdrop-blur-md ${
            toast.variant === 'verified' ? 'border-emerald-400/35' : 'border-amber-400/35'
          }`}
        >
          <div className="flex items-start gap-3">
            <div
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                toast.variant === 'verified'
                  ? 'bg-emerald-500/20 text-emerald-300'
                  : 'bg-amber-500/20 text-amber-300'
              }`}
            >
              {toast.variant === 'levelup' ? (
                <Trophy className="h-5 w-5" aria-hidden="true" />
              ) : toast.variant === 'achievement' ? (
                <Award className="h-5 w-5" aria-hidden="true" />
              ) : (
                <ShieldCheck className="h-5 w-5" aria-hidden="true" />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <p className="font-display text-sm font-bold text-white">{toast.title}</p>
              <p className="mt-0.5 text-xs text-slate-300">{toast.subtitle}</p>
            </div>
            <button
              type="button"
              onClick={() => setToast(null)}
              aria-label="Dismiss notification"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-white/[0.06] hover:text-white"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      <main className="mx-auto max-w-6xl px-4 pb-28 pt-5 sm:px-6 sm:pt-7">
        {mode === 'study' && activeTab === 'today' && (
          <StudyWorkspaceView
            studyState={studyState}
            todayKey={todayKey}
            onCommitSession={handleCommitStudySession}
            onDeleteSession={handleDeleteStudySession}
            onUpdateDailyGoal={handleUpdateStudyDailyGoal}
          />
        )}

        {mode === 'habit' && activeTab === 'today' && (
          <div className="space-y-6">
            {/* Dashboard Hero Header */}
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.09em] text-emerald-300">
                  Daily Command Center
                </p>
                <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
                  Today’s Habits
                </h1>
                <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-slate-400">
                  <span>{todayLabel}</span>
                  <span className="text-slate-600" aria-hidden="true">
                    ·
                  </span>
                  <button
                    type="button"
                    onClick={() => setIsSettingsOpen(true)}
                    className={`inline-flex items-center gap-1 rounded text-xs font-medium transition-colors hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 ${
                      state.strictMode ? 'text-emerald-300' : 'text-amber-300'
                    }`}
                  >
                    {state.strictMode ? (
                      <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>{state.strictMode ? 'Strict Mode ON' : 'Strict Mode OFF'}</span>
                  </button>
                  <span className="text-slate-600" aria-hidden="true">
                    ·
                  </span>
                  <button
                    type="button"
                    onClick={() => setIsSettingsOpen(true)}
                    data-testid="ai-quota-status-btn"
                    className={`inline-flex items-center gap-1 rounded font-mono text-xs font-medium tabular-nums transition-colors hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 ${
                      aiQuota.limitReached ? 'text-rose-300' : 'text-slate-300'
                    }`}
                  >
                    <Cpu className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      AI {aiQuota.used}/{aiQuota.limit}
                    </span>
                  </button>
                </div>
              </div>

              {/* Filter Segmented Control + Settings button */}
              <div className="flex items-center gap-2">
                <div
                  role="group"
                  aria-label="Filter habits"
                  className="inline-flex w-fit items-center gap-1 rounded-xl border border-white/[0.07] bg-[#121722]/90 p-1"
                >
                  {(
                    [
                      { id: 'all', label: `All (${completionStats.totalCount})` },
                      { id: 'pending', label: `Pending (${pendingCount})` },
                      { id: 'done', label: `Verified (${completionStats.completedCount})` },
                    ] as const
                  ).map((item) => {
                    const active = filter === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setFilter(item.id)}
                        aria-pressed={active}
                        className={`min-h-[34px] whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-semibold tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 sm:px-3 ${
                          active
                            ? 'bg-white/[0.12] text-white'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {item.label}
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={() => setIsSettingsOpen(true)}
                  aria-label="Open settings"
                  className="flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-xl border border-white/[0.08] bg-[#121722]/90 text-slate-300 transition-colors hover:border-white/[0.18] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
                >
                  <Settings className="h-4.5 w-4.5" aria-hidden="true" />
                </button>
              </div>
            </div>

            {/* Executive 4-Card KPI Strip */}
            <DashboardSummaryStrip
              completedCount={completionStats.completedCount}
              totalCount={completionStats.totalCount}
              completionPercent={completionStats.percentage}
              longestStreak={longestStreak}
              earnedTodayXp={dailyXpSummary.earnedTodayXp}
              remainingTodayXp={dailyXpSummary.remainingTodayXp}
              totalPossibleTodayXp={dailyXpSummary.totalPossibleTodayXp}
              currentSection={currentSectionBundle.section}
              currentSectionCompleted={currentSectionBundle.completedCount}
              currentSectionTotal={currentSectionBundle.allCount}
              onJumpToSection={handleJumpToSection}
            />

            {/* Main Dashboard Split Grid */}
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.52fr_1fr] lg:items-start lg:gap-8">
              {/* Left Column: Full-day collapsible habit schedule */}
              <div className="space-y-4">
                {state.habits.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-white/[0.14] bg-[#121722]/70 px-6 py-12 text-center">
                    <p className="font-display text-lg font-semibold text-white">
                      No habits tracked yet
                    </p>
                    <p className="mx-auto mt-1.5 max-w-xs text-sm text-slate-400">
                      Start small with one daily habit and verify it with video proof.
                    </p>
                    <button
                      type="button"
                      onClick={() => handleOpenAddModal('morning')}
                      className="mt-5 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-emerald-500 px-5 py-2.5 text-sm font-semibold text-[#06130E] transition-colors hover:bg-emerald-400"
                    >
                      <Plus className="h-4 w-4" aria-hidden="true" />
                      <span>Add your first habit</span>
                    </button>
                  </div>
                ) : filteredHabits.length === 0 ? (
                  <div className="rounded-2xl border border-white/[0.08] bg-[#121722]/90 px-6 py-10 text-center">
                    <p className="font-display text-base font-semibold text-white">
                      {filter === 'pending'
                        ? 'Every habit is verified for today!'
                        : 'No habits verified yet today.'}
                    </p>
                    <button
                      type="button"
                      onClick={() => setFilter('all')}
                      className="mt-3 text-xs font-semibold text-emerald-400 hover:text-emerald-300"
                    >
                      Show all habits
                    </button>
                  </div>
                ) : (
                  <div className="space-y-4" data-testid="habit-list">
                    <div className="flex items-center justify-between gap-2 px-0.5">
                      <p className="text-xs font-medium text-slate-400">
                        Full-day schedule · Morning to Midnight
                      </p>
                      <button
                        type="button"
                        onClick={handleToggleAllSections}
                        className="whitespace-nowrap rounded-lg px-2 py-1 text-xs font-semibold text-slate-300 transition-colors hover:bg-white/[0.06] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
                      >
                        {allExpanded ? 'Collapse all' : 'Expand all'}
                      </button>
                    </div>

                    {sectionsWithHabits.map(
                      ({ section, allCount, completedCount, totalXp, visibleHabits }) => {
                        if (filter !== 'all' && visibleHabits.length === 0) return null;
                        return (
                          <TimeOfDaySectionGroup
                            key={section.id}
                            section={section}
                            completedCount={completedCount}
                            totalCount={allCount}
                            totalXp={totalXp}
                            isCurrentBlock={section.id === currentSectionId}
                            isExpanded={expandedSections[section.id]}
                            onToggle={() => handleToggleSection(section.id)}
                            onQuickAdd={handleOpenAddModal}
                          >
                            {visibleHabits.length === 0 ? (
                              <div className="rounded-xl border border-dashed border-white/[0.1] px-4 py-5 text-center">
                                <p className="text-xs text-slate-400">
                                  No habits scheduled in {section.label} yet.
                                </p>
                                <button
                                  type="button"
                                  onClick={() => handleOpenAddModal(section.id)}
                                  className="mt-2 text-xs font-semibold text-emerald-400 hover:text-emerald-300"
                                >
                                  + Add to {section.shortLabel}
                                </button>
                              </div>
                            ) : (
                              visibleHabits.map((habit) => {
                                const hasProofToday = state.proofs.some(
                                  (p) => p.habitId === habit.id && p.dateKey === todayKey
                                );
                                return (
                                  <HabitCard
                                    key={habit.id}
                                    habit={habit}
                                    todayKey={todayKey}
                                    strictMode={state.strictMode}
                                    hasProofToday={hasProofToday}
                                    onOpenProof={handleOpenProof}
                                    onMarkUnverified={handleMarkUnverified}
                                    onUndoUnverified={handleUndoUnverified}
                                    onViewProofs={() => setActiveTab('proofs')}
                                    onDelete={handleDeleteHabit}
                                  />
                                );
                              })
                            )}
                          </TimeOfDaySectionGroup>
                        );
                      }
                    )}
                  </div>
                )}
              </div>

              {/* Right Column: Sticky Player Progress + Single AI Coach Instance */}
              <aside className="space-y-5 lg:sticky lg:top-24">
                <PlayerStatsCard
                  totalXp={state.totalXp}
                  longestStreak={longestStreak}
                  completedCount={completionStats.completedCount}
                  totalCount={completionStats.totalCount}
                  completionPercent={completionStats.percentage}
                  earnedTodayXp={dailyXpSummary.earnedTodayXp}
                  proofsCount={state.proofs.length}
                />

                <AiCoachCard
                  habits={state.habits}
                  todayKey={todayKey}
                  level={levelInfo.level}
                  completionPercent={completionStats.percentage}
                  latestCheckIn={latestCheckIn}
                  onSaveCheckIn={handleSaveCheckIn}
                />
              </aside>
            </div>
          </div>
        )}

        {mode === 'habit' && activeTab === 'proofs' && (
          <ProofVaultView
            proofs={state.proofs}
            sessionVideoUrls={sessionVideoUrls}
            onGoToToday={() => handleSelectTab('today')}
          />
        )}

        {activeTab === 'stats' && (
          <StatsView
            mode={mode}
            state={state}
            studyState={studyState}
            todayKey={todayKey}
            achievements={mode === 'study' ? studyAchievements : achievements}
            onViewAllAchievements={() => handleSelectTab('achievements')}
          />
        )}

        {activeTab === 'achievements' && (
          <AchievementsView
            mode={mode}
            achievements={mode === 'study' ? studyAchievements : achievements}
          />
        )}
      </main>

      <BottomNav
        mode={mode}
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        onToggleMode={handleToggleMode}
      />

      <AddHabitModal
        isOpen={mode === 'habit' && isAddModalOpen}
        initialTimeOfDay={addModalTimeOfDay}
        onClose={() => setIsAddModalOpen(false)}
        onCreate={handleCreateHabit}
      />

      <ProofVerificationModal
        habit={mode === 'habit' ? proofTargetHabit : null}
        aiProofsUsed={aiQuota.used}
        dailyAiProofLimit={aiQuota.limit}
        strictMode={state.strictMode}
        onConsumeAiQuota={handleConsumeAiQuota}
        onDisableStrictModeAndLog={handleDisableStrictModeAndLog}
        onClose={() => setProofTargetHabitId(null)}
        onVerified={handleProofVerified}
      />

      <SettingsModal
        isOpen={isSettingsOpen}
        strictMode={state.strictMode}
        isPreview={isPreview}
        aiProofsUsed={aiQuota.used}
        dailyAiProofLimit={aiQuota.limit}
        onToggleStrictMode={handleToggleStrictMode}
        onSimulateQuotaReached={handleSimulateQuotaReached}
        onResetAiProofQuota={handleResetAiProofQuota}
        onResetPreviewHabits={handleResetPreviewHabits}
        onClose={() => setIsSettingsOpen(false)}
      />
    </div>
  );
}

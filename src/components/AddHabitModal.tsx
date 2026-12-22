import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Moon, Sun, Sunrise, Sunset, X } from 'lucide-react';
import type { HabitCategory, HabitDifficulty, TimeOfDaySection } from '../types';
import {
  DIFFICULTY_XP,
  EMOJI_CHOICES,
  HABIT_CATEGORIES,
  HABIT_DIFFICULTIES,
  TIME_OF_DAY_SECTIONS,
  validateNewHabit,
} from '../utils/gamification';

const SECTION_ICON: Record<TimeOfDaySection, typeof Sunrise> = {
  morning: Sunrise,
  afternoon: Sun,
  evening: Sunset,
  night: Moon,
};

interface AddHabitModalProps {
  isOpen: boolean;
  initialTimeOfDay?: TimeOfDaySection;
  onClose: () => void;
  onCreate: (input: {
    name: string;
    category: HabitCategory;
    difficulty: HabitDifficulty;
    emoji: string;
    timeOfDay: TimeOfDaySection;
  }) => void;
}

export function AddHabitModal({
  isOpen,
  initialTimeOfDay = 'morning',
  onClose,
  onCreate,
}: AddHabitModalProps) {
  const [name, setName] = useState('');
  const [category, setCategory] = useState<HabitCategory>('Health');
  const [difficulty, setDifficulty] = useState<HabitDifficulty>('Medium');
  const [timeOfDay, setTimeOfDay] = useState<TimeOfDaySection>(initialTimeOfDay);
  const [emoji, setEmoji] = useState(EMOJI_CHOICES[0]);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setName('');
    setCategory('Health');
    setDifficulty('Medium');
    setTimeOfDay(initialTimeOfDay);
    setEmoji(EMOJI_CHOICES[0]);
    setError(null);

    const focusTimer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 40);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen, initialTimeOfDay, onClose]);

  if (!isOpen) return null;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const validationError = validateNewHabit({ name, category, difficulty, emoji, timeOfDay });
    if (validationError) {
      setError(validationError);
      return;
    }
    onCreate({
      name: name.trim(),
      category,
      difficulty,
      emoji,
      timeOfDay,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-habit-title"
        className="animate-modal-in max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-white/[0.1] bg-[#131823] p-5 pb-8 shadow-2xl sm:rounded-3xl sm:p-6"
      >
        <div className="mb-5 flex items-center justify-between gap-4">
          <h2 id="add-habit-title" className="font-display text-xl font-bold text-white">
            Add New Habit
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-400 transition-colors hover:bg-white/[0.06] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5" noValidate>
          {/* Habit Name */}
          <div>
            <label
              htmlFor="habit-name-input"
              className="mb-2 block text-sm font-medium text-slate-200"
            >
              Habit name
            </label>
            <input
              ref={inputRef}
              id="habit-name-input"
              type="text"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (error) setError(null);
              }}
              placeholder="e.g., Stretch for 10 minutes"
              maxLength={64}
              aria-invalid={Boolean(error)}
              aria-describedby={error ? 'habit-name-error' : undefined}
              className="w-full rounded-xl border border-white/[0.12] bg-[#0B0E14] px-4 py-3 text-sm text-white placeholder:text-slate-500 transition-colors focus:border-emerald-400 focus:outline-none focus:ring-2 focus:ring-emerald-400/30"
            />
            {error && (
              <p id="habit-name-error" role="alert" className="mt-1.5 text-xs font-medium text-rose-400">
                {error}
              </p>
            )}
          </div>

          {/* Time of Day Section */}
          <div>
            <span className="mb-2 block text-sm font-medium text-slate-200">Time of day</span>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {TIME_OF_DAY_SECTIONS.map((sec) => {
                const Icon = SECTION_ICON[sec.id];
                const selected = timeOfDay === sec.id;
                const activeTone =
                  sec.accent === 'amber'
                    ? 'bg-amber-500/20 text-amber-200 ring-amber-400/60'
                    : sec.accent === 'emerald'
                      ? 'bg-emerald-500/20 text-emerald-200 ring-emerald-400/60'
                      : sec.accent === 'violet'
                        ? 'bg-violet-500/20 text-violet-200 ring-violet-400/60'
                        : 'bg-indigo-500/20 text-indigo-200 ring-indigo-400/60';
                return (
                  <button
                    key={sec.id}
                    type="button"
                    onClick={() => setTimeOfDay(sec.id)}
                    aria-pressed={selected}
                    data-testid={`add-habit-time-${sec.id}`}
                    className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-2.5 py-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 ${
                      selected
                        ? `${activeTone} ring-1 ring-inset`
                        : 'bg-[#0B0E14] text-slate-400 hover:bg-white/[0.06] hover:text-slate-200'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span className="whitespace-nowrap">{sec.shortLabel}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Category */}
          <div>
            <span className="mb-2 block text-sm font-medium text-slate-200">Category</span>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
              {HABIT_CATEGORIES.map((cat) => {
                const selected = category === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategory(cat)}
                    aria-pressed={selected}
                    className={`min-h-[40px] whitespace-nowrap rounded-xl px-2.5 py-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 ${
                      selected
                        ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-inset ring-emerald-400/60'
                        : 'bg-[#0B0E14] text-slate-400 hover:bg-white/[0.06] hover:text-slate-200'
                    }`}
                  >
                    {cat}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Difficulty */}
          <div>
            <span className="mb-2 block text-sm font-medium text-slate-200">Difficulty & XP</span>
            <div className="grid grid-cols-3 gap-2">
              {HABIT_DIFFICULTIES.map((diff) => {
                const selected = difficulty === diff;
                const xp = DIFFICULTY_XP[diff];
                const activeTone =
                  diff === 'Easy'
                    ? 'bg-emerald-500/20 text-emerald-300 ring-emerald-400/60'
                    : diff === 'Medium'
                      ? 'bg-amber-500/20 text-amber-300 ring-amber-400/60'
                      : 'bg-violet-500/20 text-violet-300 ring-violet-400/60';
                return (
                  <button
                    key={diff}
                    type="button"
                    onClick={() => setDifficulty(diff)}
                    aria-pressed={selected}
                    className={`flex min-h-[48px] flex-col items-center justify-center rounded-xl px-3 py-2 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 ${
                      selected
                        ? `${activeTone} ring-1 ring-inset font-semibold`
                        : 'bg-[#0B0E14] text-slate-400 hover:bg-white/[0.06] hover:text-slate-200'
                    }`}
                  >
                    <span>{diff}</span>
                    <span className="mt-0.5 font-mono text-[11px] tabular-nums">+{xp} XP</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Emoji Picker */}
          <div>
            <span className="mb-2 block text-sm font-medium text-slate-200">Icon</span>
            <div className="grid grid-cols-8 gap-1.5">
              {EMOJI_CHOICES.map((item) => {
                const selected = emoji === item;
                return (
                  <button
                    key={item}
                    type="button"
                    onClick={() => setEmoji(item)}
                    aria-label={`Select emoji ${item}`}
                    aria-pressed={selected}
                    className={`flex h-10 w-full items-center justify-center rounded-xl text-lg transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 ${
                      selected
                        ? 'scale-105 bg-violet-500/25 ring-1 ring-inset ring-violet-400'
                        : 'bg-[#0B0E14] hover:bg-white/[0.06]'
                    }`}
                  >
                    {item}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Actions */}
          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] rounded-xl px-4 py-2 text-sm font-medium text-slate-300 transition-colors hover:bg-white/[0.06] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="min-h-[44px] rounded-xl bg-emerald-500 px-5 py-2 text-sm font-semibold text-[#06130E] transition-all duration-150 hover:bg-emerald-400 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300"
            >
              Save Habit
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

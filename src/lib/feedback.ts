// Pure rules for check-in feedback on Today: toast messages, milestones, welcome back.
// Approved 2026-11-26 (docs/decisions.md: check-in feedback, milestone, multi-count messages, welcome back).

import type { LocalDate } from './dates';

/** Streak days that get the big celebration. */
export const MILESTONES = [3, 7, 14, 30, 60, 100, 365] as const;
export type Milestone = (typeof MILESTONES)[number];

export function isMilestone(n: number): n is Milestone {
  return (MILESTONES as readonly number[]).includes(n);
}

/** The milestone a log just reached (streak went up onto a milestone day), or null. */
export function milestoneReached(prevStreak: number, nextStreak: number): Milestone | null {
  return nextStreak > prevStreak && isMilestone(nextStreak) ? nextStreak : null;
}

/**
 * A random message index that never repeats the last one (when there is more than one).
 * `random` returns [0, 1), like Math.random.
 */
export function nextMessageIndex(
  length: number,
  last: number | null,
  random: () => number = Math.random,
): number {
  if (length <= 1) return 0;
  if (last === null || last < 0 || last >= length) return Math.floor(random() * length);
  // Pick among the other length-1 messages, so a repeat is impossible.
  const i = Math.floor(random() * (length - 1));
  return i >= last ? i + 1 : i;
}

export type Feedback =
  | { kind: 'milestone'; days: Milestone } // big celebration, no toast
  | { kind: 'comeback' } // "Day 1 of your comeback!"
  | { kind: 'progress' } // multi-count, not full yet: "Nice one! 3/5"
  | { kind: 'allDone' } // multi-count just got full: "All 5 done!"
  | { kind: 'cheer' }; // 1-time habit done: random message

export type FeedbackInput = {
  prevCount: number;
  nextCount: number;
  target: number;
  /** The log is for today (not a past day from the day switcher). */
  isToday: boolean;
  /** Current streak before and after this log (null when the history is not loaded yet). */
  prevStreak: number | null;
  nextStreak: number | null;
  /** The welcome-back card is showing: the first log of today is the comeback. */
  comeback: boolean;
};

/** What a +1 tap shows. Milestones and the comeback only for today's first log of a habit. */
export function feedbackFor(input: FeedbackInput): Feedback {
  const firstToday = input.isToday && input.prevCount === 0 && input.nextCount >= 1;
  if (firstToday && input.prevStreak !== null && input.nextStreak !== null) {
    const days = milestoneReached(input.prevStreak, input.nextStreak);
    if (days !== null) return { kind: 'milestone', days };
  }
  if (firstToday && input.comeback) return { kind: 'comeback' };
  if (input.target > 1) return input.nextCount >= input.target ? { kind: 'allDone' } : { kind: 'progress' };
  return { kind: 'cheer' };
}

export type StreakSummary = { current: number; longest: number };

/**
 * Welcome back card: once a day, after a real break (lead's rule, 2026-11-26). Shows when
 * nothing at all was logged yesterday, a habit that had a streak lost it, nothing is logged
 * today yet, and the card was not closed (or used by the comeback log) today.
 */
export function shouldShowWelcomeBack(input: {
  streaks: readonly StreakSummary[];
  loggedYesterday: boolean;
  loggedToday: boolean;
  dismissedOn: LocalDate | null;
  today: LocalDate;
}): boolean {
  if (input.loggedYesterday || input.loggedToday || input.dismissedOn === input.today) return false;
  return input.streaks.some((s) => s.current === 0 && s.longest > 0);
}

/** A card's "Fresh start" status: its streak broke and it is not logged on the shown day. */
export function isFreshStart(streak: StreakSummary | undefined, count: number): boolean {
  return !!streak && streak.current === 0 && streak.longest > 0 && count === 0;
}

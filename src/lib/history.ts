// Pure helpers for the user's check-in history (last 400 days): streaks per habit and
// this week's points. No React, no network. Rules: docs/streak-rules.md, docs/decisions.md.

import { addDays, type LocalDate, toLocalDate, weekStart } from './dates';
import type { Habit } from './habits';
import { type ScoredCheckIn, totalPoints } from './scoring';
import { type CheckIn, personalStreak, type Streak } from './streaks';

/**
 * How far back Today loads check-ins. The biggest milestone is 365 days; the extra ~5 weeks cover
 * rest days inside such a run. A streak longer than this is counted from the window start only
 * (the number shown stops growing past ~400), which is fine for M1. Raise it if streaks get longer.
 */
export const HISTORY_DAYS = 400;

/** One check_ins row as the history query reads it. */
export type HistoryRow = {
  habit_id: string;
  local_date: LocalDate;
  count: number;
  logged_on: LocalDate;
};

/** First local day the history query loads. */
export function historyStart(today: LocalDate): LocalDate {
  return addDays(today, -(HISTORY_DAYS - 1));
}

/** habit id → its check-ins, in the shape the streak functions use. */
export function checkInsByHabit(rows: readonly HistoryRow[]): Record<string, CheckIn[]> {
  const out: Record<string, CheckIn[]> = {};
  for (const r of rows) {
    (out[r.habit_id] ??= []).push({ date: r.local_date, count: r.count, loggedOn: r.logged_on });
  }
  return out;
}

/**
 * The history with one habit's day set to `count` (0 removes it). Used for optimistic updates.
 * An existing row keeps its logged_on (the DB sets it once, at the first log); a new row gets `today`.
 */
export function withHistoryCount(
  rows: readonly HistoryRow[],
  habitId: string,
  date: LocalDate,
  count: number,
  today: LocalDate,
): HistoryRow[] {
  const old = rows.find((r) => r.habit_id === habitId && r.local_date === date);
  const rest = rows.filter((r) => !(r.habit_id === habitId && r.local_date === date));
  if (count <= 0) return rest;
  return [
    ...rest,
    { habit_id: habitId, local_date: date, count, logged_on: old?.logged_on ?? today },
  ];
}

/** The local day a habit was created, in the phone's timezone. Its streak starts there. */
export function habitStartDate(createdAt: string, timeZone: string): LocalDate {
  const instant = new Date(createdAt);
  return Number.isNaN(instant.getTime()) ? createdAt.slice(0, 10) : toLocalDate(instant, timeZone);
}

/** Personal streak of every habit, as of `today`. */
export function streaksByHabit(
  habits: readonly Habit[],
  rows: readonly HistoryRow[],
  today: LocalDate,
  timeZone: string,
): Record<string, Streak> {
  const byHabit = checkInsByHabit(rows);
  const out: Record<string, Streak> = {};
  for (const h of habits) {
    out[h.id] = personalStreak(
      byHabit[h.id] ?? [],
      { startDate: habitStartDate(h.created_at, timeZone), restDaysPerWeek: h.rest_days_per_week },
      today,
    );
  }
  return out;
}

/** The header flame: the best current streak across habits (0 when none). */
export function bestCurrentStreak(streaks: Record<string, Streak>): number {
  return Object.values(streaks).reduce((best, s) => Math.max(best, s.current), 0);
}

/**
 * The header points: this week's personal points across all categories (week starts Saturday).
 * Personal totals count late logs too (scoring.ts). Points are never lost, so rows of archived
 * habits still count: their target is unknown here, but the app saves counts clamped to the
 * target, so the count itself is used.
 */
export function weekPoints(
  habits: readonly Habit[],
  rows: readonly HistoryRow[],
  today: LocalDate,
): number {
  const week = weekStart(today);
  const targets = new Map(habits.map((h) => [h.id, h.daily_target]));
  const scored: ScoredCheckIn[] = [];
  for (const r of rows) {
    if (r.local_date > today || weekStart(r.local_date) !== week) continue;
    const target = targets.get(r.habit_id) ?? r.count;
    scored.push({ date: r.local_date, count: r.count, loggedOn: r.logged_on, dailyTarget: target });
  }
  return totalPoints(scored);
}

/** Whether anything is logged on `date`. */
export function anyLoggedOn(rows: readonly HistoryRow[], date: LocalDate): boolean {
  return rows.some((r) => r.local_date === date && r.count >= 1);
}

/** A habit's current streak before and after setting `date` to `count` (for milestones). */
export function streakChange(
  habit: Habit,
  rows: readonly HistoryRow[],
  date: LocalDate,
  count: number,
  today: LocalDate,
  timeZone: string,
): { prev: number; next: number } {
  const after = withHistoryCount(rows, habit.id, date, count, today);
  return {
    prev: streaksByHabit([habit], rows, today, timeZone)[habit.id].current,
    next: streaksByHabit([habit], after, today, timeZone)[habit.id].current,
  };
}

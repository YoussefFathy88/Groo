// Pure helpers for the "My progress" screen: period maths (week / month / year) and the
// "% of days done" per habit. No React, no network. Dates are LocalDate strings (see dates.ts).
// Week starts Saturday. No points and no overall totals on purpose (Joe, 2026-12-01).

import { addDays, daysBetween, type LocalDate, weekStart } from './dates';
import { addMonths, daysInMonth, lastOfMonth, type MonthKey } from './habitStats';
import type { HistoryRow } from './history';

export type Range = 'week' | 'month' | 'year';

/** First day of the period of `range` that contains `date`. */
export function periodStart(range: Range, date: LocalDate): LocalDate {
  if (range === 'week') return weekStart(date);
  if (range === 'month') return `${date.slice(0, 7)}-01`;
  return `${date.slice(0, 4)}-01-01`;
}

/** Last day of the period that starts on `start` (a value from `periodStart`). */
export function periodEnd(range: Range, start: LocalDate): LocalDate {
  if (range === 'week') return addDays(start, 6);
  if (range === 'month') return lastOfMonth(start.slice(0, 7));
  return `${start.slice(0, 4)}-12-31`;
}

/** The period `delta` periods away from the one starting on `start`. */
export function shiftPeriod(range: Range, start: LocalDate, delta: number): LocalDate {
  if (range === 'week') return addDays(start, delta * 7);
  if (range === 'month') return `${addMonths(start.slice(0, 7), delta)}-01`;
  return `${Number(start.slice(0, 4)) + delta}-01-01`;
}

/** Every day of a period, in order. */
export function periodDays(range: Range, start: LocalDate): LocalDate[] {
  const count = daysBetween(start, periodEnd(range, start)) + 1;
  return Array.from({ length: count }, (_, i) => addDays(start, i));
}

/** The 12 months of the year that starts on `start`. */
export function yearMonths(start: LocalDate): MonthKey[] {
  const y = start.slice(0, 4);
  return Array.from({ length: 12 }, (_, i) => `${y}-${String(i + 1).padStart(2, '0')}`);
}

/** The days of one month (28-31 dates), for a year row. */
export function monthDays(month: MonthKey): LocalDate[] {
  return Array.from({ length: daysInMonth(month) }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`);
}

/** True when the period starting on `start` is the one that holds `today` (or a later one). */
export function isCurrentOrFuture(range: Range, start: LocalDate, today: LocalDate): boolean {
  return start >= periodStart(range, today);
}

/** Days of the period where any habit has a check-in (count >= 1), as a set. */
export function loggedDays(
  rows: readonly HistoryRow[],
  start: LocalDate,
  end: LocalDate,
): Set<LocalDate> {
  const out = new Set<LocalDate>();
  for (const r of rows) {
    if (r.count >= 1 && r.local_date >= start && r.local_date <= end) out.add(r.local_date);
  }
  return out;
}

export type HabitPeriod = {
  /** Days with count >= 1 inside the counted window. */
  done: number;
  /** Days counted: from the habit's start (or the period start, or the first loaded day) to the
   * period end or today, whichever is first. 0 when the habit did not exist yet. */
  days: number;
  /** Whole percent 0-100, or null when no day is counted. */
  percent: number | null;
};

/**
 * "% days done" of one habit in a period.
 * Window = max(period start, habit start, dataStart) .. min(period end, today).
 * `dataStart` is the first day the history query loaded (older days are unknown, so not counted).
 */
export function habitPeriod(
  rows: readonly HistoryRow[],
  habitId: string,
  habitStart: LocalDate,
  start: LocalDate,
  end: LocalDate,
  today: LocalDate,
  dataStart: LocalDate,
): HabitPeriod {
  const from = [start, habitStart, dataStart].reduce((a, b) => (a > b ? a : b));
  const to = end < today ? end : today;
  if (from > to) return { done: 0, days: 0, percent: null };
  const doneDates = new Set<LocalDate>();
  for (const r of rows) {
    if (r.habit_id === habitId && r.count >= 1 && r.local_date >= from && r.local_date <= to) {
      doneDates.add(r.local_date);
    }
  }
  const days = daysBetween(from, to) + 1;
  return { done: doneDates.size, days, percent: Math.round((doneDates.size / days) * 100) };
}

/** True when part of the period is older than the loaded history (Year view mostly). */
export function isLimitedByHistory(
  start: LocalDate,
  end: LocalDate,
  dataStart: LocalDate,
  today: LocalDate,
): boolean {
  return start < dataStart && (end < today ? end : today) >= start;
}

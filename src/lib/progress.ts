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

/** Days of the period where any of the given (active) habits has a check-in (count >= 1). */
export function loggedDays(
  rows: readonly HistoryRow[],
  start: LocalDate,
  end: LocalDate,
  habitIds: ReadonlySet<string>,
): Set<LocalDate> {
  const out = new Set<LocalDate>();
  for (const r of rows) {
    if (r.count >= 1 && habitIds.has(r.habit_id) && r.local_date >= start && r.local_date <= end) {
      out.add(r.local_date);
    }
  }
  return out;
}

/** First day of one habit's data: its start day, or an earlier backfilled log. */
function habitFirstDay(rows: readonly HistoryRow[], habitId: string, habitStart: LocalDate): LocalDate {
  let first = habitStart;
  for (const r of rows) if (r.habit_id === habitId && r.count >= 1 && r.local_date < first) first = r.local_date;
  return first;
}

/** The oldest day worth showing: the earliest habit data, but never before the loaded history. */
export function oldestDay(
  rows: readonly HistoryRow[],
  habits: readonly { id: string; start: LocalDate }[],
  dataStart: LocalDate,
  today: LocalDate,
): LocalDate {
  let oldest = today;
  for (const h of habits) {
    const f = habitFirstDay(rows, h.id, h.start);
    if (f < oldest) oldest = f;
  }
  return oldest > dataStart ? oldest : dataStart;
}

/** Whether the period before `start` still has days worth showing. */
export function canGoBack(range: Range, start: LocalDate, oldest: LocalDate): boolean {
  return periodEnd(range, shiftPeriod(range, start, -1)) >= oldest;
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
 * Window = max(period start, habit first day, dataStart) .. min(period end, today).
 * The habit's first day is its start day, or an earlier backfilled log. `dataStart` is the first
 * day the history query loaded (older days are unknown, so not counted). Today only counts once
 * it is done (it can still be logged), like habitStats.monthConsistency.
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
  const first = habitFirstDay(rows, habitId, habitStart);
  const from = [start, first, dataStart].reduce((a, b) => (a > b ? a : b));
  let to = end < today ? end : today;
  const doneDates = new Set<LocalDate>();
  for (const r of rows) {
    if (r.habit_id === habitId && r.count >= 1 && r.local_date >= from && r.local_date <= to) {
      doneDates.add(r.local_date);
    }
  }
  if (to === today && !doneDates.has(today)) to = addDays(today, -1);
  if (from > to) return { done: 0, days: 0, percent: null };
  const days = daysBetween(from, to) + 1;
  const done = doneDates.size;
  // Never show 0% or 100% when something is (not) missing.
  const raw = Math.round((done / days) * 100);
  const percent = done > 0 && done < days ? Math.min(99, Math.max(1, raw)) : raw;
  return { done, days, percent };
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

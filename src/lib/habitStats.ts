// Pure helpers for the habit detail screen: month calendar, consistency, done days.
// No React, no network. Rules: docs/decisions.md (Personal history), docs/streak-rules.md.

import { addDays, daysBetween, type LocalDate, monthKey, weekStart } from './dates';
import type { HistoryRow } from './history';

/** 'YYYY-MM'. */
export type MonthKey = string;

/** One day of a habit as the calendar needs it. */
export type DayInfo = { count: number; late: boolean };

/** date → info, only for days with count >= 1, for one habit. */
export function doneDays(rows: readonly HistoryRow[], habitId: string): Map<LocalDate, DayInfo> {
  const out = new Map<LocalDate, DayInfo>();
  for (const r of rows) {
    if (r.habit_id !== habitId || r.count < 1) continue;
    out.set(r.local_date, { count: r.count, late: daysBetween(r.local_date, r.logged_on) > 0 });
  }
  return out;
}

export function firstOfMonth(month: MonthKey): LocalDate {
  return `${month}-01`;
}

export function daysInMonth(month: MonthKey): number {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export function lastOfMonth(month: MonthKey): LocalDate {
  return `${month}-${String(daysInMonth(month)).padStart(2, '0')}`;
}

/** The month `delta` months from `month` (handles year ends). */
export function addMonths(month: MonthKey, delta: number): MonthKey {
  const [y, m] = month.split('-').map(Number);
  const index = y * 12 + (m - 1) + delta;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`;
}

/**
 * The month as a grid of weeks (Saturday first). Each week has 7 cells:
 * a date, or null for the blanks before the 1st and after the last day.
 */
export function monthGrid(month: MonthKey): (LocalDate | null)[][] {
  const first = firstOfMonth(month);
  const lead = daysBetween(weekStart(first), first);
  const cells: (LocalDate | null)[] = Array.from({ length: lead }, () => null);
  for (let d = 0; d < daysInMonth(month); d++) cells.push(addDays(first, d));
  while (cells.length % 7 !== 0) cells.push(null);
  const weeks: (LocalDate | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

/**
 * "This month" consistency: done days / days so far (from the later of the 1st and the habit's
 * start day, up to today). Today only counts in the total once it is done (it can still be logged),
 * so the day is never a miss. Rest days are NOT excluded: it is a plain, honest share of days.
 * Returns 0% when there are no days yet. Future months have no days.
 */
export function monthConsistency(
  month: MonthKey,
  done: ReadonlyMap<LocalDate, DayInfo>,
  startDate: LocalDate,
  today: LocalDate,
): { done: number; days: number; percent: number } {
  const first = firstOfMonth(month) > startDate ? firstOfMonth(month) : startDate;
  const last = lastOfMonth(month) < today ? lastOfMonth(month) : today;
  let doneCount = 0;
  let days = 0;
  for (let d = first; d <= last; d = addDays(d, 1)) {
    const isDone = done.has(d);
    if (d === today && !isDone) continue;
    days += 1;
    if (isDone) doneCount += 1;
  }
  return { done: doneCount, days, percent: days === 0 ? 0 : Math.round((100 * doneCount) / days) };
}

/** Done days inside one month (also counts days before the habit's start: backfill is allowed). */
export function doneInMonth(month: MonthKey, done: ReadonlyMap<LocalDate, DayInfo>): number {
  let n = 0;
  for (const d of done.keys()) if (monthKey(d) === month) n += 1;
  return n;
}

/** Total done days loaded, and how many of them were logged late. */
export function totals(done: ReadonlyMap<LocalDate, DayInfo>): { done: number; late: number } {
  let late = 0;
  for (const info of done.values()) if (info.late) late += 1;
  return { done: done.size, late };
}

/** Oldest month the calendar can go back to: the habit's start month, or an earlier logged day. */
export function firstMonth(startDate: LocalDate, done: ReadonlyMap<LocalDate, DayInfo>): MonthKey {
  let first = startDate;
  for (const d of done.keys()) if (d < first) first = d;
  return monthKey(first);
}

/** What a tap on a calendar day sets: +1 up to the target, then back to 0. */
export function nextCalendarCount(count: number, target: number): number {
  return count >= target ? 0 : count + 1;
}

/** One reference week, Saturday first, for the weekday header (2026-11-21 is a Saturday). */
export function weekdayHeaderDates(): LocalDate[] {
  return Array.from({ length: 7 }, (_, i) => addDays('2026-11-21', i));
}

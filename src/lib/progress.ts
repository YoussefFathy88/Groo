// Pure helpers for the "My progress" screen (v2, Joe 2026-12-01): one habit at a time, one box
// per month or per year, each with 3 numbers: days done, longest day streak inside it and longest
// good-weeks streak inside it. No React, no network. Dates are LocalDate strings (see dates.ts).
// No points and no totals across habits on purpose. Rules: docs/streak-rules.md "My progress".

import { addDays, daysBetween, type LocalDate } from './dates';
import { lastOfMonth } from './habitStats';
import { type StreakRules, walkDayStreak, weekResults } from './streaks';

/** One check_ins row of the selected habit, as the full-history query reads it. */
export type DayRow = { local_date: LocalDate; count: number };

export type PeriodKind = 'month' | 'year';

export type PeriodBox = {
  /** 'YYYY-MM' for a month, 'YYYY' for a year. */
  key: string;
  /** First and last calendar day of the period. */
  start: LocalDate;
  end: LocalDate;
  /** Days with count >= 1 in the period (a partial day counts). Future days never count. */
  done: number;
  /**
   * Days that could be done: from the habit's first day (or the period start) to the period end
   * (or today). Today counts only once it is done, like the habit page's "This month".
   */
  possible: number;
  /** Longest day-streak run inside the period (same rules as the flame, split at the edges). */
  longestStreak: number;
  /** Longest run of good weeks belonging to the period (a week belongs to its Friday's period). */
  longestGoodWeeks: number;
  /** The period that holds today (green border). */
  current: boolean;
};

/** The set of done days (count >= 1), never after today. */
export function doneDaySet(rows: readonly DayRow[], today: LocalDate): Set<LocalDate> {
  const out = new Set<LocalDate>();
  for (const r of rows) if (r.count >= 1 && r.local_date <= today) out.add(r.local_date);
  return out;
}

/** The habit's first day: its start day, or an earlier backfilled done day. */
export function firstDay(done: ReadonlySet<LocalDate>, startDate: LocalDate): LocalDate {
  let first = startDate;
  for (const d of done) if (d < first) first = d;
  return first;
}

function keyOf(kind: PeriodKind, day: LocalDate): string {
  return kind === 'month' ? day.slice(0, 7) : day.slice(0, 4);
}

function startOf(kind: PeriodKind, key: string): LocalDate {
  return kind === 'month' ? `${key}-01` : `${key}-01-01`;
}

function endOf(kind: PeriodKind, key: string): LocalDate {
  return kind === 'month' ? lastOfMonth(key) : `${key}-12-31`;
}

function nextKey(kind: PeriodKind, key: string): string {
  return keyOf(kind, addDays(endOf(kind, key), 1));
}

/**
 * One box per month (or year) from the habit's first period to the period holding today,
 * oldest first. Empty when the habit starts after today.
 */
export function periodBoxes(
  kind: PeriodKind,
  rows: readonly DayRow[],
  rules: StreakRules,
  today: LocalDate,
): PeriodBox[] {
  const done = doneDaySet(rows, today);
  const first = firstDay(done, rules.startDate);
  if (first > today) return [];

  const boxes = new Map<string, PeriodBox>();
  const lastKey = keyOf(kind, today);
  for (let key = keyOf(kind, first); key <= lastKey; key = nextKey(kind, key)) {
    const start = startOf(kind, key);
    const end = endOf(kind, key);
    const from = start > first ? start : first;
    let to = end < today ? end : today;
    if (to === today && !done.has(today)) to = addDays(today, -1);
    boxes.set(key, {
      key,
      start,
      end,
      done: 0,
      possible: from > to ? 0 : daysBetween(from, to) + 1,
      longestStreak: 0,
      longestGoodWeeks: 0,
      current: key === lastKey,
    });
  }

  for (const d of done) {
    const box = boxes.get(keyOf(kind, d));
    if (box) box.done += 1;
  }

  // Day streak: walk the flame's rules once; the run inside a period restarts at its first day.
  let runKey = '';
  let run = 0;
  walkDayStreak(done, rules, today, (day, isDone, broken) => {
    const key = keyOf(kind, day);
    if (key !== runKey) {
      runKey = key;
      run = 0;
    }
    if (isDone) {
      run += 1;
      const box = boxes.get(key);
      if (box && run > box.longestStreak) box.longestStreak = run;
    } else if (broken) {
      run = 0;
    }
  });

  // Good weeks: consecutive good weeks, a week belonging to the period of its Friday.
  let weekKey = '';
  let weeks = 0;
  for (const w of weekResults(done, rules, today)) {
    const key = keyOf(kind, addDays(w.week, 6));
    if (key !== weekKey) {
      weekKey = key;
      weeks = 0;
    }
    weeks = w.good ? weeks + 1 : 0;
    const box = boxes.get(key);
    if (box && weeks > box.longestGoodWeeks) box.longestGoodWeeks = weeks;
  }

  return [...boxes.values()];
}

/** Month boxes grouped by year, oldest year first (each year's months oldest first). */
export function groupByYear(boxes: readonly PeriodBox[]): { year: string; months: PeriodBox[] }[] {
  const out: { year: string; months: PeriodBox[] }[] = [];
  for (const b of boxes) {
    const year = b.key.slice(0, 4);
    const last = out[out.length - 1];
    if (last && last.year === year) last.months.push(b);
    else out.push({ year, months: [b] });
  }
  return out;
}

/**
 * The full history with one day set to `count` (0 removes it), kept sorted by date.
 * Used for the optimistic update of the selected habit's history.
 */
export function withDayCount(rows: readonly DayRow[], date: LocalDate, count: number): DayRow[] {
  const rest = rows.filter((r) => r.local_date !== date);
  if (count <= 0) return rest;
  return [...rest, { local_date: date, count }].sort((a, b) =>
    a.local_date < b.local_date ? -1 : a.local_date > b.local_date ? 1 : 0,
  );
}

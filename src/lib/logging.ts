// Pure rules for one-tap logging on Today. No React, no network. See docs/decisions.md
// (2026-11-22: bar for 3/5, long-press −/+ sheet, full multi-count tap = hint only).

import { addDays, daysBetween, type LocalDate } from './dates';

export type TapResult =
  | { kind: 'add'; next: number } // +1 (first tap logs the day)
  | { kind: 'undo' } // a done 1-time habit tapped again: back to 0
  | { kind: 'full' }; // a full multi-count habit: no change, show the long-press hint

/** What one tap on a habit card does. */
export function tapResult(count: number, target: number): TapResult {
  if (count < target) return { kind: 'add', next: count + 1 };
  return target === 1 ? { kind: 'undo' } : { kind: 'full' };
}

/** Keep a corrected count inside 0..target (the DB allows 1-10; 0 = no row). */
export function clampCount(n: number, target: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.min(target, Math.max(0, Math.round(n)));
}

export type DayKind = 'today' | 'yesterday' | 'past';

export function dayKind(date: LocalDate, today: LocalDate): DayKind {
  const diff = daysBetween(date, today);
  if (diff <= 0) return 'today';
  return diff === 1 ? 'yesterday' : 'past';
}

/** The switcher never goes past today (logging the future is not allowed). */
export function canGoForward(date: LocalDate, today: LocalDate): boolean {
  return daysBetween(date, today) > 0;
}

export function stepDay(date: LocalDate, today: LocalDate, delta: -1 | 1): LocalDate {
  const next = addDays(date, delta);
  return daysBetween(next, today) < 0 ? today : next;
}

/** "Thursday, 20 November" / "الخميس، ٢٠ نوفمبر". Formatted in UTC so the date string never shifts. */
export function formatDay(date: LocalDate, lang: 'ar' | 'en'): string {
  const [y, m, d] = date.split('-').map(Number);
  return new Intl.DateTimeFormat(lang === 'ar' ? 'ar-EG' : 'en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(y, m - 1, d)));
}

export type DayCheckIn = { habit_id: string; count: number };

/** habit id → count for one day. */
export function countsByHabit(rows: readonly DayCheckIn[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const r of rows) out[r.habit_id] = r.count;
  return out;
}

/** The day's rows with one habit set to `count` (0 removes it). Used for optimistic updates. */
export function withCount(
  rows: readonly DayCheckIn[],
  habitId: string,
  count: number,
): DayCheckIn[] {
  const rest = rows.filter((r) => r.habit_id !== habitId);
  return count > 0 ? [...rest, { habit_id: habitId, count }] : rest;
}

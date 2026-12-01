// Pure rules for task reminders (2026-12-01, 2A). No React, no network.
// A task reminder is a local time (15-minute steps) on the task's day, stored as tasks.remind_at.
// The server sends one push at that day + time (supabase/functions/send-reminders).

import { addDays, type LocalDate } from './dates';
import { DAY_MINUTES, STEP_MINUTES, toSlot } from './reminders';
import type { Task } from './tasks';

/** First pick when "Remind me" is tapped: the next 15-minute slot at least 15 minutes away. */
export function defaultReminderMinutes(nowMinutes: number): number {
  return toSlot(Math.floor(nowMinutes) + 2 * STEP_MINUTES - 1);
}

export type ReminderPlace = {
  /** The task's day after setting the reminder. */
  day: LocalDate;
  /** Set when the app picked or moved the day (no day, overdue, or the time passed today). */
  picked: 'today' | 'tomorrow' | null;
};

/**
 * A reminder needs a day and a time still ahead. A task due later keeps its day; a task due
 * today keeps it while the time is ahead. A task with no day, an overdue day, or today with the
 * time already gone gets today (time still ahead) or tomorrow (so 23:50 + the default 00:15
 * lands on tomorrow 00:15, never on a time that already passed).
 */
export function reminderDay(
  due: LocalDate | null,
  minutes: number,
  today: LocalDate,
  nowMinutes: number,
): ReminderPlace {
  if (due !== null && due > today) return { day: due, picked: null };
  if (due === today && toSlot(minutes) > nowMinutes) return { day: due, picked: null };
  return toSlot(minutes) > nowMinutes
    ? { day: today, picked: 'today' }
    : { day: addDays(today, 1), picked: 'tomorrow' };
}

/** One 15-minute step inside the day: stops at 00:00 and 23:45, never wraps past midnight. */
export function stepWithinDay(minutes: number, steps: number): number {
  const last = DAY_MINUTES - STEP_MINUTES;
  return Math.min(last, Math.max(0, toSlot(minutes) + steps * STEP_MINUTES));
}

/** The reminder's day + time is already behind us (it will not be sent). */
export function reminderPassed(
  day: LocalDate | null,
  minutes: number,
  today: LocalDate,
  nowMinutes: number,
): boolean {
  if (day === null) return false;
  if (day !== today) return day < today;
  return toSlot(minutes) <= nowMinutes;
}

/** Minutes since local midnight for a Date (the phone's clock). */
export function minutesOfDay(now: Date): number {
  return (now.getHours() * 60 + now.getMinutes()) % DAY_MINUTES;
}

/**
 * The patch for a day change from the task sheet. "No day" also clears the reminder (the DB
 * does the same), so the cached row matches what is saved.
 */
export function dayPatch(day: LocalDate | null): Partial<Pick<Task, 'due_date' | 'remind_at'>> {
  return day === null ? { due_date: null, remind_at: null } : { due_date: day };
}

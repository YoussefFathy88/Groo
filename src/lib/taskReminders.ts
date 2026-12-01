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
  /** Set when the task had no day and the app picked one (the UI says so). */
  picked: 'today' | 'tomorrow' | null;
};

/**
 * A reminder needs a day. A task with a day keeps it. A task without one gets today, or tomorrow
 * when that time already passed today (or is right now).
 */
export function reminderDay(
  due: LocalDate | null,
  minutes: number,
  today: LocalDate,
  nowMinutes: number,
): ReminderPlace {
  if (due !== null) return { day: due, picked: null };
  return toSlot(minutes) > nowMinutes
    ? { day: today, picked: 'today' }
    : { day: addDays(today, 1), picked: 'tomorrow' };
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

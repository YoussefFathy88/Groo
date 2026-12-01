// Pure rules for Tasks (2026-11-29, D1A/D2A/D4A). No React, no network.
// A task with a day shows on Today; no day = "Later". No points, no streaks, never shared.

import { addDays, type LocalDate, toLocalDate } from './dates';

export type Task = {
  id: string;
  title: string;
  due_date: LocalDate | null;
  done_at: string | null; // ISO timestamp
  /** Private plain-text note (1A, 2026-12-01). null = no note. */
  note: string | null;
  /** Reminder time on the task's day, "HH:MM:SS" (2A, 2026-12-01). null = no reminder. */
  remind_at: string | null;
  /** Its category (1A, 2026-12-01). null = "Other". */
  category_id: string | null;
  created_at: string; // ISO timestamp
};

export const TITLE_MAX = 120;
/** The Tasks tab shows what was done in the last 30 days (today included). */
export const DONE_DAYS = 30;

export type TitleCheck = { ok: true; title: string } | { ok: false; reason: 'empty' | 'tooLong' };

/** Trim a typed title. Empty or over 120 characters is refused (the DB refuses them too). */
export function cleanTitle(raw: string): TitleCheck {
  const title = raw.trim();
  if (title.length === 0) return { ok: false, reason: 'empty' };
  if (title.length > TITLE_MAX) return { ok: false, reason: 'tooLong' };
  return { ok: true, title };
}

/** The local day a task was done on, in the phone's timezone (null = not done). */
export function doneDay(task: Task, timeZone: string): LocalDate | null {
  return task.done_at ? toLocalDate(new Date(task.done_at), timeZone) : null;
}

/** Open and its day is before `day`: shown with a gentle "from <date>" hint, never red. */
export function isOverdue(task: Task, day: LocalDate): boolean {
  return task.done_at === null && task.due_date !== null && task.due_date < day;
}

const byCreated = (a: Task, b: Task) => a.created_at.localeCompare(b.created_at);
const byDue = (a: Task, b: Task) =>
  (a.due_date ?? '').localeCompare(b.due_date ?? '') || byCreated(a, b);
const byDoneDesc = (a: Task, b: Task) => (b.done_at ?? '').localeCompare(a.done_at ?? '');

/**
 * "Today's tasks" for one day: dated tasks due on or before it that were still open that day
 * (not done, or done on/after it). Open ones first (oldest day first), then the done ones.
 */
export function tasksForDay(tasks: readonly Task[], day: LocalDate, timeZone: string): Task[] {
  const shown = tasks.filter((t) => {
    if (t.due_date === null || t.due_date > day) return false;
    const done = doneDay(t, timeZone);
    return done === null || done >= day;
  });
  const open = shown.filter((t) => t.done_at === null).sort(byDue);
  const done = shown
    .filter((t) => t.done_at !== null)
    .sort((a, b) => (a.done_at ?? '').localeCompare(b.done_at ?? ''));
  return [...open, ...done];
}

export type TaskGroups = { comingUp: Task[]; later: Task[]; done: Task[] };

/**
 * Tasks tab sections. Coming up: open tasks with a day, by day (overdue first).
 * Later: open tasks without a day, newest first. Done: done in the last 30 days, newest first.
 */
export function groupTasks(tasks: readonly Task[], today: LocalDate, timeZone: string): TaskGroups {
  const from = addDays(today, -(DONE_DAYS - 1));
  const open = tasks.filter((t) => t.done_at === null);
  return {
    comingUp: open.filter((t) => t.due_date !== null).sort(byDue),
    later: open.filter((t) => t.due_date === null).sort((a, b) => byCreated(b, a)),
    done: tasks
      .filter((t) => {
        const d = doneDay(t, timeZone);
        return d !== null && d >= from;
      })
      .sort(byDoneDesc),
  };
}

export type DueLabel =
  | { kind: 'overdue'; date: LocalDate }
  | { kind: 'today' }
  | { kind: 'tomorrow' }
  | { kind: 'date'; date: LocalDate }
  | { kind: 'none' };

/** What the small day hint on a task says. */
export function dueLabel(task: Task, today: LocalDate): DueLabel {
  if (task.due_date === null) return { kind: 'none' };
  if (isOverdue(task, today)) return { kind: 'overdue', date: task.due_date };
  if (task.due_date === today) return { kind: 'today' };
  if (task.due_date === addDays(today, 1)) return { kind: 'tomorrow' };
  return { kind: 'date', date: task.due_date };
}

/** "20 Nov" / "٢٠ نوفمبر". Formatted in UTC so the date string never shifts. */
export function formatShortDay(date: LocalDate, lang: 'ar' | 'en'): string {
  const [y, m, d] = date.split('-').map(Number);
  return new Intl.DateTimeFormat(lang === 'ar' ? 'ar-EG' : 'en-GB', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(y, m - 1, d)));
}

/** The add chip on the Tasks tab cycles Later → Today → Tomorrow (other days: long-press a task). */
export type AddDay = 'later' | 'today' | 'tomorrow';
export function nextAddDay(current: AddDay): AddDay {
  return current === 'later' ? 'today' : current === 'today' ? 'tomorrow' : 'later';
}
export function addDayDate(choice: AddDay, today: LocalDate): LocalDate | null {
  return choice === 'later' ? null : choice === 'today' ? today : addDays(today, 1);
}

/**
 * A new task whose category does not exist (its new category failed to save, or was just
 * deleted) fails with a foreign key error (23503): it is saved again without the category, so
 * the typed task is never lost.
 */
export function shouldRetryWithoutCategory(
  error: { code?: string } | null,
  task: { category_id?: string | null },
): boolean {
  return error?.code === '23503' && !!task.category_id;
}

// Optimistic cache helpers ------------------------------------------------------

export function withTask(tasks: readonly Task[] | undefined, task: Task): Task[] {
  return [...(tasks ?? []).filter((t) => t.id !== task.id), task];
}

export function patchTask(
  tasks: readonly Task[] | undefined,
  id: string,
  patch: Partial<
    Pick<Task, 'title' | 'due_date' | 'done_at' | 'note' | 'remind_at' | 'category_id'>
  >,
): Task[] {
  return (tasks ?? []).map((t) => (t.id === id ? { ...t, ...patch } : t));
}

export function withoutTask(tasks: readonly Task[] | undefined, id: string): Task[] {
  return (tasks ?? []).filter((t) => t.id !== id);
}

/**
 * A random v4 uuid made on the phone, so an optimistic task keeps its id after it is saved
 * (a tap right after adding works). Not a secret: RLS still guards every row.
 */
export function newTaskId(random?: () => number): string {
  const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (!random && typeof c?.randomUUID === 'function') return c.randomUUID();
  return fallbackId(random ?? Math.random);
}

/** For runtimes without crypto.randomUUID (some native engines). */
function fallbackId(random: () => number): string {
  const hex = [...Array(32)].map(() => Math.floor(random() * 16));
  hex[12] = 4;
  hex[16] = (hex[16] & 0x3) | 0x8;
  const s = hex.map((h) => h.toString(16)).join('');
  return `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20)}`;
}

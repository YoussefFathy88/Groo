// Pure helpers for the Groo MCP server. No Deno, no network, no imports, so the app's Jest
// runs the tests (logic.test.ts) and Deno runs the same file in the Edge Function.
// Rules mirror src/lib/dates.ts, src/lib/logging.ts and src/lib/tasks.ts (keep them in sync).

export type LocalDate = string; // 'YYYY-MM-DD'

/** The local date of `instant` in an IANA timezone. A bad timezone falls back to UTC (as the DB does). */
export function localToday(instant: Date, timeZone: string | null | undefined): LocalDate {
  const format = (tz: string) =>
    new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(instant);
  try {
    return format(timeZone || 'UTC');
  } catch {
    return format('UTC');
  }
}

/** A real calendar date written as YYYY-MM-DD. */
export function isLocalDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function addDays(date: LocalDate, days: number): LocalDate {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d) + days * 86_400_000).toISOString().slice(0, 10);
}

/** One log from an AI client = +1, never past the daily target (same as a tap on Today). */
export function nextLogCount(count: number, target: number): number | null {
  return count < target ? count + 1 : null;
}

export const TITLE_MAX = 120;

export type TitleCheck = { ok: true; title: string } | { ok: false; error: string };

/** Trimmed, 1-120 characters (the DB refuses anything else too). */
export function cleanTitle(raw: string): TitleCheck {
  const title = raw.trim();
  if (title.length === 0) return { ok: false, error: 'The task title is empty.' };
  if (title.length > TITLE_MAX) {
    return { ok: false, error: `The task title is longer than ${TITLE_MAX} characters.` };
  }
  return { ok: true, title };
}

export type DueCheck = { ok: true; due: LocalDate | null } | { ok: false; error: string };

/** A task's day: none (Later), or today or later. The app can't pick a day before today either. */
export function checkDueOn(dueOn: string | undefined | null, today: LocalDate): DueCheck {
  if (dueOn === undefined || dueOn === null || dueOn === '') return { ok: true, due: null };
  if (!isLocalDate(dueOn)) return { ok: false, error: 'due_on must be a real date as YYYY-MM-DD.' };
  if (dueOn < today) return { ok: false, error: `due_on can't be before today (${today}).` };
  return { ok: true, due: dueOn };
}

export type TaskRow = {
  id: string;
  title: string;
  due_date: LocalDate | null;
  done_at: string | null;
  created_at: string;
};
export type TaskOut = { id: string; title: string; due_on: LocalDate | null; done: boolean };
export type When = 'today' | 'upcoming' | 'later';

/** Done tasks are listed (with include_done) when done in the last 30 days, like the Tasks tab. */
export const DONE_DAYS = 30;

/**
 * Earliest done_at worth loading for list_tasks: DONE_DAYS local days back, plus one day so any
 * timezone (UTC-12..+14) is covered. pickTasks then keeps the exact local days.
 */
export function doneSince(now: Date): Date {
  return new Date(now.getTime() - (DONE_DAYS + 1) * 24 * 60 * 60 * 1000);
}

export function toTaskOut(t: TaskRow): TaskOut {
  return { id: t.id, title: t.title, due_on: t.due_date, done: t.done_at !== null };
}

/**
 * today: tasks due today or earlier that are still open (what "Today's tasks" shows);
 *        with include_done, also the ones done today.
 * upcoming: open tasks with a day after today. later: open tasks with no day (the backlog).
 * include_done adds tasks of that list done in the last 30 days. Open first, by day, then done.
 */
export function pickTasks(
  rows: readonly TaskRow[],
  when: When,
  today: LocalDate,
  timeZone: string | null | undefined,
  includeDone = false,
): TaskOut[] {
  const doneFrom = when === 'today' ? today : addDays(today, -(DONE_DAYS - 1));
  const inList = (t: TaskRow) =>
    when === 'later'
      ? t.due_date === null
      : t.due_date !== null && (when === 'today' ? t.due_date <= today : t.due_date > today);
  const doneDay = (t: TaskRow) => (t.done_at ? localToday(new Date(t.done_at), timeZone) : null);
  const byDay = (a: TaskRow, b: TaskRow) =>
    (a.due_date ?? '').localeCompare(b.due_date ?? '') || a.created_at.localeCompare(b.created_at);

  const open = rows.filter((t) => t.done_at === null && inList(t)).sort(byDay);
  const done = includeDone
    ? rows
        .filter((t) => {
          const d = doneDay(t);
          return d !== null && d >= doneFrom && inList(t);
        })
        .sort((a, b) => (b.done_at ?? '').localeCompare(a.done_at ?? ''))
    : [];
  return [...open, ...done].map(toTaskOut);
}

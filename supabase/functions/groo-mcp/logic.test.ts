// Runs in the app's Jest (deno is not installed on this PC). logic.ts has no imports, so the
// same file runs unchanged in the Edge Function.
import {
  addDays,
  checkDueOn,
  doneSince,
  DONE_DAYS,
  cleanTitle,
  isLocalDate,
  localToday,
  nextLogCount,
  pickTasks,
  type TaskRow,
} from './logic';

describe('localToday', () => {
  const instant = new Date('2026-11-29T22:30:00Z');
  it('uses the profile timezone', () => {
    expect(localToday(instant, 'UTC')).toBe('2026-11-29');
    expect(localToday(instant, 'Africa/Cairo')).toBe('2026-11-30'); // UTC+2
    expect(localToday(instant, 'America/New_York')).toBe('2026-11-29');
  });
  it('falls back to UTC for a missing or bad timezone', () => {
    expect(localToday(instant, null)).toBe('2026-11-29');
    expect(localToday(instant, 'Not/AZone')).toBe('2026-11-29');
  });
});

describe('dates', () => {
  it('checks real dates', () => {
    expect(isLocalDate('2026-02-28')).toBe(true);
    expect(isLocalDate('2026-02-30')).toBe(false);
    expect(isLocalDate('2026-2-3')).toBe(false);
    expect(isLocalDate('tomorrow')).toBe(false);
  });
  it('adds days across months', () => {
    expect(addDays('2026-11-30', 1)).toBe('2026-12-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });
});

describe('nextLogCount', () => {
  it('adds one up to the target, then stops', () => {
    expect(nextLogCount(0, 5)).toBe(1);
    expect(nextLogCount(4, 5)).toBe(5);
    expect(nextLogCount(5, 5)).toBeNull();
    expect(nextLogCount(1, 1)).toBeNull(); // no undo from an AI client
  });
});

describe('add_task checks', () => {
  it('trims and limits the title to 120', () => {
    expect(cleanTitle('  Call mama ')).toEqual({ ok: true, title: 'Call mama' });
    expect(cleanTitle('   ').ok).toBe(false);
    expect(cleanTitle('x'.repeat(120)).ok).toBe(true);
    expect(cleanTitle('x'.repeat(121)).ok).toBe(false);
  });
  it('accepts no day, today or later; refuses the past and bad dates', () => {
    const today = '2026-11-29';
    expect(checkDueOn(undefined, today)).toEqual({ ok: true, due: null });
    expect(checkDueOn('2026-11-29', today)).toEqual({ ok: true, due: '2026-11-29' });
    expect(checkDueOn('2026-12-02', today)).toEqual({ ok: true, due: '2026-12-02' });
    expect(checkDueOn('2026-11-28', today).ok).toBe(false);
    expect(checkDueOn('2026-13-01', today).ok).toBe(false);
  });
});

describe('pickTasks', () => {
  const today = '2026-11-29';
  const row = (id: string, due: string | null, doneAt: string | null = null, created = '2026-11-01T00:00:00Z'): TaskRow => ({
    id,
    title: id,
    due_date: due,
    done_at: doneAt,
    created_at: created,
  });
  const rows = [
    row('overdue', '2026-11-27'),
    row('today', today),
    row('tomorrow', '2026-11-30'),
    row('later', null),
    row('doneToday', today, '2026-11-29T08:00:00Z'),
    row('doneOld', null, '2026-09-01T08:00:00Z'),
    row('doneLater', null, '2026-11-20T08:00:00Z'),
  ];
  const ids = (xs: { id: string }[]) => xs.map((x) => x.id);

  it('today = open tasks due today or earlier (oldest first)', () => {
    expect(ids(pickTasks(rows, 'today', today, 'UTC'))).toEqual(['overdue', 'today']);
  });
  it('today with include_done adds tasks done today', () => {
    expect(ids(pickTasks(rows, 'today', today, 'UTC', true))).toEqual(['overdue', 'today', 'doneToday']);
  });
  it('upcoming = open tasks after today', () => {
    expect(ids(pickTasks(rows, 'upcoming', today, 'UTC'))).toEqual(['tomorrow']);
  });
  it('later = open tasks with no day; include_done adds the last 30 days only', () => {
    expect(ids(pickTasks(rows, 'later', today, 'UTC'))).toEqual(['later']);
    expect(ids(pickTasks(rows, 'later', today, 'UTC', true))).toEqual(['later', 'doneLater']);
  });
  it('returns the MCP shape', () => {
    expect(pickTasks([row('a', today)], 'today', today, 'UTC')).toEqual([
      { id: 'a', title: 'a', due_on: today, done: false },
    ]);
  });
});

describe('doneSince', () => {
  it('reaches one day past DONE_DAYS, so every timezone keeps its last 30 local days', () => {
    const now = new Date('2026-11-29T12:00:00Z');
    const since = doneSince(now);
    expect((now.getTime() - since.getTime()) / 86_400_000).toBe(DONE_DAYS + 1);
    expect(since.toISOString()).toBe('2026-10-29T12:00:00.000Z');
  });
});

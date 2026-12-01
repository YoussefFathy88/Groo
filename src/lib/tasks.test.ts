import {
  addDayDate,
  cleanTitle,
  doneDay,
  dueLabel,
  formatShortDay,
  groupTasks,
  isOverdue,
  newTaskId,
  nextAddDay,
  patchTask,
  type Task,
  tasksForDay,
  withoutTask,
  withTask,
} from './tasks';

const CAIRO = 'Africa/Cairo'; // UTC+2 in November

let seq = 0;
function task(p: Partial<Task> = {}): Task {
  seq += 1;
  return {
    id: `t${seq}`,
    title: `Task ${seq}`,
    due_date: null,
    done_at: null,
    note: null,
    remind_at: null,
    category_id: null,
    created_at: `2026-11-01T10:00:${String(seq % 60).padStart(2, '0')}.000Z`,
    ...p,
  };
}

describe('cleanTitle', () => {
  test('trims spaces', () => {
    expect(cleanTitle('  Call mama  ')).toEqual({ ok: true, title: 'Call mama' });
  });
  test('rejects empty and spaces only', () => {
    expect(cleanTitle('')).toEqual({ ok: false, reason: 'empty' });
    expect(cleanTitle('   \n ')).toEqual({ ok: false, reason: 'empty' });
  });
  test('120 characters is fine, 121 is too long', () => {
    expect(cleanTitle('x'.repeat(120)).ok).toBe(true);
    expect(cleanTitle('x'.repeat(121))).toEqual({ ok: false, reason: 'tooLong' });
  });
  test('length is checked after trimming', () => {
    expect(cleanTitle(` ${'x'.repeat(120)} `).ok).toBe(true);
  });
});

describe('doneDay', () => {
  test('uses the phone timezone, not UTC', () => {
    // 23:30 UTC on the 20th = 01:30 on the 21st in Cairo.
    const t = task({ done_at: '2026-11-20T23:30:00.000Z' });
    expect(doneDay(t, 'UTC')).toBe('2026-11-20');
    expect(doneDay(t, CAIRO)).toBe('2026-11-21');
  });
  test('null when not done', () => {
    expect(doneDay(task(), CAIRO)).toBeNull();
  });
});

describe('isOverdue', () => {
  const today = '2026-11-20';
  test('open task from an earlier day is overdue', () => {
    expect(isOverdue(task({ due_date: '2026-11-19' }), today)).toBe(true);
  });
  test('due today, a later day, or no day is not overdue', () => {
    expect(isOverdue(task({ due_date: today }), today)).toBe(false);
    expect(isOverdue(task({ due_date: '2026-11-21' }), today)).toBe(false);
    expect(isOverdue(task(), today)).toBe(false);
  });
  test('a done task is never overdue', () => {
    expect(
      isOverdue(task({ due_date: '2026-11-01', done_at: '2026-11-02T08:00:00Z' }), today),
    ).toBe(false);
  });
  test('month and year boundaries', () => {
    expect(isOverdue(task({ due_date: '2026-10-31' }), '2026-11-01')).toBe(true);
    expect(isOverdue(task({ due_date: '2026-12-31' }), '2027-01-01')).toBe(true);
  });
});

describe('tasksForDay', () => {
  const day = '2026-11-20';
  test('shows open tasks due on or before the day, oldest day first', () => {
    const a = task({ due_date: '2026-11-20' });
    const b = task({ due_date: '2026-11-18' });
    const c = task({ due_date: '2026-11-21' }); // tomorrow: not yet
    const d = task(); // Later: never on Today
    expect(tasksForDay([a, b, c, d], day, CAIRO).map((t) => t.id)).toEqual([b.id, a.id]);
  });
  test('done that day stays (checked) after the open ones; done earlier is hidden', () => {
    const open = task({ due_date: day });
    const doneToday = task({ due_date: '2026-11-19', done_at: '2026-11-20T09:00:00Z' });
    const doneBefore = task({ due_date: '2026-11-18', done_at: '2026-11-19T09:00:00Z' });
    expect(tasksForDay([doneToday, doneBefore, open], day, CAIRO).map((t) => t.id)).toEqual([
      open.id,
      doneToday.id,
    ]);
  });
  test('done day follows local midnight in the phone timezone', () => {
    // 22:30 UTC on the 19th = 00:30 on the 20th in Cairo: done "today".
    const t = task({ due_date: '2026-11-19', done_at: '2026-11-19T22:30:00Z' });
    expect(tasksForDay([t], day, CAIRO)).toHaveLength(1);
    expect(tasksForDay([t], day, 'UTC')).toHaveLength(0);
  });
  test('a past day still shows a task that was done later (it was open that day)', () => {
    const t = task({ due_date: '2026-11-18', done_at: '2026-11-20T09:00:00Z' });
    expect(tasksForDay([t], '2026-11-19', CAIRO)).toHaveLength(1);
  });
  test('same day tasks keep the order they were added', () => {
    const first = task({ due_date: day, created_at: '2026-11-20T08:00:00Z' });
    const second = task({ due_date: day, created_at: '2026-11-20T09:00:00Z' });
    expect(tasksForDay([second, first], day, CAIRO).map((t) => t.id)).toEqual([
      first.id,
      second.id,
    ]);
  });
  test('empty list', () => {
    expect(tasksForDay([], day, CAIRO)).toEqual([]);
  });
});

describe('groupTasks', () => {
  const today = '2026-11-20';
  test('coming up = open dated tasks by day; later = no day, newest first', () => {
    const late = task({ due_date: '2026-11-15' });
    const soon = task({ due_date: '2026-11-22' });
    const now = task({ due_date: today });
    const old = task({ created_at: '2026-11-01T00:00:00Z' });
    const fresh = task({ created_at: '2026-11-19T00:00:00Z' });
    const g = groupTasks([soon, old, now, fresh, late], today, CAIRO);
    expect(g.comingUp.map((t) => t.id)).toEqual([late.id, now.id, soon.id]);
    expect(g.later.map((t) => t.id)).toEqual([fresh.id, old.id]);
    expect(g.done).toEqual([]);
  });
  test('done = last 30 days only, newest first, never in the open sections', () => {
    const d1 = task({ due_date: today, done_at: '2026-11-20T08:00:00Z' });
    const d2 = task({ done_at: '2026-11-10T08:00:00Z' });
    const edge = task({ done_at: '2026-10-22T08:00:00Z' }); // 29 days ago: kept
    const tooOld = task({ done_at: '2026-10-20T08:00:00Z' }); // 31 days ago: hidden
    const g = groupTasks([edge, d2, tooOld, d1], today, CAIRO);
    expect(g.done.map((t) => t.id)).toEqual([d1.id, d2.id, edge.id]);
    expect(g.comingUp).toEqual([]);
    expect(g.later).toEqual([]);
  });
});

describe('dueLabel', () => {
  const today = '2026-11-20';
  test('each kind', () => {
    expect(dueLabel(task(), today)).toEqual({ kind: 'none' });
    expect(dueLabel(task({ due_date: '2026-11-17' }), today)).toEqual({
      kind: 'overdue',
      date: '2026-11-17',
    });
    expect(dueLabel(task({ due_date: today }), today)).toEqual({ kind: 'today' });
    expect(dueLabel(task({ due_date: '2026-11-21' }), today)).toEqual({ kind: 'tomorrow' });
    expect(dueLabel(task({ due_date: '2026-11-25' }), today)).toEqual({
      kind: 'date',
      date: '2026-11-25',
    });
  });
});

describe('formatShortDay', () => {
  test('never shifts the day', () => {
    expect(formatShortDay('2026-11-20', 'en')).toBe('20 Nov');
    expect(formatShortDay('2026-11-20', 'ar')).toContain('٢٠');
  });
});

describe('add day chip', () => {
  test('cycles later → today → tomorrow → later', () => {
    expect(nextAddDay('later')).toBe('today');
    expect(nextAddDay('today')).toBe('tomorrow');
    expect(nextAddDay('tomorrow')).toBe('later');
  });
  test('maps to a date', () => {
    expect(addDayDate('later', '2026-11-30')).toBeNull();
    expect(addDayDate('today', '2026-11-30')).toBe('2026-11-30');
    expect(addDayDate('tomorrow', '2026-11-30')).toBe('2026-12-01');
  });
});

describe('optimistic helpers', () => {
  test('add, patch and remove without touching other tasks', () => {
    const a = task();
    const b = task();
    expect(withTask(undefined, a)).toEqual([a]);
    expect(withTask([a], { ...a, title: 'x' })).toEqual([{ ...a, title: 'x' }]);
    expect(patchTask([a, b], a.id, { done_at: 'now' })).toEqual([{ ...a, done_at: 'now' }, b]);
    expect(withoutTask([a, b], a.id)).toEqual([b]);
  });
});

describe('newTaskId', () => {
  test('is a v4 uuid', () => {
    expect(newTaskId()).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
    expect(newTaskId(() => 0.999)).toMatch(/^f{8}-f{4}-4f{3}-bf{3}-f{12}$/);
  });
});

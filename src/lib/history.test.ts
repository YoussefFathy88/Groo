import { addDays } from './dates';
import type { Habit } from './habits';
import {
  anyLoggedOn,
  bestCurrentStreak,
  checkInsByHabit,
  habitStartDate,
  HISTORY_DAYS,
  historyStart,
  type HistoryRow,
  streakChange,
  streaksByHabit,
  weekPoints,
  withHistoryCount,
} from './history';

// 2026-11-26 is a Thursday; its week started on Saturday 2026-11-21.
const TODAY = '2026-11-26';

const habit = (id: string, over: Partial<Habit> = {}): Habit => ({
  id,
  name: id,
  icon: 'book',
  daily_target: 1,
  category_key: null,
  rest_days_per_week: 0,
  created_at: '2026-11-01T10:00:00Z',
  ...over,
});

const row = (habit_id: string, local_date: string, count = 1, logged_on = local_date): HistoryRow => ({
  habit_id,
  local_date,
  count,
  logged_on,
});

describe('historyStart', () => {
  it('covers exactly HISTORY_DAYS days including today', () => {
    expect(historyStart(TODAY)).toBe(addDays(TODAY, -(HISTORY_DAYS - 1)));
    expect(HISTORY_DAYS).toBeGreaterThan(365);
  });
});

describe('400-day window', () => {
  it('holds a full 365-day streak (the biggest milestone)', () => {
    const from = historyStart(TODAY);
    const rows = Array.from({ length: 365 }, (_, i) => row('a', addDays(TODAY, -i)));
    expect(rows.every((r) => r.local_date >= from)).toBe(true);
    const old = habit('a', { created_at: '2024-01-01T00:00:00Z' });
    expect(streaksByHabit([old], rows, TODAY, 'UTC').a.current).toBe(365);
  });

  it('a streak longer than the window counts from the window start (known cap)', () => {
    const from = historyStart(TODAY);
    const rows: HistoryRow[] = [];
    for (let d = TODAY; d >= from; d = addDays(d, -1)) rows.push(row('a', d));
    const old = habit('a', { created_at: '2024-01-01T00:00:00Z' });
    expect(streaksByHabit([old], rows, TODAY, 'UTC').a.current).toBe(HISTORY_DAYS);
  });
});

describe('checkInsByHabit', () => {
  it('groups rows per habit in the streak shape', () => {
    const out = checkInsByHabit([row('a', '2026-11-25', 2, '2026-11-26'), row('b', '2026-11-26')]);
    expect(out.a).toEqual([{ date: '2026-11-25', count: 2, loggedOn: '2026-11-26' }]);
    expect(out.b).toHaveLength(1);
    expect(out.c).toBeUndefined();
  });
});

describe('withHistoryCount', () => {
  it('adds a new row logged today', () => {
    expect(withHistoryCount([], 'a', '2026-11-24', 1, TODAY)).toEqual([
      row('a', '2026-11-24', 1, TODAY),
    ]);
  });

  it('keeps the original logged_on when the count changes', () => {
    const rows = [row('a', '2026-11-24', 1, '2026-11-24'), row('b', '2026-11-24')];
    const out = withHistoryCount(rows, 'a', '2026-11-24', 3, TODAY);
    expect(out).toContainEqual(row('a', '2026-11-24', 3, '2026-11-24'));
    expect(out).toContainEqual(row('b', '2026-11-24'));
    expect(out).toHaveLength(2);
  });

  it('removes the row at 0 and leaves other days alone', () => {
    const rows = [row('a', '2026-11-24'), row('a', '2026-11-25')];
    expect(withHistoryCount(rows, 'a', '2026-11-24', 0, TODAY)).toEqual([row('a', '2026-11-25')]);
  });
});

describe('habitStartDate', () => {
  it('uses the phone timezone for the creation day', () => {
    // 22:30 UTC on the 25th is already the 26th in Cairo (UTC+2) but still the 25th in New York.
    expect(habitStartDate('2026-11-25T22:30:00Z', 'Africa/Cairo')).toBe('2026-11-26');
    expect(habitStartDate('2026-11-25T22:30:00Z', 'America/New_York')).toBe('2026-11-25');
  });

  it('falls back to the date part of an unreadable value', () => {
    expect(habitStartDate('2026-11-25 oops', 'UTC')).toBe('2026-11-25');
  });
});

describe('streaksByHabit', () => {
  it('counts each habit with its own rest days and start date', () => {
    const habits = [
      habit('a', { rest_days_per_week: 0 }),
      habit('b', { rest_days_per_week: 1 }),
      habit('new', { created_at: '2026-11-26T08:00:00Z' }),
    ];
    // a: 24, 25, 26 done → 3. b: 21-23 + 25 done, 24 missed (1 rest day allowed) → 4, today pending.
    const rows = [
      row('a', '2026-11-24'),
      row('a', '2026-11-25'),
      row('a', '2026-11-26'),
      row('b', '2026-11-21'),
      row('b', '2026-11-22'),
      row('b', '2026-11-23'),
      row('b', '2026-11-25'),
    ];
    const s = streaksByHabit(habits, rows, TODAY, 'UTC');
    expect(s.a).toMatchObject({ current: 3, today: 'done' });
    expect(s.b).toMatchObject({ current: 4, today: 'pending' });
    expect(s.new).toMatchObject({ current: 0, longest: 0 });
  });

  it('a late log repairs the streak (personal streak counts any past day)', () => {
    const rows = [row('a', '2026-11-24'), row('a', '2026-11-25', 1, '2026-11-26'), row('a', TODAY)];
    expect(streaksByHabit([habit('a')], rows, TODAY, 'UTC').a.current).toBe(3);
  });

  it('a broken streak keeps its longest', () => {
    const rows = [row('a', '2026-11-20'), row('a', '2026-11-21'), row('a', '2026-11-22')];
    const s = streaksByHabit([habit('a')], rows, TODAY, 'UTC').a;
    expect(s).toMatchObject({ current: 0, longest: 3 });
  });

  it('yesterday-only streak is still alive today before logging', () => {
    const rows = [row('a', '2026-11-24'), row('a', '2026-11-25')];
    expect(streaksByHabit([habit('a')], rows, TODAY, 'UTC').a).toMatchObject({
      current: 2,
      today: 'pending',
    });
  });
});

describe('bestCurrentStreak', () => {
  it('is the highest current streak, 0 when empty', () => {
    expect(bestCurrentStreak({})).toBe(0);
    expect(
      bestCurrentStreak({
        a: { current: 2, longest: 9, currentStartDate: null, today: 'done' },
        b: { current: 5, longest: 5, currentStartDate: null, today: 'pending' },
      }),
    ).toBe(5);
  });
});

describe('weekPoints', () => {
  const habits = [habit('prayer', { daily_target: 5 }), habit('quran')];

  it('sums this week only (from Saturday), capped at each target, late logs included', () => {
    const rows = [
      row('prayer', '2026-11-20', 5), // Friday: last week
      row('prayer', '2026-11-21', 3), // Saturday: this week
      row('prayer', '2026-11-26', 7), // capped at 5
      row('quran', '2026-11-22', 1, '2026-11-26'), // late, still counts for personal points
    ];
    expect(weekPoints(habits, rows, TODAY)).toBe(3 + 5 + 1);
  });

  it('keeps points of archived habits (points are never lost)', () => {
    expect(weekPoints(habits, [row('archived', '2026-11-26', 3)], TODAY)).toBe(3);
  });

  it('starts fresh on Saturday', () => {
    const rows = [row('quran', '2026-11-27')]; // Friday
    expect(weekPoints(habits, rows, '2026-11-28')).toBe(0); // Saturday: new week
    expect(weekPoints(habits, rows, '2026-11-27')).toBe(1);
  });
});

describe('anyLoggedOn', () => {
  it('is true only when a row on that day has a count', () => {
    expect(anyLoggedOn([row('a', '2026-11-25')], TODAY)).toBe(false);
    expect(anyLoggedOn([row('a', TODAY)], TODAY)).toBe(true);
  });
});

describe('streakChange', () => {
  const rows = [row('a', '2026-11-24'), row('a', '2026-11-25')];

  it('first log of today raises the streak by one (3 = milestone)', () => {
    expect(streakChange(habit('a'), rows, TODAY, 1, TODAY, 'UTC')).toEqual({ prev: 2, next: 3 });
  });

  it('a second tap the same day changes nothing', () => {
    const logged = [...rows, row('a', TODAY, 1)];
    expect(streakChange(habit('a', { daily_target: 5 }), logged, TODAY, 2, TODAY, 'UTC')).toEqual({
      prev: 3,
      next: 3,
    });
  });

  it('a late log that fills a gap joins two runs', () => {
    const gap = [row('a', '2026-11-22'), row('a', '2026-11-23'), row('a', '2026-11-25')];
    expect(streakChange(habit('a'), gap, '2026-11-24', 1, TODAY, 'UTC')).toEqual({
      prev: 1,
      next: 4,
    });
  });
});

import { weekStart } from './dates';
import {
  addMonths,
  daysInMonth,
  doneDays,
  doneInMonth,
  firstMonth,
  highestCount,
  minDailyTarget,
  monthConsistency,
  monthGrid,
  oldestMonth,
  totals,
  weekdayHeaderDates,
} from './habitStats';
import { habitStartDate } from './history';

const row = (date: string, count = 1, loggedOn = date) => ({
  habit_id: 'h1',
  local_date: date,
  count,
  logged_on: loggedOn,
});

describe('monthGrid', () => {
  it('starts weeks on Saturday with leading blanks (November 2026 starts on Sunday)', () => {
    const grid = monthGrid('2026-11');
    expect(grid[0]).toEqual([
      null,
      '2026-11-01',
      '2026-11-02',
      '2026-11-03',
      '2026-11-04',
      '2026-11-05',
      '2026-11-06',
    ]);
    expect(grid.every((w) => w.length === 7)).toBe(true);
    expect(grid.flat().filter(Boolean)).toHaveLength(30);
  });
  it('has no leading blanks when the 1st is a Saturday (August 2026)', () => {
    expect(monthGrid('2026-08')[0][0]).toBe('2026-08-01');
  });
  it('has 6 leading blanks when the 1st is a Friday (May 2026)', () => {
    const first = monthGrid('2026-05')[0];
    expect(first.slice(0, 6).every((c) => c === null)).toBe(true);
    expect(first[6]).toBe('2026-05-01');
  });
  it('fills the last week with trailing blanks', () => {
    const last = monthGrid('2026-11').at(-1)!;
    expect(last.filter(Boolean).at(-1)).toBe('2026-11-30');
    expect(last.at(-1)).toBeNull();
  });
});

describe('month math', () => {
  it('knows leap years', () => {
    expect(daysInMonth('2024-02')).toBe(29);
    expect(daysInMonth('2026-02')).toBe(28);
    expect(daysInMonth('2100-02')).toBe(28);
    expect(daysInMonth('2000-02')).toBe(29);
    expect(monthGrid('2024-02').flat().filter(Boolean)).toHaveLength(29);
  });
  it('adds months across year ends', () => {
    expect(addMonths('2026-01', -1)).toBe('2025-12');
    expect(addMonths('2026-12', 1)).toBe('2027-01');
    expect(addMonths('2026-11', -23)).toBe('2024-12');
  });
  it('week header starts on Saturday', () => {
    const days = weekdayHeaderDates();
    expect(weekStart(days[0])).toBe(days[0]);
    expect(days).toHaveLength(7);
  });
});

describe('doneDays / totals', () => {
  it('keeps done days of the habit only and marks late logs', () => {
    const rows = [
      row('2026-11-10'),
      row('2026-11-11', 1, '2026-11-13'),
      row('2026-11-12', 0),
      { ...row('2026-11-14'), habit_id: 'other' },
    ];
    const map = doneDays(rows, 'h1');
    expect([...map.keys()]).toEqual(['2026-11-10', '2026-11-11']);
    expect(map.get('2026-11-11')?.late).toBe(true);
    expect(map.get('2026-11-10')?.late).toBe(false);
    expect(totals(map)).toEqual({ done: 2, late: 1 });
    expect(doneInMonth('2026-11', map)).toBe(2);
    expect(doneInMonth('2026-10', map)).toBe(0);
  });
});

describe('monthConsistency', () => {
  const done = doneDays([row('2026-11-01'), row('2026-11-02'), row('2026-11-04')], 'h1');
  it('counts from the 1st to today, today not yet done is skipped', () => {
    expect(monthConsistency('2026-11', done, '2026-01-01', '2026-11-05')).toEqual({
      done: 3,
      days: 4,
      percent: 75,
    });
  });
  it('counts today once it is done', () => {
    const withToday = doneDays([row('2026-11-05')], 'h1');
    expect(monthConsistency('2026-11', withToday, '2026-01-01', '2026-11-05')).toEqual({
      done: 1,
      days: 5,
      percent: 20,
    });
  });
  it('starts at the habit start day when it was created mid-month', () => {
    expect(monthConsistency('2026-11', done, '2026-11-03', '2026-11-05')).toEqual({
      done: 1,
      days: 2,
      percent: 50,
    });
  });
  it('a full past month uses all its days; leap February has 29', () => {
    expect(monthConsistency('2024-02', new Map(), '2020-01-01', '2026-11-05').days).toBe(29);
    expect(monthConsistency('2026-10', new Map(), '2026-01-01', '2026-11-05').days).toBe(31);
  });
  it('is 0 with no days (future month, or created later)', () => {
    expect(monthConsistency('2026-12', done, '2026-01-01', '2026-11-05')).toEqual({
      done: 0,
      days: 0,
      percent: 0,
    });
    expect(monthConsistency('2026-10', new Map(), '2026-11-03', '2026-11-05').percent).toBe(0);
  });
  it('uses the phone timezone for the start day (late evening UTC is next day in Cairo)', () => {
    const start = habitStartDate('2026-11-02T22:30:00Z', 'Africa/Cairo');
    expect(start).toBe('2026-11-03');
    expect(monthConsistency('2026-11', new Map(), start, '2026-11-05').days).toBe(2);
  });
});

describe('firstMonth / oldestMonth', () => {
  it('goes back to the start month, or an earlier logged day', () => {
    expect(firstMonth('2026-09-15', new Map())).toBe('2026-09');
    expect(firstMonth('2026-09-15', doneDays([row('2026-07-30')], 'h1'))).toBe('2026-07');
  });
  it('never goes before the loaded 400-day window', () => {
    // today 2026-11-26: window starts 2025-10-23
    expect(oldestMonth('2020-01-01', new Map(), '2026-11-26')).toBe('2025-10');
    expect(oldestMonth('2026-09-15', new Map(), '2026-11-26')).toBe('2026-09');
  });
});

describe('minDailyTarget', () => {
  it('is 1 with no logs, else the highest count logged', () => {
    expect(minDailyTarget(new Map())).toBe(1);
    expect(minDailyTarget(doneDays([row('2026-11-01', 3), row('2026-11-02', 5)], 'h1'))).toBe(5);
    expect(highestCount(doneDays([row('2026-11-01', 2)], 'h1'))).toBe(2);
  });
});

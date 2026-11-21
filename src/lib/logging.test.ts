import { toLocalDate } from './dates';
import {
  canGoForward,
  clampCount,
  countsByHabit,
  dayKind,
  formatDay,
  stepDay,
  tapResult,
  withCount,
} from './logging';

describe('tapResult', () => {
  test('first tap logs a 1-time habit', () => {
    expect(tapResult(0, 1)).toEqual({ kind: 'add', next: 1 });
  });

  test('tapping a done 1-time habit undoes it', () => {
    expect(tapResult(1, 1)).toEqual({ kind: 'undo' });
  });

  test('multi-count adds one per tap', () => {
    expect(tapResult(0, 5)).toEqual({ kind: 'add', next: 1 });
    expect(tapResult(3, 5)).toEqual({ kind: 'add', next: 4 });
    expect(tapResult(4, 5)).toEqual({ kind: 'add', next: 5 });
  });

  test('a full multi-count habit does not change (hint only)', () => {
    expect(tapResult(5, 5)).toEqual({ kind: 'full' });
    expect(tapResult(10, 10)).toEqual({ kind: 'full' });
  });

  test('a count above target (target lowered later) never grows', () => {
    expect(tapResult(6, 5)).toEqual({ kind: 'full' });
    expect(tapResult(2, 1)).toEqual({ kind: 'undo' });
  });
});

describe('clampCount', () => {
  test('stays within 0..target', () => {
    expect(clampCount(-1, 5)).toBe(0);
    expect(clampCount(0, 5)).toBe(0);
    expect(clampCount(3, 5)).toBe(3);
    expect(clampCount(6, 5)).toBe(5);
  });

  test('rounds and survives bad input', () => {
    expect(clampCount(2.6, 5)).toBe(3);
    expect(clampCount(Number.NaN, 5)).toBe(0);
  });
});

describe('dayKind', () => {
  test('today, yesterday, older', () => {
    expect(dayKind('2026-11-22', '2026-11-22')).toBe('today');
    expect(dayKind('2026-11-21', '2026-11-22')).toBe('yesterday');
    expect(dayKind('2026-11-20', '2026-11-22')).toBe('past');
  });

  test('yesterday across month and year ends', () => {
    expect(dayKind('2026-11-30', '2026-12-01')).toBe('yesterday');
    expect(dayKind('2026-12-31', '2027-01-01')).toBe('yesterday');
    expect(dayKind('2028-02-29', '2028-03-01')).toBe('yesterday');
  });
});

describe('day switcher', () => {
  test('cannot go past today', () => {
    expect(canGoForward('2026-11-22', '2026-11-22')).toBe(false);
    expect(canGoForward('2026-11-21', '2026-11-22')).toBe(true);
    expect(stepDay('2026-11-22', '2026-11-22', 1)).toBe('2026-11-22');
  });

  test('steps back and forward one day', () => {
    expect(stepDay('2026-11-22', '2026-11-22', -1)).toBe('2026-11-21');
    expect(stepDay('2026-11-01', '2026-11-22', -1)).toBe('2026-10-31');
    expect(stepDay('2026-11-21', '2026-11-22', 1)).toBe('2026-11-22');
  });
});

describe('today in the phone timezone (day boundary = local midnight)', () => {
  test('Cairo just after local midnight is already the next day', () => {
    // 22:30 UTC = 00:30 in Cairo (UTC+2 in November).
    expect(toLocalDate(new Date('2026-11-21T22:30:00Z'), 'Africa/Cairo')).toBe('2026-11-22');
    expect(toLocalDate(new Date('2026-11-21T21:59:00Z'), 'Africa/Cairo')).toBe('2026-11-21');
  });

  test('Riyadh (UTC+3) rolls over at 21:00 UTC', () => {
    expect(toLocalDate(new Date('2026-11-21T20:59:59Z'), 'Asia/Riyadh')).toBe('2026-11-21');
    expect(toLocalDate(new Date('2026-11-21T21:00:00Z'), 'Asia/Riyadh')).toBe('2026-11-22');
  });

  test('New York evening is still the same day while UTC is tomorrow', () => {
    expect(toLocalDate(new Date('2026-11-22T03:00:00Z'), 'America/New_York')).toBe('2026-11-21');
  });

  test('DST change days keep the right date', () => {
    // US clocks fall back 2026-11-01; Cairo summer time ends 2026-10-29 night.
    expect(toLocalDate(new Date('2026-11-01T05:30:00Z'), 'America/New_York')).toBe('2026-11-01');
    expect(toLocalDate(new Date('2026-11-02T04:59:00Z'), 'America/New_York')).toBe('2026-11-01');
    expect(toLocalDate(new Date('2026-10-29T21:30:00Z'), 'Africa/Cairo')).toBe('2026-10-29');
  });
});

describe('formatDay', () => {
  test('never shifts the date, whatever the device timezone', () => {
    expect(formatDay('2026-11-20', 'en')).toBe('Friday 20 November');
    expect(formatDay('2026-01-01', 'en')).toBe('Thursday 1 January');
  });

  test('Arabic uses Arabic digits', () => {
    const label = formatDay('2026-11-20', 'ar');
    expect(label).toContain('٢٠');
    expect(label).toContain('الجمعة');
  });
});

describe('day rows', () => {
  const rows = [
    { habit_id: 'a', count: 3 },
    { habit_id: 'b', count: 1 },
  ];

  test('countsByHabit maps ids to counts', () => {
    expect(countsByHabit(rows)).toEqual({ a: 3, b: 1 });
    expect(countsByHabit([])).toEqual({});
  });

  test('withCount sets, adds and removes', () => {
    expect(countsByHabit(withCount(rows, 'a', 4))).toEqual({ a: 4, b: 1 });
    expect(countsByHabit(withCount(rows, 'c', 1))).toEqual({ a: 3, b: 1, c: 1 });
    expect(countsByHabit(withCount(rows, 'b', 0))).toEqual({ a: 3 });
  });
});

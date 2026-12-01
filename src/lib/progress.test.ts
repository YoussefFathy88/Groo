import type { HistoryRow } from './history';
import {
  habitPeriod,
  isCurrentOrFuture,
  canGoBack,
  isLimitedByHistory,
  loggedDays,
  monthDays,
  oldestDay,
  periodDays,
  periodEnd,
  periodStart,
  shiftPeriod,
  yearMonths,
} from './progress';

const row = (habit_id: string, local_date: string, count = 1): HistoryRow => ({
  habit_id,
  local_date,
  count,
  logged_on: local_date,
});

describe('periods', () => {
  it('week starts on Saturday', () => {
    // 2026-12-01 is a Tuesday; the week began Saturday 2026-11-28.
    expect(periodStart('week', '2026-12-01')).toBe('2026-11-28');
    expect(periodStart('week', '2026-11-28')).toBe('2026-11-28');
    expect(periodStart('week', '2026-12-04')).toBe('2026-11-28');
    expect(periodEnd('week', '2026-11-28')).toBe('2026-12-04');
    expect(periodDays('week', '2026-11-28')).toHaveLength(7);
  });
  it('month and year bounds, month lengths and leap years', () => {
    expect(periodStart('month', '2026-12-15')).toBe('2026-12-01');
    expect(periodEnd('month', '2026-02-01')).toBe('2026-02-28');
    expect(periodEnd('month', '2028-02-01')).toBe('2028-02-29');
    expect(periodDays('month', '2026-04-01')).toHaveLength(30);
    expect(periodStart('year', '2026-12-15')).toBe('2026-01-01');
    expect(periodEnd('year', '2026-01-01')).toBe('2026-12-31');
    expect(periodDays('year', '2028-01-01')).toHaveLength(366);
    expect(periodDays('year', '2026-01-01')).toHaveLength(365);
    expect(yearMonths('2026-01-01')).toHaveLength(12);
    expect(monthDays('2028-02')).toHaveLength(29);
  });
  it('shifts across year ends', () => {
    expect(shiftPeriod('week', '2026-11-28', -1)).toBe('2026-11-21');
    expect(shiftPeriod('month', '2026-01-01', -1)).toBe('2025-12-01');
    expect(shiftPeriod('month', '2026-12-01', 1)).toBe('2027-01-01');
    expect(shiftPeriod('year', '2026-01-01', -1)).toBe('2025-01-01');
  });
  it('knows the current period', () => {
    expect(isCurrentOrFuture('week', '2026-11-28', '2026-12-01')).toBe(true);
    expect(isCurrentOrFuture('week', '2026-11-21', '2026-12-01')).toBe(false);
    expect(isCurrentOrFuture('month', '2026-12-01', '2026-12-31')).toBe(true);
    expect(isCurrentOrFuture('year', '2025-01-01', '2026-12-01')).toBe(false);
  });
});

describe('loggedDays', () => {
  it('collects days with any habit, inside the period only, ignoring count 0', () => {
    const rows = [row('a', '2026-11-28'), row('b', '2026-11-28'), row('a', '2026-12-02', 0), row('a', '2026-11-20')];
    expect([...loggedDays(rows, '2026-11-28', '2026-12-04', new Set(['a', 'b']))]).toEqual(['2026-11-28']);
  });
});

describe('habitPeriod', () => {
  const data = '2025-10-28';
  it('counts done days over days so far (future days excluded)', () => {
    const rows = [row('a', '2026-11-28'), row('a', '2026-11-30')];
    const p = habitPeriod(rows, 'a', '2026-01-01', '2026-11-28', '2026-12-04', '2026-12-01', data);
    expect(p.days).toBe(3); // Sat..Mon: today (Tue) is not logged yet, so it is not a miss
    expect(p.done).toBe(2);
    expect(p.percent).toBe(67);
  });
  it('starts counting at the habit start (created mid-period)', () => {
    const rows = [row('a', '2026-12-01')];
    const p = habitPeriod(rows, 'a', '2026-11-30', '2026-11-28', '2026-12-04', '2026-12-01', data);
    expect(p.days).toBe(2);
    expect(p.percent).toBe(50);
  });
  it('counts today once it is logged', () => {
    const p = habitPeriod([row('a', '2026-12-01')], 'a', '2026-01-01', '2026-11-28', '2026-12-04', '2026-12-01', data);
    expect(p).toMatchObject({ days: 4, done: 1, percent: 25 });
  });
  it('counts backfilled logs from before the habit was created', () => {
    const rows = [row('a', '2026-11-29'), row('a', '2026-12-01')];
    const p = habitPeriod(rows, 'a', '2026-11-30', '2026-11-28', '2026-12-04', '2026-12-01', data);
    expect(p).toMatchObject({ days: 3, done: 2, percent: 67 }); // counted from the backfilled day (29th)
  });
  it('never rounds to 0 or 100 when partly done', () => {
    const day = (i: number) => new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10);
    // Jan 1 .. Jul 19 = 200 days, all logged except Jan 2: 99.5% rounds to 100, shown as 99.
    const rows = Array.from({ length: 200 }, (_, i) => i).filter((i) => i !== 1).map((i) => row('a', day(i)));
    expect(habitPeriod(rows, 'a', '2026-01-01', '2026-01-01', '2026-12-31', '2026-07-19', data).percent).toBe(99);
    // One day done of 365: 0.27% rounds to 0, shown as 1.
    const one = habitPeriod([row('a', '2026-01-05')], 'a', '2026-01-01', '2026-01-01', '2026-12-31', '2027-03-01', data);
    expect(one.percent).toBe(1);
  });
  it('ignores other habits and count 0', () => {
    const rows = [row('b', '2026-12-01'), row('a', '2026-12-01', 0)];
    expect(habitPeriod(rows, 'a', '2026-01-01', '2026-11-28', '2026-12-04', '2026-12-01', data).percent).toBe(0);
  });
  it('is null when the habit did not exist in the period yet', () => {
    const p = habitPeriod([], 'a', '2026-12-01', '2026-11-01', '2026-11-30', '2026-12-01', data);
    expect(p).toMatchObject({ days: 0, percent: null, done: 0 });
  });
  it('is null for a period fully in the future', () => {
    expect(habitPeriod([], 'a', '2026-01-01', '2027-01-01', '2027-12-31', '2026-12-01', data).percent).toBeNull();
  });
  it('past periods use the whole period; leap year February', () => {
    const rows = Array.from({ length: 29 }, (_, i) => row('a', `2028-02-${String(i + 1).padStart(2, '0')}`));
    const p = habitPeriod(rows, 'a', '2020-01-01', '2028-02-01', '2028-02-29', '2028-06-01', '2027-01-01');
    expect(p).toMatchObject({ days: 29, done: 29, percent: 100 });
  });
  it('does not count days before the loaded history', () => {
    const p = habitPeriod([], 'a', '2020-01-01', '2025-01-01', '2025-12-31', '2026-12-01', '2025-10-28');
    expect(p.days).toBe(65); // 2025-10-28 .. 2025-12-31
  });
});

describe('isLimitedByHistory', () => {
  it('flags periods that start before the loaded history', () => {
    expect(isLimitedByHistory('2026-01-01', '2026-12-31', '2025-10-28', '2026-12-01')).toBe(false);
    expect(isLimitedByHistory('2025-01-01', '2025-12-31', '2025-10-28', '2026-12-01')).toBe(true);
    expect(isLimitedByHistory('2024-01-01', '2024-12-31', '2025-10-28', '2026-12-01')).toBe(true);
  });
});

describe('oldestDay / canGoBack', () => {
  it('uses the earliest habit data, clamped to the loaded history', () => {
    const rows = [row('a', '2026-11-20')];
    expect(oldestDay(rows, [{ id: 'a', start: '2026-11-25' }], '2025-10-28', '2026-12-01')).toBe('2026-11-20');
    expect(oldestDay([], [{ id: 'a', start: '2020-01-01' }], '2025-10-28', '2026-12-01')).toBe('2025-10-28');
  });
  it('stops going back once the previous period ends before the oldest day', () => {
    expect(canGoBack('week', '2026-11-28', '2026-11-27')).toBe(true);
    expect(canGoBack('week', '2026-11-28', '2026-11-28')).toBe(false);
    expect(canGoBack('year', '2026-01-01', '2025-12-31')).toBe(true);
    expect(canGoBack('year', '2026-01-01', '2026-01-01')).toBe(false);
  });
});

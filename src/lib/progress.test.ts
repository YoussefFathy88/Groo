import { addDays, type LocalDate } from './dates';
import {
  type DayRow,
  doneDaySet,
  firstDay,
  groupByYear,
  type PeriodBox,
  periodBoxes,
  withDayCount,
} from './progress';
import { goodWeeks, personalStreak, type StreakRules } from './streaks';

// Calendar anchors: 2026-11-28 and 2026-10-31 are Saturdays; 2026-12-01 is a Tuesday.
const rows = (...dates: LocalDate[]): DayRow[] => dates.map((d) => ({ local_date: d, count: 1 }));
/** Every day from `from` to `to`, inclusive. */
function range(from: LocalDate, to: LocalDate): LocalDate[] {
  const out: LocalDate[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}
const rules = (startDate: LocalDate, restDaysPerWeek = 1): StreakRules => ({ startDate, restDaysPerWeek });
const byKey = (boxes: PeriodBox[]) => Object.fromEntries(boxes.map((b) => [b.key, b]));

describe('periodBoxes: which boxes', () => {
  it('one month box from the first month to the current month, oldest first', () => {
    const boxes = periodBoxes('month', [], rules('2026-09-15'), '2026-12-01');
    expect(boxes.map((b) => b.key)).toEqual(['2026-09', '2026-10', '2026-11', '2026-12']);
    expect(boxes.map((b) => b.current)).toEqual([false, false, false, true]);
    expect(boxes[0].start).toBe('2026-09-01');
    expect(boxes[0].end).toBe('2026-09-30');
  });

  it('year boxes from the first year to this year', () => {
    const boxes = periodBoxes('year', [], rules('2024-06-01'), '2026-12-01');
    expect(boxes.map((b) => b.key)).toEqual(['2024', '2025', '2026']);
    expect(boxes[2].current).toBe(true);
    expect(boxes[1].start).toBe('2025-01-01');
    expect(boxes[1].end).toBe('2025-12-31');
  });

  it('crosses the year boundary month by month', () => {
    const boxes = periodBoxes('month', [], rules('2025-11-20'), '2026-02-03');
    expect(boxes.map((b) => b.key)).toEqual(['2025-11', '2025-12', '2026-01', '2026-02']);
  });

  it('a backfilled day before the start opens an earlier box', () => {
    const boxes = periodBoxes('month', rows('2026-10-30'), rules('2026-11-15'), '2026-12-01');
    expect(boxes[0].key).toBe('2026-10');
  });

  it('nothing when the habit starts after today', () => {
    expect(periodBoxes('month', [], rules('2026-12-05'), '2026-12-01')).toEqual([]);
  });

  it('a check-in after today never opens a box or counts', () => {
    const boxes = periodBoxes('month', rows('2027-01-03', '2026-12-01'), rules('2026-12-01'), '2026-12-01');
    expect(boxes.map((b) => b.key)).toEqual(['2026-12']);
    expect(boxes[0].done).toBe(1);
  });
});

describe('periodBoxes: days done and days possible', () => {
  it('a full past month counts all its days; today not logged is not counted yet', () => {
    const b = byKey(periodBoxes('month', rows(...range('2026-11-01', '2026-11-30')), rules('2026-11-01'), '2026-12-01'));
    expect(b['2026-11']).toMatchObject({ done: 30, possible: 30 });
    expect(b['2026-12']).toMatchObject({ done: 0, possible: 0, longestStreak: 0, current: true });
  });

  it('today counts once it is logged', () => {
    const b = byKey(periodBoxes('month', rows('2026-12-01'), rules('2026-11-01'), '2026-12-01'));
    expect(b['2026-12']).toMatchObject({ done: 1, possible: 1 });
  });

  it('the current month counts the days so far', () => {
    const b = byKey(periodBoxes('month', rows('2026-12-02'), rules('2026-11-01'), '2026-12-10'));
    // 1..9 so far (today not logged), one done.
    expect(b['2026-12']).toMatchObject({ done: 1, possible: 9 });
  });

  it('the first month counts from the habit start day', () => {
    const b = byKey(periodBoxes('month', rows('2026-11-20'), rules('2026-11-15'), '2026-12-01'));
    expect(b['2026-11']).toMatchObject({ done: 1, possible: 16 });
  });

  it('a backfilled day before the start moves the first day back', () => {
    const b = byKey(periodBoxes('month', rows('2026-11-03'), rules('2026-11-15'), '2026-12-01'));
    expect(b['2026-11']).toMatchObject({ done: 1, possible: 28 });
  });

  it('a partial day (1 of 5) counts; count 0 does not', () => {
    const data: DayRow[] = [
      { local_date: '2026-11-02', count: 1 },
      { local_date: '2026-11-03', count: 0 },
      { local_date: '2026-11-04', count: 5 },
    ];
    const b = byKey(periodBoxes('month', data, rules('2026-11-01'), '2026-12-01'));
    expect(b['2026-11'].done).toBe(2);
  });

  it('leap year: February 2028 has 29 days and 2028 has 366', () => {
    const data = rows(...range('2028-01-01', '2028-12-31'));
    const m = byKey(periodBoxes('month', data, rules('2028-01-01'), '2029-01-05'));
    expect(m['2028-02']).toMatchObject({ done: 29, possible: 29 });
    const y = byKey(periodBoxes('year', data, rules('2028-01-01'), '2029-01-05'));
    expect(y['2028']).toMatchObject({ done: 366, possible: 366 });
    expect(y['2029']).toMatchObject({ done: 0, possible: 4 });
  });

  it('a normal February has 28 days', () => {
    const m = byKey(periodBoxes('month', [], rules('2026-01-01'), '2026-03-05'));
    expect(m['2026-02'].possible).toBe(28);
  });
});

describe('periodBoxes: longest day streak inside the period', () => {
  it('a run crossing months is split at the month boundary', () => {
    const b = byKey(periodBoxes('month', rows(...range('2026-10-25', '2026-11-05')), rules('2026-10-25', 0), '2026-11-10'));
    expect(b['2026-10'].longestStreak).toBe(7);
    expect(b['2026-11'].longestStreak).toBe(5);
  });

  it('a run crossing years is split at the year boundary', () => {
    const b = byKey(periodBoxes('year', rows(...range('2025-12-20', '2026-01-10')), rules('2025-12-20', 0), '2026-01-10'));
    expect(b['2025'].longestStreak).toBe(12);
    expect(b['2026'].longestStreak).toBe(10);
  });

  it('a rest day keeps the run alive but does not add', () => {
    // Week Sat 7 - Fri 13 Nov, the 10th missed; then 14-20 all done.
    const data = rows(...range('2026-11-07', '2026-11-20').filter((d) => d !== '2026-11-10'));
    expect(byKey(periodBoxes('month', data, rules('2026-11-07', 1), '2026-11-20'))['2026-11'].longestStreak).toBe(13);
    expect(byKey(periodBoxes('month', data, rules('2026-11-07', 0), '2026-11-20'))['2026-11'].longestStreak).toBe(10);
  });

  it('misses earlier in a week that crosses months count toward that week', () => {
    // Week Sat 31 Oct - Fri 6 Nov, 1 rest day. Oct 31 missed, Nov 1 done, Nov 2 missed = 2nd miss.
    const missedOct31 = rows(...range('2026-10-24', '2026-10-30'), '2026-11-01', ...range('2026-11-03', '2026-11-06'));
    const b1 = byKey(periodBoxes('month', missedOct31, rules('2026-10-24', 1), '2026-11-06'));
    expect(b1['2026-10'].longestStreak).toBe(7);
    expect(b1['2026-11'].longestStreak).toBe(4);
    // Same, but Oct 31 done: Nov 2 is the week's only miss, so Nov 1 and 3-6 stay one run.
    const doneOct31 = [...missedOct31, ...rows('2026-10-31')];
    const b2 = byKey(periodBoxes('month', doneOct31, rules('2026-10-24', 1), '2026-11-06'));
    expect(b2['2026-11'].longestStreak).toBe(5);
  });

  it('rest days 0 to 3: two misses in one week', () => {
    // Sat 7 - Fri 13 Nov with Sun 8 and Tue 10 missed, then Sat 14 done.
    const data = rows(...range('2026-11-07', '2026-11-14').filter((d) => d !== '2026-11-08' && d !== '2026-11-10'));
    const streak = (rest: number) =>
      byKey(periodBoxes('month', data, rules('2026-11-07', rest), '2026-11-14'))['2026-11'].longestStreak;
    expect(streak(0)).toBe(4); // 11, 12, 13, 14
    expect(streak(1)).toBe(4); // the second miss breaks it
    expect(streak(2)).toBe(6);
    expect(streak(3)).toBe(6);
  });

  it('today not logged does not break the run', () => {
    const b = byKey(periodBoxes('month', rows(...range('2026-11-20', '2026-11-30')), rules('2026-11-20', 0), '2026-12-01'));
    expect(b['2026-11'].longestStreak).toBe(11);
    expect(b['2026-12'].longestStreak).toBe(0);
  });

  it('a backfilled day before the start counts', () => {
    const b = byKey(periodBoxes('month', rows('2026-11-13', '2026-11-14', '2026-11-15'), rules('2026-11-15', 0), '2026-11-15'));
    expect(b['2026-11'].longestStreak).toBe(3);
  });

  it('matches the flame when the whole history fits in one period', () => {
    // Deterministic pseudo-random history inside 2026.
    let seed = 7;
    const rnd = () => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed / 2147483648;
    };
    for (const rest of [0, 1, 2, 3]) {
      const data = rows(...range('2026-02-10', '2026-11-30').filter(() => rnd() < 0.8));
      const r = rules('2026-02-10', rest);
      const today = '2026-12-01';
      const year = byKey(periodBoxes('year', data, r, today))['2026'];
      const checkIns = data.map((d) => ({ date: d.local_date, count: d.count, loggedOn: d.local_date }));
      expect(year.longestStreak).toBe(personalStreak(checkIns, r, today).longest);
      // And the longest month run is never longer than the whole-year run.
      const months = periodBoxes('month', data, r, today);
      expect(Math.max(...months.map((m) => m.longestStreak))).toBeLessThanOrEqual(year.longestStreak);
      // Good weeks: the year's longest run is at most all good weeks.
      expect(year.longestGoodWeeks).toBeLessThanOrEqual(goodWeeks(checkIns, r, today));
    }
  });
});

describe('periodBoxes: longest good-weeks streak', () => {
  it('a week belongs to the month of its Friday; runs split at the month edge', () => {
    // Start Sat 7 Nov, every day done to today (Thu 10 Dec, logged).
    const b = byKey(periodBoxes('month', rows(...range('2026-11-07', '2026-12-10')), rules('2026-11-07', 1), '2026-12-10'));
    // Weeks ending Fri 13, 20, 27 Nov belong to November.
    expect(b['2026-11'].longestGoodWeeks).toBe(3);
    // Week 28 Nov - 4 Dec (Friday in December) + this week (only Fri 11 to come, 1 rest day).
    expect(b['2026-12'].longestGoodWeeks).toBe(2);
    const y = byKey(periodBoxes('year', rows(...range('2026-11-07', '2026-12-10')), rules('2026-11-07', 1), '2026-12-10'));
    expect(y['2026'].longestGoodWeeks).toBe(5);
  });

  it('a week crossing the year belongs to the year of its Friday', () => {
    // Week Sat 26 Dec 2026 - Fri 1 Jan 2027.
    const data = rows(...range('2026-12-26', '2027-01-01'));
    const y = byKey(periodBoxes('year', data, rules('2026-12-26', 0), '2027-01-05'));
    expect(y['2026'].longestGoodWeeks).toBe(0);
    expect(y['2027'].longestGoodWeeks).toBe(1);
    const m = byKey(periodBoxes('month', data, rules('2026-12-26', 0), '2027-01-05'));
    expect(m['2026-12'].longestGoodWeeks).toBe(0);
    expect(m['2027-01'].longestGoodWeeks).toBe(1);
  });

  it('a bad week breaks the run', () => {
    // Weeks from Sat 3 Oct: good, bad (nothing done), good, good. 0 rest days.
    const data = rows(...range('2026-10-03', '2026-10-09'), ...range('2026-10-17', '2026-10-30'));
    const b = byKey(periodBoxes('month', data, rules('2026-10-03', 0), '2026-11-02'));
    expect(b['2026-10'].longestGoodWeeks).toBe(2);
  });

  it('the current week counts only once it cannot fail', () => {
    // Sat 28 Nov - Tue 1 Dec done, 1 rest day: Wed-Fri still to come = 3 misses, not good yet.
    const data = rows(...range('2026-11-28', '2026-12-01'));
    expect(byKey(periodBoxes('month', data, rules('2026-11-28', 1), '2026-12-01'))['2026-12'].longestGoodWeeks).toBe(0);
    // With 3 rest days it can no longer fail.
    expect(byKey(periodBoxes('month', data, rules('2026-11-28', 3), '2026-12-01'))['2026-12'].longestGoodWeeks).toBe(1);
  });

  it('days before the habit start are not misses', () => {
    // Created Wed 2 Dec; Wed-Fri done: a good week even with 0 rest days.
    const data = rows('2026-12-02', '2026-12-03', '2026-12-04');
    expect(byKey(periodBoxes('month', data, rules('2026-12-02', 0), '2026-12-05'))['2026-12'].longestGoodWeeks).toBe(1);
  });

  it('a backfill before the start only adds a good week', () => {
    // Start 15 Nov, backfilled Fri 30 Oct: week 24-30 Oct is good (October), 31 Oct - 6 Nov has nothing.
    const b = byKey(periodBoxes('month', rows('2026-10-30'), rules('2026-11-15', 1), '2026-12-01'));
    expect(b['2026-10']).toMatchObject({ longestGoodWeeks: 1, longestStreak: 1, possible: 2, done: 1 });
    expect(b['2026-11'].longestGoodWeeks).toBe(0);
  });

  it('rest days 0 to 3 decide a week with two misses', () => {
    const data = rows(...range('2026-11-07', '2026-11-13').filter((d) => d !== '2026-11-08' && d !== '2026-11-10'));
    const weeks = (rest: number) =>
      byKey(periodBoxes('month', data, rules('2026-11-07', rest), '2026-11-20'))['2026-11'].longestGoodWeeks;
    expect(weeks(0)).toBe(0);
    expect(weeks(1)).toBe(0);
    expect(weeks(2)).toBe(1);
    expect(weeks(3)).toBe(1);
  });
});

describe('helpers', () => {
  it('doneDaySet keeps count >= 1 up to today', () => {
    const set = doneDaySet(
      [
        { local_date: '2026-11-01', count: 1 },
        { local_date: '2026-11-02', count: 0 },
        { local_date: '2026-12-09', count: 2 },
      ],
      '2026-12-01',
    );
    expect([...set]).toEqual(['2026-11-01']);
  });

  it('firstDay is the start day or an earlier done day', () => {
    expect(firstDay(new Set(['2026-11-20']), '2026-11-15')).toBe('2026-11-15');
    expect(firstDay(new Set(['2026-11-02']), '2026-11-15')).toBe('2026-11-02');
  });

  it('groupByYear keeps order and splits by year', () => {
    const boxes = periodBoxes('month', [], rules('2025-11-20'), '2026-02-03');
    expect(groupByYear(boxes).map((g) => [g.year, g.months.map((m) => m.key)])).toEqual([
      ['2025', ['2025-11', '2025-12']],
      ['2026', ['2026-01', '2026-02']],
    ]);
  });

  it('withDayCount sets, replaces and removes a day, kept sorted', () => {
    const base = rows('2026-11-01', '2026-11-05');
    expect(withDayCount(base, '2026-11-03', 2)).toEqual([
      { local_date: '2026-11-01', count: 1 },
      { local_date: '2026-11-03', count: 2 },
      { local_date: '2026-11-05', count: 1 },
    ]);
    expect(withDayCount(base, '2026-11-05', 3)[1]).toEqual({ local_date: '2026-11-05', count: 3 });
    expect(withDayCount(base, '2026-11-01', 0)).toEqual(rows('2026-11-05'));
  });
});

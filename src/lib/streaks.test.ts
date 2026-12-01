import { addDays, type LocalDate } from './dates';
import {
  type CheckIn,
  goodWeeks,
  isLate,
  isOnTimeForGroup,
  personalStreak,
  type StreakRules,
} from './streaks';

// Weeks start on Saturday: 2026-10-03, 2026-10-10, 2026-10-17, ...
const rules = (restDaysPerWeek = 1, startDate = '2026-10-03'): StreakRules => ({
  startDate,
  restDaysPerWeek,
});

/** On-time check-in. */
const done = (date: LocalDate, count = 1): CheckIn => ({ date, count, loggedOn: date });
/** Check-in logged `daysLate` days after the day. */
const late = (date: LocalDate, daysLate: number, count = 1): CheckIn => ({
  date,
  count,
  loggedOn: addDays(date, daysLate),
});
const days = (from: LocalDate, n: number) => Array.from({ length: n }, (_, i) => addDays(from, i));

describe('personalStreak: basics', () => {
  test('no check-ins gives zero and pending today', () => {
    expect(personalStreak([], rules(), '2026-10-03')).toEqual({
      current: 0,
      longest: 0,
      currentStartDate: null,
      today: 'pending',
    });
  });

  test('consecutive days count up', () => {
    const s = personalStreak(
      days('2026-10-03', 5).map((d) => done(d)),
      rules(),
      '2026-10-07',
    );
    expect(s.current).toBe(5);
    expect(s.currentStartDate).toBe('2026-10-03');
    expect(s.today).toBe('done');
  });

  test('today not logged yet keeps the streak (pending, not broken)', () => {
    const s = personalStreak(
      days('2026-10-03', 4).map((d) => done(d)),
      rules(0),
      '2026-10-07',
    );
    expect(s.current).toBe(4);
    expect(s.today).toBe('pending');
  });

  test('count 0 is not a done day', () => {
    const s = personalStreak([done('2026-10-03', 0)], rules(0), '2026-10-04');
    expect(s.current).toBe(0);
  });
});

describe('personalStreak: partial days', () => {
  test('1 of 5 prayers counts as a done day', () => {
    const s = personalStreak(
      [done('2026-10-03', 1), done('2026-10-04', 5)],
      rules(0),
      '2026-10-04',
    );
    expect(s.current).toBe(2);
  });
});

describe('personalStreak: rest days', () => {
  test('one miss within the allowance keeps the streak, without adding +1', () => {
    const checkIns = ['2026-10-03', '2026-10-04', '2026-10-06'].map((d) => done(d));
    const s = personalStreak(checkIns, rules(1), '2026-10-06');
    expect(s.current).toBe(3);
    expect(s.currentStartDate).toBe('2026-10-03');
  });

  test('missing more than the allowance in one week breaks it', () => {
    // Misses on Sun 10-04 and Mon 10-05 with 1 rest day: break on Mon.
    const checkIns = ['2026-10-03', '2026-10-06', '2026-10-07'].map((d) => done(d));
    const s = personalStreak(checkIns, rules(1), '2026-10-07');
    expect(s.current).toBe(2);
    expect(s.currentStartDate).toBe('2026-10-06');
    expect(s.longest).toBe(2);
  });

  test('0 rest days: any miss breaks', () => {
    const checkIns = ['2026-10-03', '2026-10-05'].map((d) => done(d));
    expect(personalStreak(checkIns, rules(0), '2026-10-05').current).toBe(1);
  });

  test('3 rest days allow 3 misses per week', () => {
    const checkIns = ['2026-10-03', '2026-10-07', '2026-10-08'].map((d) => done(d));
    expect(personalStreak(checkIns, rules(3), '2026-10-08').current).toBe(3);
  });

  test('allowance resets on Saturday (no carry-over)', () => {
    // Fri 10-09 uses week 1's rest day; Sun 10-11 uses week 2's.
    const checkIns = [...days('2026-10-03', 6), '2026-10-10', '2026-10-12'].map((d) => done(d));
    const s = personalStreak(checkIns, rules(1), '2026-10-12');
    expect(s.current).toBe(8);
  });

  test('unused rest days do not carry into the next week', () => {
    // Week 1: no misses. Week 2: two misses with 1 rest day: break.
    const checkIns = [...days('2026-10-03', 7), '2026-10-10', '2026-10-13'].map((d) => done(d));
    const s = personalStreak(checkIns, rules(1), '2026-10-13');
    expect(s.current).toBe(1);
    expect(s.longest).toBe(8);
  });
});

describe('personalStreak: logging past days', () => {
  test('a late log of any past day repairs the personal streak', () => {
    const checkIns = [
      done('2026-10-03'),
      late('2026-10-04', 10),
      late('2026-10-05', 9),
      done('2026-10-06'),
    ];
    expect(personalStreak(checkIns, rules(0), '2026-10-06').current).toBe(4);
  });

  test('coming back after a break: history counts, new run starts', () => {
    const checkIns = [
      ...days('2026-10-03', 5).map((d) => done(d)),
      done('2026-10-20'),
      done('2026-10-21'),
    ];
    const s = personalStreak(checkIns, rules(1), '2026-10-21');
    expect(s.longest).toBe(5);
    expect(s.current).toBe(2);
  });

  test('check-ins before the habit start date are still counted', () => {
    const s = personalStreak(
      [late('2026-10-01', 3), late('2026-10-02', 2), done('2026-10-03')],
      rules(0, '2026-10-03'),
      '2026-10-03',
    );
    expect(s.current).toBe(3);
  });

  test('isLate is true only for logs after the day', () => {
    expect(isLate(done('2026-10-03'))).toBe(false);
    expect(isLate(late('2026-10-03', 1))).toBe(true);
  });
});

describe('isOnTimeForGroup (Who showed up list)', () => {
  test('logged within 2 days is on time; 3 days late is not', () => {
    expect(isOnTimeForGroup(done('2026-10-03'))).toBe(true);
    expect(isOnTimeForGroup(late('2026-10-03', 2))).toBe(true);
    expect(isOnTimeForGroup(late('2026-10-03', 3))).toBe(false);
  });
});

// Weeks: 10-03..10-09, 10-10..10-16, 10-17..10-23, 10-24..10-30 (Saturday to Friday).
describe('goodWeeks', () => {
  const all = (from: LocalDate, n: number) => days(from, n).map((d) => done(d));

  test('no check-ins: zero good weeks', () => {
    expect(goodWeeks([], rules(1), '2026-10-20')).toBe(0);
  });

  test('a full week is good; the week ends on Friday', () => {
    expect(goodWeeks(all('2026-10-03', 7), rules(0), '2026-10-10')).toBe(1);
  });

  test('misses up to the rest days keep the week good', () => {
    const six = all('2026-10-03', 6); // Friday missed
    expect(goodWeeks(six, rules(1), '2026-10-12')).toBe(1);
    expect(goodWeeks(six, rules(0), '2026-10-12')).toBe(0);
  });

  test.each([0, 1, 2, 3])('rest days %i: allows exactly that many misses', (rest) => {
    const ok = all('2026-10-03', 7 - rest);
    const tooFew = all('2026-10-03', 6 - rest);
    expect(goodWeeks(ok, rules(rest), '2026-10-12')).toBe(1);
    expect(goodWeeks(tooFew, rules(rest), '2026-10-12')).toBe(0);
  });

  test('a bad week in the middle does not wipe earlier good weeks', () => {
    const checkIns = [
      ...all('2026-10-03', 7), // good
      done('2026-10-10'), // 6 misses: bad
      ...all('2026-10-17', 7), // good
    ];
    expect(goodWeeks(checkIns, rules(1), '2026-10-24')).toBe(2);
  });

  test('a gap of empty weeks just adds nothing', () => {
    const checkIns = [...all('2026-10-03', 7), ...all('2026-10-24', 7)];
    expect(goodWeeks(checkIns, rules(1), '2026-10-31')).toBe(2);
  });

  test('the current week counts only once it can no longer fail', () => {
    // Rest 1. Sat..Wed done (10-17..10-21); today is Wednesday, Thursday + Friday still to come.
    const sofar = all('2026-10-17', 5);
    expect(goodWeeks(sofar, rules(1, '2026-10-17'), '2026-10-21')).toBe(0);
    // Thursday done too: only Friday is left, which the rest day covers. Counted now.
    const thu = all('2026-10-17', 6);
    expect(goodWeeks(thu, rules(1, '2026-10-17'), '2026-10-22')).toBe(1);
    // Still counted on Friday before logging, and after the week ends.
    expect(goodWeeks(thu, rules(1, '2026-10-17'), '2026-10-23')).toBe(1);
    expect(goodWeeks(thu, rules(1, '2026-10-17'), '2026-10-30')).toBe(1);
  });

  test('today not logged yet is a possible miss, not a done day', () => {
    // Rest 0, full week except today (Friday): not counted until Friday is logged.
    const checkIns = all('2026-10-03', 6);
    expect(goodWeeks(checkIns, rules(0), '2026-10-09')).toBe(0);
    expect(goodWeeks([...checkIns, done('2026-10-09')], rules(0), '2026-10-09')).toBe(1);
  });

  test('backfilled (late) days count the same and can only raise the number', () => {
    const onTime = all('2026-10-03', 5);
    expect(goodWeeks(onTime, rules(1), '2026-10-20')).toBe(0);
    const repaired = [...onTime, late('2026-10-08', 10)];
    expect(goodWeeks(repaired, rules(1), '2026-10-20')).toBe(1);
  });

  test('habit created mid-week: days before the start day are not misses', () => {
    // Created Wednesday 10-07: only Wed, Thu, Fri belong to the first week.
    const start = '2026-10-07';
    expect(goodWeeks(all(start, 3), rules(0, start), '2026-10-12')).toBe(1);
    expect(goodWeeks(all(start, 2), rules(1, start), '2026-10-12')).toBe(1);
    expect(goodWeeks(all(start, 2), rules(0, start), '2026-10-12')).toBe(0);
  });

  test('a backfill before the start day never lowers good weeks', () => {
    // Created Wednesday 10-07, rest 0, Wed-Fri logged: 1 good week.
    const start = '2026-10-07';
    const base = all(start, 3);
    expect(goodWeeks(base, rules(0, start), '2026-10-12')).toBe(1);
    // Backfill Monday 10-05 (same week, before the start): Tuesday is not a miss. Still 1.
    expect(goodWeeks([...base, done('2026-10-05')], rules(0, start), '2026-10-12')).toBe(1);
    // Backfill the previous Thursday 10-01: its week becomes good too (Fri 10-02 is not a miss).
    expect(goodWeeks([...base, done('2026-10-01')], rules(0, start), '2026-10-12')).toBe(2);
  });

  test('backfilling any day before the start never lowers the count', () => {
    const start = '2026-10-14';
    const base = all(start, 3); // Wed-Fri of the week 10-10..10-16
    const before = goodWeeks(base, rules(0, start), '2026-10-20');
    for (let d = '2026-09-26'; d < start; d = addDays(d, 1)) {
      expect(goodWeeks([...base, done(d)], rules(0, start), '2026-10-20')).toBeGreaterThanOrEqual(
        before,
      );
    }
  });

  test('a first week needs at least one done day', () => {
    // Created Friday, nothing logged, 1 rest day: not a good week.
    expect(goodWeeks([], rules(1, '2026-10-09'), '2026-10-12')).toBe(0);
  });

  test('a day logged before the start day moves the first week back', () => {
    const start = '2026-10-17';
    const checkIns = [...all('2026-10-03', 7), ...all(start, 7)];
    expect(goodWeeks(checkIns, rules(1, start), '2026-10-24')).toBe(2);
  });

  test('partial days (1 of 5) count as done', () => {
    const checkIns = days('2026-10-03', 7).map((d) => done(d, 1));
    expect(goodWeeks(checkIns, rules(0), '2026-10-10')).toBe(1);
  });

  test('check-ins after today and count 0 rows are ignored', () => {
    const checkIns = [...all('2026-10-03', 6), done('2026-10-09', 0), done('2026-10-16')];
    expect(goodWeeks(checkIns, rules(0), '2026-10-12')).toBe(0);
  });

  test('a habit that starts after today has no weeks', () => {
    expect(goodWeeks([], rules(1, '2026-10-20'), '2026-10-12')).toBe(0);
  });

  test('never drops as days pass without logging', () => {
    const checkIns = [...all('2026-10-03', 7), ...all('2026-10-10', 6)];
    let prev = 0;
    for (let d = '2026-10-03'; d <= '2026-11-30'; d = addDays(d, 1)) {
      const n = goodWeeks(checkIns, rules(1), d);
      expect(n).toBeGreaterThanOrEqual(prev);
      prev = n;
    }
    expect(prev).toBe(2);
  });
});

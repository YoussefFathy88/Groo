import { addDays, type LocalDate } from './dates';
import {
  canCheer,
  categoryWeeksWon,
  type GroupMember,
  leaderboardCategories,
  loggedToday,
  memberToday,
  type Reaction,
  reviveOffer,
  showedUpThisWeek,
  type SharedHabit,
  todaySummary,
  weeklyLeaderboard,
} from './groups';
import type { CheckIn, Revive, StreakRules } from './streaks';

// Weeks start on Saturday: 2026-10-03, 2026-10-10, 2026-10-17, ...
const ci = (date: LocalDate, count = 1, daysLate = 0): CheckIn => ({
  date,
  count,
  loggedOn: addDays(date, daysLate),
});

const habit = (
  categoryKey: string | null,
  checkIns: CheckIn[],
  dailyTarget = categoryKey === 'prayer' ? 5 : 1,
  habitId = `${categoryKey ?? 'custom'}-h`,
): SharedHabit => ({ habitId, categoryKey, dailyTarget, checkIns });

const member = (
  userId: string,
  habits: SharedHabit[],
  opts: Partial<Omit<GroupMember, 'userId' | 'habits'>> = {},
): GroupMember => ({
  userId,
  habits,
  joinedOn: '2026-09-01',
  today: '2026-10-14',
  showOnLeaderboard: true,
  ...opts,
});

describe('memberToday', () => {
  const instant = new Date('2026-10-13T22:30:00Z');

  test('uses the member timezone, not the viewer one', () => {
    expect(memberToday(instant, 'Africa/Cairo')).toBe('2026-10-14'); // UTC+3 in October
    expect(memberToday(instant, 'America/New_York')).toBe('2026-10-13');
    expect(memberToday(instant, 'Asia/Riyadh')).toBe('2026-10-14');
  });

  test('falls back to UTC for an unknown timezone', () => {
    expect(memberToday(instant, 'Not/AZone')).toBe('2026-10-13');
  });
});

describe('loggedToday and todaySummary', () => {
  test('a member logged when any shared habit has a check-in on their today', () => {
    expect(loggedToday(member('a', [habit('prayer', [ci('2026-10-14', 1)])]))).toBe(true);
    expect(loggedToday(member('a', [habit('prayer', [ci('2026-10-13', 5)])]))).toBe(false);
  });

  test('each member is judged on their own day (timezones)', () => {
    // Same check-in date, but B is already on the next day.
    const a = member('a', [habit('sport', [ci('2026-10-14')])], { today: '2026-10-14' });
    const b = member('b', [habit('sport', [ci('2026-10-14')])], { today: '2026-10-15' });
    expect(todaySummary([a, b])).toMatchObject({
      logged: 1,
      total: 2,
      everyone: false,
      loggedUserIds: ['a'],
    });
  });

  test('n of m, and everyone logged', () => {
    const a = member('a', [habit('prayer', [ci('2026-10-14', 2)])]);
    const b = member('b', [habit('sport', [])]);
    expect(todaySummary([a, b])).toEqual({
      logged: 1,
      total: 2,
      everyone: false,
      loggedUserIds: ['a'],
      waitingUserIds: ['b'],
    });
    const b2 = member('b', [habit('sport', [ci('2026-10-14')])]);
    expect(todaySummary([a, b2]).everyone).toBe(true);
  });

  test('members who share nothing are not counted', () => {
    const a = member('a', [habit('quran', [ci('2026-10-14')])]);
    const lurker = member('z', []);
    expect(todaySummary([a, lurker])).toMatchObject({ logged: 1, total: 1, everyone: true });
  });

  test('empty group: nobody to celebrate', () => {
    expect(todaySummary([]).everyone).toBe(false);
    expect(todaySummary([member('z', [])]).everyone).toBe(false);
  });
});

describe('leaderboardCategories', () => {
  test('fixed categories of opted-in members only, custom habits excluded', () => {
    const a = member('a', [habit('prayer', []), habit(null, [])]);
    const b = member('b', [habit('sport', [])], { showOnLeaderboard: false });
    const c = member('c', [habit('quran', []), habit('prayer', [], 5, 'p2')]);
    expect(leaderboardCategories([a, b, c])).toEqual(['prayer', 'quran']);
  });
});

describe('weeklyLeaderboard', () => {
  const today = '2026-10-14'; // week of Saturday 2026-10-10

  test('points per category for this week, capped at the daily target', () => {
    const a = member('a', [
      habit('prayer', [ci('2026-10-10', 5), ci('2026-10-11', 3), ci('2026-10-09', 5)]),
    ]);
    const b = member('b', [habit('prayer', [ci('2026-10-12', 7)])]);
    expect(weeklyLeaderboard([a, b], 'prayer', today)).toEqual([
      { userId: 'a', points: 8, rank: 1, leading: true },
      { userId: 'b', points: 5, rank: 2, leading: false },
    ]);
  });

  test('only members sharing a habit in the category are listed', () => {
    const a = member('a', [habit('sport', [ci('2026-10-10')]), habit(null, [ci('2026-10-10')])]);
    const b = member('b', [habit('prayer', [])]);
    expect(weeklyLeaderboard([a, b], 'prayer', today)).toEqual([
      { userId: 'b', points: 0, rank: 1, leading: false },
    ]);
    expect(weeklyLeaderboard([a], 'prayer', today)).toEqual([]);
  });

  test('days before the join day do not count', () => {
    const a = member(
      'a',
      [habit('sport', [ci('2026-10-10'), ci('2026-10-11'), ci('2026-10-12')])],
      {
        joinedOn: '2026-10-11',
      },
    );
    expect(weeklyLeaderboard([a], 'sport', today)[0].points).toBe(2);
    // Same for weeks won: the join week counts only from the join day.
    const b = member('b', [habit('sport', [ci('2026-10-12')])], { joinedOn: '2026-10-03' });
    expect(categoryWeeksWon([a, b], 'sport', '2026-10-17').get('a')).toBe(1);
    const c = member(
      'c',
      [habit('sport', [ci('2026-10-10'), ci('2026-10-11'), ci('2026-10-12')])],
      {
        joinedOn: '2026-10-03',
      },
    );
    expect(categoryWeeksWon([a, c], 'sport', '2026-10-17').get('a')).toBe(0);
  });

  test('two habits in the same category add up, each capped at its own target', () => {
    const a = member('a', [
      habit('sport', [ci('2026-10-10', 1)], 1, 's1'),
      habit('sport', [ci('2026-10-10', 1)], 1, 's2'),
    ]);
    expect(weeklyLeaderboard([a], 'sport', today)[0].points).toBe(2);
  });

  test('late logs count only within 2 days', () => {
    const a = member('a', [habit('quran', [ci('2026-10-10', 1, 2), ci('2026-10-11', 1, 3)])]);
    expect(weeklyLeaderboard([a], 'quran', today)[0].points).toBe(1);
  });

  test('ties all lead and share a rank', () => {
    const mk = (id: string, n: number) =>
      member(id, [habit('quran', [ci('2026-10-10', 1)].slice(0, n))]);
    const rows = weeklyLeaderboard([mk('a', 1), mk('b', 1), mk('c', 0)], 'quran', today);
    expect(rows.map((r) => [r.userId, r.rank, r.leading])).toEqual([
      ['a', 1, true],
      ['b', 1, true],
      ['c', 3, false],
    ]);
  });

  test('a 0-point week has no leader', () => {
    const rows = weeklyLeaderboard(
      [member('a', [habit('quran', [])]), member('b', [habit('quran', [])])],
      'quran',
      today,
    );
    expect(rows.every((r) => !r.leading && r.rank === 1)).toBe(true);
  });

  test('opt-in only', () => {
    const a = member('a', [habit('sport', [ci('2026-10-10')])], { showOnLeaderboard: false });
    const b = member('b', [habit('sport', [])]);
    expect(weeklyLeaderboard([a, b], 'sport', today).map((r) => r.userId)).toEqual(['b']);
  });

  test('joining mid-week competes that week; joining next week does not', () => {
    const mid = member('mid', [habit('sport', [ci('2026-10-14')])], { joinedOn: '2026-10-13' });
    const lastDay = member('fri', [habit('sport', [])], { joinedOn: '2026-10-16' });
    const later = member('later', [habit('sport', [])], { joinedOn: '2026-10-17' });
    expect(weeklyLeaderboard([mid, lastDay, later], 'sport', today).map((r) => r.userId)).toEqual([
      'mid',
      'fri',
    ]);
  });

  test('Saturday starts a new week, Friday belongs to the old one', () => {
    const a = member('a', [habit('sport', [ci('2026-10-16'), ci('2026-10-17')])]);
    expect(weeklyLeaderboard([a], 'sport', '2026-10-16')[0].points).toBe(1);
    expect(weeklyLeaderboard([a], 'sport', '2026-10-17')[0].points).toBe(1);
    expect(weeklyLeaderboard([a], 'sport', '2026-10-23')[0].points).toBe(1);
    expect(weeklyLeaderboard([a], 'sport', '2026-10-24')[0].points).toBe(0);
  });
});

describe('categoryWeeksWon', () => {
  test('counts finished weeks won per category since joining, ties all win', () => {
    const a = member(
      'a',
      [
        habit('sport', [ci('2026-10-03'), ci('2026-10-10'), ci('2026-10-17')]),
        habit('quran', [ci('2026-10-03')]),
      ],
      { joinedOn: '2026-10-03' },
    );
    const b = member('b', [habit('sport', [ci('2026-10-10'), ci('2026-10-11')])], {
      joinedOn: '2026-10-08',
    });
    // Today in week of 10-17: finished weeks 10-03 (a wins) and 10-10 (b 2 vs a 1).
    const won = categoryWeeksWon([a, b], 'sport', '2026-10-18');
    expect(won.get('a')).toBe(1);
    expect(won.get('b')).toBe(1);
    expect(categoryWeeksWon([a, b], 'quran', '2026-10-18').get('a')).toBe(1);
  });

  test('opted-out members are not ranked', () => {
    const a = member('a', [habit('sport', [ci('2026-10-03')])], {
      joinedOn: '2026-10-03',
      showOnLeaderboard: false,
    });
    expect(categoryWeeksWon([a], 'sport', '2026-10-18').has('a')).toBe(false);
  });
});

describe('canCheer', () => {
  const myToday = '2026-10-14';
  const waiting = member('b', [habit('sport', [ci('2026-10-13')])]);
  const done = member('c', [habit('sport', [ci('2026-10-14')])]);

  test('friend in another timezone: judged on their day', () => {
    // My day is 10-14, theirs is already 10-15 and they logged 10-14 only.
    const ahead = member('d', [habit('sport', [ci('2026-10-14')])], { today: '2026-10-15' });
    expect(canCheer('a', ahead, [], myToday)).toBe(false);
  });

  test('cheer a friend who logged, once per day', () => {
    expect(canCheer('a', done, [], myToday)).toBe(true);
    expect(canCheer('a', waiting, [], myToday)).toBe(false);
    expect(
      canCheer(
        'a',
        done,
        [{ fromUser: 'a', toUser: 'c', kind: 'cheer', localDate: myToday }],
        myToday,
      ),
    ).toBe(false);
    expect(canCheer('c', done, [], myToday)).toBe(false);
  });

  test('an old nudge row does not block a cheer', () => {
    const nudge: Reaction = { fromUser: 'a', toUser: 'c', kind: 'nudge', localDate: myToday };
    expect(canCheer('a', done, [nudge], myToday)).toBe(true);
  });
});

describe('showedUpThisWeek', () => {
  // Week: Sat 2026-10-10 .. Fri 2026-10-16. Wednesday 10-14 is day 5.
  const wed = '2026-10-14';
  const days = (...d: LocalDate[]) => d.map((x) => ci(x));

  test('counts days with at least one shared log, out of days elapsed', () => {
    const a = member('a', [
      habit('prayer', days('2026-10-10', '2026-10-11')),
      habit(null, days('2026-10-11', '2026-10-13'), 1, 'h2'),
    ]);
    const out = showedUpThisWeek([a], wed);
    expect(out.elapsed).toBe(5);
    expect(out.rows).toEqual([{ userId: 'a', days: 3, rank: 1 }]);
  });

  test('resets on Saturday: only the new week counts, 1 day elapsed', () => {
    const a = member('a', [habit('sport', days('2026-10-09', '2026-10-10'))]);
    const sat = showedUpThisWeek([a], '2026-10-10');
    expect(sat.elapsed).toBe(1);
    expect(sat.rows[0].days).toBe(1);
    const fri = showedUpThisWeek([a], '2026-10-16');
    expect(fri.elapsed).toBe(7);
    expect(fri.rows[0].days).toBe(1);
    // The previous Friday (10-09) belongs to last week.
    expect(showedUpThisWeek([a], '2026-10-09').rows[0].days).toBe(1);
  });

  test('ties share a rank and zero sorts last; members sharing nothing are left out', () => {
    const a = member('a', [habit('sport', days('2026-10-10', '2026-10-12'))]);
    const b = member('b', [habit('sport', days('2026-10-11', '2026-10-13'))]);
    const c = member('c', [habit('sport', days('2026-10-14'))]);
    const none = member('n', [habit('sport', [])]);
    const nothing = member('z', []);
    const out = showedUpThisWeek([none, c, a, nothing, b], wed);
    expect(out.rows.map((r) => [r.userId, r.days, r.rank])).toEqual([
      ['a', 2, 1],
      ['b', 2, 1],
      ['c', 1, 3],
      ['n', 0, 4],
    ]);
  });

  test('late logs count only within 2 days; revived or later ones do not', () => {
    const a = member('a', [
      habit('sport', [
        ci('2026-10-10', 1, 2), // on time (2 days late)
        ci('2026-10-11', 1, 3), // too late for the group
        ci('2026-10-12', 0), // nothing logged
      ]),
    ]);
    expect(showedUpThisWeek([a], wed).rows[0].days).toBe(1);
  });

  test('a day with several habits counts once; future days are ignored', () => {
    const a = member('a', [
      habit('sport', days('2026-10-13')),
      habit(null, days('2026-10-13', '2026-10-15'), 1, 'h2'),
    ]);
    expect(showedUpThisWeek([a], wed).rows[0].days).toBe(1);
  });
});

describe('showedUpThisWeek mid-week joiner', () => {
  test('counts days only from the join day; elapsed stays the group week', () => {
    const a = member('a', [habit('sport', [ci('2026-10-10'), ci('2026-10-12'), ci('2026-10-13')])], {
      joinedOn: '2026-10-12',
    });
    const out = showedUpThisWeek([a], '2026-10-14');
    expect(out.elapsed).toBe(5);
    expect(out.rows[0].days).toBe(2);
  });
});

describe('reviveOffer', () => {
  const rules: StreakRules = { startDate: '2026-10-03', restDaysPerWeek: 0 };
  // Done every day 10-10..10-14 on time, except 10-12 which was logged 3 days late (on 10-15).
  const logs = [
    ci('2026-10-10'),
    ci('2026-10-11'),
    ci('2026-10-12', 1, 3),
    ci('2026-10-13'),
    ci('2026-10-14'),
  ];
  const today = '2026-10-15';

  test('offered after a log outside the 2-day window, with revives left', () => {
    expect(reviveOffer(logs[2], logs, [], [], rules, today)).toEqual({ offer: true, left: 3 });
  });

  test('not offered within the 2-day window', () => {
    const inWindow = [...logs.slice(0, 2), ci('2026-10-12', 1, 2), ...logs.slice(3)];
    expect(reviveOffer(inWindow[2], inWindow, [], [], rules, today).offer).toBe(false);
  });

  test('not offered when this month is used up; a new month resets', () => {
    const used: Revive[] = ['2026-10-01', '2026-10-02', '2026-10-03'].map((d) => ({
      date: d,
      usedOn: d,
    }));
    expect(reviveOffer(logs[2], logs, [], used, rules, today)).toEqual({ offer: false, left: 0 });
    expect(reviveOffer(logs[2], logs, [], used, rules, '2026-11-01').left).toBe(3);
  });

  test("other habits' revives count for the allowance, not for this habit's streak", () => {
    const other: Revive[] = [{ date: '2026-10-12', usedOn: '2026-10-14' }];
    // Another habit revived 10-12: this habit's 10-12 still needs its own revive.
    expect(reviveOffer(logs[2], logs, [], other, rules, today)).toEqual({ offer: true, left: 2 });
    // This habit already revived 10-12: no offer.
    expect(reviveOffer(logs[2], logs, other, other, rules, today).offer).toBe(false);
  });

  test('not offered when it would not raise the group streak', () => {
    const broken = [ci('2026-10-10', 1, 3), ci('2026-10-12'), ci('2026-10-13'), ci('2026-10-14')];
    // 10-11 is a missed day (0 rest days), so reviving 10-10 cannot extend the current run.
    expect(reviveOffer(broken[0], broken, [], [], rules, today).offer).toBe(false);
  });
});

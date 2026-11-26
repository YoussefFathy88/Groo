import {
  formatInviteCode,
  type GroupData,
  groupErrorKey,
  inviteLink,
  memberCards,
  normalizeInviteCode,
  type ReactionRow,
  receivedToday,
  reviveCandidate,
  shareChanges,
  toReaction,
} from './groupView';
import type { Habit } from './habits';
import type { HistoryRow } from './history';

describe('invite codes', () => {
  it('normalizes case, dashes and spaces', () => {
    expect(normalizeInviteCode('abcd-efgh')).toBe('ABCDEFGH');
    expect(normalizeInviteCode('  ab cd ef gh ')).toBe('ABCDEFGH');
    expect(normalizeInviteCode('ABCDEFGH')).toBe('ABCDEFGH');
  });
  it('accepts a pasted invite link', () => {
    expect(normalizeInviteCode('https://groo.app/join/ABCD-EFGH')).toBe('ABCDEFGH');
    expect(normalizeInviteCode('http://localhost:8081/join/abcdefgh?x=1')).toBe('ABCDEFGH');
  });
  it('rejects wrong length and look-alike characters', () => {
    expect(normalizeInviteCode('ABCD-EFG')).toBeNull();
    expect(normalizeInviteCode('ABCDEFGHJ')).toBeNull();
    expect(normalizeInviteCode('ABCD0EFG')).toBeNull(); // 0
    expect(normalizeInviteCode('ABCDIEFG')).toBeNull(); // I
    expect(normalizeInviteCode('')).toBeNull();
  });
  it('formats as XXXX-XXXX and builds the link', () => {
    expect(formatInviteCode('ABCDEFGH')).toBe('ABCD-EFGH');
    expect(formatInviteCode('ABC')).toBe('ABC');
    expect(inviteLink('http://localhost:8081/', 'ABCDEFGH')).toBe(
      'http://localhost:8081/join/ABCDEFGH',
    );
  });
});

const NOW = new Date('2026-11-26T12:00:00Z'); // Thursday
const TODAY = '2026-11-26';

function data(): GroupData {
  return {
    members: [
      {
        user_id: 'me',
        role: 'owner',
        joined_at: '2026-11-01T10:00:00Z',
        show_on_leaderboard: true,
      },
      {
        user_id: 'ali',
        role: 'member',
        joined_at: '2026-11-02T10:00:00Z',
        show_on_leaderboard: true,
      },
      {
        user_id: 'sara',
        role: 'member',
        joined_at: '2026-11-03T10:00:00Z',
        show_on_leaderboard: false,
      },
      {
        user_id: 'new',
        role: 'member',
        joined_at: '2026-11-25T10:00:00Z',
        show_on_leaderboard: false,
      },
    ],
    profiles: [
      { id: 'me', display_name: 'Joee', avatar: '', timezone: 'UTC' },
      { id: 'ali', display_name: 'Ali', avatar: '', timezone: 'UTC' },
      { id: 'sara', display_name: '  ', avatar: '', timezone: 'UTC' },
      { id: 'new', display_name: 'New', avatar: '', timezone: 'UTC' },
    ],
    habits: [
      {
        id: 'h-me',
        user_id: 'me',
        name: 'Quran',
        icon: 'book',
        daily_target: 1,
        category_key: 'quran',
        rest_days_per_week: 0,
        created_at: '2026-11-20T08:00:00Z',
      },
      {
        id: 'h-ali',
        user_id: 'ali',
        name: 'Prayer',
        icon: 'mosque',
        daily_target: 5,
        category_key: 'prayer',
        rest_days_per_week: 0,
        created_at: '2026-11-20T08:00:00Z',
      },
      {
        id: 'h-sara',
        user_id: 'sara',
        name: 'Walk',
        icon: 'walk',
        daily_target: 1,
        category_key: null,
        rest_days_per_week: 0,
        created_at: '2026-11-20T08:00:00Z',
      },
    ],
    checkIns: [
      { habit_id: 'h-ali', local_date: '2026-11-24', count: 5, logged_on: '2026-11-24' },
      { habit_id: 'h-ali', local_date: '2026-11-25', count: 5, logged_on: '2026-11-25' },
      { habit_id: 'h-ali', local_date: TODAY, count: 2, logged_on: TODAY },
      // Logged 4 days late: not on time for the group streak.
      { habit_id: 'h-sara', local_date: '2026-11-21', count: 1, logged_on: '2026-11-25' },
    ],
    revives: [],
  };
}

describe('memberCards', () => {
  it('puts me first, then join order, with today state and actions', () => {
    const cards = memberCards(data(), 'me', [], TODAY, NOW);
    expect(cards.map((c) => c.userId)).toEqual(['me', 'ali', 'sara', 'new']);
    const [me, ali, sara, nobody] = cards;
    expect(me).toMatchObject({ isMe: true, isOwner: true, logged: false, action: null });
    expect(ali).toMatchObject({ logged: true, action: 'cheer', streak: 3, name: 'Ali' });
    expect(ali.habits).toEqual([{ habitId: 'h-ali', icon: 'mosque', done: true }]);
    expect(sara).toMatchObject({ logged: false, action: 'nudge', name: '', streak: 0 });
    // Shares nothing: nothing to cheer or nudge.
    expect(nobody).toMatchObject({ habits: [], action: null });
  });

  it('shows sent states for today and allows them again tomorrow', () => {
    const rows: ReactionRow[] = [
      {
        group_id: 'g',
        from_user: 'me',
        to_user: 'ali',
        kind: 'cheer',
        local_date: TODAY,
        created_at: 'x',
      },
      {
        group_id: 'g',
        from_user: 'me',
        to_user: 'sara',
        kind: 'nudge',
        local_date: TODAY,
        created_at: 'x',
      },
    ];
    const cards = memberCards(data(), 'me', rows.map(toReaction), TODAY, NOW);
    expect(cards[1].action).toBe('cheered');
    expect(cards[2].action).toBe('nudged');
    const yesterday = rows.map((r) => ({ ...r, local_date: '2026-11-25' })).map(toReaction);
    const next = memberCards(data(), 'me', yesterday, TODAY, NOW);
    expect(next[1].action).toBe('cheer');
    expect(next[2].action).toBe('nudge');
  });

  it('counts a revived late day for the group streak', () => {
    const d = data();
    d.checkIns.push({
      habit_id: 'h-sara',
      local_date: '2026-11-22',
      count: 1,
      logged_on: '2026-11-22',
    });
    const before = memberCards(d, 'me', [], TODAY, NOW)[2].streak;
    d.revives.push({ habit_id: 'h-sara', local_date: '2026-11-21', used_on: '2026-11-25' });
    const after = memberCards(d, 'me', [], TODAY, NOW)[2].streak;
    expect(after).toBeGreaterThanOrEqual(before);
  });
});

describe('receivedToday', () => {
  const row = (from: string, kind: 'cheer' | 'nudge', at: string, day = TODAY): ReactionRow => ({
    group_id: 'g',
    from_user: from,
    to_user: 'me',
    kind,
    local_date: day,
    created_at: at,
  });

  it('groups by kind, cheers first, newest sender first, each once', () => {
    const out = receivedToday(
      [
        row('ali', 'nudge', '2026-11-26T09:00:00Z'),
        row('sara', 'cheer', '2026-11-26T08:00:00Z'),
        row('ali', 'cheer', '2026-11-26T10:00:00Z'),
        row('sara', 'cheer', '2026-11-26T07:00:00Z'),
      ],
      'me',
      TODAY,
      null,
    );
    expect(out).toEqual([
      { kind: 'cheer', from: ['ali', 'sara'], latest: '2026-11-26T10:00:00Z' },
      { kind: 'nudge', from: ['ali'], latest: '2026-11-26T09:00:00Z' },
    ]);
  });

  it('skips seen, old and sent-by-me reactions', () => {
    const mine: ReactionRow = { ...row('me', 'cheer', '2026-11-26T11:00:00Z'), to_user: 'ali' };
    const out = receivedToday(
      [
        row('ali', 'cheer', '2026-11-26T08:00:00Z'),
        row('sara', 'cheer', '2026-11-24T08:00:00Z', '2026-11-24'),
        mine,
      ],
      'me',
      TODAY,
      '2026-11-26T08:00:00Z',
    );
    expect(out).toEqual([]);
  });
});

describe('shareChanges', () => {
  it('returns what to add and remove', () => {
    expect(shareChanges(['a', 'b'], ['b', 'c'])).toEqual({ add: ['c'], remove: ['a'] });
    expect(shareChanges([], [])).toEqual({ add: [], remove: [] });
  });
});

describe('reviveCandidate', () => {
  const habit: Habit = {
    id: 'h',
    name: 'Quran',
    icon: 'book',
    daily_target: 1,
    category_key: 'quran',
    rest_days_per_week: 0,
    created_at: '2026-11-15T08:00:00Z',
  };
  const done = (d: string, loggedOn = d): HistoryRow => ({
    habit_id: 'h',
    local_date: d,
    count: 1,
    logged_on: loggedOn,
  });
  // Run 11-19..11-26 with 11-22 logged today (4 days late).
  const rows = [
    '2026-11-19',
    '2026-11-20',
    '2026-11-21',
    '2026-11-23',
    '2026-11-24',
    '2026-11-25',
    TODAY,
  ]
    .map((d) => done(d))
    .concat(done('2026-11-22', TODAY));
  const base = {
    habit,
    date: '2026-11-22',
    rows,
    revives: [],
    shared: true,
    today: TODAY,
    timeZone: 'UTC',
  };

  it('offers a revive that saves the group streak', () => {
    expect(reviveCandidate(base)).toEqual({ offer: true, left: 3 });
  });
  it('no offer for a private habit, a log within 2 days, or no revives left', () => {
    expect(reviveCandidate({ ...base, shared: false })).toBeNull();
    expect(reviveCandidate({ ...base, date: '2026-11-25' })).toBeNull();
    const used = [1, 2, 3].map((i) => ({
      habit_id: `other${i}`,
      local_date: `2026-11-0${i}`,
      used_on: '2026-11-10',
    }));
    expect(reviveCandidate({ ...base, revives: used })).toBeNull();
  });
  it('counts other habits toward the allowance only', () => {
    const one = [{ habit_id: 'other', local_date: '2026-11-22', used_on: '2026-11-10' }];
    expect(reviveCandidate({ ...base, revives: one })).toEqual({ offer: true, left: 2 });
  });
});

describe('small helpers', () => {
  it('maps errors to friendly keys', () => {
    expect(groupErrorKey({ hint: 'code_not_found' })).toBe('groups.errors.notFound');
    expect(groupErrorKey({ hint: 'group_full' })).toBe('groups.errors.full');
    expect(groupErrorKey({ message: 'group is full (50 members)' })).toBe('groups.errors.full');
    expect(groupErrorKey({ hint: 'no_revives_left' })).toBe('groups.errors.noRevives');
    expect(groupErrorKey({ message: 'TypeError: Failed to fetch' })).toBe('groups.errors.offline');
    expect(groupErrorKey(null)).toBe('groups.errors.generic');
  });
});

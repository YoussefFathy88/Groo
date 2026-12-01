import {
  formatInviteCode,
  type GroupData,
  groupErrorKey,
  inviteLink,
  memberCards,
  normalizeInviteCode,
  type ReactionRow,
  receivedToday,
  shareChanges,
  toReaction,
} from './groupView';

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
      // Logged 4 days late (still counts for the day streak, like her own).
      { habit_id: 'h-sara', local_date: '2026-11-21', count: 1, logged_on: '2026-11-25' },
    ],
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
    // Has not logged: nothing to do (nudge was removed 2026-12-01).
    expect(sara).toMatchObject({ logged: false, action: null, name: '', streak: 0 });
    // Shares nothing: nothing to cheer.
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
    ];
    const cards = memberCards(data(), 'me', rows.map(toReaction), TODAY, NOW);
    expect(cards[1].action).toBe('cheered');
    const yesterday = rows.map((r) => ({ ...r, local_date: '2026-11-25' })).map(toReaction);
    const next = memberCards(data(), 'me', yesterday, TODAY, NOW);
    expect(next[1].action).toBe('cheer');
  });

  it('shows the same day streak the member sees: late logs count too (2026-12-01)', () => {
    const d = data();
    for (const day of ['2026-11-22', '2026-11-23', '2026-11-24', '2026-11-25']) {
      d.checkIns.push({ habit_id: 'h-sara', local_date: day, count: 1, logged_on: day });
    }
    // 11-21 was logged 4 days late; it still counts: 11-21..11-25 = 5 days (today not logged yet).
    expect(memberCards(d, 'me', [], TODAY, NOW)[2]).toMatchObject({ streak: 5, streakCapped: false });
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

  it('shows cheers only (old nudge rows are ignored), newest sender first, each once', () => {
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

describe('small helpers', () => {
  it('maps errors to friendly keys', () => {
    expect(groupErrorKey({ hint: 'code_not_found' })).toBe('groups.errors.notFound');
    expect(groupErrorKey({ hint: 'group_full' })).toBe('groups.errors.full');
    expect(groupErrorKey({ message: 'group is full (50 members)' })).toBe('groups.errors.full');
    expect(groupErrorKey({ hint: 'no_revives_left' })).toBe('groups.errors.generic');
    expect(groupErrorKey({ message: 'TypeError: Failed to fetch' })).toBe('groups.errors.offline');
    expect(groupErrorKey(null)).toBe('groups.errors.generic');
  });
});

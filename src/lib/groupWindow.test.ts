import { addDays, weekStart } from './dates';
import type { GroupMember } from './groups';
import { categoryWeeksWon } from './groups';
import {
  boardStart,
  GROUP_DATA_DAYS,
  type GroupData,
  groupDataStart,
  memberCards,
  publicInviteLink,
  withinBoardWindow,
} from './groupView';

const TODAY = '2026-11-26'; // Thursday
const NOW = new Date('2026-11-26T12:00:00Z');

describe('publicInviteLink', () => {
  it('prefers the site URL, then the web origin', () => {
    expect(publicInviteLink('https://groo.app/', 'http://localhost:8081', 'ABCDEFGH')).toBe(
      'https://groo.app/join/ABCDEFGH',
    );
    expect(publicInviteLink('', 'http://localhost:8081', 'ABCDEFGH')).toBe(
      'http://localhost:8081/join/ABCDEFGH',
    );
  });
  it('never uses app schemes; null when no web address is known', () => {
    expect(publicInviteLink(undefined, 'exp://192.168.1.2:8081', 'ABCDEFGH')).toBeNull();
    expect(publicInviteLink('groo://', null, 'ABCDEFGH')).toBeNull();
    expect(publicInviteLink(null, null, 'ABCDEFGH')).toBeNull();
  });
});

describe('group data window', () => {
  it('covers the last 90 days', () => {
    expect(groupDataStart(TODAY)).toBe(addDays(TODAY, -(GROUP_DATA_DAYS - 1)));
  });
  it('the board starts at the first full week inside the window', () => {
    const start = boardStart(TODAY);
    expect(weekStart(start)).toBe(start); // a Saturday
    expect(start >= groupDataStart(TODAY)).toBe(true);
    expect(addDays(start, -7) < groupDataStart(TODAY)).toBe(true);
  });
  it('old members compete from the board start; newer ones from their join day', () => {
    const m = (userId: string, joinedOn: string): GroupMember => ({
      userId,
      joinedOn,
      today: TODAY,
      showOnLeaderboard: true,
      habits: [],
    });
    const out = withinBoardWindow([m('old', '2025-01-01'), m('new', '2026-11-20')], TODAY);
    expect(out[0].joinedOn).toBe(boardStart(TODAY));
    expect(out[1].joinedOn).toBe('2026-11-20');
  });
  it('weeks won ignore weeks before the window (M1)', () => {
    // I logged prayer in a week long before the window: no win is counted for it.
    const me: GroupMember = {
      userId: 'me',
      joinedOn: '2026-01-01',
      today: TODAY,
      showOnLeaderboard: true,
      habits: [
        {
          habitId: 'h',
          categoryKey: 'prayer',
          dailyTarget: 5,
          checkIns: [{ date: '2026-03-01', count: 5, loggedOn: '2026-03-01' }],
        },
      ],
    };
    expect(categoryWeeksWon([me], 'prayer', TODAY).get('me')).toBe(1);
    expect(categoryWeeksWon(withinBoardWindow([me], TODAY), 'prayer', TODAY).get('me')).toBe(0);
  });
});

describe('capped friend streaks', () => {
  function data(days: number): GroupData {
    const checkIns = Array.from({ length: days }, (_, i) => {
      const d = addDays(TODAY, -i);
      return { habit_id: 'h', local_date: d, count: 1, logged_on: d };
    }).filter((c) => c.local_date >= groupDataStart(TODAY)); // what the query loads
    return {
      members: [
        {
          user_id: 'me',
          role: 'owner',
          joined_at: '2025-01-01T00:00:00Z',
          show_on_leaderboard: true,
        },
        {
          user_id: 'ali',
          role: 'member',
          joined_at: '2025-01-01T00:00:00Z',
          show_on_leaderboard: true,
        },
      ],
      profiles: [
        { id: 'me', display_name: 'Me', avatar: '', timezone: 'UTC' },
        { id: 'ali', display_name: 'Ali', avatar: '', timezone: 'UTC' },
      ],
      habits: [
        {
          id: 'h',
          user_id: 'ali',
          name: 'Prayer',
          icon: 'mosque',
          daily_target: 5,
          category_key: 'prayer',
          rest_days_per_week: 1,
          created_at: '2025-01-01T00:00:00Z',
        },
      ],
      checkIns,
      revives: [],
    };
  }

  it('shows 90+ when the run reaches the window start', () => {
    const ali = memberCards(data(200), 'me', [], TODAY, NOW).find((c) => c.userId === 'ali')!;
    expect(ali.streak).toBe(GROUP_DATA_DAYS);
    expect(ali.streakCapped).toBe(true);
  });
  it('a shorter run shows its real length', () => {
    const ali = memberCards(data(20), 'me', [], TODAY, NOW).find((c) => c.userId === 'ali')!;
    expect(ali.streak).toBe(20);
    expect(ali.streakCapped).toBe(false);
  });
});

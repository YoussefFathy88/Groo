// Group rules: who logged today, "who showed up most this week", cheer, revive offer.
// (The points leaderboard and weeks-won helpers stay as pure code but the UI no longer uses them;
// nudge was removed from the client 2026-12-01.)
// Source of truth: docs/decisions.md and docs/streak-rules.md. Streak and point rules are
// reused from streaks.ts and scoring.ts, never repeated here.
import { addDays, daysBetween, type LocalDate, toLocalDate, weekStart } from './dates';
import { type LeaderboardMember, type ScoredCheckIn, weeklyScores, weeksWon } from './scoring';
import {
  canRevive,
  type CheckIn,
  isOnTimeForGroup,
  type Revive,
  revivesLeft,
  type StreakRules,
} from './streaks';

/** One habit a member shared with the group, with that habit's check-ins. */
export type SharedHabit = {
  habitId: string;
  /** Fixed category ('prayer', 'quran', 'sport') or null for a custom habit. */
  categoryKey: string | null;
  dailyTarget: number;
  checkIns: CheckIn[];
};

export type GroupMember = {
  userId: string;
  /** The member's local day of joining (from joined_at in the member's timezone). */
  joinedOn: LocalDate;
  /** The member's own local "today" (their timezone, not the viewer's). */
  today: LocalDate;
  showOnLeaderboard: boolean;
  habits: SharedHabit[];
};

export type Reaction = {
  fromUser: string;
  toUser: string;
  kind: 'cheer' | 'nudge';
  /** The sender's local day (set by the server). */
  localDate: LocalDate;
};

/** A member's local today, from the timezone on their profile. */
export function memberToday(now: Date, timeZone: string): LocalDate {
  try {
    return toLocalDate(now, timeZone);
  } catch {
    return toLocalDate(now, 'UTC');
  }
}

/** True when the member logged any shared habit on their own today. */
export function loggedToday(member: GroupMember): boolean {
  return member.habits.some((h) => h.checkIns.some((c) => c.date === member.today && c.count >= 1));
}

export type TodaySummary = {
  logged: number;
  /** Members who share at least one habit. A member sharing nothing has nothing to log. */
  total: number;
  /** "Everyone checked in today" celebration. */
  everyone: boolean;
  loggedUserIds: string[];
  waitingUserIds: string[];
};

/** "n of m logged today" for the group feed. */
export function todaySummary(members: GroupMember[]): TodaySummary {
  const sharing = members.filter((m) => m.habits.length > 0);
  const loggedUserIds = sharing.filter(loggedToday).map((m) => m.userId);
  const waitingUserIds = sharing.filter((m) => !loggedToday(m)).map((m) => m.userId);
  return {
    logged: loggedUserIds.length,
    total: sharing.length,
    everyone: sharing.length > 0 && waitingUserIds.length === 0,
    loggedUserIds,
    waitingUserIds,
  };
}

/** Fixed categories that have a leaderboard in this group (opted-in members' shared habits). */
export function leaderboardCategories(members: GroupMember[]): string[] {
  const keys = new Set<string>();
  for (const m of members) {
    if (!m.showOnLeaderboard) continue;
    for (const h of m.habits) if (h.categoryKey) keys.add(h.categoryKey);
  }
  return [...keys].sort();
}

/**
 * Opted-in members who share a habit in this category, in the shape scoring.ts expects.
 * Only days on or after the member's join day count.
 */
function categoryMembers(members: GroupMember[], categoryKey: string): LeaderboardMember[] {
  return members
    .filter((m) => m.showOnLeaderboard && m.habits.some((h) => h.categoryKey === categoryKey))
    .map((m) => ({
      userId: m.userId,
      joinedOn: m.joinedOn,
      checkIns: m.habits
        .filter((h) => h.categoryKey === categoryKey)
        .flatMap((h) =>
          h.checkIns
            .filter((c) => c.date >= m.joinedOn)
            .map((c): ScoredCheckIn => ({ ...c, dailyTarget: h.dailyTarget })),
        ),
    }));
}

export type LeaderboardRow = {
  userId: string;
  points: number;
  /** 1-based. Ties share a rank (1, 1, 3). */
  rank: number;
  /** Top score of the week and above 0. Ties all lead; a 0-point week has no leader. */
  leading: boolean;
};

/**
 * Weekly leaderboard for one category, for the week containing `today` (the viewer's day).
 * Opt-in members who share a habit in this category; a member competes from the week they
 * joined, with days from their join day on. Only check-ins logged within 2 days count (scoring.ts).
 */
export function weeklyLeaderboard(
  members: GroupMember[],
  categoryKey: string,
  today: LocalDate,
): LeaderboardRow[] {
  const week = weekStart(today);
  const weekEnd = addDays(week, 6);
  const competing = categoryMembers(members, categoryKey).filter((m) => m.joinedOn <= weekEnd);
  const scores = weeklyScores(competing, week);
  const best = scores[0]?.points ?? 0;
  return scores.map((s) => ({
    userId: s.userId,
    points: s.points,
    rank: scores.filter((o) => o.points > s.points).length + 1,
    leading: best > 0 && s.points === best,
  }));
}

/** Lifetime "weeks won" per opted-in member for one category, finished weeks since joining. */
export function categoryWeeksWon(
  members: GroupMember[],
  categoryKey: string,
  today: LocalDate,
): Map<string, number> {
  return weeksWon(categoryMembers(members, categoryKey), today);
}

export type ShowedUpRow = {
  userId: string;
  /** Days this week (Saturday to the viewer's today) with at least one on-time shared log. */
  days: number;
  /** 1-based. Ties share a rank (1, 1, 3). */
  rank: number;
};

export type ShowedUpWeek = {
  /** Days elapsed this week including today (1 on Saturday, up to 7 on Friday). */
  elapsed: number;
  rows: ShowedUpRow[];
};

/**
 * "Who showed up most this week" (decided 2026-12-01): every member who shares at least one
 * habit, ranked by the number of days this week (starts Saturday, the viewer's day) on which
 * they logged at least one shared habit. Only logs that count for the group streak count
 * (logged within 2 days, isOnTimeForGroup). Ties share a rank; zero days sort last.
 */
export function showedUpThisWeek(members: GroupMember[], today: LocalDate): ShowedUpWeek {
  const week = weekStart(today);
  const elapsed = daysBetween(week, today) + 1;
  const counted = members
    .filter((m) => m.habits.length > 0)
    .map((m) => {
      const days = new Set<LocalDate>();
      // Members count from the day they joined, not from the start of the week.
      const from = m.joinedOn > week ? m.joinedOn : week;
      for (const h of m.habits) {
        for (const c of h.checkIns) {
          if (c.count >= 1 && c.date >= from && c.date <= today && isOnTimeForGroup(c)) {
            days.add(c.date);
          }
        }
      }
      return { userId: m.userId, days: days.size };
    })
    .sort((a, b) => b.days - a.days);
  const rows = counted.map((r) => ({
    ...r,
    rank: counted.filter((o) => o.days > r.days).length + 1,
  }));
  return { elapsed, rows };
}

/** Cheer: a co-member who logged today and was not already cheered by me today. */
export function canCheer(
  me: string,
  friend: GroupMember,
  reactions: Reaction[],
  myToday: LocalDate,
): boolean {
  if (friend.userId === me || !loggedToday(friend)) return false;
  return !sentToday(me, friend.userId, 'cheer', reactions, myToday);
}

function sentToday(
  from: string,
  to: string,
  kind: Reaction['kind'],
  reactions: Reaction[],
  myToday: LocalDate,
): boolean {
  return reactions.some(
    (r) => r.fromUser === from && r.toUser === to && r.kind === kind && r.localDate === myToday,
  );
}

export type ReviveOffer = { offer: boolean; left: number };

/**
 * After a late log: offer "Revive? (N left)" when the log missed the 2-day group window,
 * a revive is left this month, and it raises the group streak (rule in streaks.ts).
 * `habitRevives` (this habit) drive the streak; `allRevives` (all my habits) the monthly allowance.
 */
export function reviveOffer(
  checkIn: CheckIn,
  checkIns: CheckIn[],
  habitRevives: Revive[],
  allRevives: Revive[],
  rules: StreakRules,
  today: LocalDate,
): ReviveOffer {
  const left = revivesLeft(allRevives, today);
  return { offer: canRevive(checkIn, checkIns, habitRevives, rules, today, left), left };
}

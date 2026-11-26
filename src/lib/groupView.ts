// Pure helpers for the Groups screens: invite codes, the member list view model, received
// cheers/nudges, share changes and the revive candidate. No React, no network.
// Rules live in groups.ts / streaks.ts / scoring.ts; this file only shapes data for the UI.

import { addDays, daysBetween, type LocalDate, toLocalDate, weekStart } from './dates';
import {
  canCheer,
  canNudge,
  type GroupMember,
  loggedToday,
  memberToday,
  type Reaction,
  reviveOffer,
  type ReviveOffer,
} from './groups';
import type { Habit } from './habits';
import { checkInsByHabit, habitStartDate, type HistoryRow } from './history';
import { GROUP_WINDOW_DAYS, groupStreak, type Revive } from './streaks';

// Invite codes -----------------------------------------------------------------------------

/** 8 characters from the DB alphabet (no 0/O, 1/I). */
const CODE_RE = /^[A-HJ-NP-Z2-9]{8}$/;

/**
 * A typed or pasted code → the stored form (8 upper-case characters), or null if it can't be one.
 * Case, spaces and dashes are ignored. A pasted invite link works too (its last path part).
 */
export function normalizeInviteCode(raw: string): string | null {
  let text = raw.trim();
  const slash = text.lastIndexOf('/');
  if (slash >= 0) text = text.slice(slash + 1);
  text = text.split(/[?#]/)[0] ?? '';
  const code = text.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  return CODE_RE.test(code) ? code : null;
}

/** ABCDEFGH → ABCD-EFGH (how the app shows codes). */
export function formatInviteCode(code: string): string {
  return code.length === 8 ? `${code.slice(0, 4)}-${code.slice(4)}` : code;
}

/** <origin>/join/<CODE> */
export function inviteLink(origin: string, code: string): string {
  return `${origin.replace(/\/+$/, '')}/join/${code}`;
}

/**
 * The public web link for an invite: the site URL (EXPO_PUBLIC_SITE_URL) if set, else the web
 * page's own origin. Only http(s) links: never an app scheme (groo://, exp://). null when none
 * is known (native app before the domain is set): then the invite shares the code only.
 */
export function publicInviteLink(
  siteUrl: string | null | undefined,
  webOrigin: string | null | undefined,
  code: string,
): string | null {
  for (const base of [siteUrl, webOrigin]) {
    const b = base?.trim();
    if (b && /^https?:\/\/[^/]/i.test(b)) return inviteLink(b, code);
  }
  return null;
}

// Group data window --------------------------------------------------------------------------

/**
 * Friends' check-ins load for the last 90 days only (decided 2026-11-27, Developer default);
 * my own history keeps 400 days. A friend's group streak that reaches the window start shows "90+".
 */
export const GROUP_DATA_DAYS = 90;

/** First local day of friends' check-ins in the group query. */
export function groupDataStart(today: LocalDate): LocalDate {
  return addDays(today, -(GROUP_DATA_DAYS - 1));
}

/**
 * First leaderboard week fully inside the data window (a Saturday). Weeks before it are not
 * counted for "weeks won" in M1 (friends' older check-ins are not loaded).
 */
export function boardStart(today: LocalDate): LocalDate {
  const start = groupDataStart(today);
  const week = weekStart(start);
  return week < start ? addDays(week, 7) : week;
}

/** Members as the leaderboard should see them: nobody competes before boardStart. */
export function withinBoardWindow(members: GroupMember[], today: LocalDate): GroupMember[] {
  const from = boardStart(today);
  return members.map((m) => (m.joinedOn < from ? { ...m, joinedOn: from } : m));
}

// Group data as the app reads it ---------------------------------------------------------

export type MemberRow = {
  user_id: string;
  role: 'owner' | 'member';
  joined_at: string;
  show_on_leaderboard: boolean;
};
export type ProfileRow = { id: string; display_name: string; avatar: string; timezone: string };
export type SharedHabitRow = Habit & { user_id: string };
export type GroupCheckInRow = Pick<HistoryRow, 'habit_id' | 'local_date' | 'count' | 'logged_on'>;
export type ReviveRow = { habit_id: string; local_date: LocalDate; used_on: LocalDate };

/** Everything one group view needs. `habits` = habits shared to THIS group. */
export type GroupData = {
  members: MemberRow[];
  profiles: ProfileRow[];
  habits: SharedHabitRow[];
  checkIns: GroupCheckInRow[];
  revives: ReviveRow[];
};

/** A cheer or nudge row (sender or receiver is me). */
export type ReactionRow = {
  group_id: string;
  from_user: string;
  to_user: string;
  kind: 'cheer' | 'nudge';
  local_date: LocalDate;
  created_at: string;
};

export function toReaction(r: ReactionRow): Reaction {
  return { fromUser: r.from_user, toUser: r.to_user, kind: r.kind, localDate: r.local_date };
}

function timeZoneOf(data: GroupData, userId: string): string {
  return data.profiles.find((p) => p.id === userId)?.timezone || 'UTC';
}

function safeLocalDate(iso: string, timeZone: string): LocalDate {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  try {
    return toLocalDate(d, timeZone);
  } catch {
    return toLocalDate(d, 'UTC');
  }
}

/** The group data in the shape groups.ts expects (each member in their own timezone). */
export function toGroupMembers(data: GroupData, now: Date): GroupMember[] {
  const byHabit = checkInsByHabit(data.checkIns.map((c) => ({ ...c })));
  return data.members.map((m) => {
    const tz = timeZoneOf(data, m.user_id);
    return {
      userId: m.user_id,
      joinedOn: safeLocalDate(m.joined_at, tz),
      today: memberToday(now, tz),
      showOnLeaderboard: m.show_on_leaderboard,
      habits: data.habits
        .filter((h) => h.user_id === m.user_id)
        .map((h) => ({
          habitId: h.id,
          categoryKey: h.category_key,
          dailyTarget: h.daily_target,
          checkIns: byHabit[h.id] ?? [],
        })),
    };
  });
}

// Member list ----------------------------------------------------------------------------

export type MemberAction = 'cheer' | 'nudge' | 'cheered' | 'nudged' | null;

export type MemberCard = {
  userId: string;
  /** Display name; '' when the member has not set one (the screen shows a friendly fallback). */
  name: string;
  /** Avatar key from Groo's set ('' = initial on a color circle). */
  avatar: string;
  isMe: boolean;
  isOwner: boolean;
  logged: boolean;
  /** The member's shared habits with today's state (their own today). */
  habits: { habitId: string; icon: string; done: boolean }[];
  /** Best current group streak across their shared habits (2-day window + revives). */
  streak: number;
  /** The streak reaches the start of the loaded window: show it as "90+". */
  streakCapped: boolean;
  action: MemberAction;
};

function actionFor(
  me: string,
  member: GroupMember,
  reactions: Reaction[],
  myToday: LocalDate,
): MemberAction {
  if (member.userId === me || member.habits.length === 0) return null;
  const sent = (kind: Reaction['kind']) =>
    reactions.some(
      (r) =>
        r.fromUser === me &&
        r.toUser === member.userId &&
        r.kind === kind &&
        r.localDate === myToday,
    );
  if (loggedToday(member)) {
    if (canCheer(me, member, reactions, myToday)) return 'cheer';
    return sent('cheer') ? 'cheered' : null;
  }
  if (canNudge(me, member, reactions, myToday)) return 'nudge';
  return sent('nudge') ? 'nudged' : null;
}

/** The member list of one group: me first, then by join order. */
export function memberCards(
  data: GroupData,
  me: string,
  reactions: Reaction[],
  myToday: LocalDate,
  now: Date,
): MemberCard[] {
  const members = toGroupMembers(data, now);
  const cards = members.map((m): MemberCard => {
    const row = data.members.find((r) => r.user_id === m.userId);
    const profile = data.profiles.find((p) => p.id === m.userId);
    const tz = timeZoneOf(data, m.userId);
    const habits = data.habits.filter((h) => h.user_id === m.userId);
    // Friends' data starts at the window; my own is complete (400 days).
    const windowStart = m.userId === me ? null : groupDataStart(myToday);
    let streak = 0;
    let streakCapped = false;
    for (const h of habits) {
      const shared = m.habits.find((s) => s.habitId === h.id);
      const revives: Revive[] = data.revives
        .filter((r) => r.habit_id === h.id)
        .map((r) => ({ date: r.local_date, usedOn: r.used_on }));
      const habitStart = habitStartDate(h.created_at, tz);
      const cut = !!windowStart && habitStart < windowStart;
      const s = groupStreak(
        shared?.checkIns ?? [],
        revives,
        { startDate: cut ? windowStart : habitStart, restDaysPerWeek: h.rest_days_per_week },
        m.today,
      );
      // A run that starts in the window's first week may go on before it (rest days allow
      // a few missed days), so we can't know its real length.
      const capped =
        cut && !!s.currentStartDate && daysBetween(windowStart, s.currentStartDate) < 7;
      if (s.current > streak || (s.current === streak && capped)) {
        streak = s.current;
        streakCapped = capped;
      }
    }
    return {
      userId: m.userId,
      name: profile?.display_name.trim() ?? '',
      avatar: profile?.avatar ?? '',
      isMe: m.userId === me,
      isOwner: row?.role === 'owner',
      logged: loggedToday(m),
      habits: m.habits.map((s) => ({
        habitId: s.habitId,
        icon: habits.find((h) => h.id === s.habitId)?.icon ?? 'sprout',
        done: s.checkIns.some((c) => c.date === m.today && c.count >= 1),
      })),
      streak,
      streakCapped,
      action: actionFor(me, m, reactions, myToday),
    };
  });
  const order = new Map(data.members.map((r, i) => [r.user_id, i]));
  return cards.sort((a, b) =>
    a.isMe !== b.isMe ? (a.isMe ? -1 : 1) : (order.get(a.userId) ?? 0) - (order.get(b.userId) ?? 0),
  );
}

// Received cheers and nudges ------------------------------------------------------------

export type ReceivedSummary = {
  kind: 'cheer' | 'nudge';
  /** Senders, newest first, each once. */
  from: string[];
  /** Newest created_at among them (for "seen" tracking). */
  latest: string;
};

/**
 * Cheers and nudges I received today (my day), newer than `seenAt`, grouped by kind.
 * Cheers come first: a nudge never shows alone above a cheer.
 */
export function receivedToday(
  rows: ReactionRow[],
  me: string,
  myToday: LocalDate,
  seenAt: string | null,
): ReceivedSummary[] {
  // The sender's day may differ by one from mine; "today" here means sent in the last day or so.
  const fresh = rows
    .filter((r) => r.to_user === me && Math.abs(daysBetween(r.local_date, myToday)) <= 1)
    .filter((r) => !seenAt || r.created_at > seenAt)
    .sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
  const out: ReceivedSummary[] = [];
  for (const kind of ['cheer', 'nudge'] as const) {
    const of = fresh.filter((r) => r.kind === kind);
    if (of.length === 0) continue;
    out.push({ kind, from: [...new Set(of.map((r) => r.from_user))], latest: of[0].created_at });
  }
  return out;
}

// Sharing ------------------------------------------------------------------------------------

/** What to insert and delete to go from the current shares to the wanted ones. */
export function shareChanges(
  current: Iterable<string>,
  wanted: Iterable<string>,
): { add: string[]; remove: string[] } {
  const cur = new Set(current);
  const want = new Set(wanted);
  return {
    add: [...want].filter((id) => !cur.has(id)),
    remove: [...cur].filter((id) => !want.has(id)),
  };
}

// Revive ---------------------------------------------------------------------------------------

/**
 * After logging `date` on a habit: whether to offer "Revive? (N left)". Only for a habit shared
 * with a group, logged more than 2 days late, when a revive is left and it raises the group streak.
 * `rows` is the user's history including the new log.
 */
export function reviveCandidate(input: {
  habit: Habit;
  date: LocalDate;
  rows: readonly HistoryRow[];
  revives: readonly ReviveRow[];
  shared: boolean;
  today: LocalDate;
  timeZone: string;
}): ReviveOffer | null {
  const { habit, date, rows, revives, shared, today, timeZone } = input;
  if (!shared || daysBetween(date, today) <= GROUP_WINDOW_DAYS) return null;
  const checkIns = checkInsByHabit(rows.filter((r) => r.habit_id === habit.id))[habit.id] ?? [];
  const checkIn = checkIns.find((c) => c.date === date && c.count >= 1);
  if (!checkIn) return null;
  const toRevive = (r: ReviveRow): Revive => ({ date: r.local_date, usedOn: r.used_on });
  const offer = reviveOffer(
    checkIn,
    checkIns,
    revives.filter((r) => r.habit_id === habit.id).map(toRevive),
    revives.map(toRevive),
    {
      startDate: habitStartDate(habit.created_at, timeZone),
      restDaysPerWeek: habit.rest_days_per_week,
    },
    today,
  );
  return offer.offer ? offer : null;
}

// Errors -------------------------------------------------------------------------------------

export type GroupErrorKey =
  | 'groups.errors.notFound'
  | 'groups.errors.full'
  | 'groups.errors.offline'
  | 'groups.errors.generic'
  | 'groups.errors.noRevives';

/** Friendly i18n key for a failed group action. Never shows raw server text. */
export function groupErrorKey(error: unknown): GroupErrorKey {
  const field = (k: string) =>
    typeof error === 'object' && error !== null && k in error
      ? String((error as Record<string, unknown>)[k] ?? '')
      : '';
  const hint = field('hint');
  const msg = field('message');
  if (hint === 'code_not_found') return 'groups.errors.notFound';
  if (hint === 'group_full' || /group is full/i.test(msg)) return 'groups.errors.full';
  if (hint === 'no_revives_left') return 'groups.errors.noRevives';
  if (/fetch|network/i.test(msg)) return 'groups.errors.offline';
  return 'groups.errors.generic';
}

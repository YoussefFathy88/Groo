// Streak rules. Source of truth: docs/decisions.md and docs/streak-rules.md.
import { addDays, daysBetween, type LocalDate, weekStart } from './dates';

/** A day can be logged up to this many days late and still count in "Who showed up most this week". */
export const GROUP_WINDOW_DAYS = 2;

export type CheckIn = {
  /** The local day the habit was done. */
  date: LocalDate;
  /** Units done that day (e.g. 3 of 5 prayers). Any value >= 1 is a done day. */
  count: number;
  /** The local day the check-in was saved. Later than `date` means a late log. */
  loggedOn: LocalDate;
};

export type StreakRules = {
  /** The day the habit was created. */
  startDate: LocalDate;
  /** Missed days per week (Saturday to Friday) that do not break the streak. 0 to 3. */
  restDaysPerWeek: number;
};

export type Streak = {
  /** Done days in the current run. Rest days keep the run alive but add nothing. */
  current: number;
  longest: number;
  /** First done day of the current run, or null when current is 0. */
  currentStartDate: LocalDate | null;
  /** 'pending' means today is not logged yet: the gentle at-risk state. */
  today: 'done' | 'pending';
};

export function isLate(checkIn: CheckIn): boolean {
  return daysBetween(checkIn.date, checkIn.loggedOn) > 0;
}

export function isOnTimeForGroup(checkIn: CheckIn): boolean {
  return daysBetween(checkIn.date, checkIn.loggedOn) <= GROUP_WINDOW_DAYS;
}

/**
 * Walks the day-streak rules day by day, from the first day (habit start or an earlier done day)
 * to today, and calls `visit` for each day. `broken` = this missed day used more than the week's
 * rest days, so the run ends here. Today, when not done, is never visited (it can still be logged).
 * Shared by personalStreak and the "My progress" boxes (progress.ts), so both follow one rule set.
 */
export function walkDayStreak(
  doneDays: ReadonlySet<LocalDate>,
  rules: StreakRules,
  today: LocalDate,
  visit: (day: LocalDate, done: boolean, broken: boolean) => void,
): void {
  let first = rules.startDate;
  for (const day of doneDays) if (day < first) first = day;

  let week = '';
  let missesThisWeek = 0;

  for (let day = first; day <= today; day = addDays(day, 1)) {
    const done = doneDays.has(day);
    // Today is never a miss: it can still be logged until midnight.
    if (day === today && !done) break;

    if (weekStart(day) !== week) {
      week = weekStart(day);
      missesThisWeek = 0;
    }

    if (done) {
      visit(day, true, false);
    } else {
      missesThisWeek += 1;
      visit(day, false, missesThisWeek > rules.restDaysPerWeek);
    }
  }
}

function computeStreak(doneDays: Set<LocalDate>, rules: StreakRules, today: LocalDate): Streak {
  let current = 0;
  let longest = 0;
  let currentStartDate: LocalDate | null = null;

  walkDayStreak(doneDays, rules, today, (day, done, broken) => {
    if (done) {
      current += 1;
      currentStartDate ??= day;
      longest = Math.max(longest, current);
    } else if (broken) {
      current = 0;
      currentStartDate = null;
    }
  });

  return { current, longest, currentStartDate, today: doneDays.has(today) ? 'done' : 'pending' };
}

/** Private streak: every check-in counts, however late it was logged. */
export function personalStreak(checkIns: CheckIn[], rules: StreakRules, today: LocalDate): Streak {
  const done = new Set(checkIns.filter((c) => c.count >= 1).map((c) => c.date));
  return computeStreak(done, rules, today);
}

/**
 * "Good weeks" (the star): Saturday-to-Friday weeks where the missed days were not more than the
 * habit's rest days per week. Weeks run from the week of the habit's start day (or an earlier
 * backfilled day) to this week. Days before the habit's start day are never misses (a habit
 * created mid-week only counts its own days; a backfilled day before it only adds).
 * A good week needs at least one done day.
 * The current week counts only once it can no longer fail: its days still to come (today if not
 * logged yet, and the rest of the week) are treated as missed. So normal logging never lowers it
 * and logging a past day can only raise it. It CAN drop when a log is undone, when the rest days
 * are lowered (past weeks are recalculated with the new value), or for habits older than the
 * loaded history (history.ts, 400 days). Check-ins after `today` are ignored.
 */
export function goodWeeks(checkIns: CheckIn[], rules: StreakRules, today: LocalDate): number {
  const done = new Set(checkIns.filter((c) => c.count >= 1).map((c) => c.date));
  return weekResults(done, rules, today).filter((w) => w.good).length;
}

/**
 * Every Saturday-Friday week from the week of the first day (habit start or an earlier done day)
 * to this week, oldest first, with whether it is a good week (rule in `goodWeeks` above).
 * Done days after `today` are ignored. Shared by goodWeeks and the "My progress" boxes.
 */
export function weekResults(
  doneDays: ReadonlySet<LocalDate>,
  rules: StreakRules,
  today: LocalDate,
): { week: LocalDate; good: boolean }[] {
  let first = rules.startDate;
  for (const day of doneDays) if (day <= today && day < first) first = day;
  if (first > today) return [];

  const out: { week: LocalDate; good: boolean }[] = [];
  const thisWeek = weekStart(today);
  for (let week = weekStart(first); week <= thisWeek; week = addDays(week, 7)) {
    let doneCount = 0;
    let misses = 0;
    for (let i = 0; i < 7; i++) {
      const day = addDays(week, i);
      if (day < first) continue;
      if (day <= today && doneDays.has(day)) doneCount += 1;
      // Before the habit existed, a day not logged is never a miss (a backfill only adds).
      // Days still to come this week count as missed: the week counts only once it can't fail.
      else if (day >= rules.startDate) misses += 1;
    }
    out.push({ week, good: doneCount >= 1 && misses <= rules.restDaysPerWeek });
  }
  return out;
}

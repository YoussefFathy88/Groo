# Streak and Points Rules (M1)

Plain-language spec for `src/lib/streaks.ts` and `src/lib/scoring.ts`. Decisions live in `docs/decisions.md`.

## Days and weeks
- A day = the user's local calendar day (midnight to midnight, phone's current timezone).
- A week = Saturday to Friday.

## Done day
- Any progress counts: 1 of 5 prayers is a done day.

## Personal streak (private)
- Counts done days in a row.
- Any past day can be logged anytime, and it repairs the streak.
- Rest days: each habit allows 0-3 missed days per week (default 1). They keep the streak alive but do not add +1.
- More misses than allowed in one week breaks the streak. No carry-over between weeks.
- Today, before logging: "pending" (gentle at-risk). It never breaks the streak until the day is over.

## Group streak (friends see it)
- Same rules, but a day counts only if logged within 2 days of the day.
- Revive: 3 per calendar month (reset on the 1st). After a late log, the app offers "Revive?" only if it raises the current group streak.
- A revive saves the streak only. It never adds to the weekly count.

## Points
- 1 point per unit done, capped at the daily target (3 of 5 prayers = 3 points).
- Personal totals count every check-in, however late. Points are never lost.

## Who showed up most this week (`showedUpThisWeek` in `src/lib/groups.ts`, decided 2026-12-01)
- Replaces the weekly points leaderboard, "weeks won" and the opt-in toggle in the app (the old pure functions and DB columns stay, unused by the UI).
- One list per group: every member who shares at least one habit, ranked by the number of days this week (starts Saturday, viewer's day) on which they logged at least one shared habit.
- Only logs that count for the group streak count (logged within 2 days of the day). Several habits on one day = one day.
- Everyone who shares a habit shows (no opt-in). A member counts only from the day they joined (max of week start and join day); the week and "days elapsed" follow the viewer's local day.
- Shown as "days / days elapsed this week" (e.g. 3/4 on Tuesday). Ties share a rank. Members with 0 days sort last, muted, never shamed.

## Group today (`src/lib/groups.ts`)
- "Logged today" uses each member's own local day (their timezone), not the viewer's.
- "n of m logged" and "everyone logged" count only members who share at least one habit.
- Cheer: a friend who logged today, once per friend per day (sender's day). Nudge was removed from the app 2026-12-01 (the DB still supports it, unused).

## My progress (`src/lib/progress.ts`)
- Week / month / year view of active habits only: days of archived or deleted habits are not shown. "% days done" = days with a log / days so far from the habit's first day (its start day or an earlier backfilled log, never before the loaded 400 days). Today only counts once it is logged. Never 0% or 100% unless truly none or all. No points, no totals.

## Habit detail (`src/lib/habitStats.ts`)
- "This month" consistency = done days / days so far this month (from the habit start day). Rest days are not excluded: a rest day counts as a miss here, although it does not break the streak. Today is only counted once it is done.

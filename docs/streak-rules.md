# Streak Rules (M1)

Plain-language spec for `src/lib/streaks.ts` (and the unused-by-UI `src/lib/scoring.ts`). Decisions live in `docs/decisions.md`.

## Days and weeks
- A day = the user's local calendar day (midnight to midnight, phone's current timezone).
- A week = Saturday to Friday.

## Done day
- Any progress counts: 1 of 5 prayers is a done day.

## Each habit shows two numbers (decided 2026-12-01, 1A)
No overall or total numbers anywhere (the header chips are gone).

### Flame: day streak (`personalStreak`)
- Counts done days in a row.
- Any past day can be logged anytime, and it repairs the streak.
- Rest days: each habit allows 0-3 missed days per week (default 1). They keep the streak alive but do not add +1.
- More misses than allowed in one week breaks the streak. No carry-over between weeks.
- Today, before logging: "pending" (gentle at-risk). It never breaks the streak until the day is over.

### Star: good weeks (`goodWeeks`)
- A good week = a Saturday-Friday week where the missed days were not more than the habit's rest days, with at least one done day.
- Weeks are counted from the week of the habit's start day (or an earlier day logged before it) to this week. Days before the habit's start day are never misses, so a habit created on Wednesday only needs its own Wednesday-Friday, and logging a day before the start can only add.
- This week counts only once it can no longer fail: the days still to come (today if not logged, and the rest of the week) are treated as missed. Example: 1 rest day, Saturday to Thursday all done: the week counts on Thursday.
- Late (backfilled) logs count the same. Logging a past day can only raise the number.
- Normal logging never lowers it: one bad week does not wipe the earlier ones.
- It can drop when: a log is undone; the rest days are lowered (past weeks are recalculated with the new value); or a habit is older than the loaded history (400 days, about 57 weeks), as old weeks leave the window. Known, accepted for M1.

## One streak (decided 2026-12-01, 2A)
- Friends in a group see the same day streak as the owner (no separate group streak, no 2-day rule for it).
- Revives are removed from the app (the DB table and rules stay, unused).
- Friends' check-ins load for the last 90 days: a run that may go on before that shows as "90+".

## Points (hidden, decided 2026-12-01, 3A)
- Points are not shown anywhere in the app. The pure rules stay in `scoring.ts` with tests: 1 point per unit done, capped at the daily target; never lost.

## Who showed up most this week (`showedUpThisWeek` in `src/lib/groups.ts`, decided 2026-12-01)
- Replaces the weekly points leaderboard, "weeks won" and the opt-in toggle in the app (the old pure functions and DB columns stay, unused by the UI).
- One list per group: every member who shares at least one habit, ranked by the number of days this week (starts Saturday, viewer's day) on which they logged at least one shared habit.
- Only logs made within 2 days of the day count (`isOnTimeForGroup`). Several habits on one day = one day.
- Everyone who shares a habit shows (no opt-in). A member counts only from the day they joined (max of week start and join day); the week and "days elapsed" follow the viewer's local day.
- Shown as "days / days elapsed this week" (e.g. 3/4 on Tuesday). Ties share a rank. Members with 0 days sort last, muted, never shamed.

## Group today (`src/lib/groups.ts`)
- "Logged today" uses each member's own local day (their timezone), not the viewer's.
- "n of m logged" and "everyone logged" count only members who share at least one habit.
- Cheer: a friend who logged today, once per friend per day (sender's day). Nudge was removed from the app 2026-12-01 (the DB still supports it, unused).

## My progress (`src/lib/progress.ts`)
v2 (decided 2026-12-01). One active habit at a time (chips on top, `?habit=<id>` from the habit page), Months / Years toggle. No points, no totals across habits. The selected habit's FULL history is loaded (not the 400-day window).
- Boxes: one per month (or year) from the habit's first period to the one holding today. First day = the habit's start day or an earlier backfilled log. Newest year first (current year on top), months Jan to Dec inside each year; the Years view is newest first too. The box holding today has a green border.
- Days done: days with count >= 1 in the period (a partial day counts). Days after today never count.
- Days possible ("/ N"): from the first day (or the period start) to the period end (or today). Today counts only once it is logged, like "This month" on the habit page. 0 possible shows "No days yet".
- Flame (longest day streak inside the period): the same walk as `personalStreak` (`walkDayStreak` in streaks.ts: weekly rest days, Saturday week start, a rest day keeps the run alive but adds nothing, misses earlier in a week that started in the previous month still count toward that week). A run crossing the month/year edge is split there: each side counts only its own done days.
- Star (longest good-weeks streak inside the period): consecutive good weeks (same rule as `goodWeeks`, via `weekResults`). A week belongs to the month and year of its Friday, so a month has 4-5 weeks, a year 52-53. A run is split at the period edge. The current week counts only once it can't fail; if its Friday is in next month it shows there.

## Habit detail (`src/lib/habitStats.ts`)
- Shows the two numbers (day streak, good weeks), "This month" and total days done.
- "This month" consistency = done days / days so far this month (from the habit start day). Rest days are not excluded: a rest day counts as a miss here, although it does not break the streak. Today is only counted once it is done.

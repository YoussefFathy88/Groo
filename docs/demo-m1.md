# Groo M1 demo (local, 2026-11-27)

Everything in `docs/launch-plan.md` phases A-E is built on branch `feature/m1-launch` and runs on Joee's PC
against the local test database. Nothing is live or pushed yet.

## Open it
1. Docker Desktop must be running.
2. The app: http://localhost:8081 (opens the landing page when signed out).
3. Sign in with a demo user, then open the sign-in email in Mailpit: http://127.0.0.1:55324 and click the link.
   - `a.demo@groo.test` (Adam, English, owner of "Demo Squad")
   - `b.demo@groo.test` (Arabic, member of "Demo Squad")
   - Or any new email: it creates a fresh account.
4. Use a private window for the second user to see both sides of the group at once.

## What to try
| Area | Try |
|---|---|
| Landing | Language toggle, waitlist form, "Start now" |
| Today | 1 tap = +1, pop + sparkle + message, 3/5 bar, undo, long-press (right-click on desktop) for −/+ and Habit details, day switcher |
| Celebrations | Milestones at 3/7/14/30… (full screen on phone), welcome back after a day with nothing logged |
| Habit detail | Calendar, best streak, this month %, rest days, rename, target, archive |
| Squad | Create a group, invite link `/join/CODE`, cheer / nudge, n of m logged, everyone-logged, weekly leaderboard + opt-in, share habits, leave |
| Revive | Log a shared habit 3+ days back when it would save the group streak → "Revive?" |
| Me | 20 avatars, name, language switch, sign out |

## Quality
- 241 unit tests, 96 database tests (RLS) pass. Typecheck + lint clean.
- Every feature: developer → reviewer → tester. One full browser run (AR/EN, 390/1280) found 1 real bug (friends'
  habits showing on your own Today); fixed and re-checked.

## Decisions I took for you (review them)
Logged in `docs/decisions.md` as "Developer default", dated 2026-11-26/27:
- Welcome back only after a day with nothing logged.
- Groups data model details; invite code XXXX-XXXX; cheers 1 per friend per day.
- Leaderboards only for Prayer / Quran / Sport; members appear only in categories they share; points from join day.
- Daily target can go down only to your highest logged count (points never lost).
- Calendar: tap +1 up to the target; long-press a day to fix it.
- Friends' check-ins load 90 days; longer group streaks show "90+".

## Not done yet (needs you)
- **Daily reminder (web push):** needs a small server part. DECISION.
- **Analytics + error tracking:** PostHog + Sentry recommended. DECISION.
- **Before real users (the Gate):** domain, Brevo email + 6-digit code, Google sign-in, waitlist bot protection,
  push to the live database (applies 2 new migrations), Cloudflare deploy. Each needs your account or OK.
- Not tested on a real Android / iPhone yet (web only).

Screenshots: `.playwright-mcp/` (E01 landing … E08 revive, F01 fix check).

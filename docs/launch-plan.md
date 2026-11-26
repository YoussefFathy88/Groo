# Groo: First Launch Plan (M1, written 2026-11-26)

Joee's direction (2026-11-26): the important decisions are made (`docs/decisions.md`). Build the whole M1 plan with the
recommended option for every detail, in sub-agent loops (developer → reviewer → tester), and come back only with real
decisions, blockers and demos. His feedback comes at the demo; new screens are designed in the approved style and
reviewed there.

## How we build
- Branch `feature/m1-launch` (from `claude/keen-ride-3fn08i`). Small commits per feature. **No push** until Joee OKs:
  a push to the Supabase production branch applies migrations to the live DB.
- Each feature: developer sub-agent builds → reviewer sub-agent reviews the diff (correctness, RLS, RTL, i18n,
  simplicity rules) → tester sub-agent runs typecheck, lint, unit tests, `npx supabase test db` and the `local-e2e`
  flow (AR + EN, 390 + 1280, console clean) → fixes loop back until green.
- Pure logic (streaks, points, leaderboard, dates) in `src/lib/` with unit tests. Every new table: RLS + GRANTs + pgTAP.
- Static web build only (Cloudflare Workers). Anything that needs a server is a DECISION (see the end).

## Phases (in order)
| # | Phase | What | Notes / defaults taken |
|---|---|---|---|
| A | Feedback + streaks (Slice 1 steps 5-6) | Toast messages (rotating, no repeat), card pop + sparkle, full-screen milestone (3/7/14/30/60/100/365) with confetti, welcome-back card, streak flame on cards, weekly streak banner + points in the header | Loads the user's last 400 days of check-ins once (TanStack Query), runs `personalStreak`. Welcome back = once a day when a habit that had a streak lost it. Points = `scoring.ts`, per category. |
| B | Groups (Slice 2) | Create group, invite link/code, join (max 50), share habits after adding, Group view (approved design), cheer + nudge (1 nudge/friend/day), group streak (2-day window) + revives (3/month), weekly leaderboard per category + weeks won (opt-in), "everyone logged" celebration, Groups tab | Tables from the approved data model + revives. Join by code through a security-definer function. Members see only shared habits' check-ins. Create/join screen designed in style. |
| C | Habit detail (Slice 3) | Calendar of done days, monthly consistency %, best streak, start date, rest days 0-3, archive, revive offer after a late log | Tap the streak flame or long-press menu → detail (keeps logging 1 tap). |
| D | Profile + settings (Slice 4) | Name, 20 Avataaars avatars (pre-generated SVGs, no runtime library), language switch, leaderboard opt-in, sign out | Daily reminder: see Decisions. |
| E | Landing + waitlist (Slice 5) | Static landing route, waitlist form (insert-only table, RLS), app icon + favicon from the logo | Analytics / error tracking: see Decisions. |
| F | Demo | Local demo on Joee's PC (local Supabase), screenshots AR/EN phone/desktop, a short demo guide | Then his feedback round. |

## Needs Joee later (not blocking the build)
- **DECISION: daily reminder on web.** Needs a small server part (web push: Supabase Edge Function + scheduled job,
  free). Recommended: build it after the demo, or ship M1 without it and add it with the Android app.
- **DECISION: analytics + error tracking tools** (Slice 5). Recommended: PostHog (free tier) + Sentry (free tier).
- **BLOCKER before any real users (the Gate):** domain, Brevo email sender + 6-digit code, Google sign-in (Google
  Cloud OAuth), production Supabase push, Cloudflare deploy. Each needs Joee's account or OK.
- **After launch:** Groo MCP server so people can log habits from Claude or ChatGPT (`docs/parking-lot.md`).

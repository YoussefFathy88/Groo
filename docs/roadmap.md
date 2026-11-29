# Groo: M1 Roadmap

How we build Milestone 1 (public web beta). Approach: **vertical slices** (decided 2026-10-10).
Each slice = design (clickable prototype) → Joee approves → data → code → tests → deployed live.
A slice is done only when it works on the live web app, phone + desktop, Arabic + English.

Current position: see `docs/progress.md`.

## Phase 0: Foundations ✅ (done 2026-10-10)
- [x] Docs, rules, `screen-design` skill
- [x] All product decisions (`docs/decisions.md`)
- [x] Expo app scaffold + CI
- [x] Streak + points logic with tests (`src/lib/`)
- [x] Visual style (`docs/designs/style-guide.md`)
- [x] Designs approved: Home / logging grid, Add habit
- [x] Group view design approved

## Slice 1: Personal core loop (log your own habits)
Goal: Joee signs in, adds habits, logs them in 1 tap, sees streaks. Live on the web.
- Before: ~~Supabase account~~ · ~~i18n library (i18next)~~ · ~~data model~~ · ~~first migration~~ live 2026-10-10
- [x] Sign-in: email link (code + Google at the Gate below)
- [x] Add habit: templates (1 tap) + custom (name, icon, times per day)
- [x] Logging grid: 1 tap, multi-count (3/5), done badge, optimistic UI
- [x] Day switcher on Today: Yesterday and older days, same 1 tap (late mark). Design first.
- [x] Check-in feedback: rotating messages, pop animation, milestone celebration
- [x] Streak banner + points (uses `src/lib/`)
- [x] Arabic + English, RTL/LTR, language follows phone
- [x] Row Level Security + tests
- [ ] Deploy to Cloudflare Workers (static web)
- Done when: works live on phone + laptop, typecheck/lint/tests green, Joee approves.

## Gate: before the first audience test (decided 2026-10-11) · live checklist: `docs/gate.md`
Nobody outside the team tests until these are done. All free except the domain (~$10/year).
- [ ] Domain: pick + buy (Cloudflare Registrar, at-cost) · Joee
- [ ] Email sender: Brevo free plan (300 emails/day, no card) · domain verified (SPF/DKIM) so mail is not spam
- [ ] Supabase SMTP settings → Brevo · raise Auth email rate limit (default 30/hour after custom SMTP)
- [ ] Switch email sign-in from link to 6-digit code (edit Magic Link + Confirm signup templates)
- [ ] Google sign-in (Google Cloud OAuth, free) so most users need no email at all
- [ ] Site URL + redirect URLs set to the real domain
- [ ] Waitlist abuse protection: Cloudflare Turnstile (or WAF rate rule) on the waitlist form + double opt-in through Brevo before emailing anyone (review 2026-11-26)
- Done when: 10 friends can sign up in the same hour without hitting a limit.

## Slice 2: Groups (the core differentiator)
Goal: friends see each other's streaks and push each other.
- Before: design Create/join group · group tables + RLS (members-only access)
- [ ] Create group, invite by link/code, join (max 50)
- [ ] Share habits with groups (after adding a habit)
- [ ] Group view: today's progress, members, streaks
- [ ] Cheer + nudge (max 1 nudge per friend per day)
- [ ] Group streak (2-day window) + revives (3/month)
- [ ] Weekly leaderboard per category + weeks won (opt-in)
- [ ] "Everyone logged" celebration
- Done when: a real group of friends uses it for a few days.

## Slice 3: Habit detail + history
- Before: design Habit detail
- [ ] Calendar of done days, monthly consistency %, best streak
- [ ] Log past days (late mark) + revive offer
- [ ] Edit habit: rest days per week (0-3), archive

## Slice 4: Profile, settings, reminders
- Before: design Profile/settings · decide Proposed items (profile avatar, undo)
- [ ] Profile: name + avatar
- [ ] Language switch, leaderboard opt-in, sign out
- [ ] Daily reminder at a chosen time (web push limits apply)

## Slice 5: Launch
- Before: design Landing page · ~~logo~~ · domain (bought at the Gate)
- [ ] Landing page + waitlist (same Expo project)
- [ ] Custom domain on Cloudflare
- [ ] Basic analytics for success metrics (D1/D7 retention, active groups, signups) · error tracking (decide tools then)
- [ ] Beta test with a small group, fix issues
- [ ] Public beta launch with Joee's video

## Rules
- Do not start a slice's code before its design is approved and its "Before" items are done.
- New ideas go to `docs/parking-lot.md`, not into the current slice.
- Update `docs/progress.md` and tick boxes here as work finishes.

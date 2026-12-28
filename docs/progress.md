# Groo: Progress (read first, every session)

Last updated: 2026-12-02 · Branch: `feature/m1-launch` (pushed to `claude/keen-ride-3fn08i` at go-live; later commits pushed through c47c237) · Keep this file under ~80 lines.

## Where we are
Auth identity linking (2026-12-26) is built locally on `feature/google-auth-identity-link`, based on `academy-base`.
Linking clears prior credentials, sessions, connector grants, pending email changes, and reminder devices.
Registering a reminder device requires an active session. All 779 local pgTAP assertions pass.
Architect review and the shared Google sign-in integration check are pending.
"Continue with Google" is built on sign-in and sign-up (web). Off until `EXPO_PUBLIC_GOOGLE_CLIENT_ID` is set; a live build without it needs `PREFLIGHT_NO_GOOGLE=1`. A real Google sign-in is not tested yet. Do not push before the planned go-live: a push may change the live database and settings.

The bilingual Groo and Groo Academy privacy page is drafted locally on `privacy-page` from the current production web build. The welcome and sign-up pages link to it. The policy text is approved and the shared support address is in place. Publication requires a separate approval.

Plan: `docs/launch-plan.md` (first launch, phases A-F, written 2026-11-26). Working mode: plan with Joee first, then
build with recommended defaults. Every feature passes the gate Developer → Tester → Reviewer → back to Developer
(Joee, 2026-11-29; board `done` line ends `gate: dev ✓ test ✓ review ✓`).
Now: **M1 demo approved (2026-11-29).** Launch scope grew (D1-D5, S1-S5). **Tasks + morning reminder + MCP server
built locally**, each through the gate (dev → test → review, fixes looped). Gate §1 code done 2026-11-29 (email + password sign-in, waitlist bot check + opt-in, admin `/admin`,
Sentry hook, AI check-in guard), each through the gate. Go-live prep 2026-11-29: live DB woken, workers.dev address
`https://groo.groo.workers.dev`, Turnstile widget, publish setup (`wrangler.jsonc`, `npm run deploy:web` with preflight,
`scripts/gen-vapid-cli.mjs`, new-secret-key helper in functions) through the gate (5 rounds), live VAPID pair + secrets
file in `Office\secrets\`, live public values in `.env`. **LIVE 2026-11-29: https://groo.groo.workers.dev** (11 migrations,
auth settings, 3 functions + secrets, Vault, web, Joee admin). Brevo email wired (reset via Auth SMTP, waitlist via API). Open: Joee's
real checks (set password via "Forgot password?", log a habit, /admin, reminder, Claude MCP), `main` branch later.
**2026-12-01 friends feedback (Joee)** built, merged locally, not live yet: nudge removed (encouragement epic in parking lot), "Who showed up most this week" list (everyone shows, counts from join day) replaces the points leaderboard, separate Create account page (name, avatar, email, password x2), "⋯" menu on Today tasks, ready-made habit names follow the app language. 399 unit + 309 pgTAP, e2e AR/EN pass; gate: dev ✓ test ✓ review ✓. Follow-up: reminder push + MCP still use the stored habit name.
**2026-12-01 friends feedback 2 (Joee, 1A-5A)** built locally, not live yet: each habit shows day streak + good weeks (no header totals, points hidden), one streak everywhere (group streak + revives removed from UI), Delete habit replaces Archive, Squad Join green / Leave red + owner renames group, new My progress page (Me → Week/Month/Year). 421 unit, e2e AR/EN 390/1280 pass; gate: dev ✓ test ✓ review ✓. My progress then rebuilt as v2 (Joee "A, rules OK"): per habit, Months / Years boxes with days done, longest day streak, longest good-weeks streak; full habit history (paged). 436 unit, e2e pass; gate: dev ✓ test ✓ review ✓. All of it plus Rename moved to the bottom actions is LIVE (2026-12-01, version b78061e5).
**2026-12-01 friends feedback 3 (Joee, 1A 2A 3A):** LIVE 2026-12-01 (migrations notes + task_reminders, send-reminders v7, web version 5326c0c3): backwards-cap avatars a21-a24; private notes on tasks + habits (`habit_notes` owner-only table, `tasks.note`; icon, opens on tap); reminder time per task (`tasks.remind_at`, send-reminders sends task pushes, devices kept while task reminders are open); sheets fade with full-screen backdrop. 465 unit, 373 pgTAP, combined e2e AR/EN 390/1280 pass; gate: dev ✓ test ✓ review ✓. Not verified: a real push showing on a phone.
**2026-12-02 task categories + fun add box (Joee, 1A 2A, #41):** LIVE 2026-12-02 (migration task_categories, send-reminders v9, web version e7d56143): `task_categories` owner-only table (Work/Study/Family defaults, + New, max 12, AI read-only), `tasks.category_id`, fold-out sections on the Tasks tab, long-press chip / desktop ⋯ to edit, fun add box (funny placeholder, chips: top 4 categories + More, Today/Tomorrow, Remind, Groo's guess highlighted), today-clear cheer, push shows the category. Today unchanged except the add box. 496 unit, 413 pgTAP, e2e AR/EN 390/1280 pass; gate: dev ✓ test ✓ review ✓. Live order used: migration, then send-reminders, then web. Joee: "looks joyful"; may give feedback on many categories looking busy (parking lot). Demo questions: guess only highlighted (Enter = Other); Today/Tomorrow chip sticky. Not verified: Remind chip with a real permission prompt, a real push.
**2026-12-02 Today tasks by category (Joee, #43):** LIVE 2026-12-02 (web version 0e23971f): Today's tasks group into category sections when they span 2+ categories, open by default, tap to fold, folds reset each new day, Other last, no edit on Today; one category = flat list as before. 502 unit, 413 pgTAP, e2e AR/EN 390/1280 pass; gate: dev ✓ test ✓ review ✓. Live: web deploy only (no DB or function change).
- Demo users (local): a.demo@groo.test / b.demo@groo.test, password Demopass1234 (local DB reset 2026-12-02: a.demo no longer admin).

## Done
- Phase 0 + Slice 1 steps 1-4 (app frame, email-link sign-in, add habit, one-tap logging, day switcher).
- **A. Feedback + streaks** (2026-11-26): rotating messages, pop + sparkle, full-screen milestones, welcome back,
  streak flame on cards, header chips (best streak, week points), 400-day history query.
- **B. Groups** (2026-11-27): migration `20261126120000_groups.sql` (groups, members, shares, reactions, revives,
  RLS + RPCs), Squad tab, create/join, invite link `/join/CODE`, cheer, n-of-m, everyone-logged, "Who showed up
  most this week" list (2026-12-01: nudge + points leaderboard removed from the UI after friends testing), share after add, revive offer, desktop squad panel.
- **C. Habit detail**: calendar, stats, rest days, rename, target (floor = highest logged), archive.
- **D. Profile**: 20 Avataaars (static SVGs), name, saved language switch, sign out → landing.
- **E. Landing + waitlist**: `/welcome`, waitlist RPC (`20261126130000_waitlist.sql`), app icon + favicon from the logo.
- **Tasks** (2026-11-29): migration `20261129120000_tasks.sql` (owner-only RLS), Today's tasks under habits, 4th tab
  Tasks (Coming up / Later / Done), "⋯" sheet. Now 265 unit, 114 pgTAP.
- **Morning reminder** (2026-11-29): Me → Daily reminder (15-min steps), web push via `send-reminders` Edge Function
  (`npm:web-push`), pg_cron every 15 min, `register_push_subscription` RPC, only real push hosts allowed.
- **MCP server** (2026-11-29): `groo-mcp` Edge Function (5 tools), Supabase OAuth 2.1 server, `/oauth/consent` page,
  AI tokens (client_id) blocked from groups, profile/habit writes, devices and deletes. `public/_headers` no framing.
  Now 333 unit, 243 pgTAP. Local secrets: `supabase/functions/.env`, `supabase/signing_keys.json` (gitignored).
- Tests (M1 base): 241 unit, 96 pgTAP, typecheck + lint clean. Full e2e AR/EN 390/1280 done; 1 bug (personal queries leaked
  group mates' rows) fixed and re-checked.
- Local Supabase ports moved to 553xx (Windows reserved 54168-54667 after a restart). Mailpit: http://127.0.0.1:55324.
- Rules: `Office\agents\developer.md` + `.claude/rules/collaboration.md` (planning → development phases).

## Next steps
1. ~~Joee reviews the demo~~ approved 2026-11-29, no changes.
2. Decisions waiting: web daily reminder (needs a server part), analytics + error tracking (PostHog + Sentry suggested).
3. The Gate before real users (`docs/roadmap.md`): domain, Brevo + 6-digit code, Google sign-in, waitlist bot
   protection (Turnstile) + double opt-in, `main` branch + Supabase production branch switch, push migrations, Cloudflare deploy.
4. After launch: Groo MCP server so people log habits from Claude / ChatGPT (`docs/parking-lot.md`).

## Waiting on Joee
- The 2 decisions above; Gate accounts (domain, Brevo, Google Cloud OAuth) and OK to push/deploy.
- Supabase: region eu-central-1, free plan pauses after ~7 idle days. Never the secret/service_role key.
- App icon: done from the logo (G + arrow mark). Domain: postponed.

## Key links
- Design canvas: https://claude.ai/artifact/RdTWiwykazLZjU2uBXpUh7 (pages incl. "Check-in feedback (step 5)").
- Demo guide: `docs/demo-m1.md`. Screenshots: `.playwright-mcp/` (gitignored).

## Working with Joee (reminders)
- Joee = product owner. Plan together, then build; come back only with real decisions, blockers, demos.
- Compact, simple replies with "Your next steps". Design decisions with a visual.
- Update THIS file at the end of every step, and commit it.

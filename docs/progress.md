# Groo: Progress (read first, every session)

Last updated: 2026-11-22 · Branch: `claude/keen-ride-3fn08i` · Keep this file under ~80 lines.

## Where we are
Plan: `docs/roadmap.md` (vertical slices, decided 2026-10-10).
Now: **Slice 1: personal core loop**, "Before" items. Phase 0 done.

## Done
- Docs + Claude Code setup: `CLAUDE.md`, `.claude/rules/` (collaboration, ecosystem, engineering), skill `screen-design`.
- All product decisions closed (Batches A, B, C) → `docs/decisions.md`. Only domain is postponed.
- Expo SDK 57 app scaffold: NativeWind 4, Reanimated 4, TypeScript strict, ESLint, Jest, GitHub Actions CI.
- Streak + points logic with 47 passing tests: `src/lib/{dates,streaks,scoring}.ts`. Plain rules: `docs/streak-rules.md`.
- Look chosen: Direction 1 "Chunky Play" → `docs/designs/style-guide.md`.
- Screens approved: Home / logging grid, Add habit, Group view. Status table: `docs/designs/screens.md`.

## In progress
- First migration `supabase/migrations/20261010120000_personal_core.sql` (profiles, categories, habits, check_ins + RLS). 20 pgTAP tests pass on local Postgres 16 with a stub auth schema; CI runs them on real Supabase.
- GitHub Actions: billing-locked. **Skipped by Joee 2026-11-11**: local testing is the gate (unit + `supabase test db` + skill `local-e2e`) before every push.
- Migrations now deploy via Supabase GitHub integration (connected by Joee, production branch `claude/keen-ride-3fn08i`, enabled 2026-10-10). **Live: 4 tables + 3 categories confirmed by Joee 2026-10-10.**
- Supabase client: `src/lib/supabase.ts`, values in `.env`. Avatar style: Avataaars, 20 ready-made.
- Local dev on Windows set up 2026-11-07 (npm ci, typecheck/lint/58 tests green). Project `.mcp.json`: Supabase (read-only, project-scoped), Playwright, Cloudflare. Supabase + Cloudflare need one-time OAuth by Joee. Joee also connected Expo MCP + Supabase connector (account-level, both working). Rule added to recommend rules/skills/MCPs proactively.
- Supabase CLI 3.0.0 installed 2026-11-07 as a dev dependency (`npx supabase`). Live DB checked same day via connector: active, 4 tables RLS on, 3 categories. Local stack works (Docker Desktop + `supabase/config.toml`, Postgres 17 like live): `npx supabase start`, then `npx supabase test db` → 20/20 pass 2026-11-07. Replaces CI while GitHub is locked. Pushing `config.toml` is safe (no `[remotes]` block; rule in engineering.md).
- Tools ready 2026-11-11: Claude CLI (logged in), `/mcp` cloudflare + supabase authenticated (load in new sessions), GitHub CLI logged in as YoussefFathy88 (Claude handles PRs). Dev-tool installs pre-approved (ecosystem.md).

## Next steps
1. Slice 1 steps 1-3 DONE: app frame, email-link sign-in, **add habit** (2026-11-09: 8 templates 1-tap, custom name + 12 icons + 1-10 times, Today grid + "+" tile, TanStack Query, 70 unit tests, browser-tested AR/EN 390/1280 on local Supabase). **Live verified 2026-11-11**: Joee signed in on live Supabase (URL config: Site URL + redirect `http://localhost:8081/**`), profile auto-created, 4 habits saved. **Step 4 one-tap logging DONE 2026-11-22**: tap +1, bar 3/5, undo, long-press −/+ sheet, full-tap hint, day switcher (late logs), optimistic UI with rollback, phone timezone synced to profile. 89 unit tests, 20 pgTAP, local e2e AR/EN 390/1280, console clean. **Step 5 check-in feedback: design approved 2026-11-26** (full-screen milestone 1A, message on every tap 2A, welcome-back card, streak flame on cards; canvas page "Check-in feedback (step 5)"). Next: build it.
2. Gate before first audience test (roadmap): domain, Brevo (300/day free), 6-digit code, Google sign-in.
3. Before Slice 1 goes live: create `main`, switch Supabase production branch to `main`, work via PRs.
4. Build Slice 1 (sign-in, add habit, logging, feedback, AR/EN) and deploy to Cloudflare Workers.
Other screens are designed at the start of the slice that needs them (see roadmap).

## Waiting on Joee
- Supabase account created 2026-10-10. URL + publishable key received; region eu-central-1 (Frankfurt). Free plan pauses after ~7 idle days (found paused 2026-11-07, restored same day: 4 tables + 3 categories intact, RLS on). Never the secret/service_role key. Has Cloudflare. Develops on Windows.
- Domain: not needed now (Joee 2026-11-25); picked before the audience test.
- Logo: received 2026-10-10 (`assets/brand/`). App icon / favicon: made from the logo (Joee 2026-11-25), built in Slice 5.

## Key links
- Design canvas (Claude Design artifact): https://claude.ai/artifact/RdTWiwykazLZjU2uBXpUh7
  Pages: Options, Prototype (home), Logging (step 4), Add habit, Group view, Sign in, Design journey (12-step story), Video storyboard (daily tracker: brief → 3 options → 3 edits → AR/EN → phone/desktop, with Joee's Arabic script lines).
  Local working copy is temporary; to edit, `read` the artifact first.

## Still `PROPOSED` (ask before building)
- None right now.

## Working with Joee (reminders)
- Joee = product owner (2026-11-09). Use subagents; report only labeled DECISION / BLOCKER / ACCESS items.
- Compact, simple replies. Decide together with options + recommendation. Design decisions only with a visual/prototype.
- Suggest rules/skills when work repeats (`.claude/rules/ecosystem.md`).
- Update THIS file at the end of every step, and commit it.

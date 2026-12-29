# Groo: Decision Log

One place for every product and tech decision. Update it whenever Joee decides something.
Status: `DECIDED` build it · `PROPOSED` ask first · `OPEN` never pick, ask Joee.

## Decided
| Date | Area | Decision |
|---|---|---|
| 2026-10-02 | Platform | Expo + Expo Router, one codebase. Web first, then Google Play, then App Store. |
| 2026-10-02 | Backend | Supabase (Postgres + Auth). Free plan in dev, Pro when real users depend on it. |
| 2026-10-02 | Hosting | Cloudflare Pages, static Expo web export. Not Vercel Hobby (no commercial use). |
| 2026-10-02 | Language | Arabic-first, RTL from day one. English available. |
| 2026-10-02 | Logging | One tap = logged. Grid of big widgets. No stats on that screen. |
| 2026-10-02 | Scoring | Per category, not global. Leaderboards opt-in. |
| 2026-10-09 | Styling | NativeWind. |
| 2026-10-09 | Animations | Reanimated. |
| 2026-10-09 | Tooling | Install Expo official agent skills. |
| 2026-10-09 | Sign-in | Google + email for M1. Apple added at iOS launch (M4). |
| 2026-10-09 | Hosting | Cloudflare Workers static assets (replaces Pages, per Cloudflare's own recommendation for new projects). Free plan. |
| 2026-10-09 | Quality bar | Production quality. Extra setup/installs are fine when they improve quality. |
| 2026-10-09 | Flexibility | The app is forgiving. Users can return after a break and log what they remember. No "you must log daily" pressure. |
| 2026-10-09 | Day boundary | Local midnight. |
| 2026-10-09 | Timezone | Phone's current timezone at check-in. Store the check-in's local date. |
| 2026-10-09 | Freeze | ~~1 free freeze per week~~ replaced by "rest days per week" (see below). |
| 2026-10-09 | Backfill | Any past day can be logged and repairs the streak. Late logs are marked "late" (stored flag) so a leaderboard can treat them fairly. |
| 2026-10-09 | Shared streak | Each member's own streak, shown together. Celebrate when everyone checked in today. |
| 2026-10-09 | Fixed categories | Prayer, Quran, Sport. |
| 2026-10-09 | Frequency | Daily only in M1. |
| 2026-10-09 | Scoring | 1 point per unit done (3/5 prayers = 3 points), per category. Points never lost. |
| 2026-10-09 | Leaderboard | In M1 (opt-in). |
| 2026-10-09 | Group size | Max 50 members. |
| 2026-10-09 | Week start | Week starts Saturday (rest days, leaderboard). |
| 2026-10-09 | Rest days | Each habit has rest days per week: default 1, user picks 0-3. Missing up to that many days in a week does not break the streak. No carry-over. |
| 2026-10-09 | Rest day in count | A rest day keeps the streak alive but does not add +1. The number = days actually done. |
| 2026-10-09 | Today before logging | Today shows a gentle "not yet" / at-risk state until logged (never red, never shaming). |
| 2026-10-10 | Two streaks | Personal streak (private, any past day counts) + group streak (friends see it; a day counts only if logged within 2 days). Rest days apply to both. |
| 2026-10-10 | Revives | 3 per calendar month (reset on the 1st). After a late log, the app offers "Revive? (N left)"; one tap. A revive saves the group streak only, not leaderboard points. |
| 2026-10-10 | Leaderboard ties | Everyone tied wins the week. A week with 0 points has no winner. |
| 2026-10-10 | Joining mid-week | Member competes in the week they joined. |
| 2026-10-10 | Logs before habit start | Count for the personal streak. |
| 2026-10-10 | Bilingual | Full Arabic and English versions in M1 (Gen Z and Saudi users often prefer English). Design Arabic first, then English. |
| 2026-10-10 | Responsive | Every screen works on phone and desktop. Mobile-first, checked at 390px and 1280px. |
| 2026-10-10 | Default language | Follows the phone's language; switch anytime in settings. No language step on first open. |
| 2026-10-10 | Desktop layout | Logging grid in the center, groups panel on the side, nav on the start side. |
| 2026-10-10 | Visual style | Inspired by Duolingo's energy (own identity, no copying). Every habit always has an icon. Opening the app must feel exciting: bright visuals, fun animations, never boring. |
| 2026-10-10 | Direction | Direction 1 "Chunky Play": white habit cards with 3D bottom edge, weekly streak banner on top, playful rounded font (Baloo Bhaijaan 2). |
| 2026-10-10 | Done state | Card stays white. Done = green check badge only (white check on green). No colored border; the habit's own color appears only in its icon box. No fully colored cards. |
| 2026-10-10 | Reminders | One daily reminder at a user-picked time in M1 (web push is weaker than native). |
| 2026-10-10 | Landing page | Inside the same Expo project (static route). |
| 2026-10-10 | Dark mode | Light only in M1; code stays theme-ready. |
| 2026-10-10 | Milestones | Big celebration at 3, 7, 14, 30, 60, 100, 365 days. |
| 2026-10-10 | Mascot | None in M1. Flame and confetti carry the fun. |
| 2026-10-10 | Message tone | Egyptian Arabic + casual English. |
| 2026-10-09 | Partial day | Any progress (e.g. 1/5) counts as a done day for the streak. |
| 2026-10-09 | Habit templates | Ready-made habits users add in one tap (e.g. "Prayer (5)", "Daily Sport"). |
| 2026-10-10 | Template list | Prayer at masjid x5, Daily Quran, Daily workout, Read 10 pages, Walk 30 min, Drink 8 glasses x8, Morning & evening adhkar x2, Sleep early. Easy to change later (data, not code). |
| 2026-10-10 | Add habit flow | Templates: 1 tap. Custom: name + icon + times per day (3 inputs). Sharing with groups is asked right after adding (optional). Rest days default 1, changed on the habit page. |
| 2026-10-10 | Cheer & nudge | Both in M1. Cheer = one tap on a friend who logged ("عاش!"). Nudge = one tap gentle reminder to a friend who has not logged yet. Max 1 nudge per friend per day. Friendly tone, never shaming. |
| 2026-10-10 | Group view | Approved as prototyped. Cheer/nudge as designed. Phone: Today + Leaderboard tabs. Desktop: side by side. |
| 2026-10-10 | i18n library | i18next + react-i18next with expo-localization. |
| 2026-10-10 | Undo tap | Tap a done habit again (same day) to undo. Multi-count: long-press to correct. |
| 2026-10-10 | Profile avatar | Pick from Groo's avatar/icon set. No photo uploads in M1 (simpler, no moderation). Default: initial on a color circle. Photos maybe later. |
| 2026-10-10 | Avatar style | Cartoon "Avataaars" (DiceBear, free commercial use). M1: 20 ready-made avatars (boys/girls, hijab, curly, beard, skin tones), one tap to pick. Bigger list later. |
| 2026-10-10 | Data model | Approved (PRD draft). Streaks and points are computed from check-ins, never stored. One check-in row per habit per day. |
| 2026-10-10 | Migrations | Applied by Supabase's GitHub integration on push to the production branch (now `claude/keen-ride-3fn08i`, later `main`). GitHub Action only runs pgTAP tests. No secrets needed. (Changed same day: Actions account billing-locked.) |
| 2026-10-10 | Public keys | Supabase URL + publishable key committed in `.env` (public-safe). Secret key and DB password never in the repo. |
| 2026-10-10 | Supabase tooling | supabase-js + async-storage installed. Supabase official agent skills installed in `.claude/skills/`. |
| 2026-10-10 | Email sign-in | Target: 6-digit code (OTP). For now: email link (free plan can't edit templates without custom SMTP). Switch to code when custom SMTP is set before beta. |
| 2026-10-10 | Log past days from Today | Today screen has a day switcher: go back day by day (Today → Yesterday → then the date). Log past days with the same 1 tap (marked late). Calendar on habit page stays for history (Slice 3). |
| 2026-10-10 | Google sign-in | After email sign-in; Joee sets up Google Cloud OAuth with guided steps. |
| 2026-10-10 | Slice 1 order | App frame (AR/EN, colors, font) → sign-in → add habit → 1-tap logging → celebrations → streaks → go live. |
| 2026-10-10 | Slice 1 tabs | Only Today + Me in Slice 1; Groups tab arrives in Slice 2. No "coming soon" screens. |
| 2026-10-10 | App frame packages | i18next, react-i18next, expo-localization, expo-font, @expo-google-fonts/baloo-bhaijaan-2, react-native-svg. |
| 2026-10-10 | Sign-in screen | Approved as prototyped (Google button, email link, check-email screen, gentle hints). Real logo replaces the text wordmark. |
| 2026-10-10 | Brand colors | App green/orange changed to match the logo: green #15A655, orange #EE9603. |
| 2026-10-10 | Google button | Hidden until Google sign-in works (assumed; Joee can override). |
| 2026-10-10 | Sign-up wording | One screen for both: "Sign in or create an account". First email creates the account automatically. |
| 2026-10-11 | Audience test gate | Before any audience test: domain + Brevo free email sender (300/day) + 6-digit code + Google sign-in. Added to roadmap. |
| 2026-10-10 | Build approach | Vertical slices (see docs/roadmap.md). Each slice: design → approve → data → code → tests → live deploy. |
| 2026-10-09 | Late logs on leaderboard | Count only if logged within 2 days of the day. |
| 2026-10-09 | Leaderboard period | Weekly, inside each group, resets Saturday. Plus a lifetime "weeks won" count per member since joining the group. |
| 2026-10-09 | Multi-count tap | Each tap adds +1 and fills a ~~ring~~ progress bar (e.g. 3/5, changed 2026-11-22). Long-press to correct. |
| 2026-10-09 | Daily target | Fixed categories have a set target (Prayer = 5, Quran = 1, Sport = 1). Custom habits pick 1-10 at creation. Fixed categories will power a global leaderboard later. |
| 2026-10-09 | Personal history (M1) | Private, per habit: calendar of done days, monthly consistency %, best streak. Advanced filters and comparisons later (M2). |
| 2026-11-09 | Add habit entry | "+" tile at the end of the Today grid; on empty Today it becomes a big "Add your first habit" button. |
| 2026-11-09 | Template tap | 1 tap adds it: stay on the list, card pops with a check (can add several). Custom habit returns to Today with a short "Added!" message. No "Added!" screen / share card in Slice 1. |
| 2026-11-09 | Template storage | Data file in the app (`src/data/templates.ts`). Changing it needs a deploy. |
| 2026-11-09 | Data library | TanStack Query for loading/saving (caching, optimistic UI for logging). |
| 2026-11-09 | Template habit name | Saved in the user's current language at add time; renamable later. |
| 2026-11-09 | Add habit details | Brand green #15A655 (not canvas #1E9E57). Name max 30 chars in UI (DB allows 40). Habit color comes from its icon (no color column). Already-added templates show disabled. |
| 2026-11-11 | CI | Skip GitHub Actions for now (billing lock, solo developer). Local testing is the gate: typecheck + lint + unit tests + `npx supabase test db` + `local-e2e` skill before every push. Workflow files stay for later. |
| 2026-11-09 | Working mode | Joee = product owner. Claude splits work into subagents, returns only labeled DECISION / BLOCKER / ACCESS items, and always asks for missing access (MCPs, logins). Rule in `.claude/rules/collaboration.md`. |
| 2026-11-22 | Multi-count progress | Progress bar in the habit color + "3/5" (as the approved style guide), not a ring. |
| 2026-11-22 | Long-press fix | Long-press a multi-count card opens a small −/+ sheet (bottom sheet on phone, dialog on desktop). Each change saves at once. |
| 2026-11-22 | Full multi-count tap | Tapping a full habit (5/5) changes nothing and shows "All done! Long-press to change it". Single-count habits still undo on a second tap. |
| 2026-11-22 | Timezone sync | The app saves the phone's timezone to the profile on start and on return, so the DB marks late logs and blocks future dates in the right timezone. |
| 2026-11-22 | Day switcher look | Back / date / forward buttons under the title; forward disabled on today; past days show an amber "It still counts!" banner with "Back to today". No limit on how far back. |
| 2026-11-25 | App icon | App icon and favicon are based on the existing logo (`assets/brand/`). No new icon design needed. |
| 2026-11-25 | Domain | Not needed now. Still postponed; picked before the audience test gate. |
| 2026-11-26 | Check-in feedback | Approved as prototyped (canvas page "Check-in feedback (step 5)"): card pop + sparkle + bottom toast with a random message, never the same twice in a row. |
| 2026-11-26 | Milestone celebration | Full-screen overlay: big flame with the day count, confetti, habit name, milestone message, one "Keep going" button (1A). Desktop: same as a centered dialog. |
| 2026-11-26 | Multi-count messages | A message on every tap, with the count ("Nice one! 3/5"); "All 5 done!" when full (2A). |
| 2026-11-26 | Welcome back | After a break: warm amber card "Welcome back! Every day is a fresh start" + "log what you remember", closable; first log shows "Day 1 of your comeback!". Never red. |
| 2026-11-26 | Welcome back trigger (Developer default) | Shows only when nothing at all was logged yesterday, a habit lost its streak, and nothing is logged today yet. Once closed, gone for the day. |
| 2026-11-26 | Streak on cards | Each habit card shows a small amber flame + current streak number (bottom end). |
| 2026-11-26 | Groups data (Developer default, review at demo) | Tables: groups, group_members (role = owner/member is the only owner record; owner leaving or deleting the account hands the group to the longest member; last one out deletes it), group_habits (habit_id + owner), reactions (cheer/nudge per local_date instead of checkin_id; 1 cheer + 1 nudge per friend per day), revives (new table, 3/month, only for logs >2 days late). Invite code 8 chars (no 0/O/1/I), shown XXXX-XXXX. |
| 2026-11-26 | Leaderboard scope (Developer default, review at demo) | Weekly boards only for fixed categories (Prayer, Quran, Sport); custom habits are shared but not ranked. A member appears on a board only if they share a habit in that category; points count from their join day. "n of m logged" counts members who share at least one habit. |
| 2026-11-26 | Daily target change (Developer default) | Raise any time; lower only down to the highest count already logged, so past points never drop. |
| 2026-11-26 | Habit detail calendar tap | +1 per tap up to the target, same as Today. Tapping a full day does nothing and shows "All done! Long-press to change it". Long-press a day opens the -/+ fix sheet for that date. Single-count: tapping a done day undoes it. |
| 2026-11-27 | Group data window (Developer default) | Group data window (Developer default): friends' check-ins load for the last 90 days; longer group streaks show 90+. |
| 2026-11-29 | M1 demo | Joee ran the local demo: approved, no feedback. All "Developer default" rows and "review at demo" screens stand as built. |
| 2026-11-29 | Feature gate | Every feature passes Developer → Tester → Reviewer → back to Developer until green (rule in `.claude/rules/collaboration.md`). |
| 2026-11-29 | Launch scope | Before launch: streaks (built) + Tasks + reminders + MCP server. Joee: "I don't want people confused with a lot of features and busy UI". Order: Tasks → reminders + MCP → Gate → launch. |
| 2026-11-29 | Tasks (D1A) | One Tasks feature: a task with a day shows on Today (daily to-do); a task without a day waits in "Later" (backlog). Add = one text box + Enter. |
| 2026-11-29 | Tasks place (D2A) | Today screen: habits on top, "Today's tasks" below. New 4th tab "Tasks" (Today, Tasks, Squad, Me) with "Coming up" (dated) and "Later" (no date). |
| 2026-11-29 | Reminders (D3A) | A task can have a day (no time). One morning reminder lists today's habits + tasks. Built together with the MCP server part (both need a server). Replaces the open "web daily reminder" question. |
| 2026-11-29 | Tasks privacy (D4A) | Tasks are private: no points, no streaks, never shared with groups. |
| 2026-11-29 | MCP scope (D5A) | Claude / ChatGPT via MCP: read + log habits, add / list / complete tasks. Each person reaches only their own account (OAuth). No groups, cheers or nudges in v1. |
| 2026-11-29 | Tasks details (Developer default, review at demo) | On a past day, Today's tasks hides the add input (listed tasks still toggle). Tasks tab: add chip cycles Later / Today / Tomorrow; other days in the "⋯" sheet (can't pick before today). A task due today shows under "Coming up". Tasks column = Today's width on desktop. |
| 2026-11-29 | Server host (S1A) | Reminders + MCP run on Supabase Edge Functions; Supabase Auth OAuth 2.1 server (beta) signs Claude / ChatGPT in. Plan: `docs/server-plan.md`. |
| 2026-11-29 | Server libraries (S2A) | Approved: official MCP TypeScript SDK, `@supabase/server` + `@supabase/middleware`, a web-push library (Developer picks the safest maintained one, logs it), MCP Inspector (dev only). |
| 2026-11-29 | JWT signing keys (S3A) | Live project moves to asymmetric JWT signing keys (needed by the OAuth server). Done at the Gate, with Joee present; users may sign in again once. |
| 2026-11-29 | Client registration (S4A) | Dynamic client registration on (live at the Gate). Each person still approves on Groo's consent screen. |
| 2026-11-29 | Reminder time (S5A) | Picked in 15-minute steps; cron runs every 15 minutes. |
| 2026-11-29 | Web push library (S2A, Developer pick) | `npm:web-push@3.6.7` in the `send-reminders` Edge Function only (not the app bundle): the most used and maintained Web Push library (web-push-libs), VAPID + aes128gcm, checked locally in the Supabase edge runtime (v1.77.9). |
| 2026-11-29 | Reminder rules (Developer default, review at demo) | Due when the picked slot was reached in the user's timezone less than 2 hours ago and not sent yet that local day. Lists habits not full today + open tasks due today or earlier. Nothing left = no push. Picking a time already passed today starts tomorrow. Max 5 devices per user. Turning it off removes all devices. |
| 2026-11-29 | Domain (G1) | Launch on the free Cloudflare address (`*.workers.dev`); real domain later. |
| 2026-11-29 | Analytics (G2) | Own admin dashboard from our own database (signups/day, D1/D7 return, active groups), no outside analytics service. Sentry free plan for crash reports only. Replaces the PostHog + Sentry proposal. |
| 2026-11-29 | Sign-in (G3) | Email + password (Supabase Auth, free), instant sign-up (no confirmation email), "Forgot password" by email link. Replaces the 6-digit code target and the email-link sign-in. Phone/SMS: not now (paid). Google: later. Reset emails to strangers need Brevo before going beyond friends. Joee: "I want sign up to be easy". No self-built auth (security). |
| 2026-11-29 | Email (E1A) | Brevo free plan (300/day) sends password-reset (Supabase Auth SMTP) and waitlist emails (join-waitlist via Brevo HTTP API), from Joee's Gmail as a verified sender until a domain exists. Risk: Gmail-sender mail may land in spam; a real domain fixes it later. |
| 2026-10-09 | Unified logging | One place logs all habits (personal + shared). A shared habit is logged once and shows in every group it is shared with. |
| 2026-12-01 | Nudge removed | Friends testing: "nudge" means nothing in Egypt. Nudge button removed from the app (cheer stays). A friendlier "encouragement" feature is a later epic (parking lot). |
| 2026-12-01 | Task actions on Today | A task on Today gets the same "⋯" menu as the Tasks tab (edit, move day, delete). |
| 2026-12-01 | Sign-up page | Separate "Create account" page like people expect: name, avatar, email, password + confirm password. Sign-in page = email + password with a "Create account" link. Replaces the one combined screen. |
| 2026-12-01 | Group ranking | Points-per-category leaderboard was confusing (Joee + friends). Replaced by one weekly list "Who showed up most this week", ranked by days logged (Sat-Fri). Joee: "apply this comments". |
| 2026-12-01 | Arabic names | Ready-made habits (Prayer at masjid etc.) show in the app language, not the language used when added. |
| 2026-12-01 | Weekly list visibility | Everyone in the group who shares a habit shows in "Who showed up most this week" (opt-in toggle removed; friends already see who logged today). Joee: "1: Everyone shows". A member counts from the day they joined. |
| 2026-12-01 | Habit numbers (1A) | Each habit shows two numbers: day streak (flame, with its weekly rest days) and "good weeks" (star): Sat-Fri weeks where missed days were not more than the rest days. Good weeks never drop, so one bad week does not wipe everything. No overall/total numbers. Joee: "make it simple number for each habit". |
| 2026-12-01 | One streak (2A) | One streak per habit everywhere; friends see the same number. The 2-day group streak and revives are removed from the app. The weekly "Who showed up" list still counts only logs made within 2 days. |
| 2026-12-01 | Points hidden (3A) | Points are hidden everywhere in the app (header gem chip removed with the best-streak chip). Still computable from check-ins; nothing deleted. |
| 2026-12-01 | Delete habit (4A) | "Delete habit" replaces "Archive": red confirm "This deletes all its history. You can't undo it." Check-ins and group shares are removed with it (DB cascade). Already archived habits stay hidden. |
| 2026-12-01 | My progress (5A) | New page from the Me tab: Week / Month / Year filter with back/forward, calendar of done days, "% days done" bar per habit; tap a habit opens its page. |
| 2026-12-01 | Squad buttons + rename | "Join with a code" green, "Leave group" soft red outline (confirm stays). Group owner renames the group with a pencil next to its name. |
| 2026-12-01 | Rename place (A) | The pencil in the top row made it busy on phones. "Rename group" (owner only) moved to the bottom actions with Join and Leave; the top row keeps only group chips, +, Invite. Joee: "A". |
| 2026-12-01 | My progress v2 (replaces 5A layout) | Per habit (habit chips on top) with Months / Years. Each month (and each year) is a small box with 3 numbers: days done, longest day streak inside it (rest days keep it alive; a streak crossing months is split), longest good-weeks streak (a week belongs to the month of its Friday; max 4-5 a month, 52 a year). Current month/year has a green border. The green "days you showed up" grid and Week view are removed. Loads the full history of the selected habit. Joee: "A, rules OK". |
| 2026-12-01 | Notes (1A) | One optional plain-text note on each task and each habit. Private (never shown to friends, even on a shared habit). Task: small note icon on the row; tapping the row still completes the task, the "⋯" sheet (or long-press) shows and edits the note. AI clients (MCP) may edit task notes like other task fields (D5A), but habit notes are read-only for them. Habit: a small note icon on the habit page (filled when a note exists); tapping it opens the note in a sheet (Joee: closed until tapped, keeps the page calm); nothing added to the Today card. Needs new columns (migration). Joee: "A". |
| 2026-12-01 | Task reminder (2A) | A task can get an optional reminder time (15-minute steps); a push with the task text arrives at that time. Replaces "tasks have a day, never a time" (D3A); the morning reminder stays. First time: "Add to home screen" hint (iPhone web push needs it). Needs a migration + the send-reminders function. Joee: "A". |
| 2026-12-01 | Task reminder details (Developer default, review at demo) | `tasks.remind_at` (15-min steps) on the task's day + `reminder_sent_at` (server only). "Remind me" in the task sheet picks the next slot at least 15 min away; a task without a day gets today (tomorrow if that time passed) and the sheet says so. Changing day or time sends it again; "No day" clears the reminder; done tasks never send. Push: title = task text (80 chars), friendly line, opens Tasks; never the note. Same 2-hour window as the morning reminder. Works with the morning reminder off: turning the morning reminder off keeps the devices while a task reminder is still ahead. AI clients may set it like other task fields (MCP does not expose it). |
| 2026-12-01 | Cap avatars (3A) | 4 new avatars with a cap in the shared set (a21-a24, mixed skin tones, beard or not), drawn in the same Avataaars style if the set has no cap. No database change (avatar is a free key). Joee: "A". Style: backwards caps (strap and buckle at the front, brim behind), from Joee's photo; Joee: "Yes, keep them". |
| 2026-12-01 | Task categories (1A) | Optional categories on tasks. Defaults: Work, Study, Family; the user adds their own with "+ New" (name + 1 of 6 colors), max 12. Picked with one tap from chips under the add box while typing (most used first, Groo highlights a guess from a small word list, never when unsure); no pick = "Other". Tasks tab: fold-out sections per category (count + "N today", tasks sorted by day with a day label, folded state remembered); with no categories used it looks as before. Long-press a section header: rename, recolor, delete (its tasks move to Other). Today screen unchanged. Needs a new owner-only table (migration). A reminder shows its task's category. Built after the task reminder, published as its own step. Joee: "1A 2A … work/study/family as our default". |
| 2026-12-01 | Fun add box (2A) | Bigger friendly add box: green "+" circle, funny placeholder that changes each time (Egyptian Arabic + casual English); while typing, chips: category, Today, Tomorrow, Remind; Enter or the green arrow adds it with a small pop + funny line; clearing all of today's tasks gets a bigger cheer. Adding stays type + Enter. Joee: "2A". |
| 2026-12-02 | Task categories details (Developer default, review at demo) | Table `task_categories` (owner only; `key` work/study/family for defaults, `name` null = translated name, renaming sets it; 1-20 chars; unique per user ignoring case). 6 colors: green, blue, purple, orange, pink, teal; defaults Work blue, Study purple, Family orange; a new category starts on the first unused color. Defaults seeded for every profile (migration + profile trigger); deleting a default is allowed. `tasks.category_id` with a composite foreign key (only the owner's own category); deleting a category sets it to null (Other). AI clients read categories and may set a task's category, never add / rename / delete categories. Arabic names: شغل, مذاكرة, عيلة, Other = تانية. |
| 2026-12-02 | Category guess + sections (Developer default, review at demo) | Groo's guess uses a small AR + EN word list for the 3 defaults (also after a rename) plus any category whose name is typed as a word; shown only when exactly one matches. The guess is only highlighted (dashed ring + sparkle + "Groo thinks: X" line), never applied by itself (no pick = Other). Chips order: most used (open + done tasks loaded), then Work, Study, Family, then oldest. Sections appear once any open task has a category; section order = chip order, Other last; "N today" counts open tasks due today or earlier; inside a section: dated by day (overdue first), then no-day newest first. Done stays one section at the bottom (rows keep the color dot there). Folded state per user per device; adding a task opens its folded section. Inside a section the row has no dot (the header shows it); the Today screen shows no dot (stays unchanged). Long-press any category chip (add box, task sheet) or the "⋯" on a section header (desktop) to rename, recolor or delete it. New names may not reuse the default names or "Other" in either language. |
| 2026-12-02 | Add box details (Developer default, review at demo) | Chips show while typing (and while a chip is picked); at most 4 category chips (plus the guessed / picked one), the rest behind "More (N)". A failed category save rolls back and shows an amber line; a task added to that category is saved in Other instead. Tasks tab: Today / Tomorrow chips (none = Later, remembered after adding); Today screen: the shown day, no day chips. Remind chip opens a small −/+ 15-minute picker (asks for notifications first, like the task sheet); a task without a day, or a time already passed, lands on today / tomorrow by the task reminder rule. After adding: category and reminder chips reset, placeholder changes, small pop on the new row, a funny line (no repeat back to back). Big cheer = completing the last open task due today or earlier: bigger green toast with sparkles + a few confetti bits (not the milestone overlay). Push body starts with the category name ("Work · ..."). |
| 2026-12-02 | Today tasks by category | Today's tasks group by category in sections that are open by default; the user can fold one when the list is long (Joee: "by default not folded and user can fold them if needed"). Sections only when today's tasks span 2+ categories, otherwise Today looks as before. Header: color dot, name, count, chevron; no rename/delete on Today (that stays on the Tasks tab). Developer default, review at demo: folds reset every new day so no task for today stays hidden; Other last; Done tasks stay as today. Replaces "Today screen unchanged" from 1A. |
| 2026-12-02 | Today sections details (Developer default, review at demo) | The 2+ rule counts every task Today lists for that day (open and done-that-day); a deleted category counts as Other. Section order = the add-box chip order (most used first), Other last. Inside a section the order stays as Today had it (open by day, then done ones, which stay checked in their section). Header count = all tasks listed in that section. Header is a quiet line (small grey chevron, small dot, name and count in muted text), smaller than the Tasks tab header. Folds are saved on the device in one key per user with the day (`groo.today.folded.<user>` = date + folded list), so a new day opens everything and no old keys pile up; separate from the Tasks tab folds. Past days use the same sections (folds still keyed to the real today). |
| 2026-12-02 | Sign-in with Google | Added next to email + password, web first. The native apps come later. |

## Open: must close before coding (from PRD)
Grouped by when they block us.

**Batch A: blocks project setup**: closed 2026-10-09 (see Decided).

**Batch B: blocks core logic**: closed 2026-10-09 (see Decided).


**Batch C**: closed 2026-10-10, except:
- Domain: postponed by Joee (2026-10-10). Based on "Groo"; he will pick and link it later.

## Proposed (confirm with Joee)
- (none)

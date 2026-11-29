# Groo server plan: morning reminder + MCP server (research 2026-11-29, not built yet)

Scope: `docs/prd-m1.md` sections 9, 11, 12 (D3A reminders, D5A MCP). Status: DECIDED 2026-11-29 (S1A-S5A, see docs/decisions.md). Live steps (keys, OAuth on, VAPID secret) happen at the Gate.

## Architecture (default)
- **One host: Supabase Edge Functions** for both parts. Free plan: 500k invocations/month [Official]. A Cloudflare Worker would need its own token issuer and stored Supabase tokens [Unsure], so not chosen.
- **MCP server** `groo-mcp`: official MCP TS SDK, stateless Streamable HTTP, every tool runs under the caller's own JWT so RLS applies [Official: supabase.com/docs/guides/getting-started/byo-mcp].
- **Auth**: Supabase Auth OAuth 2.1 server (beta, all plans) [Official] + new app route `/oauth/consent` (sign in, tap Approve).
- **Reminder**: pg_cron every 15 min â†’ SQL builds each due user's list (habits not done + today's tasks, in their timezone) â†’ pg_net posts to `send-reminders` with a shared secret â†’ Web Push (VAPID). Dead endpoints (404/410) removed.

## Data model (migration + pgTAP)
- `profiles.reminder_time time null` (null = off), `profiles.last_reminded_on date` (server only).
- `push_subscriptions` (id, user_id, endpoint unique, p256dh, auth, created_at, last_ok_at); owner-only select/insert/delete.
- Restrictive RLS on group tables for tokens with a `client_id` claim, so AI clients reach only habits + tasks (D5A).

## MCP tools
- `list_habits {}` â†’ `{date, habits:[{id,name,icon,target,count,done}]}`
- `log_habit {habit_id}` â†’ +1 today â†’ `{count,target,done}`
- `list_tasks {when: today|upcoming|later, include_done?}` â†’ `[{id,title,due_on,done}]`
- `add_task {title, due_on?}` â†’ task
- `complete_task {task_id, done=true}` â†’ task

## Build + test order
1. Migration + pgTAP. 2. `config.toml` `[auth.oauth_server]` (local only). 3. Consent route. 4. `supabase functions serve` + MCP Inspector. 5. Web push on localhost Chrome (`public/sw.js`, manifest `display: standalone`). 6. Tunnel to test real Claude + ChatGPT. 7. local-e2e. Every step through Developer â†’ Tester â†’ Reviewer.

## DECISION (Joee)
1. Supabase OAuth server although beta (vs Cloudflare Worker).
2. New libraries: MCP TS SDK, `@supabase/server` + `@supabase/middleware`, a web-push library, MCP Inspector (dev only).
3. Live JWT signing moves to asymmetric keys (required by the OAuth server): a key rotation on the live project.
4. Dynamic client registration on in the live project (anyone can register a client; each person still approves).
5. Reminder time in 15-minute steps.

## ACCESS (Joee)
- VAPID keys as a function secret; turn on the OAuth server in the dashboard; ChatGPT plan with developer mode to test.

## Risks
- Supabase tokens always have audience `authenticated` (no RFC 8707) [Official]: partial fix, require `client_id` claim on MCP calls.
- Claude Code loopback redirects on random ports may fail (exact-match redirect URIs); claude.ai is fine.
- Free plan pauses after ~7 idle days (reminders stop). iOS web push only from the home screen. DST on reminder_time.

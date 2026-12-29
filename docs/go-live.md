# Groo: go-live order

Live site: https://groo.groo.workers.dev (Worker `groo`). Details: `docs/gate.md`. Do these with Joee present.

1. **Wake the DB.** Supabase project `rtbwhrcumpewcvkgixca`: restore it if paused (free plan pauses after ~7 idle days).
2. **Migrations.** Run `npx supabase test db` locally. They go live only by pushing to the GitHub production branch, with Joee's OK (never `db push`).
   `20261227101000_auth_account_lock.sql` restricts email changes through Supabase Auth and fills blank password hashes.
3. **Auth (dashboard).** Confirm email OFF, min password length 8, Site URL `https://groo.groo.workers.dev`, redirect URLs incl. `https://groo.groo.workers.dev/reset-password` and `/oauth/consent`; JWT signing keys asymmetric (do NOT revoke the legacy JWT secret or disable legacy API keys afterwards: functions prefer the `default` secret key (`SUPABASE_SECRET_KEYS`) and fall back to the legacy service_role key; keep legacy keys enabled until the real checks pass). Dashboard → Settings → API Keys: confirm a secret key named `default` exists (create it if not), so functions keep working after legacy keys end (end of 2026); OAuth server + dynamic client registration.
4. **Make the VAPID pair** (before any secret): `node scripts/gen-vapid-cli.mjs <file in a private folder outside any repo>`. The private half goes only into the secrets file (step 5); the public half goes into the secrets file and into `.env` (step 8).
5. **Function secrets** (put `NAME=value` lines in a private file outside the repo, then `npx supabase secrets set --project-ref rtbwhrcumpewcvkgixca --env-file <that file>`; no secret values on the command line; exact names the functions read):
   `REMINDERS_SECRET`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `TURNSTILE_SECRET_KEY`, `WAITLIST_IP_SALT`, `SITE_URL`, `BREVO_API_KEY`, `SMTP_FROM`. `VAPID_PUBLIC_KEY` must equal `EXPO_PUBLIC_VAPID_PUBLIC_KEY`.
   (`SMTP_HOST/PORT/USER/PASS` are local-only; `SUPABASE_URL` and the admin key are injected by Supabase. The functions read `SUPABASE_SECRET_KEYS` (default) first and fall back to the legacy `SUPABASE_SERVICE_ROLE_KEY`, which works only until the end of 2026; Supabase docs: https://supabase.com/docs/guides/functions/secrets.)
6. **Deploy functions:** `npx supabase functions deploy --project-ref rtbwhrcumpewcvkgixca` (`send-reminders`, `join-waitlist`, `groo-mcp`). All three have `verify_jwt = false` in `supabase/config.toml`: check each shows JWT verification OFF in the dashboard.
7. **Vault secrets** (SQL editor): `reminders_function_url` = `https://rtbwhrcumpewcvkgixca.supabase.co/functions/v1/send-reminders`, `reminders_secret` = same value as `REMINDERS_SECRET`.
8. **Live public values in `.env`:** `EXPO_PUBLIC_SITE_URL=https://groo.groo.workers.dev`, real `EXPO_PUBLIC_TURNSTILE_SITE_KEY`, `EXPO_PUBLIC_VAPID_PUBLIC_KEY` = the public key from step 4.
9. **Deploy web.** Delete `.env.local` (and any `.env.*.local`), unset shell `EXPO_PUBLIC_*`, then `npm run deploy:web` (preflight: env, typecheck, lint, tests, export, dist scan; then `wrangler deploy`). A bare `npx wrangler deploy` skips preflight: always use `npm run deploy:web`. First time: `npx wrangler login` in Joee's terminal.
10. **Admin row** (see `docs/gate.md`), sign in at `/admin`.
11. **Real checks.** Hard-refresh `/join/CODE`, `/reset-password`, `/waitlist/confirm?token=...`, `/oauth/consent`, `/admin`; sign up, log a habit, waitlist double opt-in, reset email, reminder push, Claude over MCP. Response header `X-Frame-Options: DENY`.

## Never goes live
- `TURNSTILE_ALLOW_TEST_KEYS` (never set it, not even inline for one command) and any Cloudflare test key (`1x0000`, `2x0000`, `3x0000`).
- The dev VAPID pair (`.env.example`, `supabase/functions/.env`) and the local publishable key.
- `.env.local`, `supabase/signing_keys.json`, any `sb_secret_` or `service_role` key.

## Hosting
`wrangler.jsonc`: `not_found_handling: single-page-application`. Dynamic routes fall back to `index.html`, the client router renders the route (e.g. `/join/ABCD-EFGH`). `public/_headers` is copied to `dist/` and applied.

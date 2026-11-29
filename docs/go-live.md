# Groo: go-live order

Live site: https://groo.groo.workers.dev (Worker `groo`). Details: `docs/gate.md`. Do these with Joee present.

1. **Wake the DB.** Supabase project `rtbwhrcumpewcvkgixca`: restore it if paused (free plan pauses after ~7 idle days).
2. **Migrations.** Run `npx supabase test db` locally. They go live only by pushing to the GitHub production branch, with Joee's OK (never `db push`).
3. **Auth (dashboard).** Confirm email OFF, min password length 8, Site URL `https://groo.groo.workers.dev`, redirect URLs incl. `https://groo.groo.workers.dev/reset-password` and `/oauth/consent`; JWT signing keys asymmetric; OAuth server + dynamic client registration.
4. **Function secrets** (`npx supabase secrets set NAME=value`, one by one; exact names the functions read):
   `REMINDERS_SECRET`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `TURNSTILE_SECRET_KEY`, `WAITLIST_IP_SALT`, `SITE_URL`, `BREVO_API_KEY`, `SMTP_FROM`.
   (`SMTP_HOST/PORT/USER/PASS` are local-only; `SUPABASE_URL` and the service key are built in.)
5. **Deploy functions:** `npx supabase functions deploy` (`send-reminders`, `join-waitlist`, `groo-mcp`). All three have `verify_jwt = false` in `supabase/config.toml`: check each shows JWT verification OFF in the dashboard.
6. **Vault secrets** (SQL editor): `reminders_function_url` = `https://rtbwhrcumpewcvkgixca.supabase.co/functions/v1/send-reminders`, `reminders_secret` = same value as `REMINDERS_SECRET`.
7. **Live public values in `.env`:** `EXPO_PUBLIC_SITE_URL=https://groo.groo.workers.dev`, real `EXPO_PUBLIC_TURNSTILE_SITE_KEY`, new `EXPO_PUBLIC_VAPID_PUBLIC_KEY`. Make the pair with `node scripts/gen-vapid-cli.mjs <file in a private folder outside any repo>`; the private half goes to step 4 only.
8. **Deploy web.** Delete `.env.local` (and any `.env.*.local`), unset shell `EXPO_PUBLIC_*`, then `npm run deploy:web` (preflight: env, typecheck, lint, tests, export, dist scan; then `wrangler deploy`). First time: `npx wrangler login` in Joee's terminal.
9. **Admin row** (see `docs/gate.md`), sign in at `/admin`.
10. **Real checks.** Hard-refresh `/join/CODE`, `/reset-password`, `/waitlist/confirm?token=...`, `/oauth/consent`, `/admin`; sign up, log a habit, waitlist double opt-in, reset email, reminder push, Claude over MCP. Response header `X-Frame-Options: DENY`.

## Never goes live
- `TURNSTILE_ALLOW_TEST_KEYS` (never set it, not even inline for one command) and any Cloudflare test key (`1x0000`, `2x0000`, `3x0000`).
- The dev VAPID pair (`.env.example`, `supabase/functions/.env`) and the local publishable key.
- `.env.local`, `supabase/signing_keys.json`, any `sb_secret_` or `service_role` key.

## Hosting
`wrangler.jsonc`: `not_found_handling: single-page-application`. Every exported HTML page is the same shell, so any path (e.g. `/join/ABCD-EFGH`) loads it and Expo Router picks the route in the browser. `public/_headers` is copied to `dist/` and applied.

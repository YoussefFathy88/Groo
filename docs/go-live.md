# Groo: go-live order

Live site: https://groo.groo.workers.dev (Worker `groo`). Details of each item: `docs/gate.md`. Do these with Joee present.

1. **Wake the DB.** Supabase project `rtbwhrcumpewcvkgixca`: restore it if paused (free plan pauses after ~7 idle days).
2. **Push migrations.** `npx supabase db push` (or merge to the production branch so the GitHub integration applies them). Run `npx supabase test db` locally first.
3. **Auth settings (dashboard).** Site URL = the live address, redirect URLs, email + password, JWT signing keys (asymmetric), OAuth server + dynamic client registration.
4. **Function secrets.** `npx supabase secrets set ...` for `send-reminders`, `join-waitlist`, `groo-mcp` (VAPID private key, `TURNSTILE_SECRET_KEY`, `WAITLIST_IP_SALT`, `SITE_URL`, `BREVO_API_KEY`, `SMTP_FROM`). Then `npx supabase functions deploy`.
5. **Vault secrets** for pg_cron (reminder job URL + key), as in `docs/gate.md`.
6. **Live public values in `.env`:** `EXPO_PUBLIC_SITE_URL=https://groo.groo.workers.dev`, real `EXPO_PUBLIC_TURNSTILE_SITE_KEY`, new `EXPO_PUBLIC_VAPID_PUBLIC_KEY` (from `node scripts/gen-vapid.mjs <path outside the repo>`; its private key goes to step 4, not to git).
7. **Deploy web.** Delete `.env.local`, then `npm run deploy:web` (runs `npm run preflight`: env checks, typecheck, lint, tests, export, scan of `dist/`; then `wrangler deploy`). First time: `npx wrangler login` in Joee's terminal.
8. **Admin row.** Insert the admin user's id in the admin table (see `docs/gate.md`), sign in at `/admin`.
9. **Real checks.** Hard-refresh `/join/CODE`, `/reset-password`, `/waitlist/confirm?token=...`, `/oauth/consent`, `/admin`; sign up, log a habit, waitlist double opt-in, reset email, reminder push, connect Claude over MCP. Check the response header `X-Frame-Options: DENY`.

## Never goes live
- `TURNSTILE_ALLOW_TEST_KEYS` (function secret) and any Cloudflare test key (`1x0000...`, `2x0000...`, `3x0000...`).
- The dev VAPID key pair in `.env.example` / `supabase/functions/.env`.
- `.env.local` (points the app at the local DB), `supabase/signing_keys.json`, any secret or `service_role` key.

## Hosting notes
`wrangler.jsonc` serves `dist/` as static assets with `not_found_handling: single-page-application`: every HTML page Expo exports is the same shell, so any path (e.g. `/join/ABCD-EFGH`) loads it and Expo Router picks the route in the browser. `public/_headers` ends up in `dist/` and is applied.

# Groo: the Gate (before real users) · started 2026-11-29

Step-by-step live order: `docs/go-live.md`. Private live secrets: `C:\Users\youss\Desktop\Joee Company\Office\secrets\` (never in git). Order matters: the domain unlocks Brevo (sender check) and the real sign-in URLs. Owner: **Joee** (accounts, money, live OK) or **Dev** (code, local tests, guided steps). Every Dev item goes through the gate Developer → Tester → Reviewer.

## 1. Code we can do now (Dev, local, no accounts)
- [x] AI tokens can't lower past check-in counts (last reviewer minor before live).
- [x] Sign-in: email + password, instant sign-up, forgot password (G3, 2026-11-29; replaces the 6-digit code).
- [x] Admin dashboard `/admin` (signups, D1/D7, active groups) for admin accounts only, linked from Joee Office (G2). Sentry hook, off until a DSN is set.
- [x] Waitlist: Cloudflare Turnstile on the form (test keys locally) + double opt-in (confirm email before we ever email anyone).

## 2. Accounts (Joee, with Dev guiding step by step)
- [x] ~~Domain~~ later (G1): free address reserved 2026-11-29: https://groo.groo.workers.dev (Worker `groo`).
- [x] **Brevo** free account (300 emails/day) for reset + waitlist emails, made 2026-11-29 (sender = Joee's Gmail; a domain later improves delivery).
- [ ] Google sign-in: later.
- [x] **Turnstile** widget "Groo waitlist" made via the Cloudflare connector 2026-11-29 (site key in `.env`, secret only in the private secrets file).
- [x] **Sentry** free account, project `groo` (US region); DSN in `.env`, live since 2026-11-30, test error received.

## 3. Live switch (needs Joee's OK at each step, Joee present)
**Went live 2026-11-29 (Joee: "Yes, go live").** Done items below; open: Brevo email, `main` branch, real checks by Joee.
- [ ] `main` branch from `feature/m1-launch`; Supabase GitHub integration production branch → `main` (later; production branch is still `claude/keen-ride-3fn08i`).
- [x] Push → all 11 migrations applied to the live DB (2026-11-29).
- [x] Auth via `supabase config push` (only declared keys): Site URL + redirect `https://groo.groo.workers.dev/**`, confirm email off, min password 8. [x] SMTP → Brevo (`smtp-relay.brevo.com:587`, sender "Groo" = Joee's Gmail; 2026-11-29, a reset mail went out via Brevo).
- [x] Server: JWT keys already asymmetric (ES256 in JWKS), OAuth 2.1 server + dynamic registration on, consent path `/oauth/consent`. A secret key `default` exists (`SUPABASE_SECRET_KEYS` injected).
- [x] Functions: all 3 deployed (verify_jwt off), 7 secrets set, Vault `reminders_function_url` + `reminders_secret`; live cron → send-reminders returned 200.
- [x] Waitlist: deployed with Turnstile secret, salt, SITE_URL, `BREVO_API_KEY` (checked: 200), `SMTP_FROM`. Real join + confirm mail: Joee's check (Turnstile needs a real browser). Original item: `TURNSTILE_SECRET_KEY` (real, never the test one), `WAITLIST_IP_SALT` (random), `SITE_URL` (domain), `BREVO_API_KEY`, `SMTP_FROM` (verified Brevo sender). Never set `TURNSTILE_ALLOW_TEST_KEYS` live. Web build env `EXPO_PUBLIC_TURNSTILE_SITE_KEY` = real site key. (Hosted functions block SMTP ports 25/587, so live mail goes through Brevo's HTTP API.)
- [x] Cloudflare Workers deploy via `npm run deploy:web` (preflight passed) → https://groo.groo.workers.dev; `_headers` active. Admin: Joee's account added to `private.admins`.
- [ ] DECISION before Google sign-in goes live: turn email confirmations back on or accept the pre-account risk (someone signs up with another person's email first; a password reset now signs out all other sessions, which limits it).
- [ ] Not now: on Android/iOS a reset link does not sign the person in (`detectSessionInUrl` is web only), so the app shows "link expired". Fix before the store release (handle the deep link with `exchangeCodeForSession`/`setSession`).
- [ ] Real checks: sign up with a code, Google sign-in, waitlist + confirm mail, reminder on a phone, connect Claude (claude.ai custom connector) + ChatGPT to the live MCP URL.

Done when: 10 friends can sign up in the same hour without hitting a limit, and Claude can log a habit on the live app.

# Groo: the Gate (before real users) · started 2026-11-29

Step-by-step live order: `docs/go-live.md`. Private live secrets: `C:\Users\youss\Desktop\Joee Company\Office\secrets\` (never in git). Order matters: the domain unlocks Brevo (sender check) and the real sign-in URLs. Owner: **Joee** (accounts, money, live OK) or **Dev** (code, local tests, guided steps). Every Dev item goes through the gate Developer → Tester → Reviewer.

## 1. Code we can do now (Dev, local, no accounts)
- [x] AI tokens can't lower past check-in counts (last reviewer minor before live).
- [x] Sign-in: email + password, instant sign-up, forgot password (G3, 2026-11-29; replaces the 6-digit code).
- [x] Admin dashboard `/admin` (signups, D1/D7, active groups) for admin accounts only, linked from Joee Office (G2). Sentry hook, off until a DSN is set.
- [x] Waitlist: Cloudflare Turnstile on the form (test keys locally) + double opt-in (confirm email before we ever email anyone).

## 2. Accounts (Joee, with Dev guiding step by step)
- [x] ~~Domain~~ later (G1): free address reserved 2026-11-29: https://groo.groo.workers.dev (Worker `groo`).
- [ ] **Brevo** free account (300 emails/day) for reset + waitlist emails, before inviting people beyond friends (needs a domain for good delivery).
- [ ] Google sign-in: later.
- [x] **Turnstile** widget "Groo waitlist" made via the Cloudflare connector 2026-11-29 (site key in `.env`, secret only in the private secrets file).
- [ ] **Sentry** free account → DSN (crash reports).

## 3. Live switch (needs Joee's OK at each step, Joee present)
- [ ] `main` branch from `feature/m1-launch`; Supabase GitHub integration production branch → `main`.
- [ ] Push → migrations apply to the live DB (Tasks, reminders, MCP scope, hardening).
- [ ] Supabase dashboard: SMTP → Brevo, Auth rate limit up, email templates (code), Site URL + redirect URLs = domain, Google provider on.
- [ ] Server: asymmetric JWT signing keys (users may sign in again once), OAuth 2.1 server + dynamic registration on, consent URL = `https://<domain>/oauth/consent`.
- [ ] Functions: deploy `groo-mcp` + `send-reminders`; secrets (VAPID keys, reminder secret) + Vault secrets for pg_net; real VAPID pair (not the dev one).
- [ ] Waitlist: deploy `join-waitlist`; secrets `TURNSTILE_SECRET_KEY` (real, never the test one), `WAITLIST_IP_SALT` (random), `SITE_URL` (domain), `BREVO_API_KEY`, `SMTP_FROM` (verified Brevo sender). Never set `TURNSTILE_ALLOW_TEST_KEYS` live. Web build env `EXPO_PUBLIC_TURNSTILE_SITE_KEY` = real site key. (Hosted functions block SMTP ports 25/587, so live mail goes through Brevo's HTTP API.)
- [ ] Cloudflare Workers deploy of the static web build (`npm run export:web`) on the domain; `_headers` active.
- [ ] DECISION before Google sign-in goes live: turn email confirmations back on or accept the pre-account risk (someone signs up with another person's email first; a password reset now signs out all other sessions, which limits it).
- [ ] Not now: on Android/iOS a reset link does not sign the person in (`detectSessionInUrl` is web only), so the app shows "link expired". Fix before the store release (handle the deep link with `exchangeCodeForSession`/`setSession`).
- [ ] Real checks: sign up with a code, Google sign-in, waitlist + confirm mail, reminder on a phone, connect Claude (claude.ai custom connector) + ChatGPT to the live MCP URL.

Done when: 10 friends can sign up in the same hour without hitting a limit, and Claude can log a habit on the live app.

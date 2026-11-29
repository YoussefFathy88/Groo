// join-waitlist: the only way onto the waitlist (Gate, 2026-11-29). Public (verify_jwt off):
// Cloudflare Turnstile is the gate, the DB rate-limits, and a double opt-in email confirms.
//
// POST {action:'join', email, locale, turnstileToken}   → 200 {ok} | 400 | 403 captcha | 429 | 500
// POST {action:'confirm', confirmToken}                → 200 {status: confirmed|already|invalid}
//
// Env (function secrets; local: supabase/functions/.env, gitignored):
//   TURNSTILE_SECRET_KEY   Cloudflare secret (local: the official always-pass test secret)
//   TURNSTILE_ALLOW_TEST_KEYS  "true" only locally: accept answers made with a test secret
//   SITE_URL               where the confirm page lives, e.g. https://groo.example
//   WAITLIST_IP_SALT       secret salt for hashing IPs (falls back to TURNSTILE_SECRET_KEY)
//   BREVO_API_KEY          when set, mail goes through Brevo's HTTP API (production target)
//   SMTP_HOST/PORT/USER/PASS   otherwise SMTP (local: Mailpit at inbucket:1025 on the Docker
//                          network; not "supabase_inbucket_Groo": underscores fail DNS lookups here)
//   SMTP_FROM              sender, e.g. "Groo <hello@groo.example>" (used by both)
//   SUPABASE_URL and the admin key are set by Supabase (key choice: ../_shared/serviceKey.ts).
//   The admin key is used only here, on the server.

import { createClient } from '@supabase/supabase-js';
import nodemailer from 'nodemailer';
import { pickServiceKey } from '../_shared/serviceKey.ts';

import {
  buildConfirmEmail,
  clientIp,
  confirmLink,
  parseFrom,
  parseRequest,
  toBase64Url,
  toHex,
  turnstileMatchesSite,
} from './logic.ts';

const env = (name: string) => Deno.env.get(name) ?? '';
const SITEVERIFY = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return toHex(new Uint8Array(digest));
}

/** Cloudflare siteverify. Fails closed: no secret, network error or a bad answer = not human. */
async function isHuman(token: string, ip: string): Promise<boolean> {
  const secret = env('TURNSTILE_SECRET_KEY');
  if (!secret || !token) return false;
  try {
    const res = await fetch(SITEVERIFY, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ secret, response: token, remoteip: ip || undefined, idempotency_key: crypto.randomUUID() }),
    });
    const out = await res.json();
    if (out?.success !== true) {
      console.warn('turnstile refused', JSON.stringify(out?.['error-codes'] ?? []));
      return false;
    }
    // Cloudflare's test secret passes ANY token (checked 2026-11-29). Refuse it unless this is
    // the local stack, so a test secret left in production can never open the gate.
    const allowTest = env('TURNSTILE_ALLOW_TEST_KEYS') === 'true';
    if (out?.metadata?.result_with_testing_key === true && !allowTest) {
      console.error('turnstile test secret in use without TURNSTILE_ALLOW_TEST_KEYS=true');
      return false;
    }
    // A token solved on another site (or for another action) is not an answer for us.
    if (!turnstileMatchesSite(out, env('SITE_URL'), allowTest)) {
      console.warn('turnstile hostname/action mismatch', JSON.stringify({ hostname: out?.hostname, action: out?.action }));
      return false;
    }
    return true;
  } catch (e) {
    console.error('turnstile siteverify failed', String((e as Error).message ?? e));
    return false;
  }
}

async function sendMail(to: string, mail: { subject: string; text: string; html: string }) {
  const from = env('SMTP_FROM');
  const brevoKey = env('BREVO_API_KEY');
  if (brevoKey) {
    const sender = parseFrom(from);
    if (!sender) throw new Error('SMTP_FROM is not a valid sender');
    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': brevoKey, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ sender, to: [{ email: to }], subject: mail.subject, htmlContent: mail.html, textContent: mail.text }),
    });
    if (!res.ok) throw new Error(`brevo ${res.status}`);
    return;
  }
  const port = Number(env('SMTP_PORT') || '587');
  const user = env('SMTP_USER');
  const transport = nodemailer.createTransport({
    host: env('SMTP_HOST'),
    port,
    secure: port === 465,
    auth: user ? { user, pass: env('SMTP_PASS') } : undefined,
  });
  await transport.sendMail({ from, to, subject: mail.subject, text: mail.text, html: mail.html });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' });

  const input = parseRequest(await req.json().catch(() => null));
  if (input.action === 'bad') return json(400, { error: 'bad_request' });

  const db = createClient(env('SUPABASE_URL'), pickServiceKey((n) => Deno.env.get(n)), {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  if (input.action === 'confirm') {
    const { data, error } = await db.rpc('waitlist_confirm', { p_token: input.confirmToken });
    if (error) {
      console.error('waitlist_confirm failed', error.code, error.message);
      return json(500, { error: 'server' });
    }
    return json(200, { status: data });
  }

  // join
  const ip = clientIp(req.headers);
  if (!(await isHuman(input.turnstileToken, ip))) return json(403, { error: 'captcha' });

  const token = toBase64Url(crypto.getRandomValues(new Uint8Array(32)));
  const link = confirmLink(env('SITE_URL'), token);
  if (!link) {
    console.error('SITE_URL missing or invalid');
    return json(500, { error: 'server' });
  }
  const ipHash = await sha256Hex(`${env('WAITLIST_IP_SALT') || env('TURNSTILE_SECRET_KEY')}:${ip || 'unknown'}`);

  const { data: status, error } = await db.rpc('waitlist_request', {
    p_email: input.email,
    p_locale: input.locale,
    p_source: 'landing',
    p_ip_hash: ipHash,
    p_token: token,
  });
  if (error) {
    if (error.code === '22023') return json(400, { error: 'invalid_email' });
    console.error('waitlist_request failed', error.code, error.message);
    return json(500, { error: 'server' });
  }
  if (status === 'rate_limited') return json(429, { error: 'rate_limited' });
  // 'confirmed': already on the list, nothing to send. Same answer, so nobody learns who signed up.
  if (status !== 'send') return json(200, { ok: true });

  try {
    await sendMail(input.email, buildConfirmEmail(input.locale, link));
  } catch (e) {
    console.error('confirmation email failed', String((e as Error).message ?? e));
    return json(500, { error: 'server' });
  }
  return json(200, { ok: true });
});

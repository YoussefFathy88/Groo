// academy-emails: the four Groo Academy payment emails.
//
// POST {paymentId, kind: received|admin|opened|rejected, retry?}, with the caller's own token.
//   → 200 {status: sent|sending|not_configured|refused|unconfirmed|limited} | 400 | 403 | 404 | 409 | 500
// Nothing else is taken from the request: who gets it, what it says and whether it may be sent come
// from the database. The student of the payment may ask for received and admin; only an admin for
// opened, rejected, and (with retry: true, the "send again" button) for trying a failed one again.
// received and admin share a cap (limited): see academy_email_claim. verify_jwt is off: the database API checks
// the token when academy_email_allowed runs as the caller.
//
// Each email is claimed in the database first, so it goes once. When the provider gives no answer
// we do not try again by ourselves: it is shown as unconfirmed, and the admin decides (sending
// again may deliver it twice; not sending may mean it never arrives).
//
// Settings (function secrets; local: supabase/functions/.env, gitignored):
//   ACADEMY_SITE_URL     the Academy site, for the links
//   ACADEMY_ADMIN_EMAIL  who is told about a new payment
//   ACADEMY_EMAIL_FROM   sender, e.g. "Groo Academy <hello@example.com>" (else SMTP_FROM)
//   BREVO_API_KEY        Brevo's HTTP API (production); else SMTP_HOST/PORT/USER/PASS (local)

import { createClient } from '@supabase/supabase-js';
import nodemailer from 'nodemailer';

import { sendMail } from '../_shared/mail.ts';
import { pickServiceKey } from '../_shared/serviceKey.ts';
import { handle, type Claim, type Deps } from './handler.ts';

const env = (name: string) => Deno.env.get(name) ?? '';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

const noSession = { auth: { persistSession: false, autoRefreshToken: false } };

// Supabase keeps a function alive for work handed to waitUntil, also when the caller went away.
declare const EdgeRuntime: { waitUntil(work: Promise<unknown>): void } | undefined;
const keepAlive = (work: Promise<unknown>) => {
  if (typeof EdgeRuntime !== 'undefined') EdgeRuntime.waitUntil(work);
};

function deps(req: Request): Deps {
  const url = env('SUPABASE_URL');
  const token = req.headers.get('Authorization') ?? '';
  const caller = createClient(url, req.headers.get('apikey') || env('SUPABASE_ANON_KEY') || 'missing', {
    ...noSession,
    global: { headers: token ? { Authorization: token } : {} },
  });
  const server = createClient(url, pickServiceKey((n) => Deno.env.get(n)), noSession);
  const ran = async (name: string, args: Record<string, unknown>) => {
    const { error } = await server.rpc(name, args);
    if (error) console.error(`${name} failed`, error.code);
    return !error;
  };
  return {
    env,
    async allowed(paymentId) {
      const { data, error, status } = await caller.rpc('academy_email_allowed', { p_payment_id: paymentId });
      if (!error) return data === 'admin' ? 'admin' : data === 'student' ? 'student' : 'refused';
      if (error.code === '42501' || status === 401 || status === 403) return 'refused';
      console.error('academy_email_allowed failed', error.code);
      return 'error';
    },
    async claim(paymentId, kind, retry) {
      const { data, error } = await server.rpc('academy_email_claim', { p_payment_id: paymentId, p_kind: kind, p_retry: retry });
      if (error) console.error('academy_email_claim failed', error.code);
      return error ? null : (data as Claim);
    },
    sent: (paymentId, kind) => ran('academy_email_sent', { p_payment_id: paymentId, p_kind: kind }),
    failed: (paymentId, kind, claim, error) =>
      ran('academy_email_failed', { p_payment_id: paymentId, p_kind: kind, p_claim: claim, p_error: error }),
    send: (from, to, mail) =>
      sendMail({ env, createTransport: (o) => nodemailer.createTransport(o) }, from, to, mail),
    log: (message, detail) => console.error(message, JSON.stringify(detail)),
    later: (work) => keepAlive(work.catch(() => console.error('academy email late answer not recorded'))),
  };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' });
  const work = req
    .json()
    .catch(() => null)
    .then((body) => handle(body, deps(req)));
  keepAlive(work.catch(() => undefined));
  try {
    const answer = await work;
    return json(answer.status, answer.body);
  } catch (e) {
    console.error('academy-emails failed', (e as Error).name);
    return json(500, { error: 'server' });
  }
});

// What academy-emails does with one request. Everything outside (database, mail) is passed in, so
// Jest can test it. See index.ts for the settings.

import { describeMailError, parseFrom, type Mail } from '../_shared/mail.ts';
import { buildEmail, isAddress, parseRequest, siteUrl, type Kind, type Payment } from './logic.ts';

export type SendError = 'not_configured' | 'refused' | 'unconfirmed';
/** `limited`: held by the database's cap; an admin can still send it. */
export type Held = SendError | 'limited';

export type Claim =
  | { status: 'claimed'; claim: string; payment: Payment }
  | { status: 'sent' | 'busy' | 'wrong_state' | 'not_found' }
  | { status: 'failed'; error: Held };

export type Deps = {
  env(name: string): string;
  /** Asked with the caller's own token. */
  allowed(paymentId: string): Promise<'student' | 'admin' | 'refused' | 'error'>;
  claim(paymentId: string, kind: Kind, retry: boolean): Promise<Claim | null>;
  sent(paymentId: string, kind: Kind): Promise<boolean>;
  failed(paymentId: string, kind: Kind, claim: string, error: SendError): Promise<boolean>;
  send(from: string, to: string, mail: Mail): Promise<void>;
  log(message: string, detail: Record<string, string>): void;
  /** Keeps the function alive for work that outlasts the answer. */
  later(work: Promise<unknown>): void;
  sendTimeoutMs?: number;
};

export type Answer = { status: number; body: Record<string, string> };

const STUDENT_KINDS: readonly Kind[] = ['received', 'admin'];

/** Only an answer that says "no" counts as not sent; silence may still have left. */
export function classify(error: unknown): { error: SendError; detail: string } {
  const e = (error ?? {}) as { message?: string; code?: string; command?: string; responseCode?: number };
  const detail = describeMailError(error);
  const brevo = /^brevo (\d{3})$/.exec(e.message ?? '');
  if (brevo) return { error: brevo[1].startsWith('4') ? 'refused' : 'unconfirmed', detail };
  const refused = (e.responseCode ?? 0) >= 400 || e.command === 'CONN' || e.code === 'EDNS' || e.code === 'EAUTH';
  return { error: refused ? 'refused' : 'unconfirmed', detail };
}

const LATE = Symbol('late');

/** The result, or LATE after `ms`; `work` itself goes on. */
function within<T>(work: Promise<T>, ms: number): Promise<T | typeof LATE> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(LATE), ms);
    void work.then((value) => {
      clearTimeout(timer);
      resolve(value);
    });
  });
}

export async function handle(body: unknown, deps: Deps): Promise<Answer> {
  const input = parseRequest(body);
  if (!input) return { status: 400, body: { error: 'bad_request' } };
  const { paymentId, kind, retry } = input;

  const role = await deps.allowed(paymentId);
  if (role === 'error') return { status: 500, body: { error: 'server' } };
  if (role === 'refused' || (role === 'student' && !STUDENT_KINDS.includes(kind))) return { status: 403, body: { error: 'not_allowed' } };

  // A failed (or held) one goes again only when an admin asked for that on purpose.
  const claim = await deps.claim(paymentId, kind, retry && role === 'admin');
  if (!claim) return { status: 500, body: { error: 'server' } };
  switch (claim.status) {
    case 'not_found':
      return { status: 404, body: { error: 'not_found' } };
    case 'wrong_state':
      return { status: 409, body: { error: 'wrong_state' } };
    case 'sent':
      return { status: 200, body: { status: 'sent' } };
    case 'busy':
      return { status: 200, body: { status: 'sending' } };
    case 'failed':
      return { status: 200, body: { status: claim.error } };
    case 'claimed':
      break;
  }

  const fail = async (error: SendError, detail: string): Promise<Answer> => {
    deps.log('academy email not sent', { kind, error, detail });
    // Not saved: the claim goes stale and shows as unconfirmed.
    if (!(await deps.failed(paymentId, kind, claim.claim, error))) deps.log('academy email failure not saved', { kind });
    return { status: 200, body: { status: error } };
  };

  const env = (name: string) => deps.env(name).trim();
  const site = siteUrl(env('ACADEMY_SITE_URL'));
  const from = env('ACADEMY_EMAIL_FROM') || env('SMTP_FROM');
  const to = kind === 'admin' ? env('ACADEMY_ADMIN_EMAIL') : (claim.payment.email ?? '');
  const missing = [
    !site && 'ACADEMY_SITE_URL',
    !parseFrom(from) && 'ACADEMY_EMAIL_FROM',
    kind === 'admin' && !isAddress(to) && 'ACADEMY_ADMIN_EMAIL',
    !env('BREVO_API_KEY') && !env('SMTP_HOST') && 'BREVO_API_KEY',
  ].filter(Boolean);
  if (!site || missing.length) return fail('not_configured', missing.join(' '));
  if (!isAddress(to)) return fail('refused', 'bad recipient');

  const markSent = async () => {
    // Once more if the note cannot be saved; it left either way.
    if (!(await deps.sent(paymentId, kind)) && !(await deps.sent(paymentId, kind))) deps.log('academy email sent but not marked', { kind });
  };
  // null = it left; anything else = why not.
  const work: Promise<{ why: unknown } | null> = deps.send(from, to, buildEmail(kind, claim.payment, site)).then(
    () => null,
    (why: unknown) => ({ why }),
  );
  const result = await within(work, deps.sendTimeoutMs ?? 15_000);
  if (result === LATE) {
    // The caller is told we do not know. A later yes or no from the provider is still written down.
    const answer = await fail('unconfirmed', 'timeout');
    deps.later(
      work.then(async (late) => {
        if (!late) return markSent();
        const why = classify(late.why);
        if (why.error === 'refused') await fail(why.error, why.detail);
      }),
    );
    return answer;
  }
  if (result) {
    const why = classify(result.why);
    return fail(why.error, why.detail);
  }
  await markSent();
  return { status: 200, body: { status: 'sent' } };
}

// Pure helpers for join-waitlist (no imports, so the same file runs in Deno and in the app's Jest).

export type Locale = 'ar' | 'en';

export type JoinRequest = { action: 'join'; email: string; locale: Locale; turnstileToken: string };
export type ConfirmRequest = { action: 'confirm'; confirmToken: string };
export type ParsedRequest = JoinRequest | ConfirmRequest | { action: 'bad' };

const EMAIL_MAX = 254;
const TURNSTILE_TOKEN_MAX = 2048; // Cloudflare: tokens are at most 2048 characters
const CONFIRM_TOKEN_MAX = 128;

/** Trim + lowercase, as the database does. */
export function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

export function isValidEmail(value: string): boolean {
  const email = normalizeEmail(value);
  return email.length <= EMAIL_MAX && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}

/** Read the JSON body into a typed request. Anything odd is 'bad' (the function answers 400). */
export function parseRequest(body: unknown): ParsedRequest {
  if (!body || typeof body !== 'object') return { action: 'bad' };
  const b = body as Record<string, unknown>;
  if (b.action === 'confirm') {
    const token = typeof b.confirmToken === 'string' ? b.confirmToken.trim() : '';
    if (!token || token.length > CONFIRM_TOKEN_MAX) return { action: 'bad' };
    return { action: 'confirm', confirmToken: token };
  }
  if (b.action === 'join') {
    const email = typeof b.email === 'string' ? normalizeEmail(b.email) : '';
    const turnstileToken = typeof b.turnstileToken === 'string' ? b.turnstileToken : '';
    if (!email || email.length > EMAIL_MAX) return { action: 'bad' };
    if (turnstileToken.length > TURNSTILE_TOKEN_MAX) return { action: 'bad' };
    return { action: 'join', email, locale: b.locale === 'en' ? 'en' : 'ar', turnstileToken };
  }
  return { action: 'bad' };
}

// Loose IPv4 / IPv6 shape check, so a junk header value never becomes a rate-limit key.
const IP_SHAPE = /^(?:\d{1,3}(?:\.\d{1,3}){3}|[0-9a-f:]{2,39}(?:%\w+)?)$/i;
const ipOrEmpty = (v: string | null | undefined) => {
  const ip = v?.trim() ?? '';
  return IP_SHAPE.test(ip) ? ip : '';
};

/**
 * The caller's IP for the per-IP limit, or '' when unknown. [Unsure: Supabase does not document
 * which header carries it; check the live edge logs once deployed.] Order, most trusted first:
 * cf-connecting-ip (set by Cloudflare in front of Supabase, a client cannot forge it through CF),
 * x-real-ip (set by Supabase's proxy), then the first x-forwarded-for hop (client can prepend to it,
 * so last resort). The limit is a soft brake; Turnstile is the real gate.
 */
export function clientIp(headers: { get(name: string): string | null }): string {
  return (
    ipOrEmpty(headers.get('cf-connecting-ip')) ||
    ipOrEmpty(headers.get('x-real-ip')) ||
    ipOrEmpty(headers.get('x-forwarded-for')?.split(',')[0])
  );
}

/**
 * Checks a successful Turnstile siteverify answer belongs to OUR widget: the hostname it was solved on
 * must be the host of SITE_URL, and the action must be the one the widget sets ('waitlist').
 * Cloudflare's test keys answer with a fake hostname, so with test keys allowed (local only) both
 * checks are skipped. Unknown SITE_URL = refuse (fail closed).
 */
export const TURNSTILE_ACTION = 'waitlist';
export function turnstileMatchesSite(
  out: { hostname?: unknown; action?: unknown; metadata?: { result_with_testing_key?: unknown } },
  siteUrl: string,
  allowTestKeys: boolean,
): boolean {
  if (allowTestKeys && out.metadata?.result_with_testing_key === true) return true;
  let host = '';
  try {
    host = new URL(siteUrl).hostname.toLowerCase();
  } catch {
    return false;
  }
  return (
    typeof out.hostname === 'string' && out.hostname.toLowerCase() === host && out.action === TURNSTILE_ACTION
  );
}
/** 32 random bytes → base64url (43 chars). `bytes` comes from crypto.getRandomValues. */
export function toBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/** The confirmation link. Fails (returns null) without a usable http(s) site URL. */
export function confirmLink(siteUrl: string, token: string): string | null {
  const base = siteUrl.trim().replace(/\/+$/, '');
  if (!/^https?:\/\/[^\s/]+/.test(base)) return null;
  return `${base}/waitlist/confirm?token=${encodeURIComponent(token)}`;
}

/** "Groo <hello@groo.app>" or "hello@groo.app" → name + email (for Brevo's API). */
export function parseFrom(from: string): { name?: string; email: string } | null {
  const m = from.trim().match(/^(?:"?([^"<]*?)"?\s*)?<([^\s<>@]+@[^\s<>@]+)>$/);
  if (m) return m[1] ? { name: m[1].trim(), email: m[2] } : { email: m[2] };
  return /^[^\s<>@]+@[^\s<>@]+$/.test(from.trim()) ? { email: from.trim() } : null;
}

const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const COPY: Record<Locale, { subject: string; hi: string; body: string; button: string; ignore: string }> = {
  ar: {
    subject: 'أكّد إيميلك عشان تعرف أول ما Groo ينزل',
    hi: 'أهلًا!',
    body: 'دوس على الزرار عشان نتأكد إن ده إيميلك. هنبعتلك رسالة واحدة بس يوم ما تطبيق أندرويد وآيفون يجهز.',
    button: 'أكّد إيميلي',
    ignore: 'مش إنت اللي سجّلت؟ تجاهل الرسالة دي ومش هنبعتلك تاني.',
  },
  en: {
    subject: 'Confirm your email to hear when Groo launches',
    hi: 'Hey there!',
    body: "Tap the button so we know it's really you. We'll email you once, the day the Android & iPhone apps are ready.",
    button: 'Confirm my email',
    ignore: "Didn't sign up? Just ignore this email and we won't write again.",
  },
};

/** The confirmation email (subject, plain text, simple HTML). RTL for Arabic. */
export function buildConfirmEmail(locale: Locale, link: string): { subject: string; text: string; html: string } {
  const c = COPY[locale];
  const dir = locale === 'ar' ? 'rtl' : 'ltr';
  const text = `${c.hi}\n\n${c.body}\n\n${c.button}: ${link}\n\n${c.ignore}\n\nGroo`;
  const html = `<!doctype html><html lang="${locale}" dir="${dir}"><body style="margin:0;padding:24px;background:#F4F7F5;font-family:Arial,Helvetica,sans-serif;color:#1C2B22">
<div style="max-width:480px;margin:0 auto;background:#FFFFFF;border-radius:20px;padding:28px;text-align:${locale === 'ar' ? 'right' : 'left'}">
<p style="font-size:22px;font-weight:bold;margin:0 0 12px">${escapeHtml(c.hi)}</p>
<p style="font-size:16px;line-height:1.6;margin:0 0 24px">${escapeHtml(c.body)}</p>
<p style="margin:0 0 24px"><a href="${escapeHtml(link)}" style="display:inline-block;background:#15A655;color:#FFFFFF;text-decoration:none;font-weight:bold;font-size:17px;padding:14px 28px;border-radius:14px">${escapeHtml(c.button)}</a></p>
<p style="font-size:13px;color:#6B7570;margin:0">${escapeHtml(c.ignore)}</p>
<p style="font-size:13px;color:#15A655;font-weight:bold;margin:16px 0 0">Groo</p>
</div></body></html>`;
  return { subject: c.subject, text, html };
}

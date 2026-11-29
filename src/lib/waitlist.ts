// Pure waitlist helpers (no network): normalize, validate, map errors. Easy to test.
// The signup itself goes through the Edge Function `join-waitlist` (Turnstile + double opt-in).

export const WAITLIST_EMAIL_MAX = 254;

/** Trim and lowercase, as the database does. */
export function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

/** Same light check as the database function. The server does the real validation. */
export function isValidWaitlistEmail(value: string): boolean {
  const email = normalizeEmail(value);
  return email.length <= WAITLIST_EMAIL_MAX && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}

export type WaitlistErrorKey =
  | 'landing.waitlist.errors.invalid'
  | 'landing.waitlist.errors.offline'
  | 'landing.waitlist.errors.captcha'
  | 'landing.waitlist.errors.rateLimited'
  | 'landing.waitlist.errors.generic';

/**
 * Map a failed join to a friendly i18n key. Never shows raw server text.
 * `status` is the function's HTTP status (null when the request never reached it).
 */
export function waitlistErrorKey(failure: { status: number | null; network?: boolean } | null | undefined): WaitlistErrorKey {
  if (!failure) return 'landing.waitlist.errors.generic';
  if (failure.network || failure.status === 0) return 'landing.waitlist.errors.offline';
  switch (failure.status) {
    case 400:
      return 'landing.waitlist.errors.invalid';
    case 403:
      return 'landing.waitlist.errors.captcha';
    case 429:
      return 'landing.waitlist.errors.rateLimited';
    default:
      return 'landing.waitlist.errors.generic';
  }
}

export type ConfirmStatus = 'confirmed' | 'already' | 'invalid' | 'error';

/** The function's confirm answer → page state. Unknown answers are an error, never a success. */
export function confirmStatus(data: unknown): ConfirmStatus {
  const s = data && typeof data === 'object' ? (data as { status?: unknown }).status : undefined;
  return s === 'confirmed' || s === 'already' || s === 'invalid' ? s : 'error';
}

/** Read ?token= from the confirm link (expo-router may give a string or an array). */
export function confirmTokenParam(value: string | string[] | undefined): string | null {
  const v = (Array.isArray(value) ? value[0] : value)?.trim();
  return v && v.length <= 128 ? v : null;
}

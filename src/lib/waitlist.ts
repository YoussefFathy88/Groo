// Pure waitlist helpers (no network): normalize, validate, map errors. Easy to test.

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

export type WaitlistErrorKey = 'landing.waitlist.errors.invalid' | 'landing.waitlist.errors.offline' | 'landing.waitlist.errors.generic';

/** Map a Supabase/PostgREST error to a friendly i18n key. Never shows raw server text. */
export function waitlistErrorKey(error: { code?: string; message?: string; status?: number; name?: string } | null | undefined): WaitlistErrorKey {
  if (!error) return 'landing.waitlist.errors.generic';
  // The RPC raises 22023 (invalid_parameter_value) for a bad email.
  if (error.code === '22023') return 'landing.waitlist.errors.invalid';
  if (error.name === 'AuthRetryableFetchError' || error.status === 0 || /failed to fetch|network/i.test(error.message ?? '')) {
    return 'landing.waitlist.errors.offline';
  }
  return 'landing.waitlist.errors.generic';
}

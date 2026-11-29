// Pure auth helpers (no network), easy to test.

/** Light check before we call the server. The server does the real validation. */
export function isValidEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value.trim());
}

export type AuthErrorKey = 'signIn.errors.tooMany' | 'signIn.errors.offline' | 'signIn.errors.generic';

/** Map a Supabase auth error to a friendly i18n key. Never shows raw server text. */
export function authErrorKey(error: { status?: number; code?: string; name?: string } | null | undefined): AuthErrorKey {
  if (!error) return 'signIn.errors.generic';
  if (error.status === 429 || error.code === 'over_email_send_rate_limit' || error.code === 'over_request_rate_limit') {
    return 'signIn.errors.tooMany';
  }
  if (error.name === 'AuthRetryableFetchError' || error.status === 0) return 'signIn.errors.offline';
  return 'signIn.errors.generic';
}

/** New passwords need at least this many characters (supabase/config.toml minimum_password_length). */
export const MIN_PASSWORD_LENGTH = 8;

export type PasswordProblemKey = 'signIn.errors.passwordEmpty' | 'signIn.errors.passwordShort';

/**
 * Check a password before calling the server.
 * 'signIn': only "not empty" (older accounts may have shorter passwords; the server decides).
 * 'new' (create account, set a new password): at least 8 characters.
 */
export function passwordProblem(password: string, purpose: 'signIn' | 'new'): PasswordProblemKey | null {
  if (password.length === 0) return 'signIn.errors.passwordEmpty';
  if (purpose === 'new' && [...password].length < MIN_PASSWORD_LENGTH) return 'signIn.errors.passwordShort';
  return null;
}

export type PasswordErrorKey =
  | AuthErrorKey
  | 'signIn.errors.wrongPassword'
  | 'signIn.errors.accountExists'
  | 'signIn.errors.passwordShort'
  | 'signIn.errors.samePassword';

/** Map a password sign-in / sign-up / update error to a gentle i18n key. Never shows raw server text. */
export function passwordErrorKey(error: { status?: number; code?: string; name?: string } | null | undefined): PasswordErrorKey {
  switch (error?.code) {
    case 'invalid_credentials':
      return 'signIn.errors.wrongPassword';
    case 'user_already_exists':
    case 'email_exists':
      return 'signIn.errors.accountExists';
    case 'weak_password':
      return 'signIn.errors.passwordShort';
    case 'same_password':
      return 'signIn.errors.samePassword';
    default:
      return authErrorKey(error);
  }
}

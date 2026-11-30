// Pure auth helpers (no network), easy to test.
import { validateDisplayName } from './profile';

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

export type SignUpForm = { name: string; email: string; password: string; confirm: string };

export type SignUpProblems = {
  name?: 'profile.nameEmpty' | 'profile.nameTooLong';
  email?: 'signIn.invalid';
  password?: PasswordProblemKey;
  confirm?: 'signUp.errors.confirmEmpty' | 'signUp.errors.mismatch';
};

/**
 * Check the Create account form before calling the server. One i18n key per field with a problem
 * ({} = ready to send). Name: the profile rules (1-30 characters). Password: at least 8.
 * Confirm: must match exactly (no trimming: spaces are real password characters).
 */
export function signUpProblems(form: SignUpForm): SignUpProblems {
  const problems: SignUpProblems = {};
  const name = validateDisplayName(form.name);
  if (!name.ok) problems.name = name.reason === 'empty' ? 'profile.nameEmpty' : 'profile.nameTooLong';
  if (!isValidEmail(form.email)) problems.email = 'signIn.invalid';
  const password = passwordProblem(form.password, 'new');
  if (password) problems.password = password;
  if (form.confirm.length === 0) problems.confirm = 'signUp.errors.confirmEmpty';
  else if (form.confirm !== form.password) problems.confirm = 'signUp.errors.mismatch';
  return problems;
}

export type SignUpErrorKey =
  | Exclude<PasswordErrorKey, 'signIn.errors.wrongPassword' | 'signIn.errors.samePassword' | 'signIn.errors.passwordShort'>
  | 'signUp.errors.weak';

/**
 * Map a sign-up error to a gentle i18n key. The server may refuse a password for more than its
 * length (e.g. a known leaked password), so "weak" gets its own wording here.
 */
export function signUpErrorKey(error: { status?: number; code?: string; name?: string } | null | undefined): SignUpErrorKey {
  const key = passwordErrorKey(error);
  if (key === 'signIn.errors.passwordShort') return 'signUp.errors.weak';
  if (key === 'signIn.errors.wrongPassword' || key === 'signIn.errors.samePassword') return 'signIn.errors.generic';
  return key;
}

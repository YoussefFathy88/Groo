import { authErrorKey, isValidEmail, passwordErrorKey, passwordProblem } from './auth';

describe('isValidEmail', () => {
  it('accepts normal emails, ignoring spaces around', () => {
    expect(isValidEmail('joe@groo.app')).toBe(true);
    expect(isValidEmail('  joe@gmail.com ')).toBe(true);
  });

  it('rejects incomplete emails', () => {
    for (const bad of ['', 'joe', 'joe@', 'joe@gmail', 'joe@gmail.c', 'jo e@gmail.com']) {
      expect(isValidEmail(bad)).toBe(false);
    }
  });
});

describe('authErrorKey', () => {
  it('maps rate limits to "too many tries"', () => {
    expect(authErrorKey({ status: 429 })).toBe('signIn.errors.tooMany');
    expect(authErrorKey({ status: 400, code: 'over_email_send_rate_limit' })).toBe('signIn.errors.tooMany');
  });

  it('maps network failures to "offline"', () => {
    expect(authErrorKey({ name: 'AuthRetryableFetchError', status: 0 })).toBe('signIn.errors.offline');
  });

  it('falls back to a generic friendly message', () => {
    expect(authErrorKey({ status: 500 })).toBe('signIn.errors.generic');
    expect(authErrorKey(null)).toBe('signIn.errors.generic');
  });
});

describe('passwordProblem', () => {
  it('needs something for sign-in, nothing more (older passwords may be short)', () => {
    expect(passwordProblem('', 'signIn')).toBe('signIn.errors.passwordEmpty');
    expect(passwordProblem('abc', 'signIn')).toBeNull();
  });

  it('needs 8+ characters for a new password', () => {
    expect(passwordProblem('', 'new')).toBe('signIn.errors.passwordEmpty');
    expect(passwordProblem('1234567', 'new')).toBe('signIn.errors.passwordShort');
    expect(passwordProblem('12345678', 'new')).toBeNull();
  });

  it('counts characters, not UTF-16 units (Arabic and emoji passwords)', () => {
    expect(passwordProblem('كلمةسرطو', 'new')).toBeNull();
    expect(passwordProblem('😀😀😀😀', 'new')).toBe('signIn.errors.passwordShort');
  });

  it('keeps spaces (they are part of the password)', () => {
    expect(passwordProblem('        ', 'new')).toBeNull();
  });
});

describe('passwordErrorKey', () => {
  it('maps the server codes to gentle messages', () => {
    expect(passwordErrorKey({ status: 400, code: 'invalid_credentials' })).toBe('signIn.errors.wrongPassword');
    expect(passwordErrorKey({ status: 422, code: 'user_already_exists' })).toBe('signIn.errors.accountExists');
    expect(passwordErrorKey({ status: 422, code: 'email_exists' })).toBe('signIn.errors.accountExists');
    expect(passwordErrorKey({ status: 422, code: 'weak_password' })).toBe('signIn.errors.passwordShort');
    expect(passwordErrorKey({ status: 422, code: 'same_password' })).toBe('signIn.errors.samePassword');
  });

  it('falls back to the normal auth errors', () => {
    expect(passwordErrorKey({ status: 429, code: 'over_request_rate_limit' })).toBe('signIn.errors.tooMany');
    expect(passwordErrorKey({ name: 'AuthRetryableFetchError', status: 0 })).toBe('signIn.errors.offline');
    expect(passwordErrorKey({ status: 500 })).toBe('signIn.errors.generic');
    expect(passwordErrorKey(null)).toBe('signIn.errors.generic');
  });
});

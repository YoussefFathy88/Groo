import { isValidWaitlistEmail, normalizeEmail, waitlistErrorKey } from './waitlist';

describe('normalizeEmail', () => {
  it('trims and lowercases', () => {
    expect(normalizeEmail('  Joe@Example.COM ')).toBe('joe@example.com');
  });
});

describe('isValidWaitlistEmail', () => {
  it('accepts normal emails, with spaces and capitals', () => {
    expect(isValidWaitlistEmail(' Joe@Example.com ')).toBe(true);
    expect(isValidWaitlistEmail('a.b+c@mail.co.uk')).toBe(true);
  });
  it('rejects incomplete emails', () => {
    for (const bad of ['', 'joe', 'joe@', '@x.com', 'joe@x', 'joe@x.c', 'jo e@x.com', 'a@b@c.com']) {
      expect(isValidWaitlistEmail(bad)).toBe(false);
    }
  });
  it('rejects emails over 254 characters', () => {
    expect(isValidWaitlistEmail(`${'a'.repeat(250)}@x.com`)).toBe(false);
  });
});

describe('waitlistErrorKey', () => {
  it('maps a bad-email server error', () => {
    expect(waitlistErrorKey({ code: '22023' })).toBe('landing.waitlist.errors.invalid');
  });
  it('maps network failures', () => {
    expect(waitlistErrorKey({ message: 'TypeError: Failed to fetch' })).toBe('landing.waitlist.errors.offline');
    expect(waitlistErrorKey({ status: 0 })).toBe('landing.waitlist.errors.offline');
  });
  it('falls back to generic, never raw text', () => {
    expect(waitlistErrorKey({ code: '42501', message: 'permission denied' })).toBe('landing.waitlist.errors.generic');
    expect(waitlistErrorKey(null)).toBe('landing.waitlist.errors.generic');
  });
});

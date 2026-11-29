import { confirmStatus, confirmTokenParam, isValidWaitlistEmail, normalizeEmail, waitlistErrorKey } from './waitlist';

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
  it('maps the function statuses', () => {
    expect(waitlistErrorKey({ status: 400 })).toBe('landing.waitlist.errors.invalid');
    expect(waitlistErrorKey({ status: 403 })).toBe('landing.waitlist.errors.captcha');
    expect(waitlistErrorKey({ status: 429 })).toBe('landing.waitlist.errors.rateLimited');
  });
  it('maps network failures', () => {
    expect(waitlistErrorKey({ status: null, network: true })).toBe('landing.waitlist.errors.offline');
    expect(waitlistErrorKey({ status: 0 })).toBe('landing.waitlist.errors.offline');
  });
  it('falls back to generic, never raw text', () => {
    expect(waitlistErrorKey({ status: 500 })).toBe('landing.waitlist.errors.generic');
    expect(waitlistErrorKey({ status: null })).toBe('landing.waitlist.errors.generic');
    expect(waitlistErrorKey(null)).toBe('landing.waitlist.errors.generic');
  });
});

describe('confirmStatus', () => {
  it('passes the known answers through', () => {
    expect(confirmStatus({ status: 'confirmed' })).toBe('confirmed');
    expect(confirmStatus({ status: 'already' })).toBe('already');
    expect(confirmStatus({ status: 'invalid' })).toBe('invalid');
  });
  it('anything else is an error, never a success', () => {
    for (const odd of [null, undefined, 'confirmed', {}, { status: 'yes' }]) expect(confirmStatus(odd)).toBe('error');
  });
});

describe('confirmTokenParam', () => {
  it('reads a string or the first array item', () => {
    expect(confirmTokenParam(' abc ')).toBe('abc');
    expect(confirmTokenParam(['x', 'y'])).toBe('x');
  });
  it('refuses empty or oversized tokens', () => {
    expect(confirmTokenParam(undefined)).toBeNull();
    expect(confirmTokenParam('')).toBeNull();
    expect(confirmTokenParam('a'.repeat(129))).toBeNull();
  });
});

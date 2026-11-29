// Runs in the app's Jest (deno is not installed on this PC). logic.ts has no imports.
import {
  buildConfirmEmail,
  clientIp,
  confirmLink,
  isValidEmail,
  parseFrom,
  parseRequest,
  toBase64Url,
  toHex,
  turnstileMatchesSite,
} from './logic';

const headers = (h: Record<string, string>) => ({ get: (n: string) => h[n.toLowerCase()] ?? null });

describe('parseRequest', () => {
  it('reads a join request, normalizing the email and locale', () => {
    expect(parseRequest({ action: 'join', email: '  Fan@Test.DEV ', locale: 'en', turnstileToken: 't' })).toEqual({
      action: 'join',
      email: 'fan@test.dev',
      locale: 'en',
      turnstileToken: 't',
    });
    expect(parseRequest({ action: 'join', email: 'a@b.cc', locale: 'xx' })).toMatchObject({ locale: 'ar', turnstileToken: '' });
  });
  it('reads a confirm request', () => {
    expect(parseRequest({ action: 'confirm', confirmToken: ' abc ' })).toEqual({ action: 'confirm', confirmToken: 'abc' });
  });
  it('refuses anything odd', () => {
    for (const bad of [null, 'x', 5, {}, { action: 'drop' }, { action: 'join' }, { action: 'confirm', confirmToken: '' },
      { action: 'confirm', confirmToken: 'a'.repeat(129) }, { action: 'join', email: `${'a'.repeat(250)}@x.com` },
      { action: 'join', email: 'a@b.cc', turnstileToken: 'x'.repeat(2049) }]) {
      expect(parseRequest(bad)).toEqual({ action: 'bad' });
    }
  });
});

describe('isValidEmail', () => {
  it('matches the database check', () => {
    expect(isValidEmail(' Joe@Example.com ')).toBe(true);
    for (const bad of ['', 'joe@', 'joe@x.c', 'a b@x.com']) expect(isValidEmail(bad)).toBe(false);
  });
});

describe('clientIp', () => {
  it('prefers Cloudflare, then x-real-ip, then the first forwarded hop', () => {
    expect(clientIp(headers({ 'cf-connecting-ip': '1.2.3.4', 'x-forwarded-for': '9.9.9.9' }))).toBe('1.2.3.4');
    expect(clientIp(headers({ 'x-real-ip': '7.7.7.7', 'x-forwarded-for': '9.9.9.9' }))).toBe('7.7.7.7');
    expect(clientIp(headers({ 'x-forwarded-for': ' 5.6.7.8 , 10.0.0.1' }))).toBe('5.6.7.8');
    expect(clientIp(headers({ 'cf-connecting-ip': '2001:db8::1' }))).toBe('2001:db8::1');
    expect(clientIp(headers({}))).toBe('');
  });
  it('skips junk header values', () => {
    expect(clientIp(headers({ 'cf-connecting-ip': 'not an ip', 'x-real-ip': '7.7.7.7' }))).toBe('7.7.7.7');
    expect(clientIp(headers({ 'x-forwarded-for': '<script>' }))).toBe('');
  });
});

describe('turnstileMatchesSite', () => {
  const site = 'https://groo.example';
  it('accepts our host and action', () => {
    expect(turnstileMatchesSite({ hostname: 'groo.example', action: 'waitlist' }, site, false)).toBe(true);
    expect(turnstileMatchesSite({ hostname: 'Groo.Example', action: 'waitlist' }, `${site}/x`, false)).toBe(true);
  });
  it('refuses another host, another action, or no SITE_URL', () => {
    expect(turnstileMatchesSite({ hostname: 'evil.example', action: 'waitlist' }, site, false)).toBe(false);
    expect(turnstileMatchesSite({ hostname: 'groo.example', action: 'login' }, site, false)).toBe(false);
    expect(turnstileMatchesSite({ hostname: 'groo.example' }, site, false)).toBe(false);
    expect(turnstileMatchesSite({ hostname: 'groo.example', action: 'waitlist' }, '', false)).toBe(false);
  });
  it('skips the checks only for test keys when they are allowed', () => {
    const test = { hostname: 'example.com', action: '', metadata: { result_with_testing_key: true } };
    expect(turnstileMatchesSite(test, site, true)).toBe(true);
    expect(turnstileMatchesSite(test, site, false)).toBe(false);
    expect(turnstileMatchesSite({ hostname: 'example.com', action: 'waitlist' }, site, true)).toBe(false);
  });
});
describe('tokens', () => {
  it('base64url has no padding or unsafe characters', () => {
    const t = toBase64Url(new Uint8Array(32).fill(255));
    expect(t).toHaveLength(43);
    expect(t).toMatch(/^[A-Za-z0-9_-]+$/);
  });
  it('hex is two characters per byte', () => {
    expect(toHex(new Uint8Array([0, 15, 255]))).toBe('000fff');
  });
});

describe('confirmLink', () => {
  it('builds the confirm URL without double slashes', () => {
    expect(confirmLink('https://groo.example/', 'a_b-c')).toBe('https://groo.example/waitlist/confirm?token=a_b-c');
    expect(confirmLink('http://localhost:8081', 'x')).toBe('http://localhost:8081/waitlist/confirm?token=x');
  });
  it('refuses a missing or odd site URL', () => {
    expect(confirmLink('', 'x')).toBeNull();
    expect(confirmLink('javascript:alert(1)', 'x')).toBeNull();
  });
});

describe('parseFrom', () => {
  it('reads name + email or email only', () => {
    expect(parseFrom('Groo <hello@groo.example>')).toEqual({ name: 'Groo', email: 'hello@groo.example' });
    expect(parseFrom('"Groo Team" <hi@g.co>')).toEqual({ name: 'Groo Team', email: 'hi@g.co' });
    expect(parseFrom('<hi@g.co>')).toEqual({ email: 'hi@g.co' });
    expect(parseFrom('hi@g.co')).toEqual({ email: 'hi@g.co' });
    expect(parseFrom('nope')).toBeNull();
  });
});

describe('buildConfirmEmail', () => {
  const link = 'https://groo.example/waitlist/confirm?token=abc&x="y"';
  it('Arabic email is RTL and contains the link', () => {
    const m = buildConfirmEmail('ar', link);
    expect(m.html).toContain('dir="rtl"');
    expect(m.text).toContain(link);
    expect(m.subject).toMatch(/Groo/);
  });
  it('English email is LTR and escapes the link in HTML', () => {
    const m = buildConfirmEmail('en', link);
    expect(m.html).toContain('dir="ltr"');
    expect(m.html).toContain('token=abc&amp;x=&quot;y&quot;');
    expect(m.html).not.toContain('x="y"');
  });
});

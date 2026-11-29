import { scrubSensitive, scrubText } from './scrubSensitive';

describe('scrubSensitive: emails', () => {
  it('replaces emails inside text', () => {
    expect(scrubText('Sign-in failed for Amal.B@test.dev, try again')).toBe(
      'Sign-in failed for [email], try again',
    );
  });

  it('drops email fields and scrubs nested strings', () => {
    const event = {
      message: 'boom for a@b.co',
      user: { id: 'u1', email: 'a@b.co' },
      breadcrumbs: [{ message: 'GET /x?mail=x@y.org' }],
      count: 3,
      empty: null,
    };
    expect(scrubSensitive(event)).toEqual({
      message: 'boom for [email]',
      user: { id: 'u1' },
      breadcrumbs: [{ message: 'GET /x?mail=[email]' }],
      count: 3,
      empty: null,
    });
  });

  it('leaves text without emails alone', () => {
    expect(scrubText('@groo 3/5 done')).toBe('@groo 3/5 done');
    expect(scrubText('/x?to=a.b%40c.io')).toBe('/x?to=[email]');
  });
});

describe('scrubSensitive: auth secrets', () => {
  it('blanks tokens in a URL hash (reset link)', () => {
    expect(
      scrubText('https://groo.app/reset-password#access_token=eyJabc.def&expires_in=3600&refresh_token=r1&type=recovery'),
    ).toBe('https://groo.app/reset-password#access_token=[redacted]&expires_in=3600&refresh_token=[redacted]&type=recovery');
  });

  it('blanks code, token and authorization_id in a query', () => {
    expect(scrubText('/auth/callback?code=abc123&next=/')).toBe('/auth/callback?code=[redacted]&next=/');
    expect(scrubText('/verify?token=t0k&type=signup')).toBe('/verify?token=[redacted]&type=signup');
    expect(scrubText('/oauth/consent?authorization_id=az9')).toBe('/oauth/consent?authorization_id=[redacted]');
  });

  it('leaves look-alike params alone', () => {
    expect(scrubText('/x?postcode=123&mytoken=ok')).toBe('/x?postcode=123&mytoken=ok');
  });

  it('scrubs breadcrumb data.url and message', () => {
    const crumb = {
      category: 'navigation',
      message: 'to /reset-password#access_token=a&refresh_token=b',
      data: { from: '/', to: '/x?code=c', url: 'https://x.io/cb?code=c&state=s' },
    };
    expect(scrubSensitive(crumb)).toEqual({
      category: 'navigation',
      message: 'to /reset-password#access_token=[redacted]&refresh_token=[redacted]',
      data: { from: '/', to: '/x?code=[redacted]', url: 'https://x.io/cb?code=[redacted]&state=s' },
    });
  });

  it('scrubs request url, query_string (string, pairs, object) and headers', () => {
    const event = {
      request: {
        url: 'https://groo.app/reset-password#access_token=a',
        query_string: 'code=c1&lang=ar',
        headers: { Authorization: 'Bearer eyJ', Cookie: 'sb=1', 'User-Agent': 'UA' },
      },
    };
    expect(scrubSensitive(event)).toEqual({
      request: {
        url: 'https://groo.app/reset-password#access_token=[redacted]',
        query_string: 'code=[redacted]&lang=ar',
        headers: { Authorization: '[redacted]', Cookie: '[redacted]', 'User-Agent': 'UA' },
      },
    });
    expect(scrubSensitive({ query_string: [['token', 't'], ['lang', 'en']] })).toEqual({
      query_string: [['token', '[redacted]'], ['lang', 'en']],
    });
    expect(scrubSensitive({ query_string: { refresh_token: 'r', lang: 'en' } })).toEqual({
      query_string: { refresh_token: '[redacted]', lang: 'en' },
    });
  });
});

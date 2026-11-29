import { scrubEmails, scrubText } from './scrubEmails';

describe('scrubEmails', () => {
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
    expect(scrubEmails(event)).toEqual({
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

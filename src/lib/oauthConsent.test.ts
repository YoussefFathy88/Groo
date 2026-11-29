import { consentErrorKey, isSafeRedirect, readAuthorizationId, redirectHost } from './oauthConsent';

describe('readAuthorizationId', () => {
  it('reads a plain or array param', () => {
    expect(readAuthorizationId('abc')).toBe('abc');
    expect(readAuthorizationId([' abc ', 'x'])).toBe('abc');
  });
  it('is null when missing, blank or absurdly long', () => {
    expect(readAuthorizationId(undefined)).toBeNull();
    expect(readAuthorizationId('  ')).toBeNull();
    expect(readAuthorizationId('x'.repeat(201))).toBeNull();
  });
});

describe('consentErrorKey', () => {
  it('treats 400/404/410 as an expired or used request', () => {
    expect(consentErrorKey({ status: 404 })).toBe('oauth.errors.expired');
    expect(consentErrorKey({ status: 400 })).toBe('oauth.errors.expired');
  });
  it('falls back to generic', () => {
    expect(consentErrorKey({ status: 500 })).toBe('oauth.errors.generic');
    expect(consentErrorKey(null)).toBe('oauth.errors.generic');
  });
});

describe('isSafeRedirect', () => {
  it('allows http(s) and app schemes', () => {
    expect(isSafeRedirect('https://claude.ai/api/mcp/auth_callback?code=1')).toBe(true);
    expect(isSafeRedirect('http://localhost:6274/oauth/callback?code=1')).toBe(true);
    expect(isSafeRedirect('cursor://callback?code=1')).toBe(true);
  });
  it('refuses script and data URLs and junk', () => {
    expect(isSafeRedirect('javascript:alert(1)')).toBe(false);
    expect(isSafeRedirect('DATA:text/html,x')).toBe(false);
    expect(isSafeRedirect('/relative')).toBe(false);
    expect(isSafeRedirect('')).toBe(false);
  });
});

describe('redirectHost', () => {
  it('shows the host the app returns to', () => {
    expect(redirectHost('https://claude.ai/api/mcp/auth_callback')).toBe('claude.ai');
    expect(redirectHost('https://Chatgpt.com/connector_platform_oauth_redirect')).toBe('chatgpt.com');
    expect(redirectHost('http://localhost:6274/oauth/callback')).toBe('localhost');
  });
  it('is the real host, not a look-alike in the path or userinfo', () => {
    expect(redirectHost('https://claude.ai@evil.com/cb')).toBe('evil.com');
    expect(redirectHost('https://evil.com/claude.ai')).toBe('evil.com');
  });
  it('is null when there is no readable host', () => {
    expect(redirectHost('')).toBeNull();
    expect(redirectHost(undefined)).toBeNull();
    expect(redirectHost('not a url')).toBeNull();
    expect(redirectHost('myapp:/callback')).toBeNull();
  });
});

import { isSafeNextPath } from './nextPath';

describe('isSafeNextPath', () => {
  it('accepts deep links', () => {
    expect(isSafeNextPath('/join/ABC123')).toBe(true);
    expect(isSafeNextPath('/habit/5?x=1')).toBe(true);
  });
  it('rejects landing, sign-in and root', () => {
    for (const p of ['/', '/welcome', '/sign-in', '/sign-in?x=1', '/welcome#a']) expect(isSafeNextPath(p)).toBe(false);
  });
  it('rejects empty and off-site paths', () => {
    for (const p of [null, undefined, '', 'join/x', '//evil.com', 'https://evil.com', '/\\evil']) expect(isSafeNextPath(p)).toBe(false);
  });
});

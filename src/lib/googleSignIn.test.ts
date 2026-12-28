import {
  endGoogleAttempt,
  googleClientId,
  isInAppBrowser,
  makeNonce,
  sha256Hex,
  startGoogleAttempt,
  tokenNonce,
  withTimeout,
} from './googleSignIn';

declare const require: (name: string) => any;
const { createHash, webcrypto } = require('node:crypto');
const { TextEncoder } = require('node:util');

// The test environment has no browser crypto.
beforeAll(() => {
  Object.defineProperty(globalThis, 'crypto', { value: webcrypto, configurable: true });
  Object.assign(globalThis, { TextEncoder });
});

const node = (text: string) => createHash('sha256').update(text).digest('hex');

test('sha256Hex matches a known value', async () => {
  expect(await sha256Hex('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
});

test('makeNonce: random raw value and its hash', async () => {
  const a = await makeNonce();
  const b = await makeNonce();
  expect(a.raw).toMatch(/^[0-9a-f]{64}$/);
  expect(a.hashed).toBe(node(a.raw));
  expect(a.raw).not.toBe(b.raw);
});

test.each([
  ['Instagram', 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Instagram 300.0', true],
  ['TikTok', 'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Version/4.0 Chrome/120 Mobile trill_2023 BytedanceWebview/d8a21c6', true],
  ['Facebook', 'Mozilla/5.0 (iPhone) AppleWebKit/605.1.15 Mobile/15E148 [FBAN/FBIOS;FBAV/440.0]', true],
  ['Snapchat', 'Mozilla/5.0 (iPhone) AppleWebKit/605.1.15 Mobile/15E148 Snapchat/12.0', true],
  ['Safari', 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1', false],
  ['Chrome', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36', false],
])('in-app browser: %s', (_name, ua, expected) => {
  expect(isInAppBrowser(ua)).toBe(expected);
});

test('googleClientId: empty or missing means off', () => {
  const before = process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID;
  process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID = '  ';
  expect(googleClientId()).toBeNull();
  process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID = ' abc ';
  expect(googleClientId()).toBe('abc');
  process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID = before;
});

test('withTimeout passes the answer through, or gives up', async () => {
  await expect(withTimeout(Promise.resolve(1), 50)).resolves.toBe(1);
  await expect(withTimeout(new Promise(() => {}), 5)).rejects.toMatchObject({ name: 'TimeoutError' });
});

test('tokenNonce reads the claim, or gives null', () => {
  const body = btoa(JSON.stringify({ nonce: 'abc', name: '?>~' })).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  expect(tokenNonce(`h.${body}.s`)).toBe('abc');
  expect(tokenNonce('garbage')).toBeNull();
  expect(tokenNonce(`h.${btoa('{}')}.s`)).toBeNull();
});

test('a newer attempt, or an email login, ends the old one', async () => {
  const first = startGoogleAttempt();
  const second = startGoogleAttempt();
  expect(first.isCurrent()).toBe(false);
  expect(first.handOver(async () => 1)).toBeNull();
  await endGoogleAttempt();
  expect(second.handOver(async () => 1)).toBeNull();
});

test('ending a stale attempt leaves the newer one alone', () => {
  const first = startGoogleAttempt();
  const second = startGoogleAttempt();
  first.end();
  expect(second.isCurrent()).toBe(true);
});

test('an email login waits for a session that is already being saved', async () => {
  const order: string[] = [];
  let finish = () => {};
  const saving = startGoogleAttempt().handOver(
    () => new Promise<void>((resolve) => (finish = () => (order.push('google saved'), resolve()))),
  );
  const email = endGoogleAttempt().then(() => order.push('email login'));
  finish();
  await Promise.all([saving, email]);
  expect(order).toEqual(['google saved', 'email login']);
});


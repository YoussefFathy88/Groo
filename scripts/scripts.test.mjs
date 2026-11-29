import test from 'node:test';
import assert from 'node:assert/strict';
import { createECDH, createPrivateKey, createPublicKey, sign, verify } from 'node:crypto';
import { checkEnv, parseEnv, scanFiles, LIVE_SUPABASE_URL, LIVE_SITE_URL, DEV_VAPID_KEY } from './preflight-checks.mjs';
import { generateVapid, isInside } from './gen-vapid.mjs';

const good = {
  EXPO_PUBLIC_SUPABASE_URL: LIVE_SUPABASE_URL,
  EXPO_PUBLIC_SITE_URL: LIVE_SITE_URL,
  EXPO_PUBLIC_TURNSTILE_SITE_KEY: '0x4AAAAAAAreal',
  EXPO_PUBLIC_VAPID_PUBLIC_KEY: 'BNewKeyNotTheDevOne',
};

test('good env passes', () => assert.deepEqual(checkEnv(good), []));
test('.env.local refused', () => assert.equal(checkEnv(good, { hasEnvLocal: true }).length, 1));
test('wrong supabase url / missing site url refused', () => {
  assert.equal(checkEnv({ ...good, EXPO_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:55321' }).length, 1);
  assert.equal(checkEnv({ ...good, EXPO_PUBLIC_SITE_URL: undefined }).length, 1);
});
test('turnstile missing or test key refused', () => {
  assert.equal(checkEnv({ ...good, EXPO_PUBLIC_TURNSTILE_SITE_KEY: '' }).length, 1);
  for (const k of ['1x00000000000000000000BB', '2x00000000000000000000AB', '3x00000000000000000000FF'])
    assert.equal(checkEnv({ ...good, EXPO_PUBLIC_TURNSTILE_SITE_KEY: k }).length, 1);
});
test('vapid missing or dev key refused', () => {
  assert.equal(checkEnv({ ...good, EXPO_PUBLIC_VAPID_PUBLIC_KEY: '' }).length, 1);
  assert.equal(checkEnv({ ...good, EXPO_PUBLIC_VAPID_PUBLIC_KEY: DEV_VAPID_KEY }).length, 1);
});
test('parseEnv', () => {
  assert.deepEqual(parseEnv('# c\nA=1\nB="two"\n\nC=x=y\r\n'), { A: '1', B: 'two', C: 'x=y' });
});
test('scanFiles finds dev values', () => {
  const hits = scanFiles([
    { path: 'a.js', text: 'fetch("http://127.0.0.1:55321")' },
    { path: 'b.js', text: 'clean' },
    { path: 'c.js', text: DEV_VAPID_KEY },
  ]);
  assert.equal(hits.length, 2);
});

test('vapid format and pair match', () => {
  const { publicKey, privateKey } = generateVapid();
  const pub = Buffer.from(publicKey, 'base64url');
  const priv = Buffer.from(privateKey, 'base64url');
  assert.equal(pub.length, 65);
  assert.equal(pub[0], 0x04);
  assert.equal(priv.length, 32);
  const ecdh = createECDH('prime256v1');
  ecdh.setPrivateKey(priv);
  assert.deepEqual(ecdh.getPublicKey(), pub);
  const x = pub.subarray(1, 33).toString('base64url');
  const y = pub.subarray(33).toString('base64url');
  const pk = createPrivateKey({ key: { kty: 'EC', crv: 'P-256', x, y, d: privateKey }, format: 'jwk' });
  const pu = createPublicKey({ key: { kty: 'EC', crv: 'P-256', x, y }, format: 'jwk' });
  assert.ok(verify('sha256', Buffer.from('m'), pu, sign('sha256', Buffer.from('m'), pk)));
});
test('isInside', () => {
  assert.ok(isInside('/a/b', '/a/b/c.json'));
  assert.ok(!isInside('/a/b', '/a/c.json'));
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { createECDH, createPrivateKey, createPublicKey, sign, verify } from 'node:crypto';
import { checkEnv, checkGoogleInDist, exportEnv, scanFiles, effectiveEnv, forbiddenSources, hasLiveHost, LIVE_SUPABASE_URL, LIVE_SITE_URL, DEV_VAPID_KEY, LOCAL_PUBLISHABLE_KEY, LIVE_PUBLISHABLE_KEY } from './preflight-checks.mjs';
import { generateVapid, insideGitWorkTree, writeVapidFile } from './gen-vapid.mjs';
import { parseProjectEnv } from '@expo/env';
import { tmpdir } from 'node:os';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const good = {
  EXPO_PUBLIC_SUPABASE_URL: LIVE_SUPABASE_URL,
  EXPO_PUBLIC_SITE_URL: LIVE_SITE_URL,
  EXPO_PUBLIC_TURNSTILE_SITE_KEY: '0x4AAAAAAAreal',
  EXPO_PUBLIC_GOOGLE_CLIENT_ID: '123456789012-abcdefghij0123456789abcdefghij01.apps.googleusercontent.com',
  EXPO_PUBLIC_SUPABASE_KEY: LIVE_PUBLISHABLE_KEY,
  EXPO_PUBLIC_VAPID_PUBLIC_KEY: generateVapid().publicKey,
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
test('scanFiles finds dev values', () => {
  const hits = scanFiles([
    { path: 'a.js', text: 'fetch("http://127.0.0.1:55321")' },
    { path: 'b.js', text: 'clean' },
    { path: 'c.js', text: DEV_VAPID_KEY },
  ]);
  assert.equal(hits.length, 3);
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
test('gen-vapid refuses .git paths (any case)', () => {
  assert.equal(insideGitWorkTree(join(tmpdir(), 'x', '.git', 'v.json')), true);
  assert.equal(insideGitWorkTree(join(tmpdir(), 'x', '.GIT', 'v.json')), true);
});
test('gen-vapid never overwrites: second write fails with EEXIST', () => {
  const dir = mkdtempSync(join(tmpdir(), 'vapid-'));
  const file = join(dir, 'v.json');
  try {
    writeVapidFile(file);
    assert.throws(() => writeVapidFile(file), { code: 'EEXIST' });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
test('not inside a git work tree: temp dir', () => assert.equal(insideGitWorkTree(join(tmpdir(), 'x', 'v.json')), false));
test('inside a git work tree: this repo', () => assert.equal(insideGitWorkTree(fileURLToPath(new URL('./v.json', import.meta.url))), true));

test('supabase key checks', () => {
  assert.equal(checkEnv({ ...good, EXPO_PUBLIC_SUPABASE_KEY: LOCAL_PUBLISHABLE_KEY }).length, 1);
  assert.equal(checkEnv({ ...good, EXPO_PUBLIC_SUPABASE_KEY: 'sb_secret_abc' }).length >= 1, true);
  const jwt = (role) => `eyJhbGciOiJIUzI1NiJ9.${Buffer.from(JSON.stringify({ role })).toString('base64url')}.sig`;
  assert.equal(checkEnv({ ...good, EXPO_PUBLIC_X: jwt('service_role') }).length, 1);
  assert.equal(checkEnv({ ...good, EXPO_PUBLIC_X: jwt('anon') }).length, 0);
});
test('publishable key pinned to the live one', () => {
  assert.equal(checkEnv({ ...good, EXPO_PUBLIC_SUPABASE_KEY: 'sb_publishable_other' }).length, 1);
  assert.equal(checkEnv({ ...good, EXPO_PUBLIC_SUPABASE_KEY: undefined }).length, 1);
});
test('scan catches local publishable key and local ports', () => {
  assert.equal(scanFiles([{ path: 'a.js', text: LOCAL_PUBLISHABLE_KEY }]).length, 1);
  assert.equal(scanFiles([{ path: 'a.js', text: 'x localhost:54321 y' }]).length >= 1, true);
  assert.deepEqual(scanFiles([{ path: 'a.js', text: LIVE_PUBLISHABLE_KEY + ' localhost:9999' }]), []);
});
test('vapid public format', () => {
  assert.equal(checkEnv({ ...good, EXPO_PUBLIC_VAPID_PUBLIC_KEY: 'BNotLongEnough' }).length, 1);
  assert.equal(checkEnv({ ...good, EXPO_PUBLIC_VAPID_PUBLIC_KEY: 'has spaces!' }).length, 1);
});
test('effectiveEnv: shell EXPO_PUBLIC_* wins over the files', () => {
  const e = effectiveEnv({ A: '1', EXPO_PUBLIC_B: 'file' }, { EXPO_PUBLIC_B: 'shell', OTHER: 'x' });
  assert.deepEqual(e, { A: '1', EXPO_PUBLIC_B: 'shell' });
});

test('the .env files are read as Expo reads them, export lines included', () => {
  const dir = mkdtempSync(join(tmpdir(), 'groo-env-'));
  try {
    writeFileSync(join(dir, '.env'), 'export EXPO_PUBLIC_GOOGLE_CLIENT_ID=abc\n');
    const { env } = parseProjectEnv(dir, { mode: 'production', silent: true, systemEnv: {} });
    assert.equal(env.EXPO_PUBLIC_GOOGLE_CLIENT_ID, 'abc');
    assert.equal(checkEnv({ ...good, ...env }, { noGoogle: true }).length, 1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('button off on purpose: the export gets an explicit empty client ID', () => {
  assert.equal(exportEnv({ X: '1' }, { noGoogle: true }).EXPO_PUBLIC_GOOGLE_CLIENT_ID, '');
  assert.equal('EXPO_PUBLIC_GOOGLE_CLIENT_ID' in exportEnv({}, {}), false);
});

test('forbiddenSources', () => {
  const r = forbiddenSources(['.env', '.env.example', '.env.local', '.env.production.local', '.env.development'], { EXPO_PUBLIC_X: '1', PATH: 'x' });
  assert.deepEqual(r.files, ['.env.local', '.env.production.local', '.env.development']);
  assert.deepEqual(r.shell, ['EXPO_PUBLIC_X']);
});
test('live-shaped bundle passes: supabase-js bare localhost strings are fine', () => {
  const bundle = { path: '_expo/static/js/web/entry.js', text: 'var h=["localhost","127.0.0.1","[::1]"];fetch("https://' + LIVE_SUPABASE_URL.slice(8) + '/rest")' };
  assert.deepEqual(scanFiles([bundle]), []);
  assert.equal(hasLiveHost([bundle]), true);
  assert.equal(hasLiveHost([{ path: 'a.html', text: LIVE_SUPABASE_URL }]), false);
});
test('scan catches secrets and URL-shaped local values', () => {
  assert.equal(scanFiles([{ path: 'a.js', text: 'sb_secret_abcdefghijklmnopqrstu http://localhost:5532 2x00000000000000000000AA' }]).length, 3);
});

test('Google client ID: required and well formed, unless the button is off on purpose', () => {
  const id = good.EXPO_PUBLIC_GOOGLE_CLIENT_ID;
  const without = { ...good, EXPO_PUBLIC_GOOGLE_CLIENT_ID: undefined };
  assert.equal(checkEnv(without).length, 1);
  assert.deepEqual(checkEnv(without, { noGoogle: true }), []);
  assert.equal(checkEnv(good, { noGoogle: true }).length, 1);
  for (const bad of ['test-local.apps.googleusercontent.com', 'abc', `${id}.evil.example`, ` ${id}x`])
    assert.equal(checkEnv({ ...good, EXPO_PUBLIC_GOOGLE_CLIENT_ID: bad }).length, 1, bad);
});

test('the build holds exactly the intended Google client ID, or none', () => {
  const id = good.EXPO_PUBLIC_GOOGLE_CLIENT_ID;
  const js = (text) => [{ path: 'dist/a.js', text }];
  assert.deepEqual(checkGoogleInDist(js(`x="${id}"`), id), []);
  assert.deepEqual(checkGoogleInDist(js('no id here'), undefined), []);
  assert.equal(checkGoogleInDist(js('no id here'), id).length, 1);
  assert.equal(checkGoogleInDist(js(`x="${id}"`), undefined).length, 1);
  assert.equal(checkGoogleInDist(js(`x="test-local.apps.googleusercontent.com"`), id).length, 2);
});

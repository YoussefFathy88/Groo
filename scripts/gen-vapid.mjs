// Make a fresh VAPID key pair: node scripts/gen-vapid.mjs <output-file-outside-repo>
import { generateKeyPairSync } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve, relative, isAbsolute, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** P-256 pair in web-push format: public = uncompressed point, private = 32-byte d, both base64url. */
export function generateVapid() {
  const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const jwk = privateKey.export({ format: 'jwk' });
  const pub = Buffer.concat([Buffer.from([4]), Buffer.from(jwk.x, 'base64url'), Buffer.from(jwk.y, 'base64url')]);
  return { publicKey: pub.toString('base64url'), privateKey: Buffer.from(jwk.d, 'base64url').toString('base64url') };
}

export function isInside(dir, file) {
  const rel = relative(resolve(dir), resolve(file));
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const out = process.argv[2];
  if (!out) {
    console.error('Usage: node scripts/gen-vapid.mjs <output-file outside the repo>');
    process.exit(1);
  }
  const repo = join(fileURLToPath(new URL('.', import.meta.url)), '..');
  if (isInside(repo, out)) {
    console.error('Refusing to write inside the repo folder (the private key must never be committed).');
    process.exit(1);
  }
  const pair = generateVapid();
  mkdirSync(dirname(resolve(out)), { recursive: true });
  writeFileSync(resolve(out), JSON.stringify(pair, null, 2), { mode: 0o600 });
  console.log(`public key: ${pair.publicKey}`);
  console.log(`written to: ${resolve(out)}`);
}

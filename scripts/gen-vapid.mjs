// Make a fresh VAPID key pair: node scripts/gen-vapid-cli.mjs <output-file in a private folder, outside any git repo>
import { generateKeyPairSync } from 'node:crypto';
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

/** P-256 pair in web-push format: public = uncompressed point, private = 32-byte d, both base64url. */
export function generateVapid() {
  const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const jwk = privateKey.export({ format: 'jwk' });
  const pad = (b64) => {
    const b = Buffer.from(b64, 'base64url');
    return Buffer.concat([Buffer.alloc(Math.max(0, 32 - b.length)), b]);
  };
  const pub = Buffer.concat([Buffer.from([4]), pad(jwk.x), pad(jwk.y)]);
  return { publicKey: pub.toString('base64url'), privateKey: pad(jwk.d).toString('base64url') };
}

/** True when `file` would land inside any git work tree. */
export function insideGitWorkTree(file) {
  let dir = dirname(resolve(file));
  while (!existsSync(dir)) {
    const up = dirname(dir);
    if (up === dir) break;
    dir = up;
  }
  const r = spawnSync('git', ['-C', dir, 'rev-parse', '--show-toplevel'], { encoding: 'utf8' });
  // Unknown (git missing) or a .git segment in the path: treat as unsafe.
  if (r.error) return true;
  if (resolve(file).split(/[\\/]/).some((p) => p.toLowerCase() === '.git')) return true;
  return r.status === 0;
}

export function writeVapidFile(out) {
  if (insideGitWorkTree(out))
    throw new Error('Refusing to write inside a git work tree. Use a private folder outside any repo.');
  const pair = generateVapid();
  mkdirSync(dirname(resolve(out)), { recursive: true });
  writeFileSync(resolve(out), JSON.stringify(pair, null, 2), { mode: 0o600, flag: 'wx' });
  return { pair, path: resolve(out) };
}

// Run before every live web deploy: node scripts/preflight.mjs
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseProjectEnv } from '@expo/env';
import { checkEnv, checkGoogleInDist, effectiveEnv, exportEnv, forbiddenSources, hasLiveHost, scanFiles } from './preflight-checks.mjs';

const root = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const fail = (msg) => {
  console.error(`PREFLIGHT FAILED: ${msg}`);
  process.exit(1);
};

const names = readdirSync(root).filter((n) => n.startsWith('.env'));
const forbidden = forbiddenSources(names, process.env);
if (forbidden.files.length) fail(`delete ${forbidden.files.join(', ')} (local/dev env files would leak into the live build)`);
if (forbidden.shell.length) fail(`unset shell variables ${forbidden.shell.join(', ')} (they override .env in the build)`);
// Read the .env files the way the export will.
const fileEnv = parseProjectEnv(root, { mode: 'production', silent: true, systemEnv: {} }).env;
const env = effectiveEnv(fileEnv, process.env);
const noGoogle = process.env.PREFLIGHT_NO_GOOGLE === '1';
const problems = checkEnv(env, { noGoogle });
if (problems.length) fail(problems.join('; '));
console.log('ok  env');

for (const script of ['typecheck', 'lint', 'test', 'export:web']) {
  const r = spawnSync('npm', ['run', script, '--silent', ...(script === 'export:web' ? ['--', '--clear'] : [])], { cwd: root, shell: true, encoding: 'utf8', env: script === 'export:web' ? exportEnv(process.env, { noGoogle }) : { ...process.env, NODE_ENV: 'production' } });
  if (r.status !== 0) {
    const tail = `${r.stdout ?? ''}${r.stderr ?? ''}`.trim().split('\n').slice(-8).join('\n');
    fail(`npm run ${script}\n${tail}`);
  }
  console.log(`ok  ${script}`);
}

const TEXT = new Set(['.html', '.js', '.json', '.css', '.txt', '.map', '.webmanifest', '.xml', '']);
const dfiles = [];
const walk = (dir) => {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else if (TEXT.has(extname(name))) dfiles.push({ path: p.slice(root.length + 1), text: readFileSync(p, 'utf8') });
  }
};
const dist = join(root, 'dist');
if (!existsSync(dist)) fail('dist/ missing after export');
walk(dist);
const hits = scanFiles(dfiles);
if (hits.length) fail(`dev values in dist: ${hits.slice(0, 5).join(', ')}${hits.length > 5 ? ' ...' : ''}`);
if (!hasLiveHost(dfiles)) fail('the live Supabase host is not in the JS bundle (wrong env at build?)');
const google = checkGoogleInDist(dfiles, env.EXPO_PUBLIC_GOOGLE_CLIENT_ID);
if (google.length) fail(google.join('; '));
console.log(`ok  google button ${noGoogle ? 'off' : 'on'}`);
console.log(`ok  dist scan (${dfiles.length} files)`);
console.log('PREFLIGHT PASSED');

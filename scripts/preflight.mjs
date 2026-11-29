// Run before every live web deploy: node scripts/preflight.mjs
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { checkEnv, parseEnv, scanFiles } from './preflight-checks.mjs';

const root = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const fail = (msg) => {
  console.error(`PREFLIGHT FAILED: ${msg}`);
  process.exit(1);
};

const envPath = join(root, '.env');
const env = existsSync(envPath) ? parseEnv(readFileSync(envPath, 'utf8')) : {};
const problems = checkEnv(env, { hasEnvLocal: existsSync(join(root, '.env.local')) });
if (problems.length) fail(problems.join('; '));
console.log('ok  env');

for (const script of ['typecheck', 'lint', 'test', 'export:web']) {
  const r = spawnSync('npm', ['run', script, '--silent'], { cwd: root, shell: true, encoding: 'utf8' });
  if (r.status !== 0) {
    const tail = `${r.stdout ?? ''}${r.stderr ?? ''}`.trim().split('\n').slice(-8).join('\n');
    fail(`npm run ${script}\n${tail}`);
  }
  console.log(`ok  ${script}`);
}

const TEXT = new Set(['.html', '.js', '.json', '.css', '.txt', '.map', '.webmanifest', '.xml', '']);
const files = [];
const walk = (dir) => {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else if (TEXT.has(extname(name))) files.push({ path: p.slice(root.length + 1), text: readFileSync(p, 'utf8') });
  }
};
const dist = join(root, 'dist');
if (!existsSync(dist)) fail('dist/ missing after export');
walk(dist);
const hits = scanFiles(files);
if (hits.length) fail(`dev values in dist: ${hits.slice(0, 5).join(', ')}${hits.length > 5 ? ' ...' : ''}`);
console.log(`ok  dist scan (${files.length} files)`);
console.log('PREFLIGHT PASSED');

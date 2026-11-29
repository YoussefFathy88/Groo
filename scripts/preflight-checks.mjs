// Pure checks for the live web build. No I/O here, so they are easy to unit test.
export const LIVE_SUPABASE_URL = 'https://rtbwhrcumpewcvkgixca.supabase.co';
export const LIVE_SITE_URL = 'https://groo.groo.workers.dev';
export const DEV_VAPID_KEY =
  'BEocINh5f3ss_q3wgQBEZC5x0JyNfwYoWR_qHzwcKH6YnID311SYHdbEPCPxjDxIMWYgwVfRfUjKlFSL4kkocHw';
export const TEST_TURNSTILE_PREFIXES = ['1x0000', '2x0000', '3x0000'];
export const DIST_FORBIDDEN = [
  '127.0.0.1',
  'localhost:55',
  'groo.test',
  DEV_VAPID_KEY,
  '1x00000000000000000000',
];

/** Parse a .env file body into an object (KEY=value lines, # comments, optional quotes). */
export function parseEnv(text) {
  const out = {};
  for (const raw of String(text).split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq < 1) continue;
    let value = line.slice(eq + 1).trim();
    if (/^(".*"|'.*')$/.test(value)) value = value.slice(1, -1);
    out[line.slice(0, eq).trim()] = value;
  }
  return out;
}

/** Returns a list of problems (empty = fine). */
export function checkEnv(env, { hasEnvLocal = false } = {}) {
  const problems = [];
  if (hasEnvLocal) problems.push('.env.local exists (it points the build at the local DB): delete it');
  if (env.EXPO_PUBLIC_SUPABASE_URL !== LIVE_SUPABASE_URL)
    problems.push(`EXPO_PUBLIC_SUPABASE_URL must be ${LIVE_SUPABASE_URL}`);
  if (env.EXPO_PUBLIC_SITE_URL !== LIVE_SITE_URL)
    problems.push(`EXPO_PUBLIC_SITE_URL must be ${LIVE_SITE_URL}`);
  const ts = env.EXPO_PUBLIC_TURNSTILE_SITE_KEY;
  if (!ts) problems.push('EXPO_PUBLIC_TURNSTILE_SITE_KEY is missing');
  else if (TEST_TURNSTILE_PREFIXES.some((p) => ts.startsWith(p)))
    problems.push('EXPO_PUBLIC_TURNSTILE_SITE_KEY is a Cloudflare test key');
  const vapid = env.EXPO_PUBLIC_VAPID_PUBLIC_KEY;
  if (!vapid) problems.push('EXPO_PUBLIC_VAPID_PUBLIC_KEY is missing');
  else if (vapid === DEV_VAPID_KEY) problems.push('EXPO_PUBLIC_VAPID_PUBLIC_KEY is the local dev key');
  return problems;
}

/** files: [{ path, text }] -> list of "path: needle" findings. */
export function scanFiles(files) {
  const found = [];
  for (const f of files)
    for (const needle of DIST_FORBIDDEN) if (f.text.includes(needle)) found.push(`${f.path}: ${needle}`);
  return found;
}

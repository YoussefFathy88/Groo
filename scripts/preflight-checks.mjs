// Pure checks for the live web build. No I/O here, so they are easy to unit test.
export const LIVE_SUPABASE_URL = 'https://rtbwhrcumpewcvkgixca.supabase.co';
// Pinned: the live publishable key (public-safe). Update it here if the key is rotated.
export const LIVE_PUBLISHABLE_KEY = 'sb_publishable_skwswQTbXWfmowbnbefwcQ_uJPoz2xP';
export const LIVE_SITE_URL = 'https://groo.groo.workers.dev';
export const DEV_VAPID_KEY =
  'BEocINh5f3ss_q3wgQBEZC5x0JyNfwYoWR_qHzwcKH6YnID311SYHdbEPCPxjDxIMWYgwVfRfUjKlFSL4kkocHw';
export const TEST_TURNSTILE_PREFIXES = ['1x0000', '2x0000', '3x0000'];
export const LOCAL_PUBLISHABLE_KEY = 'sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH';
export const LIVE_HOST = 'rtbwhrcumpewcvkgixca.supabase.co';
// Real secret keys look like sb_secret_<20+ chars>; supabase-js ships the bare prefix and a localhost:9999 default.
export const LOCAL_PORT_RE = /localhost:5[45]\d{3}/;
export const SECRET_KEY_RE = /sb_secret_[A-Za-z0-9_-]{16,}/;
// URL-shaped needles: supabase-js itself ships the bare strings "localhost" and "127.0.0.1".
export const DIST_FORBIDDEN = [
  'http://127.0.0.1:',
  '127.0.0.1:553',
  'localhost:55',
  'groo.test',
  'sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH',
  DEV_VAPID_KEY,
  '1x00000000000000000000',
  '2x00000000000000000000',
  '3x00000000000000000000',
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

/**
 * The env Expo uses for `expo export` (NODE_ENV=production):
 * .env < .env.production < .env.local < .env.production.local; shell EXPO_PUBLIC_* wins over all.
 * files: { '.env': text, ... } (missing = undefined).
 */
export function effectiveEnv(files, shellEnv = {}) {
  const out = {};
  for (const name of ['.env', '.env.production', '.env.local', '.env.production.local'])
    if (files[name] != null) Object.assign(out, parseEnv(files[name]));
  for (const [k, v] of Object.entries(shellEnv)) if (k.startsWith('EXPO_PUBLIC_')) out[k] = v;
  return out;
}

/** Names of forbidden local/dev env files and shell EXPO_PUBLIC_* vars. */
export function forbiddenSources(fileNames, shellEnv = {}) {
  const bad = [];
  for (const n of fileNames)
    if (n === '.env.local' || /^\.env\..*\.local$/.test(n) || /^\.env\.development/.test(n)) bad.push(n);
  const shell = Object.keys(shellEnv).filter((k) => k.startsWith('EXPO_PUBLIC_'));
  return { files: bad, shell };
}

export function isValidVapidPublic(key) {
  if (!/^[A-Za-z0-9_-]+$/.test(key)) return false;
  const b = Buffer.from(key, 'base64url');
  return b.length === 65 && b[0] === 0x04;
}

function jwtRole(v) {
  const m = /^eyJ[\w-]+\.([\w-]+)\.[\w-]+$/.exec(v);
  if (!m) return null;
  try {
    return JSON.parse(Buffer.from(m[1], 'base64url').toString('utf8')).role ?? null;
  } catch {
    return null;
  }
}

const GOOGLE_ID_RE = /^\d{6,}-[a-z0-9]{20,}\.apps\.googleusercontent\.com$/;
const GOOGLE_IN_TEXT_RE = /[A-Za-z0-9_-]+\.apps\.googleusercontent\.com/g;

/**
 * Returns a list of problems (empty = fine).
 * noGoogle: this build is meant to have no Google button (PREFLIGHT_NO_GOOGLE=1).
 */
export function checkEnv(env, { hasEnvLocal = false, noGoogle = false } = {}) {
  const problems = [];
  const google = env.EXPO_PUBLIC_GOOGLE_CLIENT_ID;
  if (noGoogle) {
    if (google) problems.push('PREFLIGHT_NO_GOOGLE is set but EXPO_PUBLIC_GOOGLE_CLIENT_ID has a value: remove one of them');
  } else if (!google)
    problems.push('EXPO_PUBLIC_GOOGLE_CLIENT_ID is missing (to build without the Google button: PREFLIGHT_NO_GOOGLE=1)');
  else if (!GOOGLE_ID_RE.test(google))
    problems.push('EXPO_PUBLIC_GOOGLE_CLIENT_ID is not a Google web client ID (numbers-letters.apps.googleusercontent.com)');
  if (hasEnvLocal) problems.push('.env.local exists (it points the build at the local DB): delete it');
  if (env.EXPO_PUBLIC_SUPABASE_URL !== LIVE_SUPABASE_URL)
    problems.push(`EXPO_PUBLIC_SUPABASE_URL must be ${LIVE_SUPABASE_URL}`);
  if (env.EXPO_PUBLIC_SITE_URL !== LIVE_SITE_URL)
    problems.push(`EXPO_PUBLIC_SITE_URL must be ${LIVE_SITE_URL}`);
  const key = env.EXPO_PUBLIC_SUPABASE_KEY;
  if (key !== LIVE_PUBLISHABLE_KEY) problems.push('EXPO_PUBLIC_SUPABASE_KEY must be the live publishable key');
  for (const [k, v] of Object.entries(env))
    if (k.startsWith('EXPO_PUBLIC_') && (String(v).includes('sb_secret_') || jwtRole(String(v)) === 'service_role'))
      problems.push(`${k} holds a secret key`);
  const ts = env.EXPO_PUBLIC_TURNSTILE_SITE_KEY;
  if (!ts) problems.push('EXPO_PUBLIC_TURNSTILE_SITE_KEY is missing');
  else if (TEST_TURNSTILE_PREFIXES.some((p) => ts.startsWith(p)))
    problems.push('EXPO_PUBLIC_TURNSTILE_SITE_KEY is a Cloudflare test key');
  const vapid = env.EXPO_PUBLIC_VAPID_PUBLIC_KEY;
  if (!vapid) problems.push('EXPO_PUBLIC_VAPID_PUBLIC_KEY is missing');
  else if (vapid === DEV_VAPID_KEY) problems.push('EXPO_PUBLIC_VAPID_PUBLIC_KEY is the local dev key');
  else if (!isValidVapidPublic(vapid)) problems.push('EXPO_PUBLIC_VAPID_PUBLIC_KEY is not a valid VAPID key (65-byte base64url)');
  return problems;
}

/** files: [{ path, text }] -> list of "path: needle" findings. */
export function scanFiles(files) {
  const found = [];
  for (const f of files) {
    for (const needle of DIST_FORBIDDEN) if (f.text.includes(needle)) found.push(`${f.path}: ${needle}`);
    if (LOCAL_PORT_RE.test(f.text)) found.push(`${f.path}: localhost:5xxxx`);
    if (SECRET_KEY_RE.test(f.text)) found.push(`${f.path}: sb_secret_ key`);
  }
  return found;
}

/** The built files must hold exactly the intended Google client ID, or none when `expected` is empty. */
export function checkGoogleInDist(files, expected) {
  const seen = new Set();
  for (const f of files) for (const [id] of f.text.matchAll(GOOGLE_IN_TEXT_RE)) seen.add(id);
  const problems = [...seen].filter((id) => id !== expected).map((id) => `unexpected Google client ID in the build: ${id}`);
  if (expected && !seen.has(expected)) problems.push('the Google client ID is not in the build');
  return problems;
}

/** Positive check: the live Supabase host must appear in a JS file of the bundle. */
export function hasLiveHost(files) {
  return files.some((f) => f.path.endsWith('.js') && f.text.includes(LIVE_HOST));
}

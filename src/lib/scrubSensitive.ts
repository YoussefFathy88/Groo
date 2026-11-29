// Strips private data from crash reports before they leave the device (G2, 2026-11-29):
// email addresses, and sign-in secrets (tokens, codes) that ride in URLs and headers.

// Also catches URL-encoded addresses (%40), common in breadcrumb URLs.
const EMAIL = /[A-Za-z0-9._%+-]+(?:@|%40)[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;

// URL params (query or hash) that carry auth secrets: reset/sign-in links, OAuth callbacks.
const SECRET_PARAMS = [
  'access_token',
  'refresh_token',
  'provider_token',
  'provider_refresh_token',
  'token',
  'token_hash',
  'code',
  'authorization_id',
];
// `name=value` at the start, or after ? & # (so "postcode=" or "mytoken=" are left alone).
const SECRET_PARAM = new RegExp(`(^|[?&#;])(${SECRET_PARAMS.join('|')})=[^&#\\s"']*`, 'gi');

// Object keys whose whole value is secret (headers, query objects, parsed hashes).
const SECRET_KEYS = new Set([...SECRET_PARAMS, 'authorization', 'cookie', 'set-cookie', 'apikey']);

export const REDACTED = '[redacted]';

/** Replaces emails with "[email]" and auth secrets in URL params with "[redacted]". */
export function scrubText(text: string): string {
  return text.replace(EMAIL, '[email]').replace(SECRET_PARAM, `$1$2=${REDACTED}`);
}

/**
 * Deep copy of a value with every email and auth secret removed (crash reports carry no PII):
 * strings are scrubbed, `email` fields dropped, secret keys (Authorization, Cookie, tokens) blanked,
 * and `[name, value]` pairs (Sentry's query_string array form) blanked when the name is secret.
 */
export function scrubSensitive<T>(value: T, depth = 0): T {
  if (typeof value === 'string') return scrubText(value) as T;
  if (depth > 12 || value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    if (value.length === 2 && typeof value[0] === 'string' && SECRET_KEYS.has(value[0].toLowerCase())) {
      return [value[0], REDACTED] as T;
    }
    return value.map((v) => scrubSensitive(v, depth + 1)) as T;
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (k === 'email') continue;
    out[k] = SECRET_KEYS.has(k.toLowerCase()) && v != null ? REDACTED : scrubSensitive(v, depth + 1);
  }
  return out as T;
}

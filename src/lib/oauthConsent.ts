// Pure helpers for the OAuth consent page (/oauth/consent). No React, no network.

export type ConsentErrorKey = 'oauth.errors.missing' | 'oauth.errors.expired' | 'oauth.errors.generic';

/** The authorization_id from the query string (a string param, trimmed). null when missing. */
export function readAuthorizationId(raw: string | string[] | undefined): string | null {
  const value = Array.isArray(raw) ? raw[0] : raw;
  const id = (value ?? '').trim();
  return id && id.length <= 200 ? id : null;
}

/** Map a Supabase Auth error to a friendly message key. Never shows raw server text. */
export function consentErrorKey(
  error: { status?: number; code?: string } | null | undefined,
): ConsentErrorKey {
  if (!error) return 'oauth.errors.generic';
  if (error.status === 400 || error.status === 404 || error.status === 410) {
    return 'oauth.errors.expired';
  }
  return 'oauth.errors.generic';
}

/** Only follow http(s) and app-scheme redirects from the auth server; never javascript: or data:. */
export function isSafeRedirect(url: string | null | undefined): url is string {
  if (!url) return false;
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(url)?.[1]?.toLowerCase();
  return !!scheme && !['javascript', 'data', 'vbscript', 'file'].includes(scheme);
}

/**
 * The host the app will be sent back to after Allow / Not now (from the client's registered
 * redirect_uri), shown on the consent screen so a look-alike app name can't hide where the
 * code goes. null when it can't be read (no host, or not a URL).
 */
export function redirectHost(uri: string | null | undefined): string | null {
  if (!uri) return null;
  try {
    const host = new URL(uri).hostname.toLowerCase();
    return host || null;
  } catch {
    return null;
  }
}

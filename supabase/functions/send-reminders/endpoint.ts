// Only real Web Push services get our POSTs (no SSRF through a saved endpoint). Same rule as
// the DB check private.is_push_endpoint (migration 20261129150000_server_hardening.sql).
// No imports, so the app's Jest runs this file unchanged (deno is not installed on this PC).

const EXACT_HOSTS = ['fcm.googleapis.com', 'web.push.apple.com'];
const SUFFIX_HOSTS = ['.push.services.mozilla.com', '.notify.windows.com'];

export function isPushEndpoint(raw: unknown): boolean {
  if (typeof raw !== 'string' || raw.length > 1000) return false;
  // Same strict shape as the DB: https, a plain lowercase host, then / ? # or the end.
  const m = /^https:\/\/([a-z0-9.-]+)(?:[/?#]|$)/.exec(raw);
  if (!m || /[\s\\]/.test(raw)) return false;
  const host = m[1];
  if (/\.\.|^\.|\.$/.test(host)) return false;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  // The parser must agree on the host, with no userinfo or port.
  if (url.protocol !== 'https:' || url.username || url.password || url.port || url.hostname !== host) {
    return false;
  }
  return EXACT_HOSTS.includes(host) || SUFFIX_HOSTS.some((s) => host.endsWith(s));
}

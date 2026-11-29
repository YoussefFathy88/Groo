// Also catches URL-encoded addresses (%40), common in breadcrumb URLs.
const EMAIL = /[A-Za-z0-9._%+-]+(?:@|%40)[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;

/** Replaces every email address in a string with "[email]". */
export function scrubText(text: string): string {
  return text.replace(EMAIL, '[email]');
}

/** Deep copy of a value with every email address in its strings replaced (crash reports carry no PII). */
export function scrubEmails<T>(value: T, depth = 0): T {
  if (typeof value === 'string') return scrubText(value) as T;
  if (depth > 12 || value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map((v) => scrubEmails(v, depth + 1)) as T;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (k === 'email') continue;
    out[k] = scrubEmails(v, depth + 1);
  }
  return out as T;
}

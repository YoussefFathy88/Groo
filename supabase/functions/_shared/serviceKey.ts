// Admin (RLS-bypassing) key for Edge Functions. No imports, so Jest can test it.
// Supabase injects the new secret keys as SUPABASE_SECRET_KEYS (JSON, e.g. {"default":"sb_secret_..."}) and
// keeps the legacy SUPABASE_SERVICE_ROLE_KEY until the end of 2026 [Official]:
//   https://supabase.com/docs/guides/functions/secrets
//   https://supabase.com/docs/guides/getting-started/migrating-to-new-api-keys
// The local CLI may inject only the single-key SUPABASE_SECRET_KEY [Official, same docs: "Securing Edge Functions"].
// Order: new JSON "default" key, then SUPABASE_SECRET_KEY, then the legacy service role key.
// Never logs the value; the error names only the variables.

export function pickServiceKey(get: (name: string) => string | undefined): string {
  const json = get('SUPABASE_SECRET_KEYS');
  if (json) {
    try {
      const parsed: unknown = JSON.parse(json);
      const key =
        parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>)['default'] : undefined;
      if (typeof key === 'string' && key) return key;
    } catch {
      // fall through to the other sources
    }
  }
  const single = get('SUPABASE_SECRET_KEY');
  if (single) return single;
  const legacy = get('SUPABASE_SERVICE_ROLE_KEY');
  if (legacy) return legacy;
  throw new Error(
    'No admin key: set SUPABASE_SECRET_KEYS (default), SUPABASE_SECRET_KEY or SUPABASE_SERVICE_ROLE_KEY',
  );
}

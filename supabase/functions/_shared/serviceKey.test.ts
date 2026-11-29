// Runs in the app's Jest (deno is not installed on this PC).
import { pickServiceKey } from './serviceKey';

const from = (o: Record<string, string>) => (n: string) => o[n];

describe('pickServiceKey', () => {
  it('uses the new default secret key when present', () => {
    const get = from({
      SUPABASE_SECRET_KEYS: JSON.stringify({ default: 'sb_secret_new', other: 'sb_secret_x' }),
      SUPABASE_SERVICE_ROLE_KEY: 'legacy.jwt.key',
    });
    expect(pickServiceKey(get)).toBe('sb_secret_new');
  });
  it('falls back to the single local key, then the legacy key', () => {
    expect(pickServiceKey(from({ SUPABASE_SECRET_KEY: 'sb_secret_local', SUPABASE_SERVICE_ROLE_KEY: 'l' }))).toBe(
      'sb_secret_local',
    );
    expect(pickServiceKey(from({ SUPABASE_SERVICE_ROLE_KEY: 'legacy.jwt.key' }))).toBe('legacy.jwt.key');
  });
  it('falls back to legacy when the JSON is broken or has no default', () => {
    expect(pickServiceKey(from({ SUPABASE_SECRET_KEYS: '{oops', SUPABASE_SERVICE_ROLE_KEY: 'legacy' }))).toBe('legacy');
    expect(pickServiceKey(from({ SUPABASE_SECRET_KEYS: '{"billing":"sb_secret_b"}', SUPABASE_SERVICE_ROLE_KEY: 'legacy' }))).toBe(
      'legacy',
    );
  });
  it('falls through when the JSON is not an object', () => {
    expect(pickServiceKey(from({ SUPABASE_SECRET_KEYS: 'null', SUPABASE_SERVICE_ROLE_KEY: 'legacy' }))).toBe('legacy');
    expect(pickServiceKey(from({ SUPABASE_SECRET_KEYS: '[]', SUPABASE_SERVICE_ROLE_KEY: 'legacy' }))).toBe('legacy');
  });
  it('throws a clear error naming variables, never values, when nothing exists', () => {
    let msg = '';
    try {
      pickServiceKey(from({ SUPABASE_SECRET_KEYS: '{"billing":"sb_secret_SHOULDNOTLEAK"}' }));
    } catch (e) {
      msg = (e as Error).message;
    }
    expect(msg).toMatch(/SUPABASE_SECRET_KEYS/);
    expect(msg).not.toMatch(/SHOULDNOTLEAK/);
  });
});

import { recovery, urlLooksLikeRecovery } from './recovery';

describe('urlLooksLikeRecovery', () => {
  it('spots a reset link in the hash or query', () => {
    expect(urlLooksLikeRecovery('https://g.app/reset-password#access_token=a&type=recovery')).toBe(true);
    expect(urlLooksLikeRecovery('https://g.app/reset-password?type=recovery&code=c')).toBe(true);
    expect(urlLooksLikeRecovery('https://g.app/reset-password?x=1#type=recovery')).toBe(true);
  });

  it('ignores other links', () => {
    expect(urlLooksLikeRecovery('https://g.app/reset-password')).toBe(false);
    expect(urlLooksLikeRecovery('https://g.app/#access_token=a&type=signup')).toBe(false);
    expect(urlLooksLikeRecovery('https://g.app/reset-password#error=access_denied&error_code=otp_expired')).toBe(false);
  });
});

describe('recovery state', () => {
  afterEach(() => recovery.clear());

  it('opens only on the confirmed event', () => {
    expect(recovery.get()).toBe('none');
    recovery.expect();
    expect(recovery.get()).toBe('pending');
    recovery.confirm();
    recovery.settle(); // a late settle never closes a confirmed recovery
    expect(recovery.get()).toBe('recovery');
    recovery.clear();
    expect(recovery.get()).toBe('none');
  });

  it('a URL that Supabase did not confirm falls back to none', () => {
    recovery.expect();
    recovery.settle();
    expect(recovery.get()).toBe('none');
  });

  it('notifies subscribers', () => {
    const seen: string[] = [];
    const off = recovery.subscribe(() => seen.push(recovery.get()));
    recovery.confirm();
    off();
    recovery.clear();
    expect(seen).toEqual(['recovery']);
  });
});

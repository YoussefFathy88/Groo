import { clearNextPath, isSafeNextPath, saveNextPath, takeNextPath } from './nextPath';
import { SAVED_MAX_AGE_MS } from './savedValue';

describe('saved next path', () => {
  const store = new Map<string, string>();
  const g = globalThis as unknown as { window?: unknown };
  const before = g.window;
  beforeAll(() => {
    g.window = {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => void store.set(k, v),
        removeItem: (k: string) => void store.delete(k),
      },
    };
  });
  afterAll(() => {
    g.window = before;
  });
  afterEach(() => {
    store.clear();
    jest.useRealTimers();
  });

  it('is used once', () => {
    saveNextPath('/join/ABCDEFGH');
    expect(takeNextPath()).toBe('/join/ABCDEFGH');
    expect(takeNextPath()).toBeNull();
  });
  it('expires after an hour', () => {
    jest.useFakeTimers({ now: 1_000_000 });
    saveNextPath('/join/ABCDEFGH');
    jest.setSystemTime(1_000_000 + SAVED_MAX_AGE_MS + 1);
    expect(takeNextPath()).toBeNull();
  });
  it('is cleared on sign-out', () => {
    saveNextPath('/join/ABCDEFGH');
    clearNextPath();
    expect(takeNextPath()).toBeNull();
  });
});

describe('isSafeNextPath', () => {
  it('accepts deep links', () => {
    expect(isSafeNextPath('/join/ABC123')).toBe(true);
    expect(isSafeNextPath('/habit/5?x=1')).toBe(true);
  });
  it('rejects landing, sign-in and root', () => {
    for (const p of ['/', '/welcome', '/sign-in', '/sign-in?x=1', '/sign-up', '/welcome#a', '/waitlist/confirm?token=abc'])
      expect(isSafeNextPath(p)).toBe(false);
  });
  it('rejects empty and off-site paths', () => {
    for (const p of [null, undefined, '', 'join/x', '//evil.com', 'https://evil.com', '/\\evil'])
      expect(isSafeNextPath(p)).toBe(false);
  });
});

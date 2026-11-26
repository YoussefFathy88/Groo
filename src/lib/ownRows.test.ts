import { ownKey, ownRows } from './ownRows';

describe('ownRows', () => {
  it('filters by user_id', () => {
    const calls: [string, string][] = [];
    const q = {
      eq(c: string, v: string) {
        calls.push([c, v]);
        return q;
      },
    };
    expect(ownRows(q, 'u1')).toBe(q);
    expect(calls).toEqual([['user_id', 'u1']]);
  });
});

describe('ownKey', () => {
  it('puts the user id after the name, so users never share cache entries', () => {
    expect(ownKey('habits', 'a')).toEqual(['habits', 'a']);
    expect(ownKey('habits', 'a')).not.toEqual(ownKey('habits', 'b'));
    expect(ownKey('checkIns', 'a', '2026-11-27')).toEqual(['checkIns', 'a', '2026-11-27']);
  });
  it('has a stable key before sign-in', () => {
    expect(ownKey('habits', undefined)).toEqual(['habits', null]);
  });
});

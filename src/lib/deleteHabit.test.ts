import { deletedHabitQueryKeys } from './deleteHabit';

const startsWith = (key: readonly unknown[], prefix: readonly unknown[]) =>
  prefix.every((p, i) => key[i] === p);

// Keys as built by useHabits / useCheckIns / useGroups (ownKey puts the user id second).
describe('deletedHabitQueryKeys', () => {
  const keys = deletedHabitQueryKeys('u1');
  const covered = (key: readonly unknown[]) => keys.some((p) => startsWith(key, p));

  it('covers habits, check-ins, history, notes and group views', () => {
    expect(covered(['habits', 'u1'])).toBe(true);
    expect(covered(['checkIns', 'u1', '2026-12-01'])).toBe(true);
    expect(covered(['history', 'u1', '2026-01-01'])).toBe(true);
    expect(covered(['group', 'g1', '2026-12-01'])).toBe(true);
    expect(covered(['groups'])).toBe(true);
    expect(covered(['habitHistory', 'u1', 'h1'])).toBe(true);
    expect(covered(['habitNote', 'u1', 'h1'])).toBe(true);
  });

  it('does not touch another user cache entries', () => {
    expect(covered(['habits', 'u2'])).toBe(false);
    expect(covered(['habitNote', 'u2', 'h1'])).toBe(false);
    expect(covered(['history', 'u2', '2026-01-01'])).toBe(false);
  });
});

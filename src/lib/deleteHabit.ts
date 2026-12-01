/**
 * Query keys to refresh after a habit is deleted for good: its check-ins and history (own rows),
 * its private note, the group views that showed it, and my group shares. Prefixes only; the user id sits second.
 */
export function deletedHabitQueryKeys(userId: string | undefined): (readonly unknown[])[] {
  return [
    ['habits', userId ?? null],
    ['checkIns', userId ?? null],
    ['history', userId ?? null],
    ['habitHistory', userId ?? null],
    ['habitNote', userId ?? null],
    ['group'],
    ['groups'],
    ['myShares'],
  ];
}

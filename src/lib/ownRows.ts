/**
 * Personal queries must read only the signed-in user's rows. RLS lets group mates read shared
 * habits and check-ins too, so "RLS limits rows to the owner" is NOT true any more:
 * every personal read goes through `ownRows` and its cache key carries the user id.
 */
export function ownRows<Q>(query: Q, userId: string): Q {
  // Cast: the PostgREST builder's generic types are too deep to infer through a generic constraint.
  return (query as unknown as { eq: (column: string, value: string) => Q }).eq('user_id', userId);
}

/** Cache key for a personal query: the user id sits right after the name, so users never share a cache entry. */
export function ownKey<const T extends readonly unknown[]>(
  name: string,
  userId: string | undefined,
  ...rest: T
) {
  return [name, userId ?? null, ...rest] as const;
}

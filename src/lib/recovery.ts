// Password recovery state (G3 review fix, 2026-11-29). `/reset-password` shows the new-password form
// only after a real recovery: Supabase's PASSWORD_RECOVERY event, which it fires only when the reset
// link's tokens check out. A `type=recovery` in the URL alone is NOT trusted (anyone can type it);
// it only makes the screen wait for the event instead of flashing "expired".
import { useSyncExternalStore } from 'react';

export type RecoveryState = 'none' | 'pending' | 'recovery';

/** True when a URL looks like a Supabase reset link return (`type=recovery` in the hash or query). */
export function urlLooksLikeRecovery(href: string): boolean {
  const hashAt = href.indexOf('#');
  const queryAt = href.indexOf('?');
  const parts = [
    hashAt >= 0 ? href.slice(hashAt + 1) : '',
    queryAt >= 0 ? href.slice(queryAt + 1, hashAt > queryAt ? hashAt : undefined) : '',
  ];
  return parts.some((p) => new URLSearchParams(p).get('type') === 'recovery');
}

let state: RecoveryState = 'none';
const listeners = new Set<() => void>();
function set(next: RecoveryState) {
  if (state === next) return;
  state = next;
  listeners.forEach((l) => l());
}

export const recovery = {
  get: () => state,
  /** Reset link seen in the URL: wait for Supabase to confirm it. */
  expect: () => state === 'none' && set('pending'),
  /** Supabase confirmed the reset link (PASSWORD_RECOVERY). */
  confirm: () => set('recovery'),
  /** Supabase finished reading the URL without confirming: the link was bad or expired. */
  settle: () => state === 'pending' && set('none'),
  /** New password saved (or signed out): the form is closed again. */
  clear: () => set('none'),
  subscribe: (l: () => void) => {
    listeners.add(l);
    return () => listeners.delete(l);
  },
};

/** Current recovery state for `/reset-password`. */
export function useRecovery(): RecoveryState {
  return useSyncExternalStore(recovery.subscribe, recovery.get, recovery.get);
}

import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';

import type { LocalDate } from './dates';
import type { Habit } from './habits';
import { packSaved, unpackSaved } from './savedValue';

// Tiny stores (same idea as addedToast.ts) so Today and Add habit can show the groups offers
// without route params: "Share with your groups?" and "Revive? (N left)".

function store<T>() {
  let current: T | null = null;
  const listeners = new Set<() => void>();
  const set = (v: T | null) => {
    current = v;
    listeners.forEach((l) => l());
  };
  const use = () =>
    useSyncExternalStore(
      (l) => {
        listeners.add(l);
        return () => listeners.delete(l);
      },
      () => current,
      () => null,
    );
  return { set, use, get: () => current };
}

/** Where the share offer shows: on Add habit (templates) or on Today (custom habit). */
export type SharePlace = 'addHabit' | 'today';
export type ShareAsk = { habit: Habit; place: SharePlace };

const share = store<ShareAsk>();
export const askToShare = (habit: Habit, place: SharePlace) => share.set({ habit, place });
export const clearShareAsk = () => share.set(null);
export const useShareAsk = share.use;
/** Drop the offer only if it belongs to `place` (a closing screen must not drop the next one). */
export const clearShareAskAt = (place: SharePlace) => {
  if (share.get()?.place === place) share.set(null);
};

/** A late log on Today that may need a revive (the offer itself decides). */
export type ReviveAsk = { habit: Habit; date: LocalDate; id: number };

const revive = store<ReviveAsk>();
export const askToRevive = (habit: Habit, date: LocalDate) =>
  revive.set({ habit, date, id: Date.now() });
export const clearReviveAsk = () => revive.set(null);
export const useReviveAsk = revive.use;

// Native only: invite link opened while signed out keeps the code until sign-in is done.
// (Web uses nextPath.ts.) Saved as {value, savedAt}: ignored after an hour, cleared after use
// and on sign-out.

const PENDING_JOIN = 'groo.pendingJoin';

export function savePendingJoin(code: string): Promise<void> {
  return AsyncStorage.setItem(PENDING_JOIN, packSaved(code)).catch(() => undefined);
}

export function clearPendingJoin(): Promise<void> {
  return AsyncStorage.removeItem(PENDING_JOIN).catch(() => undefined);
}

export async function takePendingJoin(): Promise<string | null> {
  try {
    const raw = await AsyncStorage.getItem(PENDING_JOIN);
    if (raw) await AsyncStorage.removeItem(PENDING_JOIN);
    return unpackSaved(raw);
  } catch {
    return null;
  }
}

// Received cheers/nudges: when I last dismissed the banner. One store, so Today and Squad
// stay in sync. undefined = not read from storage yet.

const REACTIONS_SEEN = 'groo.reactionsSeenAt';
const seen = store<{ at: string | null }>();
let seenLoading = false;

function loadReactionsSeen() {
  if (seenLoading) return;
  seenLoading = true;
  AsyncStorage.getItem(REACTIONS_SEEN)
    .then((at) => {
      if (!seen.get()) seen.set({ at });
    })
    .catch(() => seen.set({ at: null }));
}

export function useReactionsSeen(): string | null | undefined {
  loadReactionsSeen();
  return seen.use()?.at;
}

export function markReactionsSeen(at: string): void {
  seen.set({ at });
  AsyncStorage.setItem(REACTIONS_SEEN, at).catch(() => undefined);
}

// "Seen" markers so a banner or celebration shows once. ----------------------------------

export async function readMarker(key: string): Promise<string | null> {
  try {
    return await AsyncStorage.getItem(`groo.${key}`);
  } catch {
    return null;
  }
}

export function writeMarker(key: string, value: string): void {
  AsyncStorage.setItem(`groo.${key}`, value).catch(() => undefined);
}

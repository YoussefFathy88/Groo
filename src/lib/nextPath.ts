// Web only: remember the page a signed-out visitor wanted (e.g. /join/<code>) across sign-in.
// localStorage, not sessionStorage: the email link usually opens in a new tab.
// Saved as {value, savedAt}: ignored after an hour, cleared after use and on sign-out.

import { packSaved, unpackSaved } from './savedValue';

const KEY = 'groo.next';
// /waitlist/confirm is public and carries a token: never keep it in storage.
const SKIP = ['/', '/welcome', '/sign-in', '/sign-up', '/reset-password', '/waitlist/confirm'];

/** Only same-site paths that are not the landing or sign-in pages. */
export function isSafeNextPath(path: string | null | undefined): path is string {
  if (!path || !path.startsWith('/') || path.startsWith('//') || path.includes('\\')) return false;
  return !SKIP.includes(path.split(/[?#]/)[0] ?? '');
}

export function saveNextPath(path: string): void {
  if (!isSafeNextPath(path)) return;
  try {
    window.localStorage.setItem(KEY, packSaved(path));
  } catch {
    // Storage blocked: the user just lands on Today after sign-in.
  }
}

/** Forget the saved path (sign-out). */
export function clearNextPath(): void {
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    // Storage blocked: nothing saved anyway.
  }
}

/** Read and clear the saved path (null when missing or older than an hour). */
export function takeNextPath(): string | null {
  try {
    const path = unpackSaved(window.localStorage.getItem(KEY));
    window.localStorage.removeItem(KEY);
    return isSafeNextPath(path) ? path : null;
  } catch {
    return null;
  }
}

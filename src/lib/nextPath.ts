// Web only: remember the page a signed-out visitor wanted (e.g. /join/<code>) across sign-in.
// localStorage, not sessionStorage: the email link usually opens in a new tab.

const KEY = 'groo.next';
const SKIP = ['/', '/welcome', '/sign-in'];

/** Only same-site paths that are not the landing or sign-in pages. */
export function isSafeNextPath(path: string | null | undefined): path is string {
  if (!path || !path.startsWith('/') || path.startsWith('//') || path.includes('\\')) return false;
  return !SKIP.includes(path.split(/[?#]/)[0] ?? '');
}

export function saveNextPath(path: string): void {
  if (!isSafeNextPath(path)) return;
  try {
    window.localStorage.setItem(KEY, path);
  } catch {
    // Storage blocked: the user just lands on Today after sign-in.
  }
}

/** Read and clear the saved path. */
export function takeNextPath(): string | null {
  try {
    const path = window.localStorage.getItem(KEY);
    window.localStorage.removeItem(KEY);
    return isSafeNextPath(path) ? path : null;
  } catch {
    return null;
  }
}

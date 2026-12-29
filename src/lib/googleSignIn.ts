// "Continue with Google": the pure rules (no network).

/** Public by design. Not set = no Google button anywhere (the off switch). Read at build time. */
export function googleClientId(): string | null {
  return process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID?.trim() || null;
}

/** Google refuses to sign people in inside these apps' own browsers. */
const IN_APP = /FBAN|FBAV|FB_IAB|Instagram|TikTok|musical_ly|BytedanceWebview|Snapchat/i;

export function isInAppBrowser(userAgent: string): boolean {
  return IN_APP.test(userAgent);
}

const hex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');

export async function sha256Hex(text: string): Promise<string> {
  return hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))));
}

/** One-time value: Google puts `hashed` inside its token, Supabase checks it against `raw`. */
export async function makeNonce(): Promise<{ raw: string; hashed: string }> {
  const raw = hex(crypto.getRandomValues(new Uint8Array(32)));
  return { raw, hashed: await sha256Hex(raw) };
}

/** Rejects with an error named "TimeoutError" when `work` takes longer than `ms`. */
export function withTimeout<T>(work: PromiseLike<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(Object.assign(new Error('Timed out'), { name: 'TimeoutError' })), ms);
    work.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

/** The `nonce` inside a Google token (not verified here: Supabase does that). Null when unreadable. */
export function tokenNonce(token: string): string | null {
  try {
    const part = (token.split('.')[1] ?? '').replace(/-/g, '+').replace(/_/g, '/');
    const nonce: unknown = JSON.parse(atob(part)).nonce;
    return typeof nonce === 'string' ? nonce : null;
  } catch {
    return null;
  }
}

// One Google attempt at a time. A newer attempt, an email login or sign-up, or leaving the page ends it,
// so a late answer can never replace a session made in the meantime.
let attempt = 0;
let handover: Promise<unknown> = Promise.resolve();

export function startGoogleAttempt() {
  const id = ++attempt;
  const isCurrent = () => id === attempt;
  return {
    isCurrent,
    end() {
      if (isCurrent()) attempt++;
    },
    /** Runs `apply` (which saves the session) only while this attempt is current; null when it is not. */
    handOver<T>(apply: () => Promise<T>): Promise<T> | null {
      if (!isCurrent()) return null;
      const work = apply();
      handover = work.catch(() => {});
      return work;
    },
  };
}

/** Call before an email login or sign-up: ends the Google attempt and lets a save already under way finish first. */
export async function endGoogleAttempt(waitMs = 12_000): Promise<void> {
  attempt++;
  await withTimeout(handover, waitMs).catch(() => {});
}

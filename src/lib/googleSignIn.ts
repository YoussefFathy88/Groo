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

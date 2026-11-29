import type { Language } from '@/i18n';

export type TurnstileProps = {
  language: Language;
  /** A fresh token, or null when it expired / was reset / failed. */
  onToken: (token: string | null) => void;
  /** The check could not run (script blocked, no site key, Cloudflare error). */
  onError: () => void;
  /** Bump this number to ask for a fresh token (tokens are single use). */
  resetKey?: number;
};

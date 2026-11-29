// WEB ONLY. Cloudflare Turnstile widget (bot check for the waitlist form).
// No npm package: loads Cloudflare's own script once, renders explicitly, managed mode with
// appearance "interaction-only" (invisible unless Cloudflare needs the person to click).
// Docs: https://developers.cloudflare.com/turnstile/get-started/client-side-rendering/
import { useEffect, useRef } from 'react';

import type { TurnstileProps } from './Turnstile.types';

const SCRIPT_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

type TurnstileApi = {
  render: (el: HTMLElement, options: Record<string, unknown>) => string;
  reset: (id: string) => void;
  remove: (id: string) => void;
};
declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

let loading: Promise<TurnstileApi> | null = null;
function loadTurnstile(): Promise<TurnstileApi> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  if (loading) return loading;
  loading = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = SCRIPT_SRC;
    script.async = true;
    script.onload = () =>
      window.turnstile ? resolve(window.turnstile) : reject(new Error('turnstile missing'));
    script.onerror = () => {
      loading = null;
      reject(new Error('turnstile script failed'));
    };
    document.head.appendChild(script);
  });
  return loading;
}

export const TURNSTILE_SITE_KEY = process.env.EXPO_PUBLIC_TURNSTILE_SITE_KEY ?? '';

export function Turnstile({ language, onToken, onError, resetKey = 0 }: TurnstileProps) {
  const box = useRef<HTMLDivElement>(null);
  const widget = useRef<string | null>(null);
  // Keep the latest callbacks without re-rendering the widget.
  const handlers = useRef({ onToken, onError });
  useEffect(() => {
    handlers.current = { onToken, onError };
  }, [onToken, onError]);

  useEffect(() => {
    let cancelled = false;
    if (!TURNSTILE_SITE_KEY) {
      handlers.current.onError();
      return;
    }
    loadTurnstile()
      .then((api) => {
        if (cancelled || !box.current) return;
        widget.current = api.render(box.current, {
          sitekey: TURNSTILE_SITE_KEY,
          action: 'waitlist',
          appearance: 'interaction-only',
          size: 'flexible',
          theme: 'light',
          language,
          callback: (token: string) => handlers.current.onToken(token),
          'expired-callback': () => handlers.current.onToken(null),
          'error-callback': () => {
            handlers.current.onToken(null);
            handlers.current.onError();
          },
        });
      })
      .catch(() => {
        if (!cancelled) handlers.current.onError();
      });
    return () => {
      cancelled = true;
      if (widget.current && window.turnstile) window.turnstile.remove(widget.current);
      widget.current = null;
    };
    // A new language renders a new widget in that language.
  }, [language]);

  // Tokens are single use: after each try the form asks for a fresh one.
  useEffect(() => {
    if (resetKey > 0 && widget.current && window.turnstile) {
      handlers.current.onToken(null);
      window.turnstile.reset(widget.current);
    }
  }, [resetKey]);

  return <div ref={box} style={{ width: '100%', minHeight: 0 }} />;
}

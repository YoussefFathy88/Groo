import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';

import { NoticeBox } from '@/components/AuthParts';
import type { GoogleButtonProps } from '@/components/GoogleButton';
import { authErrorKey } from '@/lib/auth';
import {
  googleClientId,
  isInAppBrowser,
  makeNonce,
  startGoogleAttempt,
  tokenNonce,
  withTimeout,
} from '@/lib/googleSignIn';
import { createThrowawayClient, supabase } from '@/lib/supabase';

const SCRIPT_URL = 'https://accounts.google.com/gsi/client';
const SCRIPT_MS = 8000;
const SEND_MS = 12_000;
/** A failure sooner than this removes the space; later, the space stays so the form does not jump. */
const QUICK_MS = 1000;

type GoogleId = {
  initialize(options: {
    client_id: string;
    nonce: string;
    callback: (response: { credential: string }) => void;
    ux_mode: 'popup';
    auto_select: boolean;
  }): void;
  renderButton(parent: HTMLElement, options: Record<string, string | number>): void;
};
type GoogleWindow = Window & { google?: { accounts?: { id?: GoogleId } } };

let script: Promise<GoogleId> | null = null;
let failedLoads = 0;
let exchange: ReturnType<typeof createThrowawayClient> | null = null;

/** Google's script, added once and only on the pages that show the button. A failed load can be tried again. */
function loadGoogle(): Promise<GoogleId> {
  const ready = (window as GoogleWindow).google?.accounts?.id;
  if (ready) return Promise.resolve(ready);
  script ??= new Promise<GoogleId>((resolve, reject) => {
    const tag = document.createElement('script');
    // A request that only hangs is given up too, so the next visit asks again.
    const fail = () => {
      clearTimeout(timer);
      script = null;
      failedLoads++;
      tag.remove();
      reject(new Error('Google sign-in did not load'));
    };
    const timer = setTimeout(fail, SCRIPT_MS);
    // The browser would tie a second request for the same address to the one still hanging.
    tag.src = failedLoads ? `${SCRIPT_URL}?retry=${failedLoads}` : SCRIPT_URL;
    tag.async = true;
    tag.onload = () => {
      const id = (window as GoogleWindow).google?.accounts?.id;
      if (!id) return fail();
      clearTimeout(timer);
      resolve(id);
    };
    tag.onerror = fail;
    document.head.append(tag);
  });
  return script;
}

const never = () => () => {};

/**
 * Google's own button (pop-up mode) and the "or" line above the email form. It never holds the form up:
 * no client ID, or a script that is blocked or slow, leaves only the email form. The token from Google
 * goes straight to Supabase and is never logged or stored. After success the root layout moves on.
 */
export function GoogleButton({ onUsable }: GoogleButtonProps) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language === 'en' ? 'en' : 'ar';
  const clientId = googleClientId();
  const inApp = useSyncExternalStore(never, () => isInAppBrowser(navigator.userAgent), () => false);
  const slot = useRef<HTMLDivElement>(null);
  // gone = no space at all; blank = the space stays, empty.
  const [hidden, setHidden] = useState<null | 'gone' | 'blank'>(null);
  const [busy, setBusy] = useState(false);
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const [failures, setFailures] = useState(0);

  // The attempt under way, if any. Leaving the page ends it.
  const attempt = useRef<ReturnType<typeof startGoogleAttempt> | null>(null);
  useFocusEffect(
    useCallback(
      () => () => {
        attempt.current?.end();
        attempt.current = null;
        setBusy(false);
      },
      [],
    ),
  );

  // Only the screen in front owns Google's one global setup (sign-up opens on top of sign-in).
  // A new nonce and a fresh button: on focus, on a new language and after every failure.
  useFocusEffect(
    useCallback(() => {
      const box = slot.current;
      if (!clientId || !box || isInAppBrowser(navigator.userAgent)) return;
      let live = true;
      let observer: ResizeObserver | null = null;
      const started = Date.now();

      function giveUp() {
        onUsable?.(false);
        setHidden((now) => now ?? (Date.now() - started < QUICK_MS ? 'gone' : 'blank'));
      }

      // The token is traded on a client that keeps nothing. The session reaches the app only if this
      // attempt is still the current one when the answer arrives: a late or replaced answer is dropped.
      async function signIn(token: string, nonce: string) {
        const mine = startGoogleAttempt();
        attempt.current = mine;
        setBusy(true);
        setErrorKey(null);
        let failure: string | null = null;
        try {
          exchange ??= createThrowawayClient();
          const { data, error } = await withTimeout(
            exchange.auth.signInWithIdToken({ provider: 'google', token, nonce }),
            SEND_MS,
          );
          if (error || !data.session) failure = authErrorKey(error);
          else {
            const { access_token, refresh_token } = data.session;
            const saved = mine.handOver(() => supabase.auth.setSession({ access_token, refresh_token }));
            // Success: the session listener moves on; the button stays busy until it does.
            if (saved) {
              const result = await saved;
              if (!result.error) return;
              failure = authErrorKey(result.error);
            }
          }
        } catch (error) {
          failure = (error as Error).name === 'TimeoutError' ? 'signIn.errors.offline' : 'signIn.errors.generic';
        }
        // Replaced by an email login, a newer try or leaving the page: nothing to say.
        if (mine.isCurrent()) setErrorKey(failure);
        mine.end();
        if (attempt.current !== mine) return;
        attempt.current = null;
        setBusy(false);
        setFailures((count) => count + 1);
      }

      async function show(element: HTMLDivElement, id: string) {
        const [google, nonce] = await Promise.all([loadGoogle(), makeNonce()]);
        if (!live) return;
        let used = false;
        google.initialize({
          client_id: id,
          nonce: nonce.hashed,
          callback: ({ credential }) => {
            // Only while this button owns the page, once, and only for the nonce it asked for (a pop-up
            // opened on another page and finished later answers with that page's nonce).
            if (!live || used || tokenNonce(credential) !== nonce.hashed) return;
            used = true;
            void signIn(credential, nonce.raw);
          },
          ux_mode: 'popup',
          auto_select: false,
        });
        let width = 0;
        const draw = () => {
          // No width = not on screen right now (signing in, or covered): wait, this is not a failure.
          if (!element.clientWidth) return;
          // Google takes a fixed width, 200 to 400.
          const fits = Math.min(400, Math.max(200, element.clientWidth));
          if (fits === width) return;
          width = fits;
          element.replaceChildren();
          google.renderButton(element, {
            type: 'standard',
            theme: 'outline',
            size: 'large',
            shape: 'pill',
            text: 'continue_with',
            width,
            locale: lang,
          });
          if (!element.childElementCount) return giveUp();
          setHidden(null);
          onUsable?.(true);
        };
        observer = new ResizeObserver(draw);
        observer.observe(element);
        draw();
      }

      show(box, clientId).catch(() => {
        if (live) giveUp();
      });
      return () => {
        live = false;
        observer?.disconnect();
        box.replaceChildren();
        onUsable?.(false);
      };
      // `failures` is here only to run this again after a failed try.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [clientId, lang, failures, onUsable]),
  );

  if (!clientId || hidden === 'gone') return null;
  return (
    <div className="flex flex-col gap-3" style={hidden === 'blank' ? { visibility: 'hidden' } : undefined}>
      {inApp ? (
        <p className="m-0 text-center font-semibold text-base text-muted">{t('google.inApp')}</p>
      ) : (
        <>
          {/* The height is kept while Google loads, so the form does not jump. */}
          <div ref={slot} style={{ display: busy ? 'none' : 'flex', justifyContent: 'center', minHeight: 44 }} />
          <p
            role="status"
            className={busy ? 'm-0 flex min-h-11 items-center justify-center font-bold text-base text-muted' : 'sr-only'}
          >
            {busy ? t('signIn.signingIn') : ''}
          </p>
          {errorKey ? <NoticeBox text={t(errorKey)} /> : null}
        </>
      )}
      <div className="flex items-center gap-3">
        <span aria-hidden="true" className="h-0.5 flex-1 bg-line" />
        <span className="font-bold text-sm text-muted">{t('google.or')}</span>
        <span aria-hidden="true" className="h-0.5 flex-1 bg-line" />
      </div>
    </div>
  );
}

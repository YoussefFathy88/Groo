import { Platform } from 'react-native';

import { scrubSensitive } from './scrubSensitive';

/**
 * Crash reports (G2, Sentry free plan). Off unless EXPO_PUBLIC_SENTRY_DSN is set.
 * No session replay, no tracing, no default PII, and every email and auth token is stripped before sending
 * [Official: docs.sentry.io/platforms/react-native/guides/expo/].
 *
 * The SDK is loaded with a dynamic import, so on web it is a separate chunk (~250 KB gzip)
 * that is only downloaded when a DSN is set. Errors are caught by Sentry's global handlers
 * once init has run (no Sentry.wrap error boundary, which would need a static import).
 */
const dsn = process.env.EXPO_PUBLIC_SENTRY_DSN?.trim();
// The static web export renders pages in Node: never report from there.
const isServer = Platform.OS === 'web' && typeof window === 'undefined';

export const sentryEnabled = !!dsn && !isServer;

/** Starts Sentry once, only when a DSN is set. Safe to call more than once. */
let started = false;
export function startSentry() {
  if (!sentryEnabled || started) return;
  started = true;
  void import('@sentry/react-native')
    .then((Sentry) => {
      Sentry.init({
        dsn,
        sendDefaultPii: false,
        tracesSampleRate: 0,
        replaysSessionSampleRate: 0,
        replaysOnErrorSampleRate: 0,
        enableLogs: false,
        beforeSend: (event) => scrubSensitive(event),
        beforeBreadcrumb: (crumb) => scrubSensitive(crumb),
      });
    })
    .catch(() => {
      // Crash reporting is best effort: the app runs the same without it.
    });
}

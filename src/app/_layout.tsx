import '../global.css';
import '../i18n';

import {
  BalooBhaijaan2_500Medium,
  BalooBhaijaan2_600SemiBold,
  BalooBhaijaan2_700Bold,
  BalooBhaijaan2_800ExtraBold,
  useFonts,
} from '@expo-google-fonts/baloo-bhaijaan-2';
import { QueryClientProvider } from '@tanstack/react-query';
import { router, Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';

import { clearPendingJoin } from '@/lib/groupPrompts';
import { clearNextPath, saveNextPath, takeNextPath } from '@/lib/nextPath';
import { queryClient } from '@/lib/queryClient';
import { startSentry } from '@/lib/sentry';
import { useSession } from '@/lib/useSession';

startSentry();
void SplashScreen.preventAutoHideAsync();

const IS_WEB = Platform.OS === 'web';
const ENTRY_PATH = IS_WEB && typeof window !== 'undefined' ? window.location.pathname : '/';
/** The deep link to return to after sign-in, with its query (the OAuth consent page needs ?authorization_id). */
const ENTRY_URL =
  IS_WEB && typeof window !== 'undefined' ? ENTRY_PATH + window.location.search : '/';
/** Web only: a signed-out visit to the site root shows the landing page. Deep links (/join/...) still go to sign-in. Computed once. */
const LANDS_ON_WELCOME =
  IS_WEB && (typeof window === 'undefined' || ENTRY_PATH === '/' || ENTRY_PATH === '');

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    BalooBhaijaan2_500Medium,
    BalooBhaijaan2_600SemiBold,
    BalooBhaijaan2_700Bold,
    BalooBhaijaan2_800ExtraBold,
  });
  const session = useSession();
  const ready = (fontsLoaded || fontError !== null) && session.status !== 'loading';

  useEffect(() => {
    if (ready) void SplashScreen.hideAsync();
  }, [ready]);

  // Never show one user's cached data (or a saved invite) to the next user on this device.
  const hadSession = useRef(false);
  useEffect(() => {
    if (session.status === 'signedOut') {
      queryClient.clear();
      if (hadSession.current) void clearPendingJoin();
      hadSession.current = false;
    } else if (session.status === 'signedIn') hadSession.current = true;
  }, [session.status]);

  // Web: remember a deep link across sign-in and return to it after. Signing out returns to the landing page.
  const wasSignedIn = useRef(false);
  useEffect(() => {
    if (!IS_WEB) return;
    if (session.status === 'signedOut') {
      if (wasSignedIn.current) {
        // Signing out forgets any saved link, so the next person doesn't land in it.
        wasSignedIn.current = false;
        clearNextPath();
        router.replace('/welcome');
      } else saveNextPath(ENTRY_URL);
    } else if (session.status === 'signedIn') {
      wasSignedIn.current = true;
      const next = takeNextPath();
      if (next) router.replace(next as never);
    }
  }, [session.status]);

  // Wait for the font (no fallback flash) and the saved session (no sign-in flash).
  if (!ready) return null;

  const signedIn = session.status === 'signedIn';
  return (
    <QueryClientProvider client={queryClient}>
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Protected guard={signedIn}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="habit/[id]" />
          <Stack.Screen name="progress" />
          {/* Admin dashboard: the screen itself shows "Not found" to non-admins. */}
          <Stack.Screen name="admin" />
          <Stack.Screen
            name="add-habit"
            options={{ presentation: 'transparentModal', animation: 'fade' }}
          />
        </Stack.Protected>
        <Stack.Protected guard={!signedIn}>
          {/* First screen of this group is where signed-out users land: the landing page on web "/", sign-in for deep links and native. */}
          {LANDS_ON_WELCOME ? <Stack.Screen name="welcome" /> : null}
          <Stack.Screen name="sign-in" />
          <Stack.Screen name="sign-up" />
          {LANDS_ON_WELCOME ? null : <Stack.Screen name="welcome" />}
        </Stack.Protected>
        {/* Invite links work signed in or out (signed out: sign in first, then join). */}
        <Stack.Screen name="join/[code]" />
        {/* OAuth consent for Claude / ChatGPT (MCP). Signed out: sign in first, then back here. */}
        <Stack.Screen name="oauth/consent" />
        {/* Reset email link: form only after a confirmed recovery (recovery.ts); otherwise gentle "link expired". */}
        <Stack.Screen name="reset-password" />
        {/* Waitlist email confirmation: public, signed in or out. */}
        <Stack.Screen name="waitlist/confirm" />
      </Stack>
    </QueryClientProvider>
  );
}

import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import { Platform } from 'react-native';

import { recovery, urlLooksLikeRecovery } from './recovery';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_KEY;

if (!url || !key) {
  throw new Error('Missing EXPO_PUBLIC_SUPABASE_URL or EXPO_PUBLIC_SUPABASE_KEY (see .env).');
}

const isWeb = Platform.OS === 'web';
// The static web export renders pages in Node, where there is no browser storage.
const isServer = isWeb && typeof window === 'undefined';

// Read the URL before Supabase clears its hash: a reset link makes /reset-password wait for
// Supabase's verdict instead of flashing "expired" (see recovery.ts).
if (isWeb && !isServer && urlLooksLikeRecovery(window.location.href)) recovery.expect();

export const supabase = createClient(url, key, {
  auth: {
    storage: isServer ? undefined : AsyncStorage,
    autoRefreshToken: !isServer,
    persistSession: !isServer,
    // Web sign-in (Google) returns to the site with the session in the URL.
    detectSessionInUrl: isWeb && !isServer,
  },
});

/**
 * A client that keeps nothing: it can trade a Google token for a session without signing anyone in.
 * The caller decides whether that session is handed to `supabase`.
 */
export function createThrowawayClient() {
  return createClient(url!, key!, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'groo.google.throwaway' },
  });
}

// Registered right away so Supabase's one-time PASSWORD_RECOVERY event (fired once the reset
// link's tokens check out) is never missed, whichever screen mounts first.
if (!isServer) {
  supabase.auth.onAuthStateChange((event) => {
    if (event === 'PASSWORD_RECOVERY') recovery.confirm();
    else if (event === 'SIGNED_OUT') recovery.clear();
  });
  // PASSWORD_RECOVERY fires in a timeout right after Supabase reads the URL; give it a moment.
  void supabase.auth.getSession().finally(() => setTimeout(() => recovery.settle(), 500));
}

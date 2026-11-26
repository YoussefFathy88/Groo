import { router } from 'expo-router';
import { useEffect } from 'react';
import { Platform } from 'react-native';

import { takePendingJoin } from './groupPrompts';

/**
 * Native only: after sign-in, reopen an invite link that was opened while signed out.
 * The join screen does the one join_group call and shows any error. Web uses nextPath.ts.
 */
export function usePendingJoin() {
  useEffect(() => {
    if (Platform.OS === 'web') return;
    let alive = true;
    void takePendingJoin().then((code) => {
      if (alive && code) router.navigate({ pathname: '/join/[code]', params: { code } });
    });
    return () => {
      alive = false;
    };
  }, []);
}

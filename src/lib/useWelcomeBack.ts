import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';

import type { LocalDate } from './dates';

const KEY = 'groo.welcomeBack.dismissedOn';

/**
 * The local day the welcome-back card was last closed (or used up by the comeback log).
 * `loaded` is false until storage was read, so the card never flashes in and out.
 */
export function useWelcomeDismissal() {
  const [dismissedOn, setDismissedOn] = useState<LocalDate | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let alive = true;
    AsyncStorage.getItem(KEY)
      .then((v) => alive && setDismissedOn(v))
      .catch(() => undefined)
      .finally(() => alive && setLoaded(true));
    return () => {
      alive = false;
    };
  }, []);

  const dismiss = (day: LocalDate) => {
    setDismissedOn(day);
    AsyncStorage.setItem(KEY, day).catch(() => undefined);
  };

  return { dismissedOn, loaded, dismiss };
}

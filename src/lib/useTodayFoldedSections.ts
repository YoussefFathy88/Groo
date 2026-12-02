import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';

import type { LocalDate } from './dates';
import { parseDayFolded, saveDayFolded, toggleFolded } from './taskCategories';
import { useUserId } from './useUserId';

/**
 * The folded category sections on the Today screen, per user on this device, for one local day
 * only: a new day starts all open (the saved date no longer matches). One key per user, so old
 * days never pile up. Separate from the Tasks tab's folds. Storage problems = nothing folded.
 */
export function useTodayFoldedSections(today: LocalDate) {
  const userId = useUserId();
  const key = userId ? `groo.today.folded.${userId}` : null;
  // Kept with the key + day it belongs to, so another user or a new day never sees old folds.
  const scope = key ? `${key}|${today}` : null;
  const [state, setState] = useState<{ scope: string | null; list: string[] }>({
    scope: null,
    list: [],
  });
  const folded = state.scope === scope ? state.list : [];

  useEffect(() => {
    let alive = true;
    if (!key || !scope) return;
    AsyncStorage.getItem(key)
      .then((raw) => {
        if (alive) setState({ scope, list: parseDayFolded(raw, today) });
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [key, scope, today]);

  const toggle = (section: string) => {
    const next = toggleFolded(folded, section);
    setState({ scope, list: next });
    if (key) AsyncStorage.setItem(key, saveDayFolded(today, next)).catch(() => undefined);
  };

  return { folded, toggle };
}

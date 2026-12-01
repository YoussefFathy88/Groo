import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';

import { parseFolded, toggleFolded } from './taskCategories';
import { useUserId } from './useUserId';

/**
 * The folded category sections on the Tasks tab, remembered per user on this device.
 * Storage problems just mean nothing is folded.
 */
export function useFoldedSections() {
  const userId = useUserId();
  const key = userId ? `groo.tasks.folded.${userId}` : null;
  // Kept with the key it belongs to, so another user never sees the last user's folds.
  const [state, setState] = useState<{ key: string | null; list: string[] }>({
    key: null,
    list: [],
  });
  const folded = state.key === key ? state.list : [];

  useEffect(() => {
    let alive = true;
    if (!key) return;
    AsyncStorage.getItem(key)
      .then((raw) => {
        if (alive) setState({ key, list: parseFolded(raw) });
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [key]);

  const toggle = (section: string) => {
    const next = toggleFolded(folded, section);
    setState({ key, list: next });
    if (key) AsyncStorage.setItem(key, JSON.stringify(next)).catch(() => undefined);
  };

  return { folded, toggle };
}

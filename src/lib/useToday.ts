import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { type LocalDate, toLocalDate } from './dates';

/** The phone's current IANA timezone (decided: check-ins use the phone's timezone). */
export function deviceTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

export function currentLocalDate(): LocalDate {
  return toLocalDate(new Date(), deviceTimeZone());
}

const CHECK_EVERY_MS = 30_000;

/** Today's local date. Rolls over at local midnight while the app stays open, and on return to the app. */
export function useToday(): LocalDate {
  const [today, setToday] = useState(currentLocalDate);

  useEffect(() => {
    const refresh = () => setToday(currentLocalDate());
    const id = setInterval(refresh, CHECK_EVERY_MS);
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') refresh();
    });
    return () => {
      clearInterval(id);
      sub.remove();
    };
  }, []);

  return today;
}

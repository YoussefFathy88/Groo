import { useEffect } from 'react';
import { AppState } from 'react-native';

import { supabase } from './supabase';
import { deviceTimeZone } from './useToday';

/**
 * Keep profiles.timezone equal to the phone's timezone (decided 2026-11-22).
 * The DB uses it to mark late logs and to block future dates. No-op when unchanged.
 */
async function syncTimezone() {
  const { data } = await supabase.auth.getSession();
  const uid = data.session?.user.id;
  if (!uid) return;
  const tz = deviceTimeZone();
  // Errors are ignored: the next app start tries again, and logging still works.
  await supabase.from('profiles').update({ timezone: tz }).eq('id', uid).neq('timezone', tz);
}

export function useTimezoneSync() {
  useEffect(() => {
    void syncTimezone();
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') void syncTimezone();
    });
    return () => sub.remove();
  }, []);
}

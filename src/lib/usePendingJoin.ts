import { router } from 'expo-router';
import { useEffect } from 'react';

import { takePendingJoin } from './groupPrompts';
import { useJoinGroup } from './useGroups';

/** After sign-in: finish an invite link that was opened while signed out, then open the group. */
export function usePendingJoin() {
  const { mutate } = useJoinGroup();
  useEffect(() => {
    let alive = true;
    void takePendingJoin().then((code) => {
      if (!alive || !code) return;
      mutate(code, {
        onSuccess: (id) => router.navigate({ pathname: '/groups', params: { group: id } }),
        // A wrong or full code: open Squad, where joining by code shows a friendly message.
        onError: () => router.navigate('/groups'),
      });
    });
    return () => {
      alive = false;
    };
  }, [mutate]);
}

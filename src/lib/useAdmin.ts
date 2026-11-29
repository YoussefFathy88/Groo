import { useQuery } from '@tanstack/react-query';

import type { AdminMetrics } from './adminMetrics';
import { supabase } from './supabase';
import { useSession } from './useSession';

/** True only for admin accounts (public.is_admin()). Any error counts as "not admin". */
export function useIsAdmin() {
  const session = useSession();
  const uid = session.status === 'signedIn' ? session.session.user.id : undefined;
  return useQuery({
    queryKey: ['is-admin', uid],
    enabled: !!uid,
    staleTime: 5 * 60 * 1000,
    queryFn: async (): Promise<boolean> => {
      const { data, error } = await supabase.rpc('is_admin');
      if (error) return false;
      return data === true;
    },
  });
}

/** Aggregate numbers for the admin dashboard. Only runs for admins. */
export function useAdminMetrics(enabled: boolean) {
  return useQuery({
    queryKey: ['admin-metrics'],
    enabled,
    queryFn: async (): Promise<AdminMetrics> => {
      const { data, error } = await supabase.rpc('admin_metrics');
      if (error) throw error;
      return data as AdminMetrics;
    },
  });
}

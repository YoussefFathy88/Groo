import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { supabase } from './supabase';
import { useSession } from './useSession';

/** reminder_time: local HH:MM:SS in 15-minute steps, null = reminder off. */
export type Profile = { display_name: string; avatar: string; locale: string; reminder_time: string | null };

export const PROFILE_KEY = ['profile'] as const;
const COLUMNS = 'display_name, avatar, locale, reminder_time';

/** The signed-in user's profile (name + avatar key). RLS limits it to their own row. */
export function useProfile() {
  const session = useSession();
  const uid = session.status === 'signedIn' ? session.session.user.id : undefined;
  return useQuery({
    queryKey: [...PROFILE_KEY, uid],
    enabled: !!uid,
    queryFn: async (): Promise<Profile> => {
      const { data, error } = await supabase.from('profiles').select(COLUMNS).eq('id', uid!).single();
      if (error) throw error;
      return data;
    },
  });
}

/** Save name and/or avatar. Shows at once (optimistic), rolls back if the save fails. */
export function useUpdateProfile() {
  const qc = useQueryClient();
  const session = useSession();
  const uid = session.status === 'signedIn' ? session.session.user.id : undefined;
  const key = [...PROFILE_KEY, uid];
  return useMutation({
    mutationFn: async (patch: Partial<Pick<Profile, 'display_name' | 'avatar' | 'locale' | 'reminder_time'>>) => {
      const { error } = await supabase.from('profiles').update(patch).eq('id', uid!);
      if (error) throw error;
    },
    onMutate: async (patch) => {
      await qc.cancelQueries({ queryKey: key });
      const previous = qc.getQueryData<Profile>(key);
      if (previous) qc.setQueryData<Profile>(key, { ...previous, ...patch });
      return { previous };
    },
    onError: (_err, _patch, ctx) => {
      if (ctx?.previous) qc.setQueryData(key, ctx.previous);
    },
    onSettled: () => qc.invalidateQueries({ queryKey: key }),
  });
}

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { Habit, HabitInsert } from './habits';
import { ownKey, ownRows } from './ownRows';
import { supabase } from './supabase';
import { useUserId } from './useUserId';

export const HABITS_PREFIX = ['habits'] as const;
export const habitsKey = (userId: string | undefined) => ownKey('habits', userId);

const COLUMNS = 'id, name, icon, daily_target, category_key, rest_days_per_week, created_at';

/** The signed-in user's own active habits, oldest first (never group mates' shared habits). */
export function useHabits() {
  const userId = useUserId();
  return useQuery({
    queryKey: habitsKey(userId),
    enabled: !!userId,
    queryFn: async (): Promise<Habit[]> => {
      const { data, error } = await ownRows(supabase.from('habits').select(COLUMNS), userId!)
        .is('archived_at', null)
        .order('created_at', { ascending: true });
      if (error) throw error;
      return data;
    },
  });
}

/** Add a habit. Shows it at once (optimistic) and rolls back if the save fails. */
export function useAddHabit() {
  const qc = useQueryClient();
  const HABITS_KEY = habitsKey(useUserId());
  return useMutation({
    mutationFn: async (input: HabitInsert): Promise<Habit> => {
      const { data, error } = await supabase.from('habits').insert(input).select(COLUMNS).single();
      if (error) throw error;
      return data;
    },
    onMutate: async (input) => {
      await qc.cancelQueries({ queryKey: HABITS_KEY });
      const previous = qc.getQueryData<Habit[]>(HABITS_KEY);
      const temp: Habit = {
        ...input,
        id: `temp-${Date.now()}`,
        rest_days_per_week: 1,
        created_at: new Date().toISOString(),
      };
      qc.setQueryData<Habit[]>(HABITS_KEY, (old) => [...(old ?? []), temp]);
      return { previous };
    },
    onError: (_err, _input, ctx) => {
      qc.setQueryData(HABITS_KEY, ctx?.previous);
    },
    onSettled: () => qc.invalidateQueries({ queryKey: HABITS_KEY }),
  });
}

export type SaveErrorKey = 'addHabit.errors.offline' | 'addHabit.errors.generic';

/** Friendly i18n key for a failed save. Never shows raw server text. */
export function saveErrorKey(error: unknown): SaveErrorKey {
  // Supabase errors are plain objects with a message, not Error instances.
  const msg =
    typeof error === 'object' && error !== null && 'message' in error ? String(error.message) : '';
  return /fetch|network/i.test(msg) ? 'addHabit.errors.offline' : 'addHabit.errors.generic';
}

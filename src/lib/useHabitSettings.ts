import { useMutation, useQueryClient } from '@tanstack/react-query';

import type { Habit } from './habits';
import { HABITS_KEY } from './useHabits';
import { supabase } from './supabase';

/** Columns the client may update on a habit (column grants in the personal_core migration). */
export type HabitPatch = Partial<Pick<Habit, 'name' | 'daily_target' | 'rest_days_per_week'>>;

/** Save changes to one habit's settings. Shows at once, rolls back if the save fails. */
export function useUpdateHabit({ onError }: { onError?: (error: unknown) => void } = {}) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, patch }: { id: string; patch: HabitPatch }) => {
      const { error } = await supabase.from('habits').update(patch).eq('id', id);
      if (error) throw error;
    },
    onMutate: async ({ id, patch }) => {
      await qc.cancelQueries({ queryKey: HABITS_KEY });
      const previous = qc.getQueryData<Habit[]>(HABITS_KEY);
      qc.setQueryData<Habit[]>(HABITS_KEY, (old) =>
        old?.map((h) => (h.id === id ? { ...h, ...patch } : h)),
      );
      return { previous };
    },
    onError: (error, _input, ctx) => {
      qc.setQueryData(HABITS_KEY, ctx?.previous);
      onError?.(error);
    },
    onSettled: () => qc.invalidateQueries({ queryKey: HABITS_KEY }),
  });
}

/** Archive a habit: it leaves Today, its check-ins (and points) stay. */
export function useArchiveHabit({ onError }: { onError?: (error: unknown) => void } = {}) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from('habits')
        .update({ archived_at: new Date().toISOString() })
        .eq('id', id);
      if (error) throw error;
    },
    onMutate: async (id) => {
      await qc.cancelQueries({ queryKey: HABITS_KEY });
      const previous = qc.getQueryData<Habit[]>(HABITS_KEY);
      qc.setQueryData<Habit[]>(HABITS_KEY, (old) => old?.filter((h) => h.id !== id));
      return { previous };
    },
    onError: (error, _id, ctx) => {
      qc.setQueryData(HABITS_KEY, ctx?.previous);
      onError?.(error);
    },
    onSettled: () => qc.invalidateQueries({ queryKey: HABITS_KEY }),
  });
}

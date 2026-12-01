import { useMutation, useQueryClient } from '@tanstack/react-query';

import type { Habit } from './habits';
import { deletedHabitQueryKeys } from './deleteHabit';
import { habitsKey } from './useHabits';
import { useUserId } from './useUserId';
import { supabase } from './supabase';

/** Columns the client may update on a habit (column grants in the personal_core migration). */
export type HabitPatch = Partial<Pick<Habit, 'name' | 'daily_target' | 'rest_days_per_week'>>;

/** Save changes to one habit's settings. Shows at once, rolls back if the save fails. */
export function useUpdateHabit({ onError }: { onError?: (error: unknown) => void } = {}) {
  const qc = useQueryClient();
  const HABITS_KEY = habitsKey(useUserId());
  return useMutation({
    mutationKey: ['updateHabit'],
    // Saves go one after another, never in parallel.
    scope: { id: 'updateHabit' },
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
    onSettled: () => {
      // Refetch once the last pending save is done, so fast taps don't flicker.
      if (qc.isMutating({ mutationKey: ['updateHabit'] }) <= 1) {
        void qc.invalidateQueries({ queryKey: HABITS_KEY });
      }
    },
  });
}

/**
 * Delete a habit for good (decided 2026-12-01, 4A): its check-ins, group shares and group habits
 * go with it (cascade in the database). Not optimistic: the screen waits for the delete, so a
 * failure can stay and show the error. Habits archived earlier stay hidden (queries unchanged).
 */
export function useDeleteHabit({ onError }: { onError?: (error: unknown) => void } = {}) {
  const qc = useQueryClient();
  const userId = useUserId();
  const HABITS_KEY = habitsKey(userId);
  return useMutation({
    mutationFn: async (id: string) => {
      const { data, error } = await supabase.from('habits').delete().eq('id', id).select('id');
      if (error) throw error;
      // RLS hides rows you may not change: zero rows back means nothing was deleted.
      if (!data || data.length === 0) throw new Error('not deleted');
    },
    onError: (error) => onError?.(error),
    onSuccess: (_data, id) => {
      qc.setQueryData<Habit[]>(HABITS_KEY, (old) => old?.filter((h) => h.id !== id));
      void Promise.all(
        deletedHabitQueryKeys(userId).map((queryKey) => qc.invalidateQueries({ queryKey })),
      );
    },
  });
}

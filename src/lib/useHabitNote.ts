import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { ownKey, ownRows } from './ownRows';
import { supabase } from './supabase';
import { useUserId } from './useUserId';

// Habit notes (1A, 2026-12-01) live in their own owner-only table (public.habit_notes), never on
// habits, because friends can read habits shared with them. One row per habit; no note = no row.

export const habitNoteKey = (userId: string | undefined, habitId: string | undefined) =>
  ownKey('habitNote', userId, habitId ?? null);

/** The signed-in user's note on one habit (null = no note). */
export function useHabitNote(habitId: string | undefined) {
  const userId = useUserId();
  return useQuery({
    queryKey: habitNoteKey(userId, habitId),
    enabled: !!userId && !!habitId && !habitId.startsWith('temp-'),
    queryFn: async (): Promise<string | null> => {
      const { data, error } = await ownRows(
        supabase.from('habit_notes').select('note').eq('habit_id', habitId!),
        userId!,
      ).maybeSingle();
      if (error) throw error;
      return data?.note ?? null;
    },
  });
}

type SaveNote = { habitId: string; note: string | null };

/** Save (upsert) or clear (delete) a habit's note, already cleaned. Optimistic, rolls back on error. */
export function useSaveHabitNote({ onError }: { onError?: (error: unknown) => void } = {}) {
  const qc = useQueryClient();
  const userId = useUserId();
  return useMutation({
    scope: { id: 'habitNote' },
    mutationFn: async ({ habitId, note }: SaveNote) => {
      if (note === null) {
        const { error } = await supabase.from('habit_notes').delete().eq('habit_id', habitId);
        if (error) throw error;
        return;
      }
      const { error } = await supabase
        .from('habit_notes')
        .upsert(
          { habit_id: habitId, note, updated_at: new Date().toISOString() },
          { onConflict: 'habit_id' },
        );
      if (error) throw error;
    },
    onMutate: async ({ habitId, note }: SaveNote) => {
      const key = habitNoteKey(userId, habitId);
      await qc.cancelQueries({ queryKey: key });
      const before = qc.getQueryData<string | null>(key) ?? null;
      qc.setQueryData<string | null>(key, note);
      return { key, before };
    },
    onError: (error, _v, ctx) => {
      if (ctx) qc.setQueryData<string | null>(ctx.key, ctx.before);
      onError?.(error);
    },
    onSettled: (_d, _e, { habitId }) => {
      void qc.invalidateQueries({ queryKey: habitNoteKey(userId, habitId) });
    },
  });
}

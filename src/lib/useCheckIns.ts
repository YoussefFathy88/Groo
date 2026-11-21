import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { LocalDate } from './dates';
import { type DayCheckIn, withCount } from './logging';
import { supabase } from './supabase';

export const checkInsKey = (date: LocalDate) => ['checkIns', date] as const;

/** The signed-in user's check-ins for one local day. RLS limits rows to the owner. */
export function useCheckIns(date: LocalDate) {
  return useQuery({
    queryKey: checkInsKey(date),
    queryFn: async (): Promise<DayCheckIn[]> => {
      const { data, error } = await supabase
        .from('check_ins')
        .select('habit_id, count')
        .eq('local_date', date);
      if (error) throw error;
      return data;
    },
  });
}

export type SetCountInput = { habitId: string; date: LocalDate; count: number };

const UNIQUE_VIOLATION = '23505';

/**
 * Save one habit's count for one day. 0 deletes the row. The DB sets logged_on / is_late.
 * Only `count` is updatable (column grants), so we update by (habit_id, local_date) and insert if missing.
 */
async function saveCount({ habitId, date, count }: SetCountInput): Promise<void> {
  if (count === 0) {
    const { error } = await supabase
      .from('check_ins')
      .delete()
      .eq('habit_id', habitId)
      .eq('local_date', date);
    if (error) throw error;
    return;
  }
  const update = () =>
    supabase
      .from('check_ins')
      .update({ count })
      .eq('habit_id', habitId)
      .eq('local_date', date)
      .select('id');
  const first = await update();
  if (first.error) throw first.error;
  if (first.data.length > 0) return;

  const inserted = await supabase
    .from('check_ins')
    .insert({ habit_id: habitId, local_date: date, count });
  if (!inserted.error) return;
  if (inserted.error.code !== UNIQUE_VIOLATION) throw inserted.error;
  // Another device created the row a moment ago: set the count on it.
  const again = await update();
  if (again.error) throw again.error;
}

/** Set a count with optimistic UI: the card changes at once and rolls back if the save fails. */
export function useSetCount({ onError }: { onError?: (error: unknown) => void } = {}) {
  const qc = useQueryClient();
  return useMutation({
    mutationKey: ['setCount'],
    mutationFn: saveCount,
    // Taps on the same card are saved in order, never in parallel.
    scope: { id: 'setCount' },
    onMutate: async (input) => {
      const key = checkInsKey(input.date);
      await qc.cancelQueries({ queryKey: key });
      const previous = qc.getQueryData<DayCheckIn[]>(key);
      qc.setQueryData<DayCheckIn[]>(key, (old) => withCount(old ?? [], input.habitId, input.count));
      return { previous };
    },
    onError: (error, input, ctx) => {
      qc.setQueryData(checkInsKey(input.date), ctx?.previous);
      onError?.(error);
    },
    onSettled: (_data, _error, input) => {
      // Refetch once the last pending save is done, so fast taps don't flicker.
      if (qc.isMutating({ mutationKey: ['setCount'] }) <= 1) {
        void qc.invalidateQueries({ queryKey: checkInsKey(input.date) });
      }
    },
  });
}

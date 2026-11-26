import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { LocalDate } from './dates';
import { historyStart, type HistoryRow, withHistoryCount } from './history';
import { type DayCheckIn, withCount } from './logging';
import { supabase } from './supabase';
import { currentLocalDate } from './useToday';

export const checkInsKey = (date: LocalDate) => ['checkIns', date] as const;
const HISTORY_KEY = ['history'] as const;
export const historyKey = (from: LocalDate) => [...HISTORY_KEY, from] as const;

/** PostgREST returns at most 1000 rows per request (Supabase default), so the history is read in pages. */
const PAGE = 1000;

/**
 * The signed-in user's check-ins for the last 400 local days (streaks, points, welcome back).
 * One query (paged by 1000 rows), cached. RLS limits rows to the owner.
 * At midnight the key moves one day: the previous history stays on screen until the new one loads.
 */
export function useHistory(today: LocalDate) {
  const from = historyStart(today);
  return useQuery({
    queryKey: historyKey(from),
    placeholderData: keepPreviousData,
    queryFn: async ({ signal }): Promise<HistoryRow[]> => {
      const rows: HistoryRow[] = [];
      for (let offset = 0; ; offset += PAGE) {
        const { data, error } = await supabase
          .from('check_ins')
          .select('habit_id, local_date, count, logged_on')
          .gte('local_date', from)
          .order('local_date', { ascending: true })
          .order('id', { ascending: true })
          .range(offset, offset + PAGE - 1)
          .abortSignal(signal);
        if (error) throw error;
        rows.push(...data);
        if (data.length < PAGE) return rows;
      }
    },
  });
}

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
      await Promise.all([
        qc.cancelQueries({ queryKey: key }),
        qc.cancelQueries({ queryKey: HISTORY_KEY }),
      ]);
      const previous = qc.getQueryData<DayCheckIn[]>(key);
      const previousHistory = qc.getQueriesData<HistoryRow[]>({ queryKey: HISTORY_KEY });
      qc.setQueryData<DayCheckIn[]>(key, (old) => withCount(old ?? [], input.habitId, input.count));
      const today = currentLocalDate();
      qc.setQueriesData<HistoryRow[]>({ queryKey: HISTORY_KEY }, (old) =>
        old ? withHistoryCount(old, input.habitId, input.date, input.count, today) : old,
      );
      return { previous, previousHistory };
    },
    onError: (error, input, ctx) => {
      qc.setQueryData(checkInsKey(input.date), ctx?.previous);
      for (const [k, data] of ctx?.previousHistory ?? []) qc.setQueryData(k, data);
      onError?.(error);
    },
    onSettled: (_data, _error, input) => {
      // Refetch once the last pending save is done, so fast taps don't flicker.
      if (qc.isMutating({ mutationKey: ['setCount'] }) <= 1) {
        void qc.invalidateQueries({ queryKey: checkInsKey(input.date) });
        void qc.invalidateQueries({ queryKey: HISTORY_KEY });
        // Shared habits show in group views (unified logging).
        void qc.invalidateQueries({ queryKey: ['group'] });
      }
    },
  });
}

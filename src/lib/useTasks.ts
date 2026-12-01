import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { ownKey, ownRows } from './ownRows';
import { supabase } from './supabase';
import {
  DONE_DAYS,
  newTaskId,
  patchTask,
  shouldRetryWithoutCategory,
  type Task,
  withoutTask,
  withTask,
} from './tasks';
import { useUserId } from './useUserId';

export const tasksKey = (userId: string | undefined) => ownKey('tasks', userId);

const COLUMNS = 'id, title, due_date, done_at, note, remind_at, category_id, created_at';
const MS_PER_DAY = 86_400_000;

/**
 * The signed-in user's tasks: every open one + the ones done in the last ~30 days.
 * One cached list shared by Today and the Tasks tab. Filtered by user id like every personal query.
 */
export function useTasks() {
  const userId = useUserId();
  return useQuery({
    queryKey: tasksKey(userId),
    enabled: !!userId,
    queryFn: async (): Promise<Task[]> => {
      // One spare day so a timezone never hides a task done 30 local days ago.
      const since = new Date(Date.now() - (DONE_DAYS + 1) * MS_PER_DAY).toISOString();
      const { data, error } = await ownRows(supabase.from('tasks').select(COLUMNS), userId!)
        .or(`done_at.is.null,done_at.gte.${since}`)
        .order('created_at', { ascending: true });
      if (error) throw error;
      return data;
    },
  });
}

type Options = { onError?: (error: unknown) => void };

/**
 * Shared optimistic plumbing: change the cached list at once, roll back if the save fails,
 * refetch once the last pending task save is done. Saves run one after another (one scope).
 */
function useTaskMutation<V>(
  save: (v: V) => Promise<void>,
  apply: (old: Task[] | undefined, v: V) => Task[],
  idOf: (v: V) => string,
  { onError }: Options,
) {
  const qc = useQueryClient();
  const key = tasksKey(useUserId());
  return useMutation({
    mutationKey: ['tasks'],
    scope: { id: 'tasks' },
    mutationFn: save,
    onMutate: async (v: V) => {
      await qc.cancelQueries({ queryKey: key });
      const id = idOf(v);
      // Only this task's old version: a rollback never undoes later changes to other tasks.
      const before = qc.getQueryData<Task[]>(key)?.find((t) => t.id === id) ?? null;
      qc.setQueryData<Task[]>(key, (old) => apply(old, v));
      return { id, before };
    },
    onError: (error, _v, ctx) => {
      if (ctx)
        qc.setQueryData<Task[]>(key, (old) =>
          ctx.before ? withTask(old, ctx.before) : withoutTask(old, ctx.id),
        );
      onError?.(error);
    },
    onSettled: () => {
      if (qc.isMutating({ mutationKey: ['tasks'] }) <= 1)
        void qc.invalidateQueries({ queryKey: key });
    },
  });
}

export type NewTask = {
  id: string;
  title: string;
  due_date: string | null;
  /** Optional, from the add box chips (1A / 2A). A reminder needs a day. */
  category_id?: string | null;
  remind_at?: string | null;
};

export type NewTaskExtras = Pick<NewTask, 'category_id' | 'remind_at'>;
/** Add a task (the title is already cleaned). The id is made on the phone so it never changes. */
export function useAddTask(options: Options = {}) {
  const m = useTaskMutation<NewTask>(
    async (v) => {
      const { error } = await supabase.from('tasks').insert(v);
      if (!error) return;
      // Its new category failed to save (or was just deleted): keep the typed task, in Other.
      if (shouldRetryWithoutCategory(error, v)) {
        const { category_id: _dropped, ...rest } = v;
        const retry = await supabase.from('tasks').insert(rest);
        if (retry.error) throw retry.error;
        return;
      }
      throw error;
    },
    (old, v) =>
      withTask(old, {
        ...v,
        done_at: null,
        note: null,
        remind_at: v.remind_at ?? null,
        category_id: v.category_id ?? null,
        created_at: new Date().toISOString(),
      }),
    (v) => v.id,
    options,
  );
  return {
    ...m,
    /** Returns the new task's id (for the small pop on its row). */
    add: (title: string, due_date: string | null, extras: NewTaskExtras = {}) => {
      const id = newTaskId();
      const row: NewTask = { id, title, due_date };
      if (extras.category_id) row.category_id = extras.category_id;
      if (extras.remind_at && due_date) row.remind_at = extras.remind_at;
      m.mutate(row);
      return id;
    },
  };
}

export type TaskPatch = {
  id: string;
  patch: Partial<
    Pick<Task, 'title' | 'due_date' | 'done_at' | 'note' | 'remind_at' | 'category_id'>
  >;
};

/** Rename, set / clear the day, the note or the reminder, or mark done / not done. */
export function useUpdateTask(options: Options = {}) {
  const m = useTaskMutation<TaskPatch>(
    async ({ id, patch }) => {
      const { data, error } = await supabase.from('tasks').update(patch).eq('id', id).select('id');
      if (error) throw error;
      if (data.length === 0) throw new Error('task not found');
    },
    (old, { id, patch }) => patchTask(old, id, patch),
    (v) => v.id,
    options,
  );
  return {
    ...m,
    /** One tap: done ↔ not done. */
    toggle: (task: Task) =>
      m.mutate({
        id: task.id,
        patch: { done_at: task.done_at ? null : new Date().toISOString() },
      }),
  };
}

export function useDeleteTask(options: Options = {}) {
  return useTaskMutation<string>(
    async (id) => {
      const { data, error } = await supabase.from('tasks').delete().eq('id', id).select('id');
      if (error) throw error;
      if (data.length === 0) throw new Error('task not found');
    },
    (old, id) => withoutTask(old, id),
    (id) => id,
    options,
  );
}

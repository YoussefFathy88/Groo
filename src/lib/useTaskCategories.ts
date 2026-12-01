import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { ownKey, ownRows } from './ownRows';
import { supabase } from './supabase';
import {
  patchCategory,
  type CategoryColor,
  type TaskCategory,
  uncategorize,
  withCategory,
  withoutCategory,
} from './taskCategories';
import { newTaskId, type Task } from './tasks';
import { tasksKey } from './useTasks';
import { useUserId } from './useUserId';

export const taskCategoriesKey = (userId: string | undefined) => ownKey('taskCategories', userId);

const COLUMNS = 'id, key, name, color, created_at';

/** The signed-in user's task categories (1A). Cleared on sign out with every other query. */
export function useTaskCategories() {
  const userId = useUserId();
  return useQuery({
    queryKey: taskCategoriesKey(userId),
    enabled: !!userId,
    queryFn: async (): Promise<TaskCategory[]> => {
      const { data, error } = await ownRows(
        supabase.from('task_categories').select(COLUMNS),
        userId!,
      ).order('created_at', { ascending: true });
      if (error) throw error;
      return data as TaskCategory[];
    },
  });
}

/** Which friendly line a failed category save shows. */
export function categoryErrorKey(error: unknown): 'tooMany' | 'taken' | 'saveError' {
  const code = (error as { code?: string } | null)?.code;
  if (code === '54000') return 'tooMany';
  if (code === '23505') return 'taken';
  return 'saveError';
}

type Options = { onError?: (error: unknown) => void };

type Vars =
  | { kind: 'add'; id: string; name: string; color: CategoryColor }
  | { kind: 'edit'; id: string; patch: Partial<Pick<TaskCategory, 'name' | 'color'>> }
  | { kind: 'delete'; id: string };

/**
 * Add / rename / recolor / delete a category, optimistic like tasks: the cached lists change at
 * once and roll back if the save fails. Deleting also moves its cached tasks to Other.
 */
export function useTaskCategoryMutation({ onError }: Options = {}) {
  const qc = useQueryClient();
  const userId = useUserId();
  const key = taskCategoriesKey(userId);
  const tKey = tasksKey(userId);
  const m = useMutation({
    mutationKey: ['taskCategories'],
    // Same queue as task saves: a task added right after its new category saves after it.
    scope: { id: 'tasks' },
    mutationFn: async (v: Vars) => {
      if (v.kind === 'add') {
        const { error } = await supabase
          .from('task_categories')
          .insert({ id: v.id, name: v.name, color: v.color });
        if (error) throw error;
      } else if (v.kind === 'edit') {
        const { error } = await supabase.from('task_categories').update(v.patch).eq('id', v.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from('task_categories').delete().eq('id', v.id);
        if (error) throw error;
      }
    },
    onMutate: async (v: Vars) => {
      await qc.cancelQueries({ queryKey: key });
      const before = qc.getQueryData<TaskCategory[]>(key);
      const tasksBefore = qc.getQueryData<Task[]>(tKey);
      qc.setQueryData<TaskCategory[]>(key, (old) =>
        v.kind === 'add'
          ? withCategory(old, {
              id: v.id,
              key: null,
              name: v.name,
              color: v.color,
              created_at: new Date().toISOString(),
            })
          : v.kind === 'edit'
            ? patchCategory(old, v.id, v.patch)
            : withoutCategory(old, v.id),
      );
      if (v.kind === 'delete') qc.setQueryData<Task[]>(tKey, (old) => uncategorize(old, v.id));
      return { before, tasksBefore };
    },
    onError: (error, v, ctx) => {
      // Undo only this change, so other saves still waiting in the queue keep their optimistic state.
      if (ctx) {
        const was = ctx.before?.find((c) => c.id === v.id);
        if (v.kind === 'add') {
          qc.setQueryData<TaskCategory[]>(key, (old) => withoutCategory(old, v.id));
        } else if (was) {
          qc.setQueryData<TaskCategory[]>(key, (old) =>
            v.kind === 'edit'
              ? patchCategory(old, v.id, { name: was.name, color: was.color })
              : withCategory(old, was),
          );
        }
        if (v.kind === 'delete') {
          const had = new Set(
            (ctx.tasksBefore ?? []).filter((t) => t.category_id === v.id).map((t) => t.id),
          );
          qc.setQueryData<Task[]>(tKey, (old) =>
            old?.map((t) => (had.has(t.id) && t.category_id == null ? { ...t, category_id: v.id } : t)),
          );
        }
      }
      onError?.(error);
    },
    onSettled: (_d, _e, v) => {
      if (qc.isMutating({ mutationKey: ['taskCategories'] }) <= 1) {
        void qc.invalidateQueries({ queryKey: key });
        if (v.kind === 'delete') void qc.invalidateQueries({ queryKey: tKey });
      }
    },
  });
  return {
    ...m,
    /** Returns the new category's id (made on the phone, so a pick right after adding works). */
    add: (name: string, color: CategoryColor) => {
      const id = newTaskId();
      m.mutate({ kind: 'add', id, name, color });
      return id;
    },
    edit: (id: string, patch: Partial<Pick<TaskCategory, 'name' | 'color'>>) =>
      m.mutate({ kind: 'edit', id, patch }),
    remove: (id: string) => m.mutate({ kind: 'delete', id }),
  };
}

import { useSyncExternalStore } from 'react';

import { nextMessageIndex } from './feedback';

// Tiny store for the task feedback line (2A): a funny line after adding a task, and a bigger
// cheer when the last open task of today gets done. Shown by <TaskToast /> on Today and Tasks.

/** 'line' = small cheer after adding, 'big' = today's list is clear, 'error' = a save failed. */
export type TaskToastKind = 'line' | 'big' | 'error';
export type TaskToastMsg = { text: string; kind: TaskToastKind; id: number };

let current: TaskToastMsg | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function showTaskToast(text: string, kind: TaskToastKind = 'line') {
  if (!text) return;
  clearTimeout(timer);
  current = { text, kind, id: Date.now() };
  emit();
  timer = setTimeout(
    () => {
      current = null;
      emit();
    },
    kind === 'line' ? 2200 : 3200,
  );
}

export function useTaskToast(): TaskToastMsg | null {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
    () => null,
  );
}

/** Picks lines from a list without repeating the last one (one memory per list name). */
const last = new Map<string, number>();
export function pickLine(name: string, list: unknown): string {
  if (!Array.isArray(list) || list.length === 0) return '';
  const i = nextMessageIndex(list.length, last.get(name) ?? null);
  last.set(name, i);
  return String(list[i]);
}

/**
 * The cheer moment: this tap completed the last open task due today (or earlier), and there
 * was more than nothing to do. `openBefore` = open tasks due by today before the tap.
 */
export function clearsToday(openBefore: readonly { id: string }[], completedId: string): boolean {
  return openBefore.length === 1 && openBefore[0].id === completedId;
}

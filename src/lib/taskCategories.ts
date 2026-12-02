// Pure rules for task categories (2026-12-01, 1A). No React, no network.
// Optional categories on tasks: defaults Work / Study / Family, the user adds their own
// (name + 1 of 6 colors), max 12. A task without one is "Other".

import type { LocalDate } from './dates';
import { type Task } from './tasks';

export const CATEGORY_COLORS = ['green', 'blue', 'purple', 'orange', 'pink', 'teal'] as const;
export type CategoryColor = (typeof CATEGORY_COLORS)[number];

/** Palette: `dot` for the small dot and chips, `tint` + `ink` for a picked chip. */
export const CATEGORY_PALETTE: Record<CategoryColor, { dot: string; tint: string; ink: string }> = {
  green: { dot: '#15A655', tint: '#E3F6EA', ink: '#157A42' },
  blue: { dot: '#2F80ED', tint: '#E4EEFD', ink: '#1F5FB8' },
  purple: { dot: '#8B5CF6', tint: '#EFE8FE', ink: '#6236C9' },
  orange: { dot: '#EE9603', tint: '#FDF0D9', ink: '#9A6100' },
  pink: { dot: '#E8559A', tint: '#FCE6F0', ink: '#B12E6C' },
  teal: { dot: '#14A3A3', tint: '#DDF4F4', ink: '#0B7575' },
};

export const DEFAULT_KEYS = ['work', 'study', 'family'] as const;
export type DefaultKey = (typeof DEFAULT_KEYS)[number];

export type TaskCategory = {
  id: string;
  /** Set only for the 3 defaults. */
  key: DefaultKey | null;
  /** null on a default = its translated name. A user category always has one. */
  name: string | null;
  color: CategoryColor;
  created_at: string;
};

export const CATEGORY_MAX = 12;
export const CATEGORY_NAME_MAX = 20;

/** The name shown for a category: its own name, or the translation of its default key. */
export function categoryName(
  category: Pick<TaskCategory, 'key' | 'name'>,
  translate: (key: DefaultKey) => string,
): string {
  if (category.name) return category.name;
  return category.key ? translate(category.key) : '';
}

export type CategoryNameCheck =
  { ok: true; name: string } | { ok: false; reason: 'empty' | 'tooLong' | 'taken' };

/**
 * Trim a typed category name. Empty, over 20 characters, or the same as another category's shown
 * name (any case) is refused. `others` = the shown names of the other categories.
 */
export function cleanCategoryName(raw: string, others: readonly string[]): CategoryNameCheck {
  const name = raw.trim();
  if (name.length === 0) return { ok: false, reason: 'empty' };
  if (Array.from(name).length > CATEGORY_NAME_MAX) return { ok: false, reason: 'tooLong' };
  const lower = name.toLocaleLowerCase();
  if (others.some((o) => o.trim().toLocaleLowerCase() === lower))
    return { ok: false, reason: 'taken' };
  return { ok: true, name };
}

export type CategoryLabelKey = DefaultKey | 'other';

/**
 * Names a new or renamed category may not use, in every app language: the default keys and the
 * default names (Work / شغل ...) and "Other" / "تانية". A default being edited may keep its own
 * names (`exceptKey`). `translations` = one lookup per app language.
 */
export function reservedNames(
  translations: readonly ((key: CategoryLabelKey) => string)[],
  exceptKey: DefaultKey | null = null,
): string[] {
  const keys: CategoryLabelKey[] = [...DEFAULT_KEYS.filter((k) => k !== exceptKey), 'other'];
  return keys.flatMap((k) => [k, ...translations.map((tr) => tr(k))]);
}

/**
 * The chips shown under the add box: the first `max` (list is already most used first), plus the
 * guessed and the picked one when they are further down. `hidden` = how many wait behind "More".
 */
export function visibleChips<T extends { id: string }>(
  list: readonly T[],
  opts: { max: number; expanded: boolean; keep: readonly (string | null)[] },
): { shown: T[]; hidden: number } {
  if (opts.expanded) return { shown: [...list], hidden: 0 };
  const shown = list.filter((c, i) => i < opts.max || opts.keep.includes(c.id));
  return { shown, hidden: list.length - shown.length };
}

/** A color for a new category: the first palette color not used yet (else the least used). */
export function nextColor(categories: readonly Pick<TaskCategory, 'color'>[]): CategoryColor {
  const uses = (c: CategoryColor) => categories.filter((x) => x.color === c).length;
  return [...CATEGORY_COLORS].sort((a, b) => uses(a) - uses(b))[0];
}

const defaultRank = (c: TaskCategory) =>
  c.key ? DEFAULT_KEYS.indexOf(c.key) : DEFAULT_KEYS.length;

/**
 * Chips under the add box: most used first (tasks loaded now, open or done); ties keep the
 * defaults order (Work, Study, Family), then the oldest first.
 */
export function sortCategories(
  categories: readonly TaskCategory[],
  tasks: readonly Pick<Task, 'category_id'>[],
): TaskCategory[] {
  const uses = new Map<string, number>();
  for (const t of tasks)
    if (t.category_id) uses.set(t.category_id, (uses.get(t.category_id) ?? 0) + 1);
  return [...categories].sort(
    (a, b) =>
      (uses.get(b.id) ?? 0) - (uses.get(a.id) ?? 0) ||
      defaultRank(a) - defaultRank(b) ||
      a.created_at.localeCompare(b.created_at) ||
      a.id.localeCompare(b.id),
  );
}

export type CategorySection = {
  /** null = "Other" (no category, or one that no longer exists). */
  category: TaskCategory | null;
  tasks: Task[];
  /** Open tasks due today or earlier: shown as "N today". */
  today: number;
};

/** The Tasks tab uses category sections once any open task has a category. */
export function usesCategories(
  tasks: readonly Task[],
  categories: readonly TaskCategory[],
): boolean {
  const ids = new Set(categories.map((c) => c.id));
  return tasks.some((t) => t.done_at === null && t.category_id !== null && ids.has(t.category_id));
}

const byDay = (a: Task, b: Task) => {
  if (a.due_date !== null && b.due_date !== null)
    return a.due_date.localeCompare(b.due_date) || a.created_at.localeCompare(b.created_at);
  if (a.due_date !== null) return -1; // tasks with a day come first
  if (b.due_date !== null) return 1;
  return b.created_at.localeCompare(a.created_at); // then "Later", newest first
};

/**
 * Fold-out sections for the open tasks: one per category that has open tasks (in chip order),
 * "Other" last. Inside a section: by day (overdue first), then the ones without a day.
 */
export function groupByCategory(
  tasks: readonly Task[],
  categories: readonly TaskCategory[],
  today: LocalDate,
): CategorySection[] {
  const open = tasks.filter((t) => t.done_at === null);
  const order = sortCategories(categories, tasks);
  const known = new Set(order.map((c) => c.id));
  const make = (category: TaskCategory | null, list: Task[]): CategorySection => ({
    category,
    tasks: [...list].sort(byDay),
    today: list.filter((t) => t.due_date !== null && t.due_date <= today).length,
  });
  const sections = order
    .map((c) =>
      make(
        c,
        open.filter((t) => t.category_id === c.id),
      ),
    )
    .filter((s) => s.tasks.length > 0);
  const other = open.filter((t) => t.category_id === null || !known.has(t.category_id));
  return other.length > 0 ? [...sections, make(null, other)] : sections;
}

export type TodaySection = {
  /** null = "Other". */
  category: TaskCategory | null;
  /** In the order Today lists them (open first, then done that day). */
  tasks: Task[];
};

/**
 * Today screen sections (2026-12-02): only when the listed tasks (open and done) span 2+
 * categories, "Other" counting as one; else null and Today shows the flat list as before.
 * Order = chip order (`allTasks` = every loaded task, for "most used"), Other last. Inside a
 * section the tasks keep the order Today already gives them.
 */
export function groupTodayTasks(
  list: readonly Task[],
  categories: readonly TaskCategory[],
  allTasks: readonly Task[],
): TodaySection[] | null {
  const known = new Set(categories.map((c) => c.id));
  const keyOf = (t: Task) =>
    t.category_id !== null && known.has(t.category_id) ? t.category_id : null;
  if (new Set(list.map(keyOf)).size < 2) return null;
  const sections: TodaySection[] = sortCategories(categories, allTasks)
    .map((c) => ({ category: c, tasks: list.filter((t) => keyOf(t) === c.id) }))
    .filter((s) => s.tasks.length > 0);
  const other = list.filter((t) => keyOf(t) === null);
  return other.length > 0 ? [...sections, { category: null, tasks: other }] : sections;
}

/**
 * Today's folded sections are kept for one local day only, so a new day starts all open and no
 * task due today stays hidden. Saved as {"date": "YYYY-MM-DD", "folded": [...]}.
 */
export function parseDayFolded(raw: string | null | undefined, today: LocalDate): string[] {
  if (!raw) return [];
  try {
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== 'object') return [];
    const { date, folded } = value as { date?: unknown; folded?: unknown };
    if (date !== today || !Array.isArray(folded)) return [];
    return folded.filter((v): v is string => typeof v === 'string');
  } catch {
    return [];
  }
}

export function saveDayFolded(today: LocalDate, folded: readonly string[]): string {
  return JSON.stringify({ date: today, folded });
}

/** Section key for the remembered folded state ("other" for Other). */
export function sectionKey(category: TaskCategory | null): string {
  return category?.id ?? 'other';
}

/** The saved folded sections: a JSON list of section keys. Anything odd = nothing folded. */
export function parseFolded(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const value: unknown = JSON.parse(raw);
    return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

export function toggleFolded(folded: readonly string[], key: string): string[] {
  return folded.includes(key) ? folded.filter((k) => k !== key) : [...folded, key];
}

// Optimistic cache helpers ------------------------------------------------------

export function withCategory(
  list: readonly TaskCategory[] | undefined,
  category: TaskCategory,
): TaskCategory[] {
  return [...(list ?? []).filter((c) => c.id !== category.id), category];
}

export function patchCategory(
  list: readonly TaskCategory[] | undefined,
  id: string,
  patch: Partial<Pick<TaskCategory, 'name' | 'color'>>,
): TaskCategory[] {
  return (list ?? []).map((c) => (c.id === id ? { ...c, ...patch } : c));
}

export function withoutCategory(
  list: readonly TaskCategory[] | undefined,
  id: string,
): TaskCategory[] {
  return (list ?? []).filter((c) => c.id !== id);
}

/** Deleting a category moves its tasks to Other (the DB does the same). */
export function uncategorize(tasks: readonly Task[] | undefined, id: string): Task[] {
  return (tasks ?? []).map((t) => (t.category_id === id ? { ...t, category_id: null } : t));
}

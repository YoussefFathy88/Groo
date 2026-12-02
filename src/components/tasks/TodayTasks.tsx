import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, Text, View } from 'react-native';

import { Icon } from '@/components/Icon';
import { formatNumber, isRTL, type Language } from '@/i18n/language';
import type { LocalDate } from '@/lib/dates';
import { CATEGORY_PALETTE, categoryName, groupTodayTasks, sectionKey } from '@/lib/taskCategories';
import { type Task, tasksForDay } from '@/lib/tasks';
import { dayPatch } from '@/lib/taskReminders';
import { useTaskCategories } from '@/lib/useTaskCategories';
import { useDeleteTask, useTasks, useUpdateTask } from '@/lib/useTasks';
import { useTodayFoldedSections } from '@/lib/useTodayFoldedSections';

import { TaskAddInput } from './TaskAddInput';
import { TaskRow } from './TaskRow';
import { TaskSheet } from './TaskSheet';
import { useCheerToggle } from './TaskToast';
import { usePop } from './usePop';

type Props = {
  /** The day picked on Today (today or a past day). */
  date: LocalDate;
  today: LocalDate;
  timeZone: string;
  onError: (error: unknown) => void;
};

/**
 * Calm "Today's tasks" under the habits: open tasks due by this day (overdue ones with a gentle
 * "from <date>"), the ones done that day (checked), and one add box. No tasks = just the add box.
 */
export function TodayTasks({ date, today, timeZone, onError }: Props) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language as Language;
  const tasks = useTasks();
  const categories = useTaskCategories();
  const { folded, toggle: toggleFold, loaded: foldsLoaded } = useTodayFoldedSections(today);
  // Wait for categories + saved folds so Today doesn't jump from a flat list to sections.
  const ready = !categories.isPending && foldsLoaded;
  const update = useUpdateTask({ onError });
  const remove = useDeleteTask({ onError });
  const toggle = useCheerToggle(tasks.data, today, update.toggle);
  const [editId, setEditId] = useState<string | null>(null);
  const [poppedId, pop] = usePop();

  const list = useMemo(
    () => tasksForDay(tasks.data ?? [], date, timeZone),
    [tasks.data, date, timeZone],
  );
  const editing = tasks.data?.find((x) => x.id === editId) ?? null;
  // Sections only when the listed tasks span 2+ categories (Other counts as one).
  const sections = useMemo(
    () => groupTodayTasks(list, categories.data ?? [], tasks.data ?? []),
    [list, categories.data, tasks.data],
  );

  const row = (task: Task) => (
    <TaskRow
      key={task.id}
      task={task}
      today={date}
      hints="overdue"
      menu
      pop={task.id === poppedId}
      onToggle={() => toggle(task)}
      onEdit={() => setEditId(task.id)}
    />
  );

  return (
    <View className="gap-2">
      {list.length > 0 && (
        <Text accessibilityRole="header" className="text-start font-extrabold text-xl text-ink">
          {t('tasks.todayTitle')}
        </Text>
      )}
      {/* No category dot on Today rows: a section header shows the color (2026-12-02). */}
      {ready && list.length > 0 && !sections && <View className="gap-0.5">{list.map(row)}</View>}
      {ready && sections && (
        <View className="gap-1">
          {sections.map((s) => {
            const key = sectionKey(s.category);
            const open = !folded.includes(key);
            return (
              <View key={key} className="gap-0.5">
                <TodayCategoryHeader
                  name={
                    s.category
                      ? categoryName(s.category, (k) => t(`tasks.categories.${k}`))
                      : t('tasks.categories.other')
                  }
                  color={s.category ? CATEGORY_PALETTE[s.category.color].dot : '#9AA39E'}
                  count={s.tasks.length}
                  open={open}
                  lang={lang}
                  onPress={() => toggleFold(key)}
                />
                {open && <View className="gap-0.5">{s.tasks.map(row)}</View>}
              </View>
            );
          })}
        </View>
      )}
      {/* Past days: tick off what was listed; new tasks are for today and later (decided 2026-11-29). */}
      {date === today && (
        <TaskAddInput
          today={today}
          day={date}
          onError={onError}
          onAdded={(id, categoryId) => {
            pop(id);
            // A new task never hides in a folded section: open the one it lands in.
            const key = categoryId ?? 'other';
            if (folded.includes(key)) toggleFold(key);
          }}
        />
      )}
      <TaskSheet
        task={editing}
        today={today}
        onRename={(title) => editing && update.mutate({ id: editing.id, patch: { title } })}
        onSetDay={(day) => editing && update.mutate({ id: editing.id, patch: dayPatch(day) })}
        onSetReminder={(id, patch) => update.mutate({ id, patch })}
        onSetNote={(id, note) => update.mutate({ id, patch: { note } })}
        onSetCategory={(id, category_id) => update.mutate({ id, patch: { category_id } })}
        onDelete={() => {
          if (editing) remove.mutate(editing.id);
          setEditId(null);
        }}
        onClose={() => setEditId(null)}
      />
    </View>
  );
}

type HeaderProps = {
  name: string;
  color: string;
  count: number;
  open: boolean;
  lang: Language;
  onPress: () => void;
};

/**
 * A quiet fold header for Today: chevron, color dot, name, count. Smaller and lighter than the
 * Tasks tab's header, with no long-press and no "⋯" (managing categories stays on the Tasks tab).
 */
function TodayCategoryHeader({ name, color, count, open, lang, onPress }: HeaderProps) {
  const { t } = useTranslation();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ expanded: open }}
      accessibilityLabel={`${name}, ${t('tasks.categories.count', { count, n: formatNumber(count, lang) })}`}
      onPress={onPress}
      className="min-h-12 flex-row items-center gap-2 self-start rounded-2xl px-1 active:bg-green-tint"
    >
      <View
        style={{
          transform: open ? [{ rotate: '90deg' }] : [{ scaleX: isRTL(lang) ? -1 : 1 }],
        }}
      >
        <Icon name="forward" color="#9AA39E" size={14} strokeWidth={2.8} />
      </View>
      <View className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: color }} />
      <Text numberOfLines={1} className="min-w-0 shrink text-start font-bold text-base text-muted">
        {name}
      </Text>
      <Text className="font-bold text-sm text-muted">{formatNumber(count, lang)}</Text>
    </Pressable>
  );
}

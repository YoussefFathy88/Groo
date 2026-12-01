import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Text, View } from 'react-native';

import type { LocalDate } from '@/lib/dates';
import { tasksForDay } from '@/lib/tasks';
import { dayPatch } from '@/lib/taskReminders';
import { useAddTask, useDeleteTask, useTasks, useUpdateTask } from '@/lib/useTasks';

import { TaskAddInput } from './TaskAddInput';
import { TaskRow } from './TaskRow';
import { TaskSheet } from './TaskSheet';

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
  const { t } = useTranslation();
  const tasks = useTasks();
  const add = useAddTask({ onError });
  const update = useUpdateTask({ onError });
  const remove = useDeleteTask({ onError });
  const [editId, setEditId] = useState<string | null>(null);

  const list = useMemo(
    () => tasksForDay(tasks.data ?? [], date, timeZone),
    [tasks.data, date, timeZone],
  );
  const editing = tasks.data?.find((x) => x.id === editId) ?? null;

  return (
    <View className="gap-2">
      {list.length > 0 && (
        <Text accessibilityRole="header" className="text-start font-extrabold text-xl text-ink">
          {t('tasks.todayTitle')}
        </Text>
      )}
      {list.length > 0 && (
        <View className="gap-0.5">
          {list.map((task) => (
            <TaskRow
              key={task.id}
              task={task}
              today={date}
              hints="overdue"
              menu
              onToggle={() => update.toggle(task)}
              onEdit={() => setEditId(task.id)}
            />
          ))}
        </View>
      )}
      {/* Past days: tick off what was listed; new tasks are for today and later (decided 2026-11-29). */}
      {date === today && (
        <TaskAddInput placeholder={t('tasks.addToday')} onAdd={(title) => add.add(title, date)} />
      )}
      <TaskSheet
        task={editing}
        today={today}
        onRename={(title) => editing && update.mutate({ id: editing.id, patch: { title } })}
        onSetDay={(day) => editing && update.mutate({ id: editing.id, patch: dayPatch(day) })}
        onSetReminder={(id, patch) => update.mutate({ id, patch })}
        onSetNote={(id, note) => update.mutate({ id, patch: { note } })}
        onDelete={() => {
          if (editing) remove.mutate(editing.id);
          setEditId(null);
        }}
        onClose={() => setEditId(null)}
      />
    </View>
  );
}

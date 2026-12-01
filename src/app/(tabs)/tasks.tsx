import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, Text, useWindowDimensions, View } from 'react-native';

import { Icon } from '@/components/Icon';
import { Logo } from '@/components/Logo';
import { MAIN_COLUMN_MAX_WIDTH, Screen, SIDE_PANEL_MIN_SCREEN } from '@/components/Screen';
import { TaskAddInput } from '@/components/tasks/TaskAddInput';
import { TaskRow } from '@/components/tasks/TaskRow';
import { TaskSheet } from '@/components/tasks/TaskSheet';
import { formatNumber, isRTL, type Language } from '@/i18n/language';
import { addDayDate, type AddDay, groupTasks, nextAddDay, type Task } from '@/lib/tasks';
import { useGroups } from '@/lib/useGroups';
import { saveErrorKey } from '@/lib/useHabits';
import { dayPatch } from '@/lib/taskReminders';
import { useAddTask, useDeleteTask, useTasks, useUpdateTask } from '@/lib/useTasks';
import { deviceTimeZone, useToday } from '@/lib/useToday';

/** Tasks tab: one add box, "Coming up" (with a day), "Later" (no day), and a closed "Done". */
export default function Tasks() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language as Language;
  const { width } = useWindowDimensions();
  const wide = width >= 768;
  // Same column as Today: when Today shows the squad panel, Tasks keeps Today's main column width.
  const myGroups = useGroups();
  const side = width >= SIDE_PANEL_MIN_SCREEN && (myGroups.data?.length ?? 0) > 0;
  const today = useToday();
  const timeZone = useMemo(() => (today ? deviceTimeZone() : 'UTC'), [today]);
  const [error, showError] = useErrorLine();
  const onError = (e: unknown) =>
    showError(
      t(saveErrorKey(e) === 'addHabit.errors.offline' ? 'tasks.saveOffline' : 'tasks.saveError'),
    );

  const tasks = useTasks();
  const add = useAddTask({ onError });
  const update = useUpdateTask({ onError });
  const remove = useDeleteTask({ onError });
  const [addDay, setAddDay] = useState<AddDay>('later');
  const [showDone, setShowDone] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const editing = tasks.data?.find((x) => x.id === editId) ?? null;

  const groups = useMemo(
    () => groupTasks(tasks.data ?? [], today, timeZone),
    [tasks.data, today, timeZone],
  );

  const row = (task: Task) => (
    <TaskRow
      key={task.id}
      task={task}
      today={today}
      hints="all"
      menu
      onToggle={() => update.toggle(task)}
      onEdit={() => setEditId(task.id)}
    />
  );

  const empty = groups.comingUp.length === 0 && groups.later.length === 0;

  return (
    <View className="flex-1">
      <Screen>
        <View
          className="w-full gap-5 self-start"
          style={side ? { maxWidth: MAIN_COLUMN_MAX_WIDTH } : undefined}
        >
          <View className="flex-row items-center justify-between">
            <Text accessibilityRole="header" className="font-extrabold text-3xl text-ink">
              {t('tasks.title')}
            </Text>
            {!wide && <Logo height={26} />}
          </View>

          <TaskAddInput
            placeholder={t('tasks.addPlaceholder')}
            onAdd={(title) => add.add(title, addDayDate(addDay, today))}
            end={
              <Pressable
                accessibilityRole="button"
                accessibilityHint={t('tasks.dayChipHint')}
                onPress={() => setAddDay(nextAddDay)}
                className={`min-h-[52px] flex-row items-center gap-1.5 rounded-2xl border-2 border-b-[5px] px-3 active:translate-y-0.5 ${addDay === 'later' ? 'border-line bg-white' : 'border-green-line bg-green-tint'}`}
              >
                <Icon
                  name="calendar"
                  color={addDay === 'later' ? '#6B7570' : '#157A42'}
                  size={18}
                  strokeWidth={2.6}
                />
                <Text
                  className={`font-extrabold text-base ${addDay === 'later' ? 'text-muted' : 'text-green-dark'}`}
                >
                  {t(`tasks.dayChip_${addDay}`)}
                </Text>
              </Pressable>
            }
          />

          {error && (
            <Text
              accessibilityLiveRegion="polite"
              className="rounded-2xl border-2 border-banner-line bg-banner px-4 py-2 text-start font-bold text-base text-[#7A5A12]"
            >
              {error}
            </Text>
          )}

          {tasks.isPending ? (
            <ActivityIndicator color="#15A655" className="py-10" />
          ) : tasks.isError ? (
            <View className="items-center gap-3 rounded-3xl border-2 border-banner-line bg-banner px-5 py-6">
              <Text className="text-center font-bold text-base text-[#7A5A12]">
                {t('tasks.loadError')}
              </Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => void tasks.refetch()}
                className="min-h-12 justify-center rounded-2xl border-2 border-b-[5px] border-line bg-white px-5 active:translate-y-0.5"
              >
                <Text className="font-extrabold text-base text-ink">{t('tasks.retry')}</Text>
              </Pressable>
            </View>
          ) : (
            <>
              {empty && (
                <Text className="text-start font-semibold text-base text-muted">
                  {t('tasks.empty')}
                </Text>
              )}
              {groups.comingUp.length > 0 && (
                <Section title={t('tasks.comingUp')}>{groups.comingUp.map(row)}</Section>
              )}
              {groups.later.length > 0 && (
                <Section title={t('tasks.later')}>{groups.later.map(row)}</Section>
              )}
              {groups.done.length > 0 && (
                <View className="gap-1">
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ expanded: showDone }}
                    accessibilityHint={t(showDone ? 'tasks.hideDone' : 'tasks.showDone')}
                    onPress={() => setShowDone((v) => !v)}
                    className="min-h-12 flex-row items-center gap-2 self-start rounded-2xl px-1"
                  >
                    <View
                      style={{
                        transform: showDone
                          ? [{ rotate: '90deg' }]
                          : [{ scaleX: isRTL(lang) ? -1 : 1 }],
                      }}
                    >
                      <Icon name="forward" color="#6B7570" size={18} strokeWidth={2.8} />
                    </View>
                    <Text className="font-extrabold text-lg text-muted">
                      {t('tasks.done', { n: formatNumber(groups.done.length, lang) })}
                    </Text>
                  </Pressable>
                  {showDone && <View className="gap-0.5">{groups.done.map(row)}</View>}
                </View>
              )}
            </>
          )}
        </View>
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
      </Screen>
    </View>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View className="gap-1">
      <Text accessibilityRole="header" className="text-start font-extrabold text-xl text-ink">
        {title}
      </Text>
      <View className="gap-0.5">{children}</View>
    </View>
  );
}

/** One short error line that hides after 3 s. */
function useErrorLine(): [string | null, (text: string) => void] {
  const [text, setText] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const show = (next: string) => {
    clearTimeout(timer.current);
    setText(next);
    timer.current = setTimeout(() => setText(null), 3000);
  };
  return [text, show];
}

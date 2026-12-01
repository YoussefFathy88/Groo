import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, Text, useWindowDimensions, View } from 'react-native';

import { Icon } from '@/components/Icon';
import { Logo } from '@/components/Logo';
import { MAIN_COLUMN_MAX_WIDTH, Screen, SIDE_PANEL_MIN_SCREEN } from '@/components/Screen';
import { CategorySheet, type CategorySheetMode } from '@/components/tasks/CategorySheet';
import { TaskAddInput } from '@/components/tasks/TaskAddInput';
import { TaskRow } from '@/components/tasks/TaskRow';
import { TaskSheet } from '@/components/tasks/TaskSheet';
import { TaskToast, useCheerToggle } from '@/components/tasks/TaskToast';
import { usePop } from '@/components/tasks/usePop';
import { formatNumber, isRTL, type Language } from '@/i18n/language';
import {
  CATEGORY_PALETTE,
  categoryName,
  groupByCategory,
  sectionKey,
  type TaskCategory,
  usesCategories,
} from '@/lib/taskCategories';
import { groupTasks, type Task } from '@/lib/tasks';
import { useFoldedSections } from '@/lib/useFoldedSections';
import { useGroups } from '@/lib/useGroups';
import { saveErrorKey } from '@/lib/useHabits';
import { dayPatch } from '@/lib/taskReminders';
import { useTaskCategories } from '@/lib/useTaskCategories';
import { useDeleteTask, useTasks, useUpdateTask } from '@/lib/useTasks';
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
  const categories = useTaskCategories();
  const update = useUpdateTask({ onError });
  const remove = useDeleteTask({ onError });
  const toggle = useCheerToggle(tasks.data, today, update.toggle);
  const { folded, toggle: toggleFold } = useFoldedSections();
  const [showDone, setShowDone] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [poppedId, pop] = usePop();
  const [categoryEdit, setCategoryEdit] = useState<CategorySheetMode>(null);
  const editing = tasks.data?.find((x) => x.id === editId) ?? null;

  const groups = useMemo(
    () => groupTasks(tasks.data ?? [], today, timeZone),
    [tasks.data, today, timeZone],
  );
  // Category sections only once an open task has a category; else the tab looks as before.
  const sections = useMemo(() => {
    const all = tasks.data ?? [];
    const cats = categories.data ?? [];
    return usesCategories(all, cats) ? groupByCategory(all, cats, today) : null;
  }, [tasks.data, categories.data, today]);
  const byId = useMemo(
    () => new Map((categories.data ?? []).map((c) => [c.id, c])),
    [categories.data],
  );
  const nameOf = (c: TaskCategory) => categoryName(c, (k) => t(`tasks.categories.${k}`));

  const row = (task: Task) => {
    const c = task.category_id ? byId.get(task.category_id) : undefined;
    return (
      <TaskRow
        key={task.id}
        task={task}
        today={today}
        hints="all"
        menu
        pop={task.id === poppedId}
        // Inside a category section the header already says it; Done keeps the dot.
        category={c && (!sections || task.done_at) ? { color: c.color, name: nameOf(c) } : null}
        onToggle={() => toggle(task)}
        onEdit={() => setEditId(task.id)}
      />
    );
  };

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
            today={today}
            day="pick"
            onError={onError}
            onAdded={(id, categoryId) => {
              pop(id);
              // A new task never hides in a folded section: open the one it lands in.
              const key = categoryId ?? 'other';
              if (folded.includes(key)) toggleFold(key);
            }}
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
              {sections
                ? sections.map((s) => {
                    const key = sectionKey(s.category);
                    const open = !folded.includes(key);
                    return (
                      <View key={key} className="gap-1">
                        <CategoryHeader
                          name={s.category ? nameOf(s.category) : t('tasks.categories.other')}
                          color={s.category ? CATEGORY_PALETTE[s.category.color].dot : '#9AA39E'}
                          count={s.tasks.length}
                          today={s.today}
                          open={open}
                          lang={lang}
                          menu={wide}
                          onPress={() => toggleFold(key)}
                          onLongPress={
                            s.category
                              ? () => setCategoryEdit({ kind: 'edit', category: s.category! })
                              : undefined
                          }
                        />
                        {open && <View className="gap-0.5">{s.tasks.map(row)}</View>}
                      </View>
                    );
                  })
                : null}
              {!sections && groups.comingUp.length > 0 && (
                <Section title={t('tasks.comingUp')}>{groups.comingUp.map(row)}</Section>
              )}
              {!sections && groups.later.length > 0 && (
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
          onSetCategory={(id, category_id) => update.mutate({ id, patch: { category_id } })}
          onDelete={() => {
            if (editing) remove.mutate(editing.id);
            setEditId(null);
          }}
          onClose={() => setEditId(null)}
        />
        <CategorySheet
          mode={categoryEdit}
          categories={categories.data ?? []}
          onClose={() => setCategoryEdit(null)}
        />
      </Screen>
      <TaskToast />
    </View>
  );
}

type HeaderProps = {
  name: string;
  color: string;
  count: number;
  today: number;
  open: boolean;
  lang: Language;
  /** Desktop: a small "⋯" button opens the edit sheet (long-press works too). */
  menu?: boolean;
  onPress: () => void;
  onLongPress?: () => void;
};

/** A fold-out category header: chevron, color dot, name, count, and "N today" when any. */
function CategoryHeader({
  name,
  color,
  count,
  today,
  open,
  lang,
  menu,
  onPress,
  onLongPress,
}: HeaderProps) {
  const { t } = useTranslation();
  return (
    <View className="flex-row items-center gap-1">
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`${name}, ${t('tasks.categories.count', { count, n: formatNumber(count, lang) })}${today > 0 ? `, ${t('tasks.categories.today', { n: formatNumber(today, lang) })}` : ''}`}
        accessibilityHint={onLongPress ? t('tasks.categories.headerHint') : undefined}
        onPress={onPress}
        onLongPress={onLongPress}
        delayLongPress={450}
        className="min-h-12 min-w-0 flex-1 flex-row items-center gap-2 rounded-2xl px-1 active:bg-green-tint"
      >
        <View
          style={{
            transform: open ? [{ rotate: '90deg' }] : [{ scaleX: isRTL(lang) ? -1 : 1 }],
          }}
        >
          <Icon name="forward" color="#6B7570" size={18} strokeWidth={2.8} />
        </View>
        <View className="h-3.5 w-3.5 rounded-full" style={{ backgroundColor: color }} />
        <Text
          numberOfLines={1}
          className="min-w-0 shrink text-start font-extrabold text-xl text-ink"
        >
          {name}
        </Text>
        <Text className="font-extrabold text-base text-muted">{formatNumber(count, lang)}</Text>
        {today > 0 && (
          <Text className="rounded-lg bg-green-tint px-2 font-bold text-sm text-green-dark">
            {t('tasks.categories.today', { n: formatNumber(today, lang) })}
          </Text>
        )}
      </Pressable>
      {menu && onLongPress && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('tasks.categories.headerMore', { name })}
          onPress={onLongPress}
          className="h-12 w-12 items-center justify-center rounded-2xl active:bg-green-tint"
        >
          <Text className="font-extrabold text-xl text-muted">⋯</Text>
        </Pressable>
      )}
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

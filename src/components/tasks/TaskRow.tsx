import { useTranslation } from 'react-i18next';
import { Pressable, Text, View } from 'react-native';
import Animated, { ZoomIn } from 'react-native-reanimated';

import { Icon } from '@/components/Icon';
import type { LocalDate } from '@/lib/dates';
import { formatSlot, parseDbTime } from '@/lib/reminders';
import { CATEGORY_PALETTE, type CategoryColor } from '@/lib/taskCategories';
import { dueLabel, formatShortDay, type Task } from '@/lib/tasks';

type Props = {
  task: Task;
  today: LocalDate;
  /** 'overdue' = only the gentle "from <date>" hint (Today). 'all' = every day hint (Tasks tab). */
  hints: 'overdue' | 'all';
  onToggle: () => void;
  onEdit: () => void;
  /** Desktop: a small "…" button opens the sheet (long-press works too). */
  menu?: boolean;
  /** Its category (1A): a small color dot, nothing else, to keep the row calm. */
  category?: { color: CategoryColor; name: string } | null;
  /** Just added: a small pop when the row appears (2A). */
  pop?: boolean;
};

/** One task: tap = done / not done. Long-press = edit sheet. Calm: no colors but green and amber. */
export function TaskRow({ task, today, hints, onToggle, onEdit, menu, category, pop }: Props) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language === 'en' ? 'en' : 'ar';
  const done = task.done_at !== null;
  const label = dueLabel(task, today);
  const remind = done ? null : parseDbTime(task.remind_at);
  const remindText = remind === null ? null : formatSlot(remind, lang);
  const hint =
    done || label.kind === 'none'
      ? null
      : label.kind === 'overdue'
        ? { text: t('tasks.from', { date: formatShortDay(label.date, lang) }), amber: true }
        : hints === 'overdue'
          ? null
          : label.kind === 'today'
            ? { text: t('tasks.dueToday'), amber: false }
            : label.kind === 'tomorrow'
              ? { text: t('tasks.dueTomorrow'), amber: false }
              : { text: formatShortDay(label.date, lang), amber: false };

  return (
    <Animated.View
      entering={pop ? ZoomIn.springify().damping(12) : undefined}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}
    >
      <Pressable
        accessibilityRole="checkbox"
        role="checkbox"
        aria-checked={done}
        accessibilityState={{ checked: done }}
        accessibilityLabel={
          t(done ? 'tasks.taskLabelDone' : 'tasks.taskLabel', { title: task.title }) +
          (category ? `, ${category.name}` : '') +
          (task.note ? `, ${t('tasks.hasNote')}` : '') +
          (remindText ? `, ${t('tasks.reminder.at', { time: remindText })}` : '')
        }
        accessibilityHint={t(done ? 'tasks.tapHintUndo' : 'tasks.tapHint')}
        onPress={onToggle}
        onLongPress={onEdit}
        delayLongPress={450}
        className="min-h-[52px] min-w-0 flex-1 flex-row items-center gap-3 rounded-2xl px-2 py-2 active:bg-green-tint"
      >
        <View
          className={`h-7 w-7 items-center justify-center rounded-full border-2 ${done ? 'border-green bg-green' : 'border-[#C9CFCB] bg-white'}`}
        >
          {done && <Icon name="check" color="#FFFFFF" size={16} strokeWidth={3.5} />}
        </View>
        <Text
          numberOfLines={2}
          className={`min-w-0 flex-1 text-start font-bold text-base ${done ? 'text-muted line-through' : 'text-ink'}`}
        >
          {task.title}
        </Text>
        {category && (
          <View
            className="h-2.5 w-2.5 rounded-full"
            style={{ backgroundColor: CATEGORY_PALETTE[category.color].dot }}
          />
        )}
        {/* Small, quiet hint that a private note exists; open it with "⋯" / long-press. */}
        {task.note ? <Icon name="notes" color="#9AA39E" size={18} strokeWidth={2.2} /> : null}
        {/* Reminder time, same quiet grey: a small bell + the time (open tasks only). */}
        {remindText && (
          <View className="flex-row items-center gap-0.5">
            <Icon name="bell" color="#9AA39E" size={16} strokeWidth={2.4} />
            <Text
              className="font-bold text-sm text-muted"
              style={{ writingDirection: lang === 'ar' ? 'rtl' : 'ltr' }}
            >
              {remindText}
            </Text>
          </View>
        )}
        {hint && (
          <Text
            className={`font-bold text-sm ${hint.amber ? 'rounded-lg bg-banner px-2 text-[#7A5A12]' : 'text-muted'}`}
          >
            {hint.text}
          </Text>
        )}
      </Pressable>
      {menu && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('tasks.more')}
          onPress={onEdit}
          className="h-12 w-12 items-center justify-center rounded-2xl active:bg-green-tint"
        >
          <Text className="font-extrabold text-xl text-muted">⋯</Text>
        </Pressable>
      )}
    </Animated.View>
  );
}

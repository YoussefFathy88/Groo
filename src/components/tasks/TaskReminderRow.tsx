import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, Text, View } from 'react-native';

import { Icon } from '@/components/Icon';
import type { Language } from '@/i18n/language';
import type { LocalDate } from '@/lib/dates';
import { formatSlot, parseDbTime, toDbTime } from '@/lib/reminders';
import {
  defaultReminderMinutes,
  minutesOfDay,
  reminderDay,
  reminderPassed,
  stepWithinDay,
} from '@/lib/taskReminders';
import type { Task } from '@/lib/tasks';
import { currentPushSupport, ensureThisDevice, withTimeout } from '@/lib/webPush';

export type ReminderPatch = Partial<Pick<Task, 'due_date' | 'remind_at'>>;

type Props = {
  task: Task;
  today: LocalDate;
  /** Save the reminder (and the day picked for a task without one). Takes the task id. */
  onSet: (id: string, patch: ReminderPatch) => void;
};

type Problem = 'blocked' | 'failed' | 'unsupported' | 'iosHint' | 'noAnswer' | null;

const PERMISSION_WAIT_MS = 20_000; // an ignored browser prompt stops waiting after this
const SAVE_DELAY_MS = 700; // stepping the time saves once, after the last tap
const stepButton =
  'h-12 w-12 items-center justify-center rounded-2xl border-2 border-b-[5px] border-line bg-white active:translate-y-0.5';

/**
 * "Remind me" in the task sheet (2A): off by default. Turning it on asks for notifications if
 * needed (same flow as the morning reminder), picks the next 15-minute slot, and gives a task
 * without a day today (or tomorrow when that time has passed). −/+ moves it 15 minutes.
 */
export function TaskReminderRow({ task, today, onSet }: Props) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.language === 'en' ? 'en' : 'ar') as Language;
  const saved = parseDbTime(task.remind_at);
  const [minutes, setMinutes] = useState<number | null>(null); // local pick while stepping
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Problem>(null);
  // The day the app picked for a task without one (the line shows only while that day stays).
  const [picked, setPicked] = useState<{ kind: 'today' | 'tomorrow'; day: LocalDate } | null>(null);
  // A step not saved yet: saved right away when the sheet closes (never lost, never late).
  const pending = useRef<{ timer: ReturnType<typeof setTimeout>; save: () => void } | null>(null);

  useEffect(
    () => () => {
      const p = pending.current;
      if (p) {
        clearTimeout(p.timer);
        p.save();
      }
    },
    [],
  );

  // The saved row changed (a step landed, "No day" cleared it, another screen edited it):
  // show the saved value again unless a step is still waiting to save.
  useEffect(() => {
    if (!pending.current) setMinutes(null);
  }, [task.remind_at]);

  const shown = minutes ?? saved;
  const on = shown !== null;

  const turnOn = async () => {
    if (busy) return;
    setProblem(null);
    const support = currentPushSupport();
    if (support === 'unsupported') return setProblem('unsupported');
    if (support === 'needsHomeScreen') return setProblem('iosHint');
    setBusy(true);
    try {
      // Permission is asked inside this tap (browsers refuse it otherwise).
      const result = await withTimeout(ensureThisDevice(), PERMISSION_WAIT_MS);
      if (result === 'timeout') return setProblem('noAnswer');
      if (result !== 'ok') return setProblem(result);
      const now = minutesOfDay(new Date());
      const next = defaultReminderMinutes(now);
      const place = reminderDay(task.due_date, next, today, now);
      setPicked(place.picked ? { kind: place.picked, day: place.day } : null);
      onSet(task.id, {
        remind_at: toDbTime(next),
        ...(place.picked ? { due_date: place.day } : {}),
      });
    } catch {
      setProblem('failed');
    } finally {
      setBusy(false);
    }
  };

  const step = (delta: number) => {
    if (shown === null) return;
    const next = stepWithinDay(shown, delta);
    if (next === shown) return; // stops at 00:00 / 23:45, never wraps past midnight
    setMinutes(next);
    setPicked(null);
    setProblem(null);
    if (pending.current) clearTimeout(pending.current.timer);
    const id = task.id;
    const save = () => {
      pending.current = null;
      onSet(id, { remind_at: toDbTime(next) });
    };
    pending.current = { timer: setTimeout(save, SAVE_DELAY_MS), save };
  };

  const clear = () => {
    if (pending.current) clearTimeout(pending.current.timer);
    pending.current = null;
    setMinutes(null);
    setPicked(null);
    setProblem(null);
    onSet(task.id, { remind_at: null });
  };

  const passed = on && reminderPassed(task.due_date, shown, today, minutesOfDay(new Date()));

  return (
    <View className="gap-2">
      <Text className="text-start font-extrabold text-[15px] text-ink">
        {t('tasks.reminder.title')}
      </Text>
      {on ? (
        <View className="flex-row items-center gap-2">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('tasks.reminder.earlier')}
            onPress={() => step(-1)}
            className={stepButton}
          >
            <Icon name="minus" color="#4A554F" size={22} strokeWidth={3} />
          </Pressable>
          <View className="min-w-0 flex-1 flex-row items-center justify-center gap-1.5">
            <Icon name="bell" color="#15A655" size={18} strokeWidth={2.4} />
            <Text
              accessibilityLiveRegion="polite"
              accessibilityLabel={t('tasks.reminder.at', { time: formatSlot(shown, lang) })}
              className="text-center font-extrabold text-lg text-ink"
              style={{ writingDirection: lang === 'ar' ? 'rtl' : 'ltr' }}
            >
              {formatSlot(shown, lang)}
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('tasks.reminder.later')}
            onPress={() => step(1)}
            className={stepButton}
          >
            <Icon name="plus" color="#4A554F" size={22} strokeWidth={3} />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('tasks.reminder.remove')}
            onPress={clear}
            className="h-12 w-12 items-center justify-center rounded-2xl active:bg-green-tint"
          >
            <Icon name="close" color="#6B7570" size={20} strokeWidth={2.8} />
          </Pressable>
        </View>
      ) : (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: busy }}
          disabled={busy}
          onPress={() => void turnOn()}
          className={`min-h-12 flex-row items-center gap-2 self-start rounded-[14px] border-2 border-line bg-white px-3.5 active:translate-y-0.5 ${busy ? 'opacity-60' : ''}`}
        >
          <Icon name="bell" color="#4A554F" size={18} strokeWidth={2.4} />
          <Text className="font-extrabold text-base text-ink">
            {busy ? t('tasks.reminder.turningOn') : t('tasks.reminder.add')}
          </Text>
        </Pressable>
      )}
      {on && picked && picked.day === task.due_date && !passed && (
        <Text
          accessibilityLiveRegion="polite"
          className="text-start font-semibold text-sm text-muted"
        >
          {t(
            picked.kind === 'today'
              ? 'tasks.reminder.pickedToday'
              : 'tasks.reminder.pickedTomorrow',
          )}
        </Text>
      )}
      {passed && (
        <Text
          accessibilityLiveRegion="polite"
          className="text-start font-bold text-sm text-[#7A5A12]"
        >
          {t('tasks.reminder.passed')}
        </Text>
      )}
      {problem && (
        <Text
          accessibilityLiveRegion="polite"
          className="text-start font-bold text-sm text-[#7A5A12]"
        >
          {t(`tasks.reminder.${problem}`)}
        </Text>
      )}
    </View>
  );
}

import { useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, Text, TextInput, View } from 'react-native';

import { Icon } from '@/components/Icon';
import { Sheet } from '@/components/Sheet';
import { formatNumber, isRTL, type Language } from '@/i18n/language';
import { guessCategory } from '@/lib/categoryGuess';
import { addDays, type LocalDate } from '@/lib/dates';
import { formatSlot, toDbTime } from '@/lib/reminders';
import {
  CATEGORY_MAX,
  CATEGORY_PALETTE,
  categoryName,
  sortCategories,
  type TaskCategory,
  visibleChips,
} from '@/lib/taskCategories';
import {
  defaultReminderMinutes,
  minutesOfDay,
  reminderDay,
  stepWithinDay,
} from '@/lib/taskReminders';
import { pickLine, showTaskToast } from '@/lib/taskToast';
import { cleanTitle, TITLE_MAX } from '@/lib/tasks';
import { useTaskCategories } from '@/lib/useTaskCategories';
import { useAddTask, useTasks } from '@/lib/useTasks';
import { currentPushSupport, ensureThisDevice, withTimeout } from '@/lib/webPush';

import { CategorySheet, type CategorySheetMode } from './CategorySheet';

/** Category chips shown before "More" (2026-12-02 fix round: keep the box calm). */
const CHIPS_SHOWN = 4;

type Props = {
  today: LocalDate;
  /**
   * 'pick': the Tasks tab, with Today / Tomorrow chips (none = Later).
   * A date: Today's tasks, every task goes to that day and the day chips are hidden.
   */
  day: 'pick' | LocalDate;
  onError: (error: unknown) => void;
  /** The new task's id (for a small pop on its row) and its category. */
  onAdded?: (id: string, categoryId: string | null) => void;
};

type Problem = 'blocked' | 'failed' | 'unsupported' | 'iosHint' | 'noAnswer' | null;
const PERMISSION_WAIT_MS = 20_000;

const chipBase =
  'min-h-12 flex-row items-center gap-1.5 rounded-full border-2 px-3.5 active:translate-y-0.5';

/**
 * The fun add box (2A): a green "+", a funny placeholder that changes after each add, and a
 * green arrow once there is text. While typing, optional chips: category (most used first,
 * Groo's guess highlighted), Today / Tomorrow (Tasks tab), Remind. Adding stays type + Enter.
 */
export function TaskAddInput({ today, day, onError, onAdded }: Props) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.language === 'en' ? 'en' : 'ar') as Language;
  const tasks = useTasks();
  const categories = useTaskCategories();
  const add = useAddTask({ onError });
  const input = useRef<TextInput>(null);

  const [text, setText] = useState('');
  const [tooLong, setTooLong] = useState(false);
  // A new funny line after each add (and when the language changes).
  const [round, setRound] = useState(0);
  const placeholder = useMemo(
    () => pickLine('placeholder', t('tasks.placeholders', { returnObjects: true })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [round, lang],
  );
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [pickDay, setPickDay] = useState<'later' | 'today' | 'tomorrow'>('later');
  const [remind, setRemind] = useState<number | null>(null);
  const [remindOpen, setRemindOpen] = useState(false);
  // "+ New" or a long-pressed chip (edit, so unused categories can be managed too).
  const [sheet, setSheet] = useState<CategorySheetMode>(null);
  const [moreOpen, setMoreOpen] = useState(false);

  const list = useMemo(
    () => sortCategories(categories.data ?? [], tasks.data ?? []),
    [categories.data, tasks.data],
  );
  const name = (c: TaskCategory) => categoryName(c, (k) => t(`tasks.categories.${k}`));
  const picked = list.find((c) => c.id === categoryId) ?? null;
  const guess = useMemo(() => (picked ? null : guessCategory(text, list)), [picked, text, list]);
  const guessed = list.find((c) => c.id === guess) ?? null;
  const hasText = text.trim().length > 0;
  const showChips = hasText || picked !== null || remind !== null || pickDay !== 'later';
  // Calm box: the top 4 (plus the guessed / picked one), the rest behind "More".
  const chips = visibleChips(list, {
    max: CHIPS_SHOWN,
    expanded: moreOpen,
    keep: [guessed?.id ?? null, picked?.id ?? null],
  });

  const submit = () => {
    const check = cleanTitle(text);
    if (!check.ok) {
      setTooLong(check.reason === 'tooLong');
      return;
    }
    setTooLong(false);
    const base: LocalDate | null =
      day !== 'pick'
        ? day
        : pickDay === 'today'
          ? today
          : pickDay === 'tomorrow'
            ? addDays(today, 1)
            : null;
    let due = base;
    let remindAt: string | null = null;
    if (remind !== null) {
      // A reminder needs a day and a time still ahead (same rule as the task sheet).
      due = reminderDay(base, remind, today, minutesOfDay(new Date())).day;
      remindAt = toDbTime(remind);
    }
    const id = add.add(check.title, due, { category_id: picked?.id ?? null, remind_at: remindAt });
    onAdded?.(id, picked?.id ?? null);
    showTaskToast(pickLine('added', t('tasks.addedLines', { returnObjects: true })));
    setText('');
    setCategoryId(null);
    setRemind(null);
    setMoreOpen(false);
    setRound((r) => r + 1);
    input.current?.focus();
  };

  const chip = (opts: {
    key: string;
    label: string;
    on: boolean;
    onPress: () => void;
    dot?: string;
    tint?: { bg: string; ink: string; line: string };
    icon?: 'calendar' | 'bell' | 'plus';
    ring?: boolean;
    hint?: string;
    onLongPress?: () => void;
  }) => (
    <Pressable
      key={opts.key}
      accessibilityRole="button"
      accessibilityState={{ selected: opts.on }}
      aria-pressed={opts.on}
      accessibilityLabel={opts.ring ? t('tasks.grooThinks', { name: opts.label }) : opts.label}
      accessibilityHint={opts.hint}
      onPress={opts.onPress}
      onLongPress={opts.onLongPress}
      delayLongPress={450}
      className={`${chipBase} ${opts.on && !opts.tint ? 'border-green-line bg-green-tint' : opts.on ? '' : 'border-line bg-white'}`}
      style={[
        opts.on && opts.tint
          ? { backgroundColor: opts.tint.bg, borderColor: opts.tint.line }
          : undefined,
        opts.ring && !opts.on
          ? { borderColor: opts.dot, borderStyle: 'dashed' as const }
          : undefined,
      ]}
    >
      {opts.ring && !opts.on && <Icon name="sparkle" color="#EE9603" size={16} strokeWidth={2.2} />}
      {opts.dot && <View className="h-3 w-3 rounded-full" style={{ backgroundColor: opts.dot }} />}
      {opts.icon && (
        <Icon
          name={opts.icon}
          color={opts.on ? (opts.tint?.ink ?? '#157A42') : '#6B7570'}
          size={16}
          strokeWidth={2.6}
        />
      )}
      <Text
        numberOfLines={1}
        className={`font-extrabold text-[15px] ${opts.on && !opts.tint ? 'text-green-dark' : opts.on ? '' : 'text-ink'}`}
        style={opts.on && opts.tint ? { color: opts.tint.ink } : undefined}
      >
        {opts.label}
      </Text>
    </Pressable>
  );

  return (
    <View className="gap-1">
      <View className="gap-3 rounded-3xl border-2 border-b-[5px] border-line bg-white p-2.5 focus-within:border-green-line">
        <View className="flex-row items-center gap-2.5">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('tasks.addLabel')}
            onPress={() => input.current?.focus()}
            className="h-12 w-12 items-center justify-center rounded-full border-b-[4px] border-green-dark bg-green"
          >
            <Icon name="plus" color="#FFFFFF" size={24} strokeWidth={3} />
          </Pressable>
          <TextInput
            ref={input}
            accessibilityLabel={t('tasks.addLabel')}
            value={text}
            onChangeText={(v) => {
              setText(v);
              if (tooLong) setTooLong(false);
            }}
            maxLength={TITLE_MAX + 20}
            placeholder={placeholder}
            placeholderTextColor="#9AA39E"
            returnKeyType="done"
            submitBehavior="submit"
            onSubmitEditing={submit}
            className="min-h-12 min-w-0 flex-1 text-start font-bold text-lg text-ink outline-none"
          />
          {hasText && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('tasks.send')}
              onPress={submit}
              className="h-12 w-12 items-center justify-center rounded-full border-b-[4px] border-green-dark bg-green active:translate-y-0.5"
            >
              <View style={isRTL(lang) ? { transform: [{ scaleX: -1 }] } : undefined}>
                <Icon name="arrow" color="#FFFFFF" size={22} strokeWidth={3} />
              </View>
            </Pressable>
          )}
        </View>

        {showChips && (
          <View className="flex-row flex-wrap gap-2">
            {chips.shown.map((c) => {
              const p = CATEGORY_PALETTE[c.color];
              return chip({
                key: c.id,
                label: name(c),
                on: c.id === categoryId,
                dot: p.dot,
                tint: { bg: p.tint, ink: p.ink, line: p.dot },
                ring: c.id === guessed?.id,
                hint: t('tasks.categoryHint'),
                onPress: () => setCategoryId((v) => (v === c.id ? null : c.id)),
                onLongPress: () => setSheet({ kind: 'edit', category: c }),
              });
            })}
            {chips.hidden > 0 &&
              chip({
                key: 'more',
                label: t('tasks.chipMore', { n: formatNumber(chips.hidden, lang) }),
                on: false,
                onPress: () => setMoreOpen(true),
              })}
            {list.length < CATEGORY_MAX &&
              chip({
                key: 'new',
                label: t('tasks.chipNew'),
                on: false,
                icon: 'plus',
                onPress: () => setSheet({ kind: 'new' }),
              })}
            {day === 'pick' &&
              chip({
                key: 'today',
                label: t('tasks.chipToday'),
                on: pickDay === 'today',
                icon: 'calendar',
                onPress: () => setPickDay((v) => (v === 'today' ? 'later' : 'today')),
              })}
            {day === 'pick' &&
              chip({
                key: 'tomorrow',
                label: t('tasks.chipTomorrow'),
                on: pickDay === 'tomorrow',
                icon: 'calendar',
                onPress: () => setPickDay((v) => (v === 'tomorrow' ? 'later' : 'tomorrow')),
              })}
            {chip({
              key: 'remind',
              label:
                remind === null
                  ? t('tasks.chipRemind')
                  : t('tasks.chipRemindAt', { time: formatSlot(remind, lang) }),
              on: remind !== null,
              icon: 'bell',
              onPress: () => setRemindOpen(true),
            })}
          </View>
        )}
      </View>
      {guessed && (
        <Text className="text-start font-semibold text-sm text-muted">
          {t('tasks.grooThinks', { name: name(guessed) })}
        </Text>
      )}
      {tooLong && (
        <Text
          accessibilityLiveRegion="polite"
          className="text-start font-bold text-sm text-[#7A5A12]"
        >
          {t('tasks.tooLong')}
        </Text>
      )}
      <CategorySheet
        mode={sheet}
        categories={categories.data ?? []}
        onClose={() => setSheet(null)}
        onCreated={(id) => setCategoryId(id)}
      />
      <RemindSheet
        visible={remindOpen}
        value={remind}
        onClose={() => setRemindOpen(false)}
        onPick={(m) => setRemind(m)}
      />
    </View>
  );
}

type RemindProps = {
  visible: boolean;
  value: number | null;
  onClose: () => void;
  onPick: (minutes: number | null) => void;
};

/**
 * The Remind chip's small picker: the same −/+ 15-minute stepper as the task sheet. Turning it on
 * asks for notifications first (inside the tap, as browsers need).
 */
function RemindSheet({ visible, value, onClose, onPick }: RemindProps) {
  return (
    <Sheet visible={visible} onClose={onClose}>
      {visible && <RemindBody value={value} onClose={onClose} onPick={onPick} />}
    </Sheet>
  );
}

function RemindBody({ value, onClose, onPick }: Omit<RemindProps, 'visible'>) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.language === 'en' ? 'en' : 'ar') as Language;
  const [minutes, setMinutes] = useState<number | null>(value);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Problem>(null);
  const step =
    'h-12 w-12 items-center justify-center rounded-2xl border-2 border-b-[5px] border-line bg-white active:translate-y-0.5';

  const turnOn = async () => {
    if (busy) return;
    setProblem(null);
    const support = currentPushSupport();
    if (support === 'unsupported') return setProblem('unsupported');
    if (support === 'needsHomeScreen') return setProblem('iosHint');
    setBusy(true);
    try {
      const result = await withTimeout(ensureThisDevice(), PERMISSION_WAIT_MS);
      if (result === 'timeout') return setProblem('noAnswer');
      if (result !== 'ok') return setProblem(result);
      setMinutes(defaultReminderMinutes(minutesOfDay(new Date())));
    } catch {
      setProblem('failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View className="w-full gap-4">
      <Text accessibilityRole="header" className="text-start font-extrabold text-xl text-ink">
        {t('tasks.reminder.title')}
      </Text>
      {minutes === null ? (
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
      ) : (
        <View className="flex-row items-center gap-2">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('tasks.reminder.earlier')}
            onPress={() => setMinutes((m) => (m === null ? m : stepWithinDay(m, -1)))}
            className={step}
          >
            <Icon name="minus" color="#4A554F" size={22} strokeWidth={3} />
          </Pressable>
          <View className="min-w-0 flex-1 flex-row items-center justify-center gap-1.5">
            <Icon name="bell" color="#15A655" size={18} strokeWidth={2.4} />
            <Text
              accessibilityLiveRegion="polite"
              accessibilityLabel={t('tasks.reminder.at', { time: formatSlot(minutes, lang) })}
              className="text-center font-extrabold text-lg text-ink"
              style={{ writingDirection: lang === 'ar' ? 'rtl' : 'ltr' }}
            >
              {formatSlot(minutes, lang)}
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('tasks.reminder.later')}
            onPress={() => setMinutes((m) => (m === null ? m : stepWithinDay(m, 1)))}
            className={step}
          >
            <Icon name="plus" color="#4A554F" size={22} strokeWidth={3} />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('tasks.reminder.remove')}
            onPress={() => setMinutes(null)}
            className="h-12 w-12 items-center justify-center rounded-2xl active:bg-green-tint"
          >
            <Icon name="close" color="#6B7570" size={20} strokeWidth={2.8} />
          </Pressable>
        </View>
      )}
      {problem && (
        <Text
          accessibilityLiveRegion="polite"
          className="text-start font-bold text-sm text-[#7A5A12]"
        >
          {t(`tasks.reminder.${problem}`)}
        </Text>
      )}
      <View className="flex-row gap-2">
        <Pressable
          accessibilityRole="button"
          onPress={onClose}
          className="min-h-12 min-w-0 flex-1 basis-0 items-center justify-center rounded-2xl border-2 border-b-[5px] border-line bg-white active:translate-y-0.5"
        >
          <Text className="font-extrabold text-base text-ink">{t('tasks.categories.cancel')}</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            onPick(minutes);
            onClose();
          }}
          className="min-h-12 min-w-0 flex-1 basis-0 items-center justify-center rounded-2xl border-2 border-b-[5px] border-green-dark bg-green active:translate-y-0.5"
        >
          <Text className="font-extrabold text-base text-white">{t('tasks.categories.save')}</Text>
        </Pressable>
      </View>
    </View>
  );
}

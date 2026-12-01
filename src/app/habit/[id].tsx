import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, Text, useWindowDimensions, View } from 'react-native';

import { FixCountSheet } from '@/components/FixCountSheet';
import { Flame, Star } from '@/components/Flame';
import { HabitCalendar } from '@/components/HabitCalendar';
import { HabitNoteSheet } from '@/components/HabitNoteSheet';
import { HabitSettings } from '@/components/HabitSettings';
import { Icon } from '@/components/Icon';
import { IconBox } from '@/components/IconBox';
import { Screen } from '@/components/Screen';
import { formatNumber, isRTL, type Language } from '@/i18n/language';
import { type LocalDate, monthKey } from '@/lib/dates';
import {
  addMonths,
  doneDays,
  minDailyTarget,
  monthConsistency,
  oldestMonth,
  totals,
} from '@/lib/habitStats';
import { clampCount, formatDay, tapResult } from '@/lib/logging';
import { goodWeeksByHabit, habitStartDate, streaksByHabit } from '@/lib/history';
import { habitDisplayName } from '@/lib/habits';
import { useHistory, useSetCount } from '@/lib/useCheckIns';
import { useHabitNote, useSaveHabitNote } from '@/lib/useHabitNote';
import { useDeleteHabit, useUpdateHabit } from '@/lib/useHabitSettings';
import { saveErrorKey, useHabits } from '@/lib/useHabits';
import { deviceTimeZone, useToday } from '@/lib/useToday';

function close() {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}

export default function HabitDetail() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language as Language;
  const n = (v: number) => formatNumber(v, lang);
  const { id } = useLocalSearchParams<{ id: string }>();
  const desktop = useWindowDimensions().width >= 768;
  const habits = useHabits();
  const today = useToday();
  const timeZone = useMemo(() => (today ? deviceTimeZone() : 'UTC'), [today]);
  const history = useHistory(today);
  const habit = habits.data?.find((h) => h.id === id) ?? null;

  const [message, setMessage] = useState<{ text: string; id: number } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const show = useCallback((text: string) => {
    clearTimeout(timer.current);
    setMessage({ text, id: Date.now() });
    timer.current = setTimeout(() => setMessage(null), 3000);
  }, []);
  const showError = (e: unknown) =>
    show(
      t(saveErrorKey(e) === 'addHabit.errors.offline' ? 'habit.saveOffline' : 'habit.saveError'),
    );
  const setCount = useSetCount({ onError: showError });
  const update = useUpdateHabit({ onError: showError });
  const remove = useDeleteHabit({ onError: showError });
  const note = useHabitNote(habit?.id);
  const saveNote = useSaveHabitNote({ onError: showError });
  const [noteOpen, setNoteOpen] = useState(false);
  const hasNote = !!note.data;
  // Wait for the saved note, so typing never overwrites one that did not load.
  const canOpenNote = !!habit && !habit.id.startsWith('temp-') && note.isSuccess;

  const rows = history.data;
  const done = useMemo(() => (rows && habit ? doneDays(rows, habit.id) : null), [rows, habit]);
  const startDate = habit ? habitStartDate(habit.created_at, timeZone) : today;
  const streak = useMemo(
    () => (rows && habit ? streaksByHabit([habit], rows, today, timeZone)[habit.id] : null),
    [rows, habit, today, timeZone],
  );
  const weeks = useMemo(
    () => (rows && habit ? goodWeeksByHabit([habit], rows, today, timeZone)[habit.id] : 0),
    [rows, habit, today, timeZone],
  );

  // Day taps. Stable (memo'd calendar cells): reads the habit through id/target/done only.
  const habitId = habit?.id;
  const target = habit?.daily_target ?? 1;
  const setCountMutate = setCount.mutate;
  const onDay = useCallback(
    (date: LocalDate) => {
      if (!habitId || habitId.startsWith('temp-') || !done) return;
      const result = tapResult(done.get(date)?.count ?? 0, target);
      // Same as Today: +1 up to the target; single-count undoes; a full multi-count day only hints.
      if (result.kind === 'full') show(t('today.fullHint'));
      else
        setCountMutate({
          habitId,
          date,
          count: result.kind === 'add' ? result.next : 0,
        });
    },
    [habitId, target, done, show, setCountMutate, t],
  );
  const [fixDate, setFixDate] = useState<LocalDate | null>(null);
  const onDayFix = useCallback(
    (date: LocalDate) => {
      if (target > 1 && date <= today) setFixDate(date);
    },
    [target, today, setFixDate],
  );

  const [month, setMonth] = useState(monthKey(today));
  const current = monthKey(today);
  const oldest = done ? oldestMonth(startDate, done, today) : current;
  const shown = month > current ? current : month;

  const header = (
    <View className="flex-row items-center gap-3">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('habit.back')}
        onPress={close}
        className="h-12 w-12 items-center justify-center rounded-2xl border-2 border-b-[5px] border-line bg-white active:translate-y-0.5"
      >
        <View style={isRTL(lang) ? { transform: [{ scaleX: -1 }] } : undefined}>
          <Icon name="back" color="#1F2A24" size={22} strokeWidth={2.8} />
        </View>
      </Pressable>
      {habit && <IconBox icon={habit.icon} size={48} />}
      <View className="min-w-0 flex-1">
        <Text
          accessibilityRole="header"
          numberOfLines={2}
          className="text-start font-extrabold text-2xl text-ink"
        >
          {habit ? habitDisplayName(habit, lang) : t('habit.details')}
        </Text>
        {habit && (
          <Text className="text-start font-semibold text-sm text-muted">
            {t('habit.startedOn', { date: formatLongDate(startDate, lang) })}
          </Text>
        )}
      </View>
      {habit && (
        // Private note: tinted when one exists, outline when empty. Opens a sheet (1A).
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t(hasNote ? 'habit.note.openHasNote' : 'habit.note.open')}
          accessibilityState={{ disabled: !canOpenNote }}
          disabled={!canOpenNote}
          onPress={() => setNoteOpen(true)}
          className={`h-12 w-12 items-center justify-center rounded-2xl border-2 border-b-[5px] active:translate-y-0.5 ${hasNote ? 'border-green-line bg-green-tint' : 'border-line bg-white'} ${canOpenNote ? '' : 'opacity-50'}`}
        >
          <Icon
            name="notes"
            color={hasNote ? '#157A42' : '#6B7570'}
            size={22}
            strokeWidth={hasNote ? 2.6 : 2.2}
          />
        </Pressable>
      )}
    </View>
  );

  if (habits.isPending || (habit && history.isPending)) {
    return (
      <Screen>
        {header}
        <ActivityIndicator color="#15A655" className="py-10" />
      </Screen>
    );
  }
  if (!habit || !done || !streak) {
    return (
      <Screen>
        {header}
        <View className="items-center gap-3 rounded-3xl border-2 border-banner-line bg-banner px-5 py-6">
          <Text className="text-center font-bold text-base text-[#7A5A12]">
            {habits.isError || history.isError ? t('today.loadError') : t('habit.notFound')}
          </Text>
        </View>
      </Screen>
    );
  }

  const consistency = monthConsistency(shown, done, startDate, today);
  const all = totals(done);
  const days = (v: number) => t('habit.days', { count: v, n: n(v) });

  const stats = (
    <View className="gap-3">
      <View className="flex-row gap-3">
        <StatCard
          icon={<Flame size={26} />}
          label={t('habit.currentStreak')}
          value={days(streak.current)}
        />
        <StatCard
          icon={<Star size={26} />}
          label={t('habit.goodWeeks')}
          value={t('habit.weeks', { count: weeks, n: n(weeks) })}
          sub={t('habit.goodWeeksHint')}
        />
      </View>
      <View className="flex-row gap-3">
        <StatCard
          icon={<Icon name="calendar" color="#157A42" size={24} strokeWidth={2.6} />}
          label={t('habit.thisMonth')}
          value={
            consistency.days === 0
              ? t('habit.monthEmpty')
              : t('habit.monthPercent', { n: n(consistency.percent) })
          }
          sub={
            consistency.days === 0
              ? undefined
              : t('habit.monthDone', { done: n(consistency.done), days: n(consistency.days) })
          }
        />
        <StatCard
          icon={<Icon name="clock" color="#C97C00" size={24} strokeWidth={2.6} />}
          label={t('habit.totalDays')}
          value={n(all.done)}
          sub={all.late > 0 ? `${t('habit.lateDays')}: ${n(all.late)}` : undefined}
        />
      </View>
      <Pressable
        accessibilityRole="link"
        onPress={() => router.push({ pathname: '/progress', params: { habit: habit.id } })}
        className="min-h-12 flex-row items-center justify-center gap-1.5 self-center rounded-2xl px-4 active:opacity-70"
      >
        <Text className="font-extrabold text-base text-green-dark">{t('habit.seeProgress')}</Text>
        <View style={isRTL(lang) ? { transform: [{ scaleX: -1 }] } : undefined}>
          <Icon name="forward" color="#157A42" size={18} strokeWidth={2.8} />
        </View>
      </Pressable>
    </View>
  );

  const calendar = (
    <HabitCalendar
      month={shown}
      today={today}
      done={done}
      target={habit.daily_target}
      canPrev={shown > oldest}
      canNext={shown < current}
      onMonth={(d) => setMonth(addMonths(shown, d))}
      onDay={onDay}
      onDayFix={onDayFix}
    />
  );

  const settings = (
    <HabitSettings
      // New saved name (or a rollback) resets the text box to it.
      key={`${habit.name}-${lang}`}
      habit={habit}
      onSave={(patch) => update.mutate({ id: habit.id, patch })}
      minTarget={minDailyTarget(done)}
      deleting={remove.isPending}
      // Wait for the save: on failure we stay here and show the error.
      onDelete={() => !remove.isPending && remove.mutate(habit.id, { onSuccess: close })}
    />
  );

  return (
    <View className="flex-1">
      <Screen>
        {header}
        {message && (
          <View
            key={message.id}
            accessibilityLiveRegion="polite"
            className="rounded-2xl border-2 border-banner-line bg-banner px-4 py-3"
          >
            <Text className="text-center font-bold text-base text-[#7A5A12]">{message.text}</Text>
          </View>
        )}
        {desktop ? (
          <View className="flex-row items-start gap-5">
            <View className="min-w-0 flex-1 gap-5">{calendar}</View>
            <View className="min-w-0 flex-1 gap-5">
              {stats}
              {settings}
            </View>
          </View>
        ) : (
          <>
            {stats}
            {calendar}
            {settings}
          </>
        )}
      </Screen>
      <FixCountSheet
        habit={fixDate ? habit : null}
        count={fixDate ? Math.min(done.get(fixDate)?.count ?? 0, habit.daily_target) : 0}
        subtitle={fixDate ? formatDay(fixDate, lang) : undefined}
        onChange={(c) =>
          fixDate &&
          setCount.mutate({
            habitId: habit.id,
            date: fixDate,
            count: clampCount(c, habit.daily_target),
          })
        }
        onClose={() => setFixDate(null)}
      />
      <HabitNoteSheet
        visible={noteOpen}
        note={note.data ?? null}
        onSave={(text) => saveNote.mutate({ habitId: habit.id, note: text })}
        onClose={() => setNoteOpen(false)}
      />
    </View>
  );
}

function StatCard({
  icon,
  label,
  value,
  sub,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  sub?: string;
}) {
  return (
    <View
      accessible
      accessibilityLabel={[label, value, sub].filter(Boolean).join(', ')}
      className="min-w-0 flex-1 basis-0 gap-1 rounded-3xl border-2 border-b-[6px] border-line bg-white p-4"
    >
      <View className="flex-row items-center gap-2">
        {icon}
        <Text numberOfLines={1} className="shrink text-start font-bold text-sm text-muted">
          {label}
        </Text>
      </View>
      <Text numberOfLines={2} className="text-start font-extrabold text-2xl leading-tight text-ink">
        {value}
      </Text>
      {sub ? (
        <Text numberOfLines={2} className="text-start font-semibold text-sm text-muted">
          {sub}
        </Text>
      ) : null}
    </View>
  );
}

/** "20 November 2026" / "٢٠ نوفمبر ٢٠٢٦". Formatted in UTC so the date string never shifts. */
function formatLongDate(date: string, lang: Language): string {
  const [y, m, d] = date.split('-').map(Number);
  return new Intl.DateTimeFormat(lang === 'ar' ? 'ar-EG' : 'en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(y, m - 1, d)));
}

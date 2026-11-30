import { router } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, Text, useWindowDimensions, View } from 'react-native';
import Animated, { FadeInUp, FadeOut } from 'react-native-reanimated';

import { DaySwitcher } from '@/components/DaySwitcher';
import { FixCountSheet } from '@/components/FixCountSheet';
import { GroupBanners } from '@/components/groups/GroupBanners';
import { SquadPanel } from '@/components/groups/SquadPanel';
import { HabitCard } from '@/components/HabitCard';
import { Icon } from '@/components/Icon';
import { Logo } from '@/components/Logo';
import { type Celebration, MilestoneCelebration } from '@/components/MilestoneCelebration';
import {
  Screen,
  SIDE_PANEL_GAP,
  SIDE_PANEL_MIN_SCREEN,
  SIDE_PANEL_WIDTH,
} from '@/components/Screen';
import { StatChips } from '@/components/StatChips';
import { TodayTasks } from '@/components/tasks/TodayTasks';
import { WelcomeBack } from '@/components/WelcomeBack';
import { formatNumber, type Language } from '@/i18n/language';
import { clearAddedToast, useAddedToast } from '@/lib/addedToast';
import { addDays, type LocalDate } from '@/lib/dates';
import { askToRevive } from '@/lib/groupPrompts';
import { feedbackFor, isFreshStart, nextMessageIndex, shouldShowWelcomeBack } from '@/lib/feedback';
import { type Habit, habitDisplayName } from '@/lib/habits';
import {
  anyLoggedOn,
  bestCurrentStreak,
  streakChange,
  streaksByHabit,
  weekPoints,
} from '@/lib/history';
import { clampCount, countsByHabit, stepDay, tapResult } from '@/lib/logging';
import type { Streak } from '@/lib/streaks';
import { useCheckIns, useHistory, useSetCount } from '@/lib/useCheckIns';
import { useGroups } from '@/lib/useGroups';
import { saveErrorKey, useHabits } from '@/lib/useHabits';
import { deviceTimeZone, useToday } from '@/lib/useToday';
import { useWelcomeDismissal } from '@/lib/useWelcomeBack';

const openAddHabit = () => router.push('/add-habit');

export default function Today() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language as Language;
  const n = (v: number) => formatNumber(v, lang);
  const { width } = useWindowDimensions();
  // On desktop the logo already sits in the side nav.
  const showLogo = width < 768;
  const columns = width >= 1024 ? 3 : 2;
  // Wide desktop: the squad panel sits on the end side (approved desktop design).
  const myGroups = useGroups();
  const side = width >= SIDE_PANEL_MIN_SCREEN && (myGroups.data?.length ?? 0) > 0;
  const habits = useHabits();
  const today = useToday();
  // null = follow today (rolls over at local midnight).
  const [picked, setPicked] = useState<LocalDate | null>(null);
  const date = picked && picked < today ? picked : today;
  const [message, showMessage, hideMessage] = useLogMessage();
  const checkIns = useCheckIns(date);
  const counts = countsByHabit(checkIns.data ?? []);
  const setCount = useSetCount({
    onError: (e) =>
      showMessage(
        t(saveErrorKey(e) === 'addHabit.errors.offline' ? 'today.saveOffline' : 'today.saveError'),
      ),
  });
  const [fixId, setFixId] = useState<string | null>(null);
  const fixHabit = habits.data?.find((h) => h.id === fixId) ?? null;

  // Streaks + points come from the last 400 days of check-ins (one cached query).
  // The phone's timezone, read once per day (it only matters for habit start days).
  const timeZone = useMemo(() => (today ? deviceTimeZone() : 'UTC'), [today]);
  const history = useHistory(today);
  const rows = history.data;
  const stats = useMemo(
    () =>
      rows && habits.data
        ? {
            streaks: streaksByHabit(habits.data, rows, today, timeZone),
            points: weekPoints(habits.data, rows, today),
            loggedToday: anyLoggedOn(rows, today),
            loggedYesterday: anyLoggedOn(rows, addDays(today, -1)),
          }
        : null,
    [habits.data, rows, today, timeZone],
  );
  const streaks: Record<string, Streak> | null = stats?.streaks ?? null;
  const welcome = useWelcomeDismissal();
  const showWelcome =
    !!stats &&
    welcome.loaded &&
    shouldShowWelcomeBack({
      streaks: Object.values(stats.streaks),
      loggedYesterday: stats.loggedYesterday,
      loggedToday: stats.loggedToday,
      dismissedOn: welcome.dismissedOn,
      today,
    });
  const [celebration, setCelebration] = useState<Celebration | null>(null);
  // `logged` = the tap added +1 (sparkle); undo and full taps only pop.
  const [pop, setPop] = useState({ id: '', n: 0, logged: false });
  const lastCheer = useRef<number | null>(null);
  // Each milestone is celebrated once per habit per day (an undo + redo doesn't repeat it).
  const celebrated = useRef(new Set<string>());

  const cheer = () => {
    const list = t('today.cheers', { returnObjects: true }) as unknown;
    if (!Array.isArray(list) || list.length === 0) return '';
    const i = nextMessageIndex(list.length, lastCheer.current);
    lastCheer.current = i;
    return String(list[i]);
  };
  const progressMsg = (count: number, target: number) =>
    t('today.progressMsg', { msg: cheer(), count: n(count), target: n(target) });

  const save = (habit: Habit, count: number) =>
    setCount.mutate({ habitId: habit.id, date, count: clampCount(count, habit.daily_target) });

  const tap = (habit: Habit) => {
    const prevCount = counts[habit.id] ?? 0;
    const target = habit.daily_target;
    const result = tapResult(prevCount, target);
    setPop((p) => ({ id: habit.id, n: p.n + 1, logged: result.kind === 'add' }));
    if (result.kind === 'add') {
      // Streak before/after, from the history as it was before this tap.
      const change = rows ? streakChange(habit, rows, date, result.next, today, timeZone) : null;
      save(habit, result.next);
      // A first log on a past day may need a revive for the group streak (the offer decides).
      if (date !== today && prevCount === 0) askToRevive(habit, date);
      const fb = feedbackFor({
        prevCount,
        nextCount: result.next,
        target,
        isToday: date === today,
        prevStreak: change?.prev ?? null,
        nextStreak: change?.next ?? null,
        comeback: showWelcome,
      });
      // Today's first log uses up the welcome card, whatever message it gets.
      if (showWelcome && date === today) welcome.dismiss(today);
      if (fb.kind === 'milestone') {
        const seen = `${habit.id}:${today}:${fb.days}`;
        if (!celebrated.current.has(seen)) {
          celebrated.current.add(seen);
          hideMessage();
          setCelebration({ habitName: habitDisplayName(habit, lang), days: fb.days });
        } else showMessage(target > 1 ? progressMsg(result.next, target) : cheer(), true);
      } else if (fb.kind === 'comeback') {
        showMessage(t('today.comeback'), true);
      } else if (fb.kind === 'progress') showMessage(progressMsg(result.next, target), true);
      else if (fb.kind === 'allDone') showMessage(t('today.allDone', { n: n(target) }), true);
      else showMessage(cheer(), true);
    } else if (result.kind === 'undo') {
      save(habit, 0);
      showMessage(t('today.undone'));
    } else showMessage(t('today.fullHint'));
  };

  return (
    <View className="flex-1">
      <Screen>
        <View
          className={side ? 'flex-row items-start' : 'gap-5'}
          style={side ? { gap: SIDE_PANEL_GAP } : undefined}
        >
          <View className="min-w-0 flex-1 gap-5">
            <View className="flex-row items-center justify-between">
              <Text accessibilityRole="header" className="font-extrabold text-3xl text-ink">
                {t('today.title')}
              </Text>
              <View className="flex-row items-center gap-2.5">
                {stats && habits.data && habits.data.length > 0 && (
                  <StatChips
                    bestStreak={bestCurrentStreak(stats.streaks)}
                    points={stats.points}
                    wide={!showLogo}
                  />
                )}
                {showLogo && <Logo height={26} />}
              </View>
            </View>
            {showWelcome && <WelcomeBack onClose={() => welcome.dismiss(today)} />}
            <AddedToast />
            <GroupBanners today={today} timeZone={timeZone} />
            {habits.isPending ? (
              <ActivityIndicator color="#15A655" className="py-10" />
            ) : habits.isError ? (
              <View
                accessibilityLiveRegion="polite"
                className="items-center gap-3 rounded-3xl border-2 border-banner-line bg-banner px-5 py-6"
              >
                <Text className="text-center font-bold text-base text-[#7A5A12]">
                  {t('today.loadError')}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => void habits.refetch()}
                  className="min-h-12 justify-center rounded-2xl border-2 border-b-[5px] border-line bg-white px-5 active:translate-y-0.5"
                >
                  <Text className="font-extrabold text-base text-ink">{t('today.retry')}</Text>
                </Pressable>
              </View>
            ) : habits.data.length === 0 ? (
              <EmptyToday />
            ) : (
              <>
                <DaySwitcher
                  date={date}
                  today={today}
                  onChange={(delta) => setPicked(stepDay(date, today, delta))}
                  onToday={() => setPicked(null)}
                />
                <HabitGrid
                  habits={habits.data}
                  columns={columns}
                  counts={counts}
                  streaks={streaks}
                  isToday={date === today}
                  pop={pop}
                  onTap={tap}
                  onFix={(h) => setFixId(h.id)}
                />
              </>
            )}
            {habits.isSuccess && (
              <TodayTasks
                date={date}
                today={today}
                timeZone={timeZone}
                onError={(e) =>
                  showMessage(
                    t(
                      saveErrorKey(e) === 'addHabit.errors.offline'
                        ? 'tasks.saveOffline'
                        : 'tasks.saveError',
                    ),
                  )
                }
              />
            )}
          </View>
          {side && (
            <View style={{ width: SIDE_PANEL_WIDTH }}>
              <SquadPanel today={today} />
            </View>
          )}
        </View>
        <FixCountSheet
          habit={fixHabit}
          count={fixHabit ? Math.min(counts[fixHabit.id] ?? 0, fixHabit.daily_target) : 0}
          onChange={(n) => fixHabit && save(fixHabit, n)}
          onClose={() => setFixId(null)}
          onDetails={() => {
            const id = fixId;
            setFixId(null);
            if (id) router.push({ pathname: '/habit/[id]', params: { id } });
          }}
        />
      </Screen>
      <LogMessage text={message} />
      <MilestoneCelebration celebration={celebration} onClose={() => setCelebration(null)} />
    </View>
  );
}

type Message = { text: string; id: number; cheer: boolean };

/**
 * One short message at a time (check-in cheer, undo, full hint, save error). Hides after 2.5 s.
 * `cheer` = a check-in message: shown with the green check.
 */
function useLogMessage(): [Message | null, (text: string, cheer?: boolean) => void, () => void] {
  const [message, setMessage] = useState<Message | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const show = (text: string, cheer = false) => {
    clearTimeout(timer.current);
    setMessage({ text, id: Date.now(), cheer });
    timer.current = setTimeout(() => setMessage(null), 2500);
  };
  const hide = () => {
    clearTimeout(timer.current);
    setMessage(null);
  };
  return [message, show, hide];
}

function LogMessage({ text }: { text: Message | null }) {
  if (!text) return null;
  return (
    // Floats above the grid so it is seen however far the list is scrolled.
    <Animated.View
      key={text.id}
      entering={FadeInUp.springify()}
      exiting={FadeOut}
      accessibilityLiveRegion="polite"
      pointerEvents="none"
      style={{ position: 'absolute', bottom: 16, left: 16, right: 16, alignItems: 'center' }}
    >
      <View className="w-full max-w-[340px] flex-row items-center justify-center gap-2 rounded-[18px] border-2 border-b-[5px] border-line bg-white px-4 py-3">
        {text.cheer && (
          <View className="h-[26px] w-[26px] items-center justify-center rounded-full bg-green">
            <Icon name="check" color="#FFFFFF" size={14} strokeWidth={3.5} />
          </View>
        )}
        <Text className="shrink text-center font-extrabold text-base text-ink">{text.text}</Text>
      </View>
    </Animated.View>
  );
}

function EmptyToday() {
  const { t } = useTranslation();
  return (
    <View className="items-center gap-2 rounded-3xl border-2 border-b-[6px] border-banner-line bg-banner px-5 py-8">
      <View className="h-16 w-16 items-center justify-center rounded-2xl bg-green">
        <Icon name="sprout" color="#FFFFFF" size={36} />
      </View>
      <Text className="text-center font-extrabold text-2xl text-ink">{t('today.emptyTitle')}</Text>
      <Text className="max-w-md text-center font-semibold text-base text-muted">
        {t('today.emptyBody')}
      </Text>
      <Pressable
        accessibilityRole="button"
        onPress={openAddHabit}
        className="mt-3 min-h-14 flex-row items-center justify-center gap-2 rounded-2xl border-2 border-b-[6px] border-green-dark bg-green px-6 active:translate-y-0.5"
      >
        <Icon name="plus" color="#FFFFFF" size={22} strokeWidth={2.8} />
        <Text className="font-extrabold text-lg text-white">{t('today.addFirst')}</Text>
      </Pressable>
    </View>
  );
}

type Cell = { kind: 'habit'; habit: Habit } | { kind: 'add' } | { kind: 'spacer' };

type GridProps = {
  habits: Habit[];
  columns: number;
  counts: Record<string, number>;
  streaks: Record<string, Streak> | null;
  isToday: boolean;
  pop: { id: string; n: number; logged: boolean };
  onTap: (habit: Habit) => void;
  onFix: (habit: Habit) => void;
};

function HabitGrid({ habits, columns, counts, streaks, isToday, pop, onTap, onFix }: GridProps) {
  const cells: Cell[] = [
    ...habits.map((habit) => ({ kind: 'habit' as const, habit })),
    { kind: 'add' },
  ];
  while (cells.length % columns !== 0) cells.push({ kind: 'spacer' });
  const rows: Cell[][] = [];
  for (let i = 0; i < cells.length; i += columns) rows.push(cells.slice(i, i + columns));

  return (
    <View className="gap-3">
      {rows.map((row, r) => (
        <View key={r} className="flex-row gap-3">
          {row.map((cell, c) =>
            cell.kind === 'habit' ? (
              <HabitCard
                key={cell.habit.id}
                habit={cell.habit}
                count={counts[cell.habit.id] ?? 0}
                streak={streaks?.[cell.habit.id]?.current ?? 0}
                freshStart={
                  isToday && isFreshStart(streaks?.[cell.habit.id], counts[cell.habit.id] ?? 0)
                }
                pop={pop.id === cell.habit.id ? pop.n : 0}
                sparkle={pop.id === cell.habit.id && pop.logged}
                onTap={() => onTap(cell.habit)}
                onFix={() => onFix(cell.habit)}
              />
            ) : cell.kind === 'add' ? (
              <AddTile key="add" />
            ) : (
              // Same padding + border as a card so every column gets the same width.
              <View
                key={`s${c}`}
                className="min-w-0 flex-1 basis-0 border-2 border-transparent p-4"
              />
            ),
          )}
        </View>
      ))}
    </View>
  );
}

function AddTile() {
  const { t } = useTranslation();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t('today.addTile')}
      onPress={openAddHabit}
      className="min-h-[124px] min-w-0 flex-1 basis-0 items-center justify-center gap-1.5 rounded-3xl border-2 border-dashed border-green-line bg-green-tint p-4 active:translate-y-0.5"
    >
      <View className="h-12 w-12 items-center justify-center rounded-full bg-green">
        <Icon name="plus" color="#FFFFFF" size={26} strokeWidth={2.8} />
      </View>
      <Text className="font-extrabold text-base text-green-dark">{t('today.addTile')}</Text>
    </Pressable>
  );
}

function AddedToast() {
  const { t } = useTranslation();
  const name = useAddedToast();
  useEffect(() => {
    if (!name) return;
    const id = setTimeout(clearAddedToast, 3500);
    return () => clearTimeout(id);
  }, [name]);
  if (!name) return null;
  return (
    <Animated.View
      entering={FadeInUp.springify()}
      exiting={FadeOut}
      accessibilityLiveRegion="polite"
    >
      <View className="flex-row items-center gap-3 rounded-2xl border-2 border-b-[5px] border-green-line bg-green-tint px-4 py-3">
        <View className="h-8 w-8 items-center justify-center rounded-full bg-green">
          <Icon name="check" color="#FFFFFF" size={18} strokeWidth={3} />
        </View>
        <Text className="flex-1 text-start font-extrabold text-base text-green-dark">
          {t('today.added', { name })}
        </Text>
      </View>
    </Animated.View>
  );
}

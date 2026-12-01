import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Platform, Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';

import { Flame, Star } from '@/components/Flame';
import { Icon } from '@/components/Icon';
import { IconBox } from '@/components/IconBox';
import { SCREEN_MAX_WIDTH, Screen } from '@/components/Screen';
import { formatNumber, isRTL, type Language } from '@/i18n/language';
import type { LocalDate } from '@/lib/dates';
import { habitDisplayName } from '@/lib/habits';
import { habitStartDate } from '@/lib/history';
import { groupByYear, type PeriodBox, type PeriodKind, periodBoxes } from '@/lib/progress';
import { useHabitHistory } from '@/lib/useCheckIns';
import { useHabits } from '@/lib/useHabits';
import { deviceTimeZone, useToday } from '@/lib/useToday';

const card = 'rounded-3xl border-2 border-b-[6px] border-line bg-white p-4';
const KINDS: PeriodKind[] = ['month', 'year'];
const GAP = 8;

function close() {
  if (router.canGoBack()) router.back();
  else router.replace('/me');
}

/** Formatted in UTC so the date string never shifts (same as the habit screen). */
const formatters = new Map<string, Intl.DateTimeFormat>();
function fmt(date: LocalDate, lang: Language, options: Intl.DateTimeFormatOptions): string {
  const [y, m, d] = date.split('-').map(Number);
  const key = `${lang}${JSON.stringify(options)}`;
  let f = formatters.get(key);
  if (!f) {
    f = new Intl.DateTimeFormat(lang === 'ar' ? 'ar-EG' : 'en-GB', { ...options, timeZone: 'UTC' });
    formatters.set(key, f);
  }
  return f.format(new Date(Date.UTC(y, m - 1, d)));
}

/** Boxes per row: 3 on a phone, more on wider screens. */
function columnsFor(contentWidth: number): number {
  if (contentWidth >= 760) return 6;
  if (contentWidth >= 540) return 4;
  return 3;
}

/**
 * My progress (v2, Joe 2026-12-01): one habit at a time, a box per month or per year with days
 * done, longest day streak and longest good-weeks streak inside it. No points, no totals.
 * Newest year first (current year on top); months run Jan to Dec inside each year.
 */
export default function Progress() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language as Language;
  const n = (v: number) => formatNumber(v, lang);
  const flip = isRTL(lang) ? { transform: [{ scaleX: -1 }] } : undefined;
  const params = useLocalSearchParams<{ habit?: string }>();
  const habits = useHabits();
  const today = useToday();
  const timeZone = useMemo(() => deviceTimeZone(), []);
  const { width } = useWindowDimensions();
  const cols = columnsFor(Math.min(width - 32, SCREEN_MAX_WIDTH));

  const [kind, setKind] = useState<PeriodKind>('month');
  const [picked, setPicked] = useState<string | null>(null);
  const chipsRef = useRef<ScrollView>(null);
  const selectedChipRef = useRef<View>(null);
  const revealed = useRef(false);
  const list = useMemo(() => habits.data ?? [], [habits.data]);
  const selected =
    list.find((h) => h.id === picked) ?? list.find((h) => h.id === params.habit) ?? list[0] ?? null;
  const history = useHabitHistory(selected?.id ?? null);

  const boxes = useMemo(() => {
    if (!selected || !history.data) return [];
    const rules = {
      startDate: habitStartDate(selected.created_at, timeZone),
      restDaysPerWeek: selected.rest_days_per_week,
    };
    return periodBoxes(kind, history.data, rules, today);
  }, [selected, history.data, kind, today, timeZone]);
  const hasLogs = (history.data ?? []).some((r) => r.count >= 1 && r.local_date <= today);

  const header = (
    <View className="flex-row items-center gap-3">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('progress.back')}
        onPress={close}
        className="h-12 w-12 items-center justify-center rounded-2xl border-2 border-b-[5px] border-line bg-white active:translate-y-0.5"
      >
        <View style={flip}>
          <Icon name="back" color="#1F2A24" size={22} strokeWidth={2.8} />
        </View>
      </Pressable>
      <Text accessibilityRole="header" className="min-w-0 flex-1 text-start font-extrabold text-2xl text-ink">
        {t('progress.title')}
      </Text>
    </View>
  );

  const errorCard = (onRetry: () => void) => (
    <View className="items-center gap-3 rounded-3xl border-2 border-banner-line bg-banner px-5 py-6">
      <Text className="text-center font-bold text-base text-[#7A5A12]">{t('progress.loadError')}</Text>
      <Pressable
        accessibilityRole="button"
        onPress={onRetry}
        className="min-h-12 items-center justify-center rounded-2xl border-2 border-b-[5px] border-line bg-white px-6 active:translate-y-0.5"
      >
        <Text className="font-extrabold text-base text-ink">{t('progress.retry')}</Text>
      </Pressable>
    </View>
  );

  if (habits.isPending) {
    return (
      <Screen>
        {header}
        <ActivityIndicator color="#15A655" className="py-10" />
      </Screen>
    );
  }

  if (habits.isError) {
    return (
      <Screen>
        {header}
        {errorCard(() => void habits.refetch())}
      </Screen>
    );
  }

  if (!selected) {
    return (
      <Screen>
        {header}
        <View className={`${card} items-center gap-4 py-8`}>
          <Text className="text-center font-bold text-base text-muted">{t('progress.noHabits')}</Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => router.replace('/add-habit')}
            className="min-h-12 items-center justify-center rounded-2xl border-b-[5px] border-green-dark bg-green px-6 active:translate-y-0.5"
          >
            <Text className="font-extrabold text-base text-white">{t('progress.addHabit')}</Text>
          </Pressable>
        </View>
      </Screen>
    );
  }

  /** Opened with ?habit=<id>: scroll the chip row once so the selected chip is visible. */
  const revealChip = (x: number) => {
    if (revealed.current || !params.habit || selected.id !== params.habit) return;
    revealed.current = true;
    if (Platform.OS === 'web') {
      // RN Web renders a DOM node; scrollIntoView handles RTL scroll offsets for us.
      const node = selectedChipRef.current as unknown as {
        scrollIntoView?: (options: ScrollIntoViewOptions) => void;
      } | null;
      node?.scrollIntoView?.({ block: 'nearest', inline: 'center' });
    } else {
      chipsRef.current?.scrollTo({ x: Math.max(0, x - 16), animated: false });
    }
  };

  const boxLabel = (b: PeriodBox) =>
    t('progress.boxLabel', {
      period:
        kind === 'month'
          ? fmt(b.start, lang, { month: 'long', year: 'numeric' })
          : fmt(b.start, lang, { year: 'numeric' }),
      days: t('progress.daysOf', { count: b.possible, done: n(b.done), n: n(b.possible) }),
      streak: t('progress.longestStreak', { count: b.longestStreak, n: n(b.longestStreak) }),
      weeks: t('progress.longestWeeks', { count: b.longestGoodWeeks, n: n(b.longestGoodWeeks) }),
    });

  // Digit-only labels (years, counts) have no strong direction: pin it so they align to the start in Arabic.
  const dirStyle = { writingDirection: lang === 'ar' ? 'rtl' : 'ltr' } as const;
  // Year boxes hold 3-digit numbers: one column fewer so the flame and star stay on one line.
  const boxCols = kind === 'year' ? Math.max(2, cols - 1) : cols;

  const grid = (items: PeriodBox[]) => (
    <View className="flex-row flex-wrap" style={{ margin: -GAP / 2 }}>
      {items.map((b) => (
        <View key={b.key} style={{ width: `${100 / boxCols}%`, padding: GAP / 2 }}>
          <View
            accessible
            accessibilityLabel={boxLabel(b)}
            className={`min-h-12 gap-1 rounded-2xl border-2 border-b-[4px] bg-white px-3 py-2.5 ${b.current ? 'border-green' : 'border-line'}`}
          >
            <Text numberOfLines={1} style={dirStyle} className="text-start font-bold text-sm text-muted">
              {kind === 'month' ? fmt(b.start, lang, { month: 'long' }) : fmt(b.start, lang, { year: 'numeric' })}
            </Text>
            {b.possible === 0 ? (
              <Text numberOfLines={1} className="text-start font-semibold text-xs text-muted">
                {t('progress.noDays')}
              </Text>
            ) : (
              <Text numberOfLines={1} style={dirStyle} className="text-start">
                <Text className="font-extrabold text-2xl text-ink">{n(b.done)}</Text>
                <Text className="font-bold text-sm text-muted">{` / ${n(b.possible)}`}</Text>
              </Text>
            )}
            <View className="flex-row flex-wrap items-center gap-x-2.5 gap-y-1">
              <View className="flex-row items-center gap-1">
                <Flame size={14} />
                <Text className="font-bold text-sm text-ink">{n(b.longestStreak)}</Text>
              </View>
              <View className="flex-row items-center gap-1">
                <Star size={14} />
                <Text className="font-bold text-sm text-ink">{n(b.longestGoodWeeks)}</Text>
              </View>
            </View>
          </View>
        </View>
      ))}
    </View>
  );

  return (
    <Screen>
      {header}

      <ScrollView
        ref={chipsRef}
        horizontal
        showsHorizontalScrollIndicator={false}
        accessibilityLabel={t('progress.habitsLabel')}
        contentContainerClassName="gap-2"
      >
        {list.map((h) => {
          const active = h.id === selected.id;
          return (
            <Pressable
              key={h.id}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              onPress={() => setPicked(h.id)}
              ref={active ? selectedChipRef : undefined}
              onLayout={active ? (e) => revealChip(e.nativeEvent.layout.x) : undefined}
              className={`min-h-12 flex-row items-center gap-2 rounded-2xl border-2 border-b-[5px] py-1.5 pe-4 ps-2 active:translate-y-0.5 ${active ? 'border-green-line bg-green-tint' : 'border-line bg-white'}`}
            >
              <IconBox icon={h.icon} size={32} />
              <Text
                numberOfLines={1}
                className={`max-w-[180px] font-extrabold text-base ${active ? 'text-green-dark' : 'text-[#4A554F]'}`}
              >
                {habitDisplayName(h, lang)}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <View className="flex-row gap-2">
        {KINDS.map((k) => {
          const active = k === kind;
          return (
            <Pressable
              key={k}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              onPress={() => setKind(k)}
              className={`min-h-12 flex-1 items-center justify-center rounded-2xl border-2 border-b-[5px] active:translate-y-0.5 ${active ? 'border-green-line bg-green-tint' : 'border-line bg-white'}`}
            >
              <Text className={`font-extrabold text-base ${active ? 'text-green-dark' : 'text-[#4A554F]'}`}>
                {t(k === 'month' ? 'progress.months' : 'progress.years')}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {history.isPending ? (
        <ActivityIndicator color="#15A655" className="py-10" />
      ) : history.isError ? (
        errorCard(() => void history.refetch())
      ) : (
        <>
          <View
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            className="flex-row flex-wrap items-center gap-x-4 gap-y-1"
          >
            <View className="flex-row items-center gap-1.5">
              <Flame size={16} />
              <Text className="font-semibold text-sm text-muted">{t('progress.legendStreak')}</Text>
            </View>
            <View className="flex-row items-center gap-1.5">
              <Star size={16} />
              <Text className="font-semibold text-sm text-muted">{t('progress.legendWeeks')}</Text>
            </View>
          </View>

          {!hasLogs && (
            <View className="rounded-2xl border-2 border-banner-line bg-banner px-4 py-3">
              <Text className="text-center font-bold text-base text-[#7A5A12]">{t('progress.noLogs')}</Text>
            </View>
          )}

          {kind === 'month' ? (
            <View className="gap-4">
              {groupByYear(boxes).reverse().map((g) => (
                <View key={g.year} className="gap-2">
                  <Text accessibilityRole="header" style={dirStyle} className="text-start font-extrabold text-lg text-ink">
                    {fmt(`${g.year}-01-01`, lang, { year: 'numeric' })}
                  </Text>
                  {grid(g.months)}
                </View>
              ))}
            </View>
          ) : (
            grid([...boxes].reverse())
          )}
        </>
      )}
    </Screen>
  );
}

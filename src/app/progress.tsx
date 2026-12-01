import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';

import { Icon } from '@/components/Icon';
import { IconBox } from '@/components/IconBox';
import { Screen } from '@/components/Screen';
import { formatNumber, isRTL, type Language } from '@/i18n/language';
import type { LocalDate } from '@/lib/dates';
import { weekdayHeaderDates } from '@/lib/habitStats';
import { habitDisplayName } from '@/lib/habits';
import { habitStartDate, historyStart } from '@/lib/history';
import {
  habitPeriod,
  canGoBack,
  isCurrentOrFuture,
  isLimitedByHistory,
  loggedDays,
  monthDays,
  oldestDay,
  periodDays,
  periodEnd,
  periodStart,
  type Range,
  shiftPeriod,
  yearMonths,
} from '@/lib/progress';
import { useHistory } from '@/lib/useCheckIns';
import { useHabits } from '@/lib/useHabits';
import { deviceTimeZone, useToday } from '@/lib/useToday';

const card = 'rounded-3xl border-2 border-b-[6px] border-line bg-white p-4';
const RANGES: Range[] = ['week', 'month', 'year'];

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

function periodLabel(range: Range, start: LocalDate, lang: Language): string {
  if (range === 'year') return fmt(start, lang, { year: 'numeric' });
  if (range === 'month') return fmt(start, lang, { month: 'long', year: 'numeric' });
  const end = periodEnd('week', start);
  return `${fmt(start, lang, { day: 'numeric', month: 'short' })} - ${fmt(end, lang, { day: 'numeric', month: 'short', year: 'numeric' })}`;
}

/** My progress: which days you showed up, and the % of days done per habit. No points, no totals. */
export default function Progress() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language as Language;
  const n = (v: number) => formatNumber(v, lang);
  const flip = isRTL(lang) ? { transform: [{ scaleX: -1 }] } : undefined;
  const habits = useHabits();
  const today = useToday();
  const timeZone = useMemo(() => deviceTimeZone(), []);
  const history = useHistory(today);

  const [range, setRange] = useState<Range>('week');
  const [start, setStart] = useState<LocalDate | null>(null);
  const shownStart = start ?? periodStart(range, today);
  const end = periodEnd(range, shownStart);
  const dataStart = historyStart(today);
  const atCurrent = isCurrentOrFuture(range, shownStart, today);
  const rows = history.data;

  const pickRange = (next: Range) => {
    setRange(next);
    setStart(null); // jump to the current period of the new range
  };
  const go = (delta: -1 | 1) => {
    if ((delta === 1 && atCurrent) || (delta === -1 && !canPrev)) return;
    setStart(shiftPeriod(range, shownStart, delta));
  };

  // Only active habits count, so the grid and the list below always agree.
  const logged = useMemo(
    () =>
      rows
        ? loggedDays(rows, shownStart, end, new Set((habits.data ?? []).map((h) => h.id)))
        : new Set<LocalDate>(),
    [rows, habits.data, shownStart, end],
  );
  const starts = useMemo(
    () => (habits.data ?? []).map((h) => ({ id: h.id, start: habitStartDate(h.created_at, timeZone) })),
    [habits.data, timeZone],
  );
  const items = useMemo(
    () =>
      (habits.data ?? []).map((h, i) => ({
        habit: h,
        stats: rows ? habitPeriod(rows, h.id, starts[i].start, shownStart, end, today, dataStart) : null,
      })),
    [habits.data, rows, starts, shownStart, end, today, dataStart],
  );
  const oldest = useMemo(
    () => (rows ? oldestDay(rows, starts, dataStart, today) : dataStart),
    [rows, starts, dataStart, today],
  );
  const canPrev = canGoBack(range, shownStart, oldest);
  const months = useMemo(
    () => (range === 'year' ? yearMonths(shownStart).map((m) => ({ m, days: monthDays(m) })) : []),
    [range, shownStart],
  );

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

  if (habits.isPending || history.isPending) {
    return (
      <Screen>
        {header}
        <ActivityIndicator color="#15A655" className="py-10" />
      </Screen>
    );
  }

  if (habits.isError || history.isError) {
    return (
      <Screen>
        {header}
        <View className="items-center rounded-3xl border-2 border-banner-line bg-banner px-5 py-6">
          <Text className="text-center font-bold text-base text-[#7A5A12]">{t('today.loadError')}</Text>
        </View>
      </Screen>
    );
  }

  if ((habits.data ?? []).length === 0) {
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

  const arrow = (delta: -1 | 1, disabled: boolean) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t(delta === -1 ? 'progress.prev' : 'progress.next')}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={() => go(delta)}
      className={`h-12 w-12 items-center justify-center rounded-2xl border-2 border-b-[5px] border-line bg-white active:translate-y-0.5 ${disabled ? 'opacity-30' : ''}`}
    >
      <View style={flip}>
        <Icon name={delta === -1 ? 'back' : 'forward'} color="#1F2A24" size={22} strokeWidth={2.8} />
      </View>
    </Pressable>
  );

  const dayLabel = (d: LocalDate) =>
    t(logged.has(d) ? 'progress.dayLogged' : 'progress.dayNotLogged', {
      date: fmt(d, lang, { day: 'numeric', month: 'long' }),
    });

  return (
    <Screen>
      {header}

      <View className="flex-row gap-2">
        {RANGES.map((r) => {
          const active = r === range;
          return (
            <Pressable
              key={r}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              onPress={() => pickRange(r)}
              className={`min-h-12 flex-1 items-center justify-center rounded-2xl border-2 border-b-[5px] active:translate-y-0.5 ${active ? 'border-green-line bg-green-tint' : 'border-line bg-white'}`}
            >
              <Text className={`font-extrabold text-base ${active ? 'text-green-dark' : 'text-[#4A554F]'}`}>
                {t(`progress.${r}`)}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <View className="flex-row items-center gap-2">
        {arrow(-1, !canPrev)}
        <Text
          accessibilityRole="header"
          accessibilityLiveRegion="polite"
          numberOfLines={1}
          className="flex-1 text-center font-extrabold text-lg text-ink"
        >
          {periodLabel(range, shownStart, lang)}
        </Text>
        {arrow(1, atCurrent)}
      </View>

      <View className={`${card} gap-3`}>
        <Text className="text-start font-extrabold text-base text-ink">{t('progress.loggedDays')}</Text>
        {range === 'week' && (
          <View className="flex-row gap-2">
            {periodDays('week', shownStart).map((d) => (
              <View
                key={d}
                accessible
                accessibilityLabel={dayLabel(d)}
                className={`min-h-12 flex-1 items-center justify-center gap-0.5 rounded-xl border-2 py-2 ${d > today ? 'border-line opacity-40' : logged.has(d) ? 'border-green bg-green' : 'border-line bg-white'}`}
              >
                <Text className={`font-bold text-xs ${logged.has(d) ? 'text-white' : 'text-muted'}`}>
                  {fmt(d, lang, { weekday: 'narrow' })}
                </Text>
                <Text className={`font-extrabold text-base ${logged.has(d) ? 'text-white' : 'text-ink'}`}>
                  {fmt(d, lang, { day: 'numeric' })}
                </Text>
              </View>
            ))}
          </View>
        )}
        {range === 'month' && <MonthGrid month={shownStart.slice(0, 7)} today={today} logged={logged} label={dayLabel} lang={lang} />}
        {range === 'year' && (
          <View className="gap-1.5">
            {months.map(({ m, days }) => {
              const count = days.filter((d) => logged.has(d)).length;
              return (
                <View
                  key={m}
                  accessible
                  accessibilityLabel={t('progress.yearRow', {
                    month: fmt(`${m}-01`, lang, { month: 'long' }),
                    count,
                    n: n(count),
                  })}
                  className="flex-row items-center gap-2"
                >
                  <Text numberOfLines={1} className="w-12 text-start font-bold text-xs text-muted">
                    {fmt(`${m}-01`, lang, { month: 'short' })}
                  </Text>
                  <View
                    importantForAccessibility="no-hide-descendants"
                    accessibilityElementsHidden
                    className="flex-1 flex-row gap-px"
                  >
                    {days.map((d) => (
                      <View
                        key={d}
                        className={`h-3 flex-1 rounded-sm ${d > today ? 'bg-transparent' : logged.has(d) ? 'bg-green' : 'bg-line'}`}
                      />
                    ))}
                    {/* Short months keep the same cell width as 31-day ones. */}
                    {Array.from({ length: 31 - days.length }, (_, k) => (
                      <View key={`pad-${k}`} className="h-3 flex-1" />
                    ))}
                  </View>
                </View>
              );
            })}
          </View>
        )}
        {isLimitedByHistory(shownStart, end, dataStart, today) && (
          <Text className="text-start font-semibold text-sm text-amber-dark">{t('progress.limited')}</Text>
        )}
      </View>

      <Text accessibilityRole="header" className="text-start font-extrabold text-lg text-ink">
        {t('progress.habits')}
      </Text>
      <View className="gap-3">
        {items.map(({ habit, stats }) => {
          const name = habitDisplayName(habit, lang);
          const pct = stats?.percent ?? null;
          return (
            <Pressable
              key={habit.id}
              accessibilityRole="button"
              accessibilityLabel={pct === null ? name : t('progress.openHabit', { name, percent: n(pct) })}
              onPress={() => router.push({ pathname: '/habit/[id]', params: { id: habit.id } })}
              className={`${card} min-h-12 gap-3 active:translate-y-0.5`}
            >
              <View className="flex-row items-center gap-3">
                <IconBox icon={habit.icon} size={44} />
                <View className="min-w-0 flex-1">
                  <Text numberOfLines={1} className="text-start font-extrabold text-base text-ink">
                    {name}
                  </Text>
                  <Text className="text-start font-semibold text-sm text-muted">
                    {stats && stats.days > 0
                      ? t('progress.daysDone', { count: stats.days, done: n(stats.done), days: n(stats.days) })
                      : t('progress.noDays')}
                  </Text>
                </View>
                <Text className="font-extrabold text-xl text-green-dark">{pct === null ? '' : `${n(pct)}${lang === 'ar' ? '٪' : '%'}`}</Text>
              </View>
              <View className="h-3 overflow-hidden rounded-full bg-line">
                <View className="h-3 rounded-full bg-green" style={{ width: `${pct ?? 0}%` }} />
              </View>
            </Pressable>
          );
        })}
      </View>
    </Screen>
  );
}

/** Month as weeks of 7 cells (Saturday first). Blank cells before the 1st and after the last day. */
function MonthGrid({
  month,
  today,
  logged,
  label,
  lang,
}: {
  month: string;
  today: LocalDate;
  logged: ReadonlySet<LocalDate>;
  label: (d: LocalDate) => string;
  lang: Language;
}) {
  const days = monthDays(month);
  const lead = (new Date(`${days[0]}T00:00:00Z`).getUTCDay() + 1) % 7; // Saturday = 0
  const cells: (LocalDate | null)[] = [...Array.from({ length: lead }, () => null), ...days];
  while (cells.length % 7 !== 0) cells.push(null);
  const weeks = Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7));
  return (
    <View className="gap-1.5">
      <View className="flex-row gap-1.5">
        {weekdayHeaderDates().map((d) => (
          <Text key={d} numberOfLines={1} className="flex-1 text-center font-bold text-xs text-muted">
            {fmt(d, lang, { weekday: 'narrow' })}
          </Text>
        ))}
      </View>
      {weeks.map((week, wi) => (
        <View key={wi} className="flex-row gap-1.5">
          {week.map((d, i) =>
            d === null ? (
              <View key={`b${i}`} className="h-9 flex-1" />
            ) : (
              <View
                key={d}
                accessible
                accessibilityLabel={label(d)}
                className={`h-9 flex-1 items-center justify-center rounded-lg ${d > today ? 'opacity-30' : ''} ${logged.has(d) ? 'bg-green' : 'bg-green-tint'}`}
              >
                <Text className={`font-bold text-sm ${logged.has(d) ? 'text-white' : 'text-muted'}`}>
                  {fmt(d, lang, { day: 'numeric' })}
                </Text>
              </View>
            ),
          )}
        </View>
      ))}
    </View>
  );
}

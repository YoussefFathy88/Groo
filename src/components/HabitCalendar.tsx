import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, Text, View } from 'react-native';

import { formatNumber, isRTL, type Language } from '@/i18n/language';
import { type LocalDate } from '@/lib/dates';
import { type DayInfo, firstOfMonth, type MonthKey, monthGrid, weekdayHeaderDates } from '@/lib/habitStats';

import { Icon } from './Icon';

type Props = {
  month: MonthKey;
  today: LocalDate;
  done: ReadonlyMap<LocalDate, DayInfo>;
  target: number;
  canPrev: boolean;
  canNext: boolean;
  onMonth: (delta: -1 | 1) => void;
  /** Tap on a day (today or past). Future days are disabled. Keep this callback stable. */
  onDay: (date: LocalDate) => void;
  /** Long-press / right-click on a day: open the fix sheet. */
  onDayFix: (date: LocalDate) => void;
};

const utcFormat = (lang: Language, options: Intl.DateTimeFormatOptions, date: LocalDate) => {
  const [y, m, d] = date.split('-').map(Number);
  return new Intl.DateTimeFormat(lang === 'ar' ? 'ar-EG' : 'en-GB', {
    ...options,
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(y, m - 1, d)));
};

/** Month calendar of done days. Week starts Saturday. Green = done, outlined = today, amber dot = late. */
export function HabitCalendar({ month, today, done, target, canPrev, canNext, onMonth, onDay, onDayFix }: Props) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language as Language;
  // Arrows point along the reading direction.
  const flip = isRTL(lang) ? { transform: [{ scaleX: -1 }] } : undefined;
  const title = utcFormat(lang, { month: 'long', year: 'numeric' }, firstOfMonth(month));

  return (
    <View className="gap-3 rounded-3xl border-2 border-b-[6px] border-line bg-white p-4">
      <View className="flex-row items-center gap-2">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('habit.prevMonth')}
          accessibilityState={{ disabled: !canPrev }}
          disabled={!canPrev}
          onPress={() => onMonth(-1)}
          className={`h-12 w-12 items-center justify-center rounded-2xl border-2 border-b-[5px] border-line bg-white active:translate-y-0.5 ${canPrev ? '' : 'opacity-30'}`}
        >
          <View style={flip}>
            <Icon name="back" color="#1F2A24" size={22} strokeWidth={2.8} />
          </View>
        </Pressable>
        <Text
          accessibilityRole="header"
          accessibilityLiveRegion="polite"
          numberOfLines={1}
          className="flex-1 text-center font-extrabold text-lg text-ink"
        >
          {title}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('habit.nextMonth')}
          accessibilityState={{ disabled: !canNext }}
          disabled={!canNext}
          onPress={() => onMonth(1)}
          className={`h-12 w-12 items-center justify-center rounded-2xl border-2 border-b-[5px] border-line bg-white active:translate-y-0.5 ${canNext ? '' : 'opacity-30'}`}
        >
          <View style={flip}>
            <Icon name="forward" color="#1F2A24" size={22} strokeWidth={2.8} />
          </View>
        </Pressable>
      </View>

      <View className="flex-row">
        {weekdayHeaderDates().map((d) => (
          <Text
            key={d}
            aria-hidden
            className="min-w-0 flex-1 basis-0 text-center font-bold text-sm text-muted"
          >
            {utcFormat(lang, { weekday: 'narrow' }, d)}
          </Text>
        ))}
      </View>

      <View className="gap-1.5">
        {monthGrid(month).map((week, w) => (
          <View key={w} className="flex-row gap-1.5">
            {week.map((date, c) =>
              date === null ? (
                <View key={`b${c}`} className="min-w-0 flex-1 basis-0" />
              ) : (
                <DayCell
                  key={date}
                  date={date}
                  today={today}
                  info={done.get(date)}
                  target={target}
                  onDay={onDay}
                  onDayFix={onDayFix}
                />
              ),
            )}
          </View>
        ))}
      </View>

      <View className="flex-row items-center gap-2">
        <View className="h-2.5 w-2.5 rounded-full bg-amber" />
        <Text className="flex-1 text-start font-semibold text-sm text-muted">
          {t('habit.legendLate')}
        </Text>
      </View>
      <Text className="text-start font-semibold text-sm text-muted">{t('habit.calendarHint')}</Text>
    </View>
  );
}

const DayCell = memo(function DayCell({
  date,
  today,
  info,
  target,
  onDay,
  onDayFix,
}: {
  date: LocalDate;
  today: LocalDate;
  info: DayInfo | undefined;
  target: number;
  onDay: (date: LocalDate) => void;
  onDayFix: (date: LocalDate) => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language as Language;
  const future = date > today;
  const isToday = date === today;
  const count = info?.count ?? 0;
  const full = count >= target;
  const partial = count > 0 && !full;
  const label = utcFormat(lang, { day: 'numeric', month: 'long' }, date);
  const a11y = future
    ? t('habit.dayFuture', { date: label })
    : partial
      ? t('habit.dayDonePartial', {
          date: label,
          count: formatNumber(count, lang),
          target: formatNumber(target, lang),
        })
      : count > 0
        ? t(info?.late ? 'habit.dayDoneLate' : 'habit.dayDone', { date: label })
        : t('habit.dayNotDone', { date: label });

  const fill = full ? 'bg-green' : partial ? 'bg-green-tint' : 'bg-white';
  const border = isToday ? 'border-green-dark' : partial ? 'border-green-line' : 'border-transparent';
  const text = full ? 'text-white' : 'text-ink';

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={a11y}
      accessibilityState={{ checked: count > 0, disabled: future }}
      disabled={future}
      onPress={() => onDay(date)}
      onLongPress={() => onDayFix(date)}
      delayLongPress={450}
      {...{ onContextMenu: (e: { preventDefault?: () => void }) => { e.preventDefault?.(); onDayFix(date); } }}
      className={`h-12 min-w-0 flex-1 basis-0 items-center justify-center rounded-2xl border-2 active:translate-y-0.5 ${fill} ${border} ${future ? 'opacity-30' : ''}`}
      style={{ userSelect: 'none' }}
    >
      <Text className={`font-extrabold text-base ${text}`}>{formatNumber(Number(date.slice(8)), lang)}</Text>
      {info?.late && count > 0 && (
        <View className="absolute end-1.5 top-1.5 h-2 w-2 rounded-full border border-white bg-amber" />
      )}
    </Pressable>
  );
});

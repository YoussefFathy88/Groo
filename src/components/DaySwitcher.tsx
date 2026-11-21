import { useTranslation } from 'react-i18next';
import { Pressable, Text, View } from 'react-native';

import { isRTL, type Language } from '@/i18n/language';
import type { LocalDate } from '@/lib/dates';
import { canGoForward, dayKind, formatDay } from '@/lib/logging';

import { Icon } from './Icon';

type Props = {
  date: LocalDate;
  today: LocalDate;
  onChange: (delta: -1 | 1) => void;
  onToday: () => void;
};

/** Today → Yesterday → older dates. Past days log the same way (the DB marks them late). */
export function DaySwitcher({ date, today, onChange, onToday }: Props) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language as Language;
  const kind = dayKind(date, today);
  const label =
    kind === 'today'
      ? t('today.title')
      : kind === 'yesterday'
        ? t('today.yesterday')
        : formatDay(date, lang);
  const forward = canGoForward(date, today);
  // Arrows point along the reading direction.
  const flip = isRTL(lang) ? { transform: [{ scaleX: -1 }] } : undefined;

  return (
    <View className="gap-3">
      <View className="flex-row items-center gap-2">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('today.prevDay')}
          onPress={() => onChange(-1)}
          className="h-12 w-12 items-center justify-center rounded-2xl border-2 border-b-[5px] border-line bg-white active:translate-y-0.5"
        >
          <View style={flip}>
            <Icon name="back" color="#1F2A24" size={22} strokeWidth={2.8} />
          </View>
        </Pressable>
        <View
          accessibilityLiveRegion="polite"
          className="min-h-12 flex-1 flex-row items-center justify-center gap-1.5 rounded-2xl border-2 border-b-[5px] border-line px-3"
        >
          <Icon name="calendar" color="#6B7570" size={18} strokeWidth={2.4} />
          <Text numberOfLines={1} className="font-extrabold text-lg text-ink">
            {label}
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('today.nextDay')}
          accessibilityState={{ disabled: !forward }}
          disabled={!forward}
          onPress={() => onChange(1)}
          className={`h-12 w-12 items-center justify-center rounded-2xl border-2 border-b-[5px] border-line bg-white active:translate-y-0.5 ${forward ? '' : 'opacity-30'}`}
        >
          <View style={flip}>
            <Icon name="forward" color="#1F2A24" size={22} strokeWidth={2.8} />
          </View>
        </Pressable>
      </View>
      {kind !== 'today' && (
        <View className="flex-row items-center gap-2 rounded-2xl border-2 border-banner-line bg-banner px-3 py-2.5">
          <Icon name="clock" color="#C97C00" size={22} strokeWidth={2.4} />
          <Text className="flex-1 text-start font-bold text-sm text-[#7A5A12]">
            {kind === 'yesterday'
              ? t('today.pastYesterday')
              : t('today.pastBanner', { day: formatDay(date, lang) })}
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={onToday}
            className="min-h-10 justify-center rounded-xl border-2 border-[#E8C77A] bg-white px-3 active:translate-y-0.5"
          >
            <Text className="font-extrabold text-sm text-[#7A5A12]">{t('today.backToday')}</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

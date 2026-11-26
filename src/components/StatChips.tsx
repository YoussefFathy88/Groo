import { useTranslation } from 'react-i18next';
import { Text, View } from 'react-native';

import { formatNumber, type Language } from '@/i18n/language';

import { Flame, Gem } from './Flame';

type Props = { bestStreak: number; points: number; wide: boolean };

/** Header chips: best current streak (flame) + this week's points (gem). Phone shows numbers only. */
export function StatChips({ bestStreak, points, wide }: Props) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language as Language;
  const days = t('today.bestStreakChip', { count: bestStreak, n: formatNumber(bestStreak, lang) });
  const pts = t('today.pointsChip', { count: points, n: formatNumber(points, lang) });
  const size = wide ? 'text-[19px]' : 'text-[17px]';
  return (
    <View className="flex-row gap-2">
      <View
        accessible
        accessibilityLabel={t('today.bestStreakLabel', { days })}
        className="flex-row items-center gap-1 rounded-[14px] border-2 border-[#E8E8E8] px-3 py-1"
      >
        <Flame size={wide ? 22 : 20} />
        <Text className={`font-extrabold text-amber-dark ${size}`}>
          {wide ? days : formatNumber(bestStreak, lang)}
        </Text>
      </View>
      <View
        accessible
        accessibilityLabel={t('today.pointsLabel', { n: formatNumber(points, lang) })}
        className="flex-row items-center gap-1 rounded-[14px] border-2 border-[#E8E8E8] px-3 py-1"
      >
        <Gem size={wide ? 22 : 20} />
        <Text className={`font-extrabold text-green-dark ${size}`}>
          {wide ? pts : formatNumber(points, lang)}
        </Text>
      </View>
    </View>
  );
}

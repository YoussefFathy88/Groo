import { useTranslation } from 'react-i18next';
import { Pressable, Text, View } from 'react-native';

import type { Language } from '@/i18n/language';
import { formatNumber } from '@/i18n/language';
import { habitColor } from '@/lib/habitIcons';
import type { Habit } from '@/lib/habits';

import { Icon } from './Icon';
import { IconBox } from './IconBox';

type Props = {
  habit: Habit;
  count: number;
  onTap: () => void;
  /** Multi-count only: open the −/+ fix sheet. */
  onFix?: () => void;
};

/**
 * Today grid card. Tap = log (+1 / undo). Long-press a multi-count habit = fix sheet.
 * Done: white card + green check badge, icon box in the habit color. Never red.
 */
export function HabitCard({ habit, count, onTap, onFix }: Props) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language as Language;
  const target = habit.daily_target;
  const done = count >= target;
  const multi = target > 1;
  const saving = habit.id.startsWith('temp-');
  const n = (v: number) => formatNumber(v, lang);
  const progress = t('today.progress', { count: n(Math.min(count, target)), target: n(target) });

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t('today.cardLabel', {
        name: habit.name,
        count: n(count),
        target: n(target),
      })}
      accessibilityHint={done && !multi ? t('today.cardHintUndo') : t('today.cardHintAdd')}
      accessibilityState={{ checked: done, disabled: saving }}
      accessibilityActions={
        multi && onFix ? [{ name: 'longpress', label: t('today.fixAction') }] : undefined
      }
      onAccessibilityAction={(e) => {
        if (e.nativeEvent.actionName === 'longpress') onFix?.();
      }}
      disabled={saving}
      onPress={onTap}
      onLongPress={multi ? onFix : undefined}
      delayLongPress={450}
      className="min-h-[124px] min-w-0 flex-1 basis-0 justify-between gap-3 rounded-3xl border-2 border-b-[6px] border-line bg-white p-4 active:translate-y-0.5"
      style={{ userSelect: 'none' }}
    >
      {done && (
        <View className="absolute end-3 top-3 h-7 w-7 items-center justify-center rounded-full border-2 border-green-dark bg-green">
          <Icon name="check" color="#FFFFFF" size={16} strokeWidth={3.5} />
        </View>
      )}
      <IconBox icon={habit.icon} size={48} solid={done} />
      <View className="gap-1">
        <Text numberOfLines={2} className="text-start font-extrabold text-lg text-ink">
          {habit.name}
        </Text>
        {multi && !done ? (
          <View className="flex-row items-center gap-2">
            <View className="h-3 flex-1 overflow-hidden rounded-full bg-[#EEEEEE]">
              <View
                className="h-full rounded-full"
                style={{
                  width: `${(100 * count) / target}%`,
                  backgroundColor: habitColor(habit.icon),
                }}
              />
            </View>
            <Text className="font-extrabold text-sm text-ink">{progress}</Text>
          </View>
        ) : (
          <Text
            className={`text-start font-extrabold text-sm ${done ? 'text-green-dark' : 'text-muted'}`}
          >
            {done ? (multi ? `${t('today.done')} ${progress}` : t('today.done')) : t('today.tapMe')}
          </Text>
        )}
      </View>
    </Pressable>
  );
}

import { useTranslation } from 'react-i18next';
import { Modal, Pressable, Text, useWindowDimensions, View } from 'react-native';

import { formatNumber, type Language } from '@/i18n/language';
import type { Habit } from '@/lib/habits';

import { Icon } from './Icon';
import { IconBox } from './IconBox';

type Props = {
  habit: Habit | null;
  count: number;
  onChange: (count: number) => void;
  onClose: () => void;
  /** Opens the habit detail screen. Single-count habits show only this button. */
  onDetails?: () => void;
  /** Replaces "Fix the count" under the name, e.g. the date being fixed. */
  subtitle?: string;
};

/**
 * Long-press sheet. Multi-count habits: − / count / + (each change saves at once) and a
 * "Habit details" button. Single-count habits: just the "Habit details" button.
 */
export function FixCountSheet({ habit, count, onChange, onClose, onDetails, subtitle }: Props) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language as Language;
  const { width } = useWindowDimensions();
  const wide = width >= 768;
  const target = habit?.daily_target ?? 1;
  const canLess = count > 0;
  const canMore = count < target;
  const multi = target > 1;
  const n = (v: number) => formatNumber(v, lang);

  return (
    <Modal
      visible={habit !== null}
      transparent
      animationType={wide ? 'fade' : 'slide'}
      onRequestClose={onClose}
    >
      <View
        className={`flex-1 bg-[rgba(20,30,24,0.45)] ${wide ? 'items-center justify-center p-6' : 'justify-end'}`}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('addHabit.close')}
          onPress={onClose}
          className="absolute inset-0"
        />
        {habit && (
          <View
            accessibilityViewIsModal
            className={`items-center gap-4 bg-white px-5 pb-7 pt-4 ${wide ? 'w-full max-w-[420px] rounded-[28px]' : 'rounded-t-[28px]'}`}
          >
            {!wide && <View className="h-1.5 w-11 rounded-full bg-line" />}
            <View className="flex-row items-center gap-3">
              <IconBox icon={habit.icon} size={44} />
              <View>
                <Text
                  accessibilityRole="header"
                  className="text-start font-extrabold text-xl text-ink"
                >
                  {habit.name}
                </Text>
                {(multi || subtitle) && (
                  <Text className="text-start font-bold text-sm text-muted">
                    {subtitle ?? t('today.fixTitle')}
                  </Text>
                )}
              </View>
            </View>
            {multi && (
              <View className="flex-row items-center gap-5">
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('today.less')}
                  accessibilityState={{ disabled: !canLess }}
                  disabled={!canLess}
                  onPress={() => onChange(count - 1)}
                  className={`h-16 w-16 items-center justify-center rounded-full border-2 border-b-[5px] border-line bg-white active:translate-y-0.5 ${canLess ? '' : 'opacity-35'}`}
                >
                  <Icon name="minus" color="#1F2A24" size={28} strokeWidth={3} />
                </Pressable>
                <Text
                  accessibilityLiveRegion="polite"
                  className="min-w-24 text-center font-extrabold text-4xl text-ink"
                >
                  {t('today.progress', { count: n(count), target: n(target) })}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('today.more')}
                  accessibilityState={{ disabled: !canMore }}
                  disabled={!canMore}
                  onPress={() => onChange(count + 1)}
                  className={`h-16 w-16 items-center justify-center rounded-full border-2 border-b-[5px] border-green-dark bg-green active:translate-y-0.5 ${canMore ? '' : 'opacity-35'}`}
                >
                  <Icon name="plus" color="#FFFFFF" size={28} strokeWidth={3} />
                </Pressable>
              </View>
            )}
            {multi && (
              <Pressable
                accessibilityRole="button"
                onPress={onClose}
                className="min-h-[52px] w-full items-center justify-center rounded-2xl border-2 border-b-[5px] border-green-dark bg-green active:translate-y-0.5"
              >
                <Text className="font-extrabold text-lg text-white">{t('today.fixDone')}</Text>
              </Pressable>
            )}
            {onDetails && (
              <Pressable
                accessibilityRole="button"
                onPress={onDetails}
                className={`min-h-[52px] w-full flex-row items-center justify-center gap-2 rounded-2xl border-2 border-b-[5px] active:translate-y-0.5 ${multi ? 'border-line bg-white' : 'border-green-dark bg-green'}`}
              >
                <Icon
                  name="calendar"
                  color={multi ? '#1F2A24' : '#FFFFFF'}
                  size={22}
                  strokeWidth={2.6}
                />
                <Text className={`font-extrabold text-lg ${multi ? 'text-ink' : 'text-white'}`}>
                  {t('habit.details')}
                </Text>
              </Pressable>
            )}
          </View>
        )}
      </View>
    </Modal>
  );
}

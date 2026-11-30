import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, Text, TextInput, View } from 'react-native';

import { formatNumber, type Language } from '@/i18n/language';
import { cleanName, habitDisplayName, NAME_MAX, TARGET_MAX, TARGET_MIN, type Habit } from '@/lib/habits';
import type { HabitPatch } from '@/lib/useHabitSettings';

import { Icon } from './Icon';

type Props = {
  habit: Habit;
  onSave: (patch: HabitPatch) => void;
  onArchive: () => void;
  /** Lowest daily target allowed (highest count already logged, min 1). */
  minTarget: number;
  /** The archive save is running: buttons wait. */
  archiving?: boolean;
};

const REST_OPTIONS = [0, 1, 2, 3] as const;

/** Rest days (segmented), rename, daily target (custom habits only), archive with a one-step confirm. */
export function HabitSettings({ habit, onSave, onArchive, minTarget, archiving = false }: Props) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language as Language;
  const n = (v: number) => formatNumber(v, lang);
  const [name, setName] = useState(habitDisplayName(habit, lang));
  const [confirming, setConfirming] = useState(false);
  const custom = habit.category_key === null;
  const saving = habit.id.startsWith('temp-');
  const lowest = Math.max(TARGET_MIN, minTarget);
  const atLowest = habit.daily_target <= lowest;

  const cleaned = cleanName(name);
  const tooLong = [...name.trim()].length > NAME_MAX;
  const canSave = cleaned !== null && cleaned !== habitDisplayName(habit, lang) && !saving;

  return (
    <View className="gap-5 rounded-3xl border-2 border-b-[6px] border-line bg-white p-4">
      <Text accessibilityRole="header" className="text-start font-extrabold text-xl text-ink">
        {t('habit.settings')}
      </Text>

      <View className="gap-2">
        <Text className="text-start font-extrabold text-base text-ink">{t('habit.restDays')}</Text>
        <View accessibilityRole="radiogroup" className="flex-row gap-2">
          {REST_OPTIONS.map((v) => {
            const selected = habit.rest_days_per_week === v;
            return (
              <Pressable
                key={v}
                accessibilityRole="radio"
                accessibilityLabel={t('habit.restOptionLabel', { count: v, n: n(v) })}
                accessibilityState={{ selected, disabled: saving }}
                disabled={saving}
                onPress={() => !selected && onSave({ rest_days_per_week: v })}
                className={`min-h-12 min-w-0 flex-1 basis-0 items-center justify-center rounded-2xl border-2 border-b-[5px] active:translate-y-0.5 ${selected ? 'border-green-dark bg-green' : 'border-line bg-white'}`}
              >
                <Text className={`font-extrabold text-lg ${selected ? 'text-white' : 'text-ink'}`}>
                  {n(v)}
                </Text>
              </Pressable>
            );
          })}
        </View>
        <Text className="text-start font-semibold text-sm text-muted">{t('habit.restDaysHint')}</Text>
      </View>

      <View className="gap-2">
        <Text className="text-start font-extrabold text-base text-ink">{t('habit.name')}</Text>
        <View className="flex-row items-center gap-2">
          <TextInput
            value={name}
            onChangeText={setName}
            placeholder={t('habit.namePlaceholder')}
            accessibilityLabel={t('habit.name')}
            maxLength={NAME_MAX + 10}
            onSubmitEditing={() => canSave && cleaned && onSave({ name: cleaned })}
            className="min-h-12 min-w-0 flex-1 rounded-2xl border-2 border-line px-4 text-start font-bold text-base text-ink"
          />
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: !canSave }}
            disabled={!canSave}
            onPress={() => cleaned && onSave({ name: cleaned })}
            className={`min-h-12 justify-center rounded-2xl border-2 border-b-[5px] border-green-dark bg-green px-5 active:translate-y-0.5 ${canSave ? '' : 'opacity-35'}`}
          >
            <Text className="font-extrabold text-base text-white">{t('habit.save')}</Text>
          </Pressable>
        </View>
        {tooLong && (
          <Text accessibilityLiveRegion="polite" className="text-start font-bold text-sm text-[#7A5A12]">
            {t('habit.nameTooLong')}
          </Text>
        )}
      </View>

      <View className="gap-2">
        <Text className="text-start font-extrabold text-base text-ink">{t('habit.dailyTarget')}</Text>
        {custom ? (
          <>
          <View className="flex-row items-center gap-5 self-start">
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('habit.targetLess')}
              accessibilityState={{ disabled: atLowest || saving }}
              disabled={atLowest || saving}
              onPress={() => onSave({ daily_target: habit.daily_target - 1 })}
              className={`h-12 w-12 items-center justify-center rounded-full border-2 border-b-[5px] border-line bg-white active:translate-y-0.5 ${atLowest ? 'opacity-35' : ''}`}
            >
              <Icon name="minus" color="#1F2A24" size={24} strokeWidth={3} />
            </Pressable>
            <Text
              accessibilityLiveRegion="polite"
              className="min-w-10 text-center font-extrabold text-3xl text-ink"
            >
              {n(habit.daily_target)}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('habit.targetMore')}
              accessibilityState={{ disabled: habit.daily_target >= TARGET_MAX || saving }}
              disabled={habit.daily_target >= TARGET_MAX || saving}
              onPress={() => onSave({ daily_target: habit.daily_target + 1 })}
              className={`h-12 w-12 items-center justify-center rounded-full border-2 border-b-[5px] border-green-dark bg-green active:translate-y-0.5 ${habit.daily_target >= TARGET_MAX ? 'opacity-35' : ''}`}
            >
              <Icon name="plus" color="#FFFFFF" size={24} strokeWidth={3} />
            </Pressable>
          </View>
          {lowest > TARGET_MIN && atLowest && (
            <Text className="text-start font-semibold text-sm text-muted">
              {t('habit.targetMinHint', { n: n(lowest) })}
            </Text>
          )}
          </>
        ) : (
          <Text className="text-start font-semibold text-sm text-muted">
            {n(habit.daily_target)} · {t('habit.dailyTargetFixed')}
          </Text>
        )}
      </View>

      {confirming ? (
        <View
          accessibilityLiveRegion="polite"
          className="gap-3 rounded-2xl border-2 border-banner-line bg-banner p-4"
        >
          <Text className="text-start font-extrabold text-base text-[#7A5A12]">
            {t('habit.archiveAsk', { name: habitDisplayName(habit, lang) })}
          </Text>
          <Text className="text-start font-semibold text-sm text-[#7A5A12]">{t('habit.archiveBody')}</Text>
          <View className="flex-row gap-2">
            <Pressable
              accessibilityRole="button"
              disabled={archiving}
              onPress={() => setConfirming(false)}
              className="min-h-12 min-w-0 flex-1 basis-0 items-center justify-center rounded-2xl border-2 border-b-[5px] border-green-dark bg-green active:translate-y-0.5"
            >
              <Text className="font-extrabold text-base text-white">{t('habit.archiveNo')}</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              disabled={archiving}
              accessibilityState={{ disabled: archiving }}
              onPress={onArchive}
              className="min-h-12 min-w-0 flex-1 basis-0 items-center justify-center rounded-2xl border-2 border-b-[5px] border-[#E8C77A] bg-white active:translate-y-0.5"
            >
              <Text className="font-extrabold text-base text-[#7A5A12]">{t('habit.archiveYes')}</Text>
            </Pressable>
          </View>
        </View>
      ) : (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: saving }}
          disabled={saving}
          onPress={() => setConfirming(true)}
          className="min-h-12 items-center justify-center rounded-2xl border-2 border-b-[5px] border-line bg-white active:translate-y-0.5"
        >
          <Text className="font-extrabold text-base text-[#7A5A12]">{t('habit.archive')}</Text>
        </Pressable>
      )}
    </View>
  );
}

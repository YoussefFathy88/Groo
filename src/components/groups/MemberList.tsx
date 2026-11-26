import { useTranslation } from 'react-i18next';
import { Pressable, Text, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { formatNumber, type Language } from '@/i18n/language';
import { GROUP_DATA_DAYS, type MemberCard } from '@/lib/groupView';
import { habitColor } from '@/lib/habitIcons';

import { Flame } from '../Flame';
import { Icon } from '../Icon';
import type { IconName } from '../icons';
import { Avatar } from './parts';

type Props = {
  members: MemberCard[];
  nameOf: (m: MemberCard) => string;
  onAct: (m: MemberCard) => void;
  wide: boolean;
};

/** Who logged today: avatar, name, group streak, shared habits done / not yet, cheer / nudge. */
export function MemberList({ members, nameOf, onAct, wide }: Props) {
  return (
    <View className="gap-2">
      {members.map((m) => (
        <MemberRow key={m.userId} member={m} name={nameOf(m)} onAct={() => onAct(m)} wide={wide} />
      ))}
    </View>
  );
}

function MemberRow({
  member: m,
  name,
  onAct,
  wide,
}: {
  member: MemberCard;
  name: string;
  onAct: () => void;
  wide: boolean;
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language as Language;
  const label = m.isMe ? `${name} ${t('groups.you')}` : name;
  // Friends' data covers 90 days: a longer streak shows as "90+".
  const streakText = m.streakCapped
    ? t('groups.streakCapped', { n: formatNumber(GROUP_DATA_DAYS, lang) })
    : formatNumber(m.streak, lang);
  return (
    <View
      className={`flex-row items-center gap-2.5 rounded-[18px] border-2 border-b-[5px] border-line px-3 py-2.5 ${m.logged ? 'bg-white' : 'bg-[#FAFAF7]'}`}
    >
      <Avatar avatarKey={m.avatar} name={name} size={wide ? 46 : 42} />
      <View className="min-w-0 flex-1 gap-1">
        <View className="flex-row items-center gap-1.5">
          <Text
            numberOfLines={1}
            className={`shrink text-start font-extrabold text-ink ${wide ? 'text-lg' : 'text-base'}`}
          >
            {label}
          </Text>
          {m.streak > 0 && (
            <View
              accessibilityLabel={`${t('groups.streak')}: ${streakText}`}
              className="flex-row items-center gap-0.5"
            >
              <Flame size={14} />
              <Text className="font-extrabold text-[13px] text-amber-dark">{streakText}</Text>
            </View>
          )}
        </View>
        {m.habits.length > 0 ? (
          <View className="flex-row flex-wrap gap-1">
            {m.habits.map((h) => (
              <View
                key={h.habitId}
                className="items-center justify-center rounded-lg"
                style={{
                  width: wide ? 28 : 24,
                  height: wide ? 28 : 24,
                  backgroundColor: h.done ? habitColor(h.icon) : '#EEF0EE',
                }}
              >
                <Icon
                  name={h.icon as IconName}
                  size={wide ? 16 : 14}
                  strokeWidth={2.4}
                  color={h.done ? '#FFFFFF' : '#A7AFAA'}
                />
              </View>
            ))}
          </View>
        ) : (
          <Text className="text-start font-semibold text-[13px] text-muted">
            {t('groups.nothingShared')}
          </Text>
        )}
      </View>
      {m.action && <ActionButton action={m.action} name={name} onPress={onAct} />}
    </View>
  );
}

function ActionButton({
  action,
  name,
  onPress,
}: {
  action: NonNullable<MemberCard['action']>;
  name: string;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const scale = useSharedValue(1);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));
  const sent = action === 'cheered' || action === 'nudged';
  const cheer = action === 'cheer' || action === 'cheered';
  const press = () => {
    if (sent) return;
    scale.set(withSequence(withTiming(1.12, { duration: 140 }), withSpring(1, { damping: 7 })));
    onPress();
  };
  const text = t(`groups.${action}`);
  const icon: IconName = sent ? 'check' : cheer ? 'clap' : 'bell';
  const box = sent
    ? 'border-line bg-[#F2F4F2]'
    : cheer
      ? 'border-b-[5px] border-amber-dark bg-amber'
      : 'border-b-[5px] border-green-line bg-white';
  const color = sent ? '#6B7570' : cheer ? '#2A1A00' : '#157A42';
  return (
    <Animated.View style={style}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={
          sent ? text : t(cheer ? 'groups.cheerLabel' : 'groups.nudgeLabel', { name })
        }
        accessibilityState={{ disabled: sent }}
        disabled={sent}
        onPress={press}
        className={`min-h-12 min-w-[88px] flex-row items-center justify-center gap-1 rounded-2xl border-2 px-3 active:translate-y-0.5 ${box}`}
      >
        <Icon name={icon} color={color} size={18} strokeWidth={2.4} />
        <Text className="font-extrabold text-[15px]" style={{ color }}>
          {text}
        </Text>
      </Pressable>
    </Animated.View>
  );
}

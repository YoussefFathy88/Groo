// Shared pieces of the sign-in, create-account and reset-password screens (approved sign-in look).
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, Text, TextInput, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
  ZoomIn,
} from 'react-native-reanimated';

import { Icon } from '@/components/Icon';
import type { IconName } from '@/components/icons';
import { Logo } from '@/components/Logo';
import { formatNumber } from '@/i18n/language';

// Animated views take plain styles (NativeWind classNames don't reach them).
const MAIL_BADGE = {
  width: 104,
  height: 104,
  borderRadius: 32,
  alignItems: 'center',
  justifyContent: 'center',
  backgroundColor: '#EE9603',
  borderBottomWidth: 6,
  borderBottomColor: '#C97C00',
} as const;

export function MailBadge() {
  return (
    <Animated.View entering={ZoomIn.springify()} style={MAIL_BADGE}>
      <Icon name="mail" color="#FFFFFF" size={56} />
    </Animated.View>
  );
}

export function BigButton({
  label,
  onPress,
  busy,
  variant = 'primary',
}: {
  label: string;
  onPress: () => void;
  busy?: boolean;
  variant?: 'primary' | 'plain';
}) {
  const primary = variant === 'primary';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ busy: !!busy }}
      onPress={onPress}
      disabled={busy}
      className={`min-h-14 flex-1 flex-row items-center justify-center gap-2 rounded-2xl border-2 border-b-[6px] px-4 active:translate-y-0.5 ${
        primary ? 'border-green-dark bg-green' : 'border-line bg-white'
      }`}
    >
      {busy && <ActivityIndicator color={primary ? '#FFFFFF' : '#157A42'} />}
      <Text className={`font-extrabold text-lg ${primary ? 'text-white' : 'text-ink'}`}>{label}</Text>
    </Pressable>
  );
}

/** Small text button (e.g. "Forgot password?"), still a 48px target. */
export function LinkButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} className="min-h-12 justify-center self-center px-3">
      <Text className="font-extrabold text-base text-green-dark underline">{label}</Text>
    </Pressable>
  );
}

/** Gentle amber notice for errors (never red). */
export function NoticeBox({ text }: { text: string | null }) {
  if (!text) return null;
  return (
    <View accessibilityLiveRegion="polite" className="rounded-2xl border-2 border-banner-line bg-banner px-3.5 py-3">
      <Text className="font-bold text-base text-[#7A5A12]">{text}</Text>
    </View>
  );
}

export function FieldLabel({ id, text }: { id: string; text: string }) {
  return (
    <Text nativeID={id} className="font-extrabold text-[15px] text-ink">
      {text}
    </Text>
  );
}

const INPUT = 'min-h-[54px] rounded-2xl border-2 bg-white px-3.5 font-semibold text-[17px] text-ink';

export function EmailInput({
  value,
  onChangeText,
  onSubmitEditing,
  invalid,
  label,
  labelId,
}: {
  value: string;
  onChangeText: (v: string) => void;
  onSubmitEditing?: () => void;
  invalid: boolean;
  label: string;
  labelId: string;
}) {
  return (
    <TextInput
      accessibilityLabelledBy={labelId}
      aria-label={label}
      value={value}
      onChangeText={onChangeText}
      onSubmitEditing={onSubmitEditing}
      placeholder="name@email.com"
      placeholderTextColor="#8C948F"
      keyboardType="email-address"
      autoCapitalize="none"
      autoCorrect={false}
      autoComplete="email"
      textContentType="emailAddress"
      inputMode="email"
      returnKeyType="next"
      className={`${INPUT} ${invalid ? 'border-amber' : 'border-line'}`}
      style={{ textAlign: 'left', writingDirection: 'ltr' }}
    />
  );
}

/** Display name field (sign-up). Follows the text direction, so Arabic names read right. */
export function NameInput({
  value,
  onChangeText,
  onSubmitEditing,
  invalid,
  label,
  labelId,
  placeholder,
}: {
  value: string;
  onChangeText: (v: string) => void;
  onSubmitEditing?: () => void;
  invalid: boolean;
  label: string;
  labelId: string;
  placeholder: string;
}) {
  return (
    <TextInput
      accessibilityLabelledBy={labelId}
      aria-label={label}
      value={value}
      onChangeText={onChangeText}
      onSubmitEditing={onSubmitEditing}
      placeholder={placeholder}
      placeholderTextColor="#8C948F"
      maxLength={40}
      autoCapitalize="words"
      autoComplete="name"
      textContentType="name"
      returnKeyType="next"
      className={`${INPUT} text-start ${invalid ? 'border-amber' : 'border-line'}`}
    />
  );
}

/** Password field with a show / hide eye on the end side. */
export function PasswordInput({
  value,
  onChangeText,
  onSubmitEditing,
  invalid,
  label,
  labelId,
  isNew,
}: {
  value: string;
  onChangeText: (v: string) => void;
  onSubmitEditing?: () => void;
  invalid: boolean;
  label: string;
  labelId: string;
  /** New password (sign-up / reset): lets password managers suggest one. */
  isNew?: boolean;
}) {
  const { t } = useTranslation();
  const [shown, setShown] = useState(false);
  return (
    <View className={`min-h-[54px] flex-row items-center rounded-2xl border-2 bg-white ${invalid ? 'border-amber' : 'border-line'}`}>
      <TextInput
        accessibilityLabelledBy={labelId}
        aria-label={label}
        value={value}
        onChangeText={onChangeText}
        onSubmitEditing={onSubmitEditing}
        secureTextEntry={!shown}
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete={isNew ? 'new-password' : 'current-password'}
        textContentType={isNew ? 'newPassword' : 'password'}
        returnKeyType="go"
        className="min-h-[50px] flex-1 px-3.5 font-semibold text-[17px] text-ink"
        style={{ textAlign: 'left', writingDirection: 'ltr' }}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t(shown ? 'signIn.hide' : 'signIn.show')}
        onPress={() => setShown((s) => !s)}
        className="h-12 w-12 items-center justify-center"
      >
        <Icon name={shown ? 'eyeOff' : 'eye'} color="#4A554F" size={24} />
      </Pressable>
    </View>
  );
}

const TILES: { icon: IconName; color: string; tilt: string }[] = [
  { icon: 'mosque', color: '#15A655', tilt: '-8deg' },
  { icon: 'book', color: '#1C8CC4', tilt: '0deg' },
  { icon: 'dumbbell', color: '#F08A00', tilt: '8deg' },
];


export function BobbingTiles() {
  const reduceMotion = useReducedMotion();
  const y = useSharedValue(0);
  useEffect(() => {
    if (reduceMotion) return;
    y.value = withRepeat(withSequence(withTiming(-6, { duration: 1200 }), withTiming(0, { duration: 1200 })), -1);
  }, [reduceMotion, y]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));

  return (
    <Animated.View style={[{ flexDirection: 'row', gap: 8, paddingBottom: 10 }, style]}>
      {TILES.map((tile) => (
        <View
          key={tile.icon}
          className="h-[52px] w-[52px] items-center justify-center rounded-2xl border-b-[5px] border-black/20"
          style={{ backgroundColor: tile.color, transform: [{ rotate: tile.tilt }] }}
        >
          <Icon name={tile.icon} color="#FFFFFF" />
        </View>
      ))}
    </Animated.View>
  );
}

const SAMPLE_HABITS: { icon: IconName; color: string; label: string; days: number }[] = [
  { icon: 'mosque', color: '#15A655', label: 'signIn.sample.prayer', days: 12 },
  { icon: 'book', color: '#1C8CC4', label: 'signIn.sample.quran', days: 9 },
  { icon: 'dumbbell', color: '#F08A00', label: 'signIn.sample.sport', days: 5 },
];

/** Desktop only: brand panel on the start side, like the approved design. */
export function BrandPanel() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language === 'en' ? 'en' : 'ar';
  return (
    <View className="flex-1 justify-center gap-5 border-e-2 border-banner-line bg-banner p-12">
      <View className="items-start">
        <Logo height={84} />
      </View>
      <Text className="font-extrabold text-4xl text-ink">{t('app.slogan')}</Text>
      <Text className="max-w-[460px] font-semibold text-lg text-[#7A5A12]">{t('signIn.panelBody')}</Text>
      <View className="max-w-[420px] gap-2.5">
        {SAMPLE_HABITS.map((h) => (
          <View key={h.icon} className="flex-row items-center gap-3 rounded-2xl border-2 border-b-[6px] border-line bg-white px-3.5 py-3">
            <View className="h-11 w-11 items-center justify-center rounded-xl" style={{ backgroundColor: h.color }}>
              <Icon name={h.icon} color="#FFFFFF" size={24} />
            </View>
            <Text className="flex-1 font-extrabold text-lg text-ink">{t(h.label)}</Text>
            <Text className="font-extrabold text-base text-[#C26F00]">{t('signIn.sample.days', { count: h.days, n: formatNumber(h.days, lang) })}</Text>
            <View className="h-[26px] w-[26px] items-center justify-center rounded-full border-2 border-green-dark bg-green">
              <Icon name="check" color="#FFFFFF" size={14} strokeWidth={3.5} />
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}


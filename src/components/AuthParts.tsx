// Shared pieces of the sign-in and reset-password screens (approved sign-in look).
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, Text, TextInput, View } from 'react-native';
import Animated, { ZoomIn } from 'react-native-reanimated';

import { Icon } from '@/components/Icon';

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

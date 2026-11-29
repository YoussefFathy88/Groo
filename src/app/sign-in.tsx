import { useLocalSearchParams } from 'expo-router';
import * as Linking from 'expo-linking';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BigButton, EmailInput, FieldLabel, LinkButton, MailBadge, NoticeBox, PasswordInput } from '@/components/AuthParts';
import { Icon } from '@/components/Icon';
import type { IconName } from '@/components/icons';
import { Logo } from '@/components/Logo';
import { formatNumber } from '@/i18n';
import { authErrorKey, isValidEmail, passwordErrorKey, passwordProblem } from '@/lib/auth';
import { supabase } from '@/lib/supabase';

const TILES: { icon: IconName; color: string; tilt: string }[] = [
  { icon: 'mosque', color: '#15A655', tilt: '-8deg' },
  { icon: 'book', color: '#1C8CC4', tilt: '0deg' },
  { icon: 'dumbbell', color: '#F08A00', tilt: '8deg' },
];

/** Where the reset email's link lands: the set-new-password page. */
function resetRedirectUrl(): string {
  return Platform.OS === 'web' && typeof window !== 'undefined'
    ? `${window.location.origin}/reset-password`
    : Linking.createURL('/reset-password');
}

function BobbingTiles() {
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
function BrandPanel() {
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

type Mode = 'signIn' | 'forgot' | 'resetSent';
type Busy = null | 'signIn' | 'create' | 'reset';

export default function SignIn() {
  const { t } = useTranslation();
  const wide = useWindowDimensions().width >= 900;
  const params = useLocalSearchParams<{ mode?: string }>();
  const [mode, setMode] = useState<Mode>(params.mode === 'forgot' ? 'forgot' : 'signIn');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [tried, setTried] = useState<null | 'signIn' | 'new' | 'reset'>(null);
  const [busy, setBusy] = useState<Busy>(null);
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const [resetTo, setResetTo] = useState<string | null>(null);

  const address = email.trim().toLowerCase();
  const emailInvalid = tried !== null && !isValidEmail(email);
  const passwordKey = tried === 'signIn' || tried === 'new' ? passwordProblem(password, tried) : null;

  async function onSignIn() {
    if (busy) return;
    setTried('signIn');
    setErrorKey(null);
    if (!isValidEmail(email) || passwordProblem(password, 'signIn')) return;
    setBusy('signIn');
    const { error } = await supabase.auth.signInWithPassword({ email: address, password });
    setBusy(null);
    // Success: the session listener in the root layout moves on to the app.
    if (error) setErrorKey(passwordErrorKey(error));
  }

  async function onCreate() {
    if (busy) return;
    setTried('new');
    setErrorKey(null);
    if (!isValidEmail(email) || passwordProblem(password, 'new')) return;
    setBusy('create');
    // Email confirmations are off (G3: instant sign-up), so this returns a session right away.
    const { data, error } = await supabase.auth.signUp({ email: address, password });
    setBusy(null);
    if (error) setErrorKey(passwordErrorKey(error));
    // No session and no error = the email already has an account (when confirmations are on, Supabase hides this).
    else if (!data.session) setErrorKey('signIn.errors.accountExists');
  }

  async function onSendReset() {
    if (busy) return;
    setTried('reset');
    setErrorKey(null);
    if (!isValidEmail(email)) return;
    setBusy('reset');
    const { error } = await supabase.auth.resetPasswordForEmail(address, { redirectTo: resetRedirectUrl() });
    setBusy(null);
    if (error) {
      setErrorKey(authErrorKey(error));
      return;
    }
    setResetTo(address);
    setMode('resetSent');
  }

  function goTo(next: Mode) {
    setMode(next);
    setTried(null);
    setErrorKey(null);
  }

  const emailField = (onSubmit: () => void) => (
    <>
      <FieldLabel id="email-label" text={t('signIn.emailLabel')} />
      <EmailInput
        labelId="email-label"
        label={t('signIn.emailLabel')}
        value={email}
        onChangeText={setEmail}
        onSubmitEditing={onSubmit}
        invalid={emailInvalid}
      />
      {emailInvalid && <Text className="font-bold text-sm text-[#8A5A00]">{t('signIn.invalid')}</Text>}
    </>
  );

  return (
    <SafeAreaView className="flex-1 flex-row bg-white">
      {wide && <BrandPanel />}
      <ScrollView className="flex-1" contentContainerStyle={{ flexGrow: 1 }} keyboardShouldPersistTaps="handled">
      <View className="w-full max-w-[440px] flex-1 self-center px-[22px] py-6">
        {mode === 'resetSent' ? (
          <View className="flex-1 items-center justify-center gap-3">
            <MailBadge />
            <Text accessibilityRole="header" className="text-center font-extrabold text-3xl text-ink">
              {t('signIn.resetSentTitle')}
            </Text>
            <Text className="text-center font-semibold text-lg text-[#4A554F]">{t('signIn.resetSentBody')}</Text>
            <View className="rounded-xl bg-[#F2F4F2] px-3.5 py-1.5">
              <Text className="font-extrabold text-base text-ink" style={{ writingDirection: 'ltr' }}>
                {resetTo}
              </Text>
            </View>
            <View className="mt-2 w-full rounded-2xl border-2 border-banner-line bg-banner px-3.5 py-3">
              <Text className="font-bold text-base text-[#7A5A12]">{t('signIn.resetTip')}</Text>
            </View>
            <View className="mt-4 w-full flex-row">
              <BigButton label={t('signIn.back')} variant="plain" onPress={() => goTo('signIn')} />
            </View>
          </View>
        ) : mode === 'forgot' ? (
          <View className="flex-1 justify-center gap-3">
            <View className="items-center gap-1.5 pb-4">
              {!wide && <Logo height={60} />}
              <Text accessibilityRole="header" className="text-center font-extrabold text-[26px] text-ink">
                {t('signIn.resetTitle')}
              </Text>
              <Text className="max-w-[320px] text-center font-semibold text-base text-[#4A554F]">{t('signIn.resetSub')}</Text>
            </View>
            {emailField(onSendReset)}
            <NoticeBox text={errorKey && t(errorKey)} />
            <View className="flex-row">
              <BigButton label={t(busy === 'reset' ? 'signIn.sending' : 'signIn.resetSend')} onPress={onSendReset} busy={busy === 'reset'} />
            </View>
            <LinkButton label={t('signIn.back')} onPress={() => goTo('signIn')} />
          </View>
        ) : (
          <View className="flex-1 justify-center gap-3">
            <View className="items-center gap-1.5 pb-4">
              {!wide && <BobbingTiles />}
              {!wide && <Logo height={60} />}
              <Text accessibilityRole="header" className="text-center font-extrabold text-[26px] text-ink">
                {t('signIn.title')}
              </Text>
              <Text className="max-w-[320px] text-center font-semibold text-base text-[#4A554F]">{t('signIn.sub')}</Text>
            </View>
            {emailField(onSignIn)}
            <FieldLabel id="password-label" text={t('signIn.passwordLabel')} />
            <PasswordInput
              labelId="password-label"
              label={t('signIn.passwordLabel')}
              value={password}
              onChangeText={setPassword}
              onSubmitEditing={onSignIn}
              invalid={passwordKey !== null}
            />
            {passwordKey ? (
              <Text className="font-bold text-sm text-[#8A5A00]">{t(passwordKey)}</Text>
            ) : (
              <Text className="font-semibold text-sm text-muted">{t('signIn.passwordHint')}</Text>
            )}
            <NoticeBox text={errorKey && t(errorKey)} />
            <View className="flex-row">
              <BigButton label={t(busy === 'signIn' ? 'signIn.signingIn' : 'signIn.signIn')} onPress={onSignIn} busy={busy === 'signIn'} />
            </View>
            <View className="flex-row">
              <BigButton
                label={t(busy === 'create' ? 'signIn.creating' : 'signIn.create')}
                onPress={onCreate}
                busy={busy === 'create'}
                variant="plain"
              />
            </View>
            <LinkButton label={t('signIn.forgot')} onPress={() => goTo('forgot')} />
            <Text className="text-center font-semibold text-sm text-muted">{t('signIn.linkUsers')}</Text>
          </View>
        )}
      </View>
      </ScrollView>
    </SafeAreaView>
  );
}

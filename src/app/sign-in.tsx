import { router, useLocalSearchParams } from 'expo-router';
import * as Linking from 'expo-linking';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  BigButton,
  BobbingTiles,
  BrandPanel,
  EmailInput,
  FieldLabel,
  LinkButton,
  MailBadge,
  NoticeBox,
  PasswordInput,
} from '@/components/AuthParts';
import { GoogleButton } from '@/components/GoogleButton';
import { Logo } from '@/components/Logo';
import { authErrorKey, isValidEmail, passwordErrorKey, passwordProblem } from '@/lib/auth';
import { endGoogleAttempt } from '@/lib/googleSignIn';
import { supabase } from '@/lib/supabase';

/** Where the reset email's link lands: the set-new-password page. */
function resetRedirectUrl(): string {
  return Platform.OS === 'web' && typeof window !== 'undefined'
    ? `${window.location.origin}/reset-password`
    : Linking.createURL('/reset-password');
}

type Mode = 'signIn' | 'forgot' | 'resetSent';
type Busy = null | 'signIn' | 'reset';

export default function SignIn() {
  const { t } = useTranslation();
  const wide = useWindowDimensions().width >= 900;
  const params = useLocalSearchParams<{ mode?: string }>();
  const [mode, setMode] = useState<Mode>(params.mode === 'forgot' ? 'forgot' : 'signIn');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [tried, setTried] = useState<null | 'signIn' | 'reset'>(null);
  const [busy, setBusy] = useState<Busy>(null);
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const [resetTo, setResetTo] = useState<string | null>(null);

  const [googleUsable, setGoogleUsable] = useState(false);

  const address = email.trim().toLowerCase();
  const emailInvalid = tried !== null && !isValidEmail(email);
  const passwordKey = tried === 'signIn' ? passwordProblem(password, 'signIn') : null;

  async function onSignIn() {
    if (busy) return;
    setTried('signIn');
    setErrorKey(null);
    if (!isValidEmail(email) || passwordProblem(password, 'signIn')) return;
    setBusy('signIn');
    await endGoogleAttempt();
    const { error } = await supabase.auth.signInWithPassword({ email: address, password });
    setBusy(null);
    // Success: the session listener in the root layout moves on to the app.
    if (error) setErrorKey(passwordErrorKey(error));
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
            <GoogleButton onUsable={setGoogleUsable} />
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
            {passwordKey && <Text className="font-bold text-sm text-[#8A5A00]">{t(passwordKey)}</Text>}
            <NoticeBox
              text={
                errorKey &&
                (errorKey === 'signIn.errors.wrongPassword' && googleUsable
                  ? `${t(errorKey)} ${t('google.hint')}`
                  : t(errorKey))
              }
            />
            <View className="flex-row">
              <BigButton label={t(busy === 'signIn' ? 'signIn.signingIn' : 'signIn.signIn')} onPress={onSignIn} busy={busy === 'signIn'} />
            </View>
            <LinkButton label={t('signIn.forgot')} onPress={() => goTo('forgot')} />
            <View className="mt-2 flex-row items-center gap-3">
              <View className="h-0.5 flex-1 bg-line" />
              <Text className="font-bold text-sm text-muted">{t('signIn.newHere')}</Text>
              <View className="h-0.5 flex-1 bg-line" />
            </View>
            <View className="flex-row">
              <BigButton label={t('signIn.create')} onPress={() => router.push('/sign-up')} variant="plain" />
            </View>
            <Text className="text-center font-semibold text-sm text-muted">{t('signIn.linkUsers')}</Text>
          </View>
        )}
      </View>
      </ScrollView>
    </SafeAreaView>
  );
}

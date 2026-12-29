import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  BigButton,
  BrandPanel,
  EmailInput,
  FieldLabel,
  LinkButton,
  NameInput,
  NoticeBox,
  PasswordInput,
} from '@/components/AuthParts';
import { Avatar } from '@/components/Avatar';
import { AvatarPickerSheet } from '@/components/AvatarPickerSheet';
import { GoogleButton } from '@/components/GoogleButton';
import { Icon } from '@/components/Icon';
import { Logo } from '@/components/Logo';
import { PrivacyLink } from '@/components/PrivacyLink';
import { signUpErrorKey, signUpProblems } from '@/lib/auth';
import { endGoogleAttempt } from '@/lib/googleSignIn';
import { validateDisplayName } from '@/lib/profile';
import { queryClient } from '@/lib/queryClient';
import { supabase } from '@/lib/supabase';
import { PROFILE_KEY } from '@/lib/useProfile';

function FieldError({ text }: { text: string | null }) {
  if (!text) return null;
  return (
    <Text accessibilityLiveRegion="polite" className="text-start font-bold text-sm text-[#8A5A00]">
      {text}
    </Text>
  );
}

/** Create account: Google, or name + avatar + email + password (twice). Signed in right after (no confirmation email, G3). */
export default function SignUp() {
  const { t } = useTranslation();
  const wide = useWindowDimensions().width >= 900;
  const [name, setName] = useState('');
  const [avatar, setAvatar] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorKey, setErrorKey] = useState<string | null>(null);

  const problems = tried ? signUpProblems({ name, email, password, confirm }) : {};

  async function onCreate() {
    if (busy) return;
    setTried(true);
    setErrorKey(null);
    if (Object.keys(signUpProblems({ name, email, password, confirm })).length > 0) return;
    const check = validateDisplayName(name);
    const displayName = check.ok ? check.name : '';
    setBusy(true);
    await endGoogleAttempt();
    // The new-user trigger copies full_name into profiles.display_name, so the name is there
    // before Today first loads. Email confirmations are off (G3), so this returns a session.
    const { data, error } = await supabase.auth.signUp({
      email: email.trim().toLowerCase(),
      password,
      options: { data: { full_name: displayName } },
    });
    if (error || !data.session || !data.user) {
      setBusy(false);
      // No session and no error = the email already has an account (Supabase hides it when confirmations are on).
      setErrorKey(error ? signUpErrorKey(error) : 'signIn.errors.accountExists');
      return;
    }
    // The root layout already moves on to Today. Save the picked avatar (and the name again, in
    // case the trigger missed it) on the new profile, then refresh it. A failed save is not
    // fatal: the person can still pick an avatar on the Me tab.
    const { error: saveError } = await supabase
      .from('profiles')
      .update(avatar ? { display_name: displayName, avatar } : { display_name: displayName })
      .eq('id', data.user.id);
    if (!saveError) void queryClient.invalidateQueries({ queryKey: PROFILE_KEY });
  }

  const accountExists = errorKey === 'signIn.errors.accountExists';

  return (
    <SafeAreaView className="flex-1 flex-row bg-white">
      {wide && <BrandPanel />}
      <ScrollView className="flex-1" contentContainerStyle={{ flexGrow: 1 }} keyboardShouldPersistTaps="handled">
        <View className="w-full max-w-[440px] flex-1 justify-center gap-3 self-center px-[22px] py-6">
          <View className="items-center gap-1.5 pb-2">
            {!wide && <Logo height={48} />}
            <Text accessibilityRole="header" className="text-center font-extrabold text-[26px] text-ink">
              {t('signUp.title')}
            </Text>
            <Text className="max-w-[320px] text-center font-semibold text-base text-[#4A554F]">{t('signUp.sub')}</Text>
          </View>

          <GoogleButton />

          <View className="items-center gap-1">
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('signUp.avatarLabel')}
              onPress={() => setPicking(true)}
              className="active:scale-95"
            >
              <Avatar avatarKey={avatar} name={name} size={96} />
              <View className="absolute -bottom-1 end-0 h-10 w-10 items-center justify-center rounded-full border-2 border-white bg-green">
                <Icon name="pen" color="#FFFFFF" size={18} strokeWidth={2.4} />
              </View>
            </Pressable>
            <LinkButton label={t(avatar ? 'signUp.avatarChange' : 'signUp.avatarPick')} onPress={() => setPicking(true)} />
          </View>

          <FieldLabel id="name-label" text={t('profile.nameLabel')} />
          <NameInput
            labelId="name-label"
            label={t('profile.nameLabel')}
            placeholder={t('profile.namePlaceholder')}
            value={name}
            onChangeText={setName}
            invalid={!!problems.name}
          />
          <FieldError text={problems.name ? t(problems.name) : null} />

          <FieldLabel id="email-label" text={t('signIn.emailLabel')} />
          <EmailInput
            labelId="email-label"
            label={t('signIn.emailLabel')}
            value={email}
            onChangeText={setEmail}
            invalid={!!problems.email}
          />
          <FieldError text={problems.email ? t(problems.email) : null} />

          <FieldLabel id="password-label" text={t('signIn.passwordLabel')} />
          <PasswordInput
            isNew
            labelId="password-label"
            label={t('signIn.passwordLabel')}
            value={password}
            onChangeText={setPassword}
            invalid={!!problems.password}
          />
          {problems.password ? (
            <FieldError text={t(problems.password)} />
          ) : (
            <Text className="text-start font-semibold text-sm text-muted">{t('signUp.passwordHint')}</Text>
          )}

          <FieldLabel id="confirm-label" text={t('signUp.confirmLabel')} />
          <PasswordInput
            isNew
            labelId="confirm-label"
            label={t('signUp.confirmLabel')}
            value={confirm}
            onChangeText={setConfirm}
            onSubmitEditing={onCreate}
            invalid={!!problems.confirm}
          />
          <FieldError text={problems.confirm ? t(problems.confirm) : null} />

          <NoticeBox text={errorKey && t(errorKey)} />
          {accountExists && (
            <View className="flex-row flex-wrap justify-center">
              <LinkButton label={t('signIn.signIn')} onPress={() => router.dismissTo('/sign-in')} />
              <LinkButton label={t('signIn.forgot')} onPress={() => router.replace('/sign-in?mode=forgot')} />
            </View>
          )}

          <View className="mt-1 flex-row">
            <BigButton label={t(busy ? 'signIn.creating' : 'signIn.create')} onPress={onCreate} busy={busy} />
          </View>
          <View className="flex-row flex-wrap items-center justify-center">
            <Text className="font-semibold text-base text-muted">{t('signUp.haveAccount')}</Text>
            <LinkButton label={t('signIn.signIn')} onPress={() => router.dismissTo('/sign-in')} />
          </View>
          <PrivacyLink />
        </View>
      </ScrollView>
      <AvatarPickerSheet
        visible={picking}
        selected={avatar}
        onPick={(key) => {
          setAvatar(key);
          setPicking(false);
        }}
        onClose={() => setPicking(false)}
      />
    </SafeAreaView>
  );
}

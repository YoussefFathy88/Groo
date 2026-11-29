// Set a new password (G3, 2026-11-29). The reset email's link lands here: Supabase signs the
// person in from the link (web: session in the URL), then they pick a new password.
// The form shows ONLY after a confirmed recovery (Supabase's PASSWORD_RECOVERY event, see recovery.ts),
// never just because someone is signed in. Otherwise (link expired, used twice, opened bare, or a
// signed-in user typing the URL): a gentle message and a way back. After saving, every other session
// of this account is signed out, so a session someone else made with this email dies (pre-account takeover).
import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BigButton, FieldLabel, NoticeBox, PasswordInput } from '@/components/AuthParts';
import { Logo } from '@/components/Logo';
import { passwordErrorKey, passwordProblem } from '@/lib/auth';
import { recovery, useRecovery } from '@/lib/recovery';
import { supabase } from '@/lib/supabase';
import { useSession } from '@/lib/useSession';

export default function ResetPassword() {
  const { t } = useTranslation();
  const session = useSession();
  const recoveryState = useRecovery();
  const [password, setPassword] = useState('');
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorKey, setErrorKey] = useState<string | null>(null);

  const problem = tried ? passwordProblem(password, 'new') : null;

  async function onSave() {
    if (busy) return;
    setTried(true);
    setErrorKey(null);
    if (passwordProblem(password, 'new')) return;
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password });
    if (error) {
      setBusy(false);
      setErrorKey(passwordErrorKey(error));
      return;
    }
    // Kill every other session of this account (pre-account takeover). Best effort: the password
    // is already changed either way.
    await supabase.auth.signOut({ scope: 'others' }).catch(() => undefined);
    setBusy(false);
    recovery.clear();
    router.replace('/');
  }

  if (session.status === 'loading' || recoveryState === 'pending') return null;
  const canReset = session.status === 'signedIn' && recoveryState === 'recovery';

  return (
    <SafeAreaView className="flex-1 bg-white">
      <ScrollView className="flex-1" contentContainerStyle={{ flexGrow: 1 }} keyboardShouldPersistTaps="handled">
        <View className="w-full max-w-[440px] flex-1 justify-center gap-3 self-center px-[22px] py-6">
          <View className="items-center gap-1.5 pb-4">
            <Logo height={60} />
          </View>
          {canReset ? (
            <>
              <Text accessibilityRole="header" className="text-center font-extrabold text-[26px] text-ink">
                {t('signIn.newTitle')}
              </Text>
              <Text className="text-center font-semibold text-base text-[#4A554F]">{t('signIn.newSub')}</Text>
              <FieldLabel id="new-password-label" text={t('signIn.newLabel')} />
              <PasswordInput
                labelId="new-password-label"
                label={t('signIn.newLabel')}
                value={password}
                onChangeText={setPassword}
                onSubmitEditing={onSave}
                invalid={problem !== null}
                isNew
              />
              {problem && <Text className="font-bold text-sm text-[#8A5A00]">{t(problem)}</Text>}
              <NoticeBox text={errorKey && t(errorKey)} />
              <View className="flex-row">
                <BigButton label={t(busy ? 'signIn.saving' : 'signIn.save')} onPress={onSave} busy={busy} />
              </View>
            </>
          ) : (
            <>
              <Text accessibilityRole="header" className="text-center font-extrabold text-[26px] text-ink">
                {t('signIn.expiredTitle')}
              </Text>
              <View className="rounded-2xl border-2 border-banner-line bg-banner px-3.5 py-3">
                <Text className="font-bold text-base text-[#7A5A12]">{t('signIn.expiredBody')}</Text>
              </View>
              <View className="mt-2 flex-row">
                <BigButton label={t('signIn.newLink')} onPress={() => router.replace('/sign-in?mode=forgot')} />
              </View>
            </>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

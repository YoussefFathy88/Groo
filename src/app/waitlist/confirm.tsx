import { router, useLocalSearchParams } from 'expo-router';
import Head from 'expo-router/head';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Icon } from '@/components/Icon';
import { Logo } from '@/components/Logo';
import { confirmTokenParam, type ConfirmStatus } from '@/lib/waitlist';
import { confirmWaitlist } from '@/lib/waitlistApi';

/**
 * Waitlist double opt-in: /waitlist/confirm?token=... (link from the confirmation email). Works signed in or out.
 * Never confirms on page load: email link scanners open links too. The person taps "Confirm my spot".
 */
export default function WaitlistConfirm() {
  const { t } = useTranslation();
  const { token: raw } = useLocalSearchParams<{ token?: string | string[] }>();
  const token = confirmTokenParam(raw);
  const [status, setStatus] = useState<ConfirmStatus | 'ask' | 'loading'>(token ? 'ask' : 'invalid');
  const started = useRef(false);

  function onConfirm() {
    if (!token || started.current) return;
    started.current = true;
    setStatus('loading');
    void confirmWaitlist(token).then(setStatus);
  }

  const good = status === 'confirmed' || status === 'already';
  const key =
    status === 'confirmed'
      ? 'done'
      : status === 'already'
        ? 'already'
        : status === 'invalid'
          ? 'invalid'
          : 'error';

  return (
    <SafeAreaView edges={['top', 'bottom']} className="flex-1 bg-white">
      <View className="flex-1 items-center justify-center px-4">
        <Head>
          <title>{t('landing.confirm.metaTitle')}</title>
          <meta name="robots" content="noindex" />
        </Head>
        <View className="w-full max-w-[440px] items-center gap-5">
          <Logo height={36} />
          {status === 'ask' ? (
            <View className="w-full items-center gap-2 rounded-3xl border-2 border-b-[6px] border-green-line bg-green-tint px-5 py-6">
              <Text accessibilityRole="header" className="text-center font-extrabold text-2xl text-ink">
                {t('landing.confirm.askTitle')}
              </Text>
              <Text className="text-center font-semibold text-base text-muted">{t('landing.confirm.askBody')}</Text>
            </View>
          ) : status === 'loading' ? (
            <View className="items-center gap-3 py-6">
              <ActivityIndicator color="#15A655" size="large" />
              <Text
                accessibilityLiveRegion="polite"
                className="text-center font-bold text-base text-muted"
              >
                {t('landing.confirm.loading')}
              </Text>
            </View>
          ) : (
            <View
              accessibilityLiveRegion="polite"
              className={`w-full items-center gap-2 rounded-3xl border-2 border-b-[6px] px-5 py-6 ${good ? 'border-green-line bg-green-tint' : 'border-banner-line bg-banner'}`}
            >
              <View
                className={`h-14 w-14 items-center justify-center rounded-full border-2 ${good ? 'border-green-dark bg-green' : 'border-amber-dark bg-amber'}`}
              >
                <Icon
                  name={good ? 'check' : 'sun'}
                  color="#FFFFFF"
                  size={28}
                  strokeWidth={good ? 3.5 : 2.2}
                />
              </View>
              <Text
                accessibilityRole="header"
                className="text-center font-extrabold text-2xl text-ink"
              >
                {t(`landing.confirm.${key}Title`)}
              </Text>
              <Text
                className={`text-center font-semibold text-base ${good ? 'text-muted' : 'text-amber-ink'}`}
              >
                {t(`landing.confirm.${key}Body`)}
              </Text>
            </View>
          )}
          {status === 'ask' ? (
            <Pressable
              accessibilityRole="button"
              onPress={onConfirm}
              className="min-h-14 w-full items-center justify-center rounded-2xl border-2 border-b-[6px] border-green-dark bg-green px-6 active:translate-y-0.5"
            >
              <Text className="font-extrabold text-lg text-white">{t('landing.confirm.askButton')}</Text>
            </Pressable>
          ) : status !== 'loading' ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => router.replace('/')}
              className="min-h-14 w-full items-center justify-center rounded-2xl border-2 border-b-[6px] border-green-dark bg-green px-6 active:translate-y-0.5"
            >
              <Text className="font-extrabold text-lg text-white">{t('landing.confirm.home')}</Text>
            </Pressable>
          ) : null}
        </View>
      </View>
    </SafeAreaView>
  );
}

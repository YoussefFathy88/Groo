import { router } from 'expo-router';
import Head from 'expo-router/head';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Icon } from '@/components/Icon';
import type { IconName } from '@/components/icons';
import { Logo } from '@/components/Logo';
import i18n, { applyDirection, type Language } from '@/i18n';
import { supabase } from '@/lib/supabase';
import { isValidWaitlistEmail, normalizeEmail, waitlistErrorKey } from '@/lib/waitlist';

const FEATURES: { key: 'tap' | 'streak' | 'squad'; icon: IconName; color: string }[] = [
  { key: 'tap', icon: 'check', color: '#15A655' },
  { key: 'streak', icon: 'sun', color: '#EE9603' },
  { key: 'squad', icon: 'heart', color: '#D9437E' },
];

function switchLanguage(next: Language) {
  void i18n.changeLanguage(next);
  applyDirection(next);
}

function Waitlist({ lang }: { lang: Language }) {
  const { t } = useTranslation();
  const [email, setEmail] = useState('');
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [errorKey, setErrorKey] = useState<string | null>(null);

  const showInvalid = tried && !isValidWaitlistEmail(email);

  async function onJoin() {
    setTried(true);
    if (!isValidWaitlistEmail(email)) return;
    setBusy(true);
    setErrorKey(null);
    const { error } = await supabase.rpc('join_waitlist', { p_email: normalizeEmail(email), p_locale: lang, p_source: 'landing' });
    setBusy(false);
    if (error) setErrorKey(waitlistErrorKey(error));
    else setDone(true);
  }

  if (done) {
    return (
      <View accessibilityLiveRegion="polite" className="items-center gap-2 rounded-3xl border-2 border-b-[6px] border-green-line bg-green-tint px-5 py-6">
        <View className="h-12 w-12 items-center justify-center rounded-full border-2 border-green-dark bg-green">
          <Icon name="check" color="#FFFFFF" size={26} strokeWidth={3.5} />
        </View>
        <Text accessibilityRole="header" className="text-center font-extrabold text-2xl text-ink">
          {t('landing.waitlist.doneTitle')}
        </Text>
        <Text className="text-center font-semibold text-base text-[#4A554F]">{t('landing.waitlist.doneBody')}</Text>
      </View>
    );
  }

  return (
    <View className="gap-3 rounded-3xl border-2 border-b-[6px] border-banner-line bg-banner px-5 py-6">
      <Text accessibilityRole="header" className="font-extrabold text-2xl text-ink">
        {t('landing.waitlist.title')}
      </Text>
      <Text className="font-semibold text-base text-[#7A5A12]">{t('landing.waitlist.sub')}</Text>
      <Text nativeID="waitlist-email-label" className="font-extrabold text-[15px] text-ink">
        {t('landing.waitlist.label')}
      </Text>
      <View className="gap-2.5 md:flex-row">
        <TextInput
          accessibilityLabelledBy="waitlist-email-label"
          aria-label={t('landing.waitlist.label')}
          value={email}
          onChangeText={setEmail}
          onSubmitEditing={onJoin}
          placeholder="name@email.com"
          placeholderTextColor="#8C948F"
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="email"
          inputMode="email"
          returnKeyType="send"
          className={`min-h-[54px] flex-1 rounded-2xl border-2 bg-white px-3.5 font-semibold text-[17px] text-ink ${showInvalid ? 'border-amber' : 'border-line'}`}
          style={{ textAlign: 'left', writingDirection: 'ltr' }}
        />
        <Pressable
          accessibilityRole="button"
          onPress={onJoin}
          disabled={busy}
          className="min-h-14 flex-row items-center justify-center gap-2 rounded-2xl border-2 border-b-[6px] border-amber-dark bg-amber px-6 active:translate-y-0.5"
        >
          {busy && <ActivityIndicator color="#2A1A00" />}
          <Text className="font-extrabold text-lg text-amber-ink">{t(busy ? 'landing.waitlist.sending' : 'landing.waitlist.button')}</Text>
        </Pressable>
      </View>
      {showInvalid && <Text className="font-bold text-sm text-[#8A5A00]">{t('landing.waitlist.errors.invalid')}</Text>}
      {errorKey && (
        <Text accessibilityLiveRegion="polite" className="font-bold text-sm text-[#8A5A00]">
          {t(errorKey)}
        </Text>
      )}
    </View>
  );
}

export default function Welcome() {
  const { t, i18n: instance } = useTranslation();
  const lang: Language = instance.language === 'en' ? 'en' : 'ar';
  const other: Language = lang === 'ar' ? 'en' : 'ar';

  return (
    <SafeAreaView edges={['top']} className="flex-1 bg-white">
      <Head>
        <title>{t('landing.metaTitle')}</title>
        <meta name="description" content={t('landing.metaDescription')} />
        <meta property="og:type" content="website" />
        <meta property="og:site_name" content="Groo" />
        <meta property="og:title" content={t('landing.metaTitle')} />
        <meta property="og:description" content={t('landing.metaDescription')} />
        <meta name="twitter:card" content="summary" />
      </Head>
      <ScrollView contentContainerClassName="grow items-center px-4 pb-10 pt-4">
        <View className="w-full max-w-[960px] gap-10">
          <View className="flex-row items-center justify-between">
            <Logo height={40} />
            <Pressable
              accessibilityRole="button"
              onPress={() => switchLanguage(other)}
              className="min-h-12 min-w-12 items-center justify-center rounded-2xl border-2 border-b-4 border-line bg-white px-4 active:translate-y-0.5"
            >
              <Text className="font-extrabold text-base text-ink">{t('landing.langToggle')}</Text>
            </Pressable>
          </View>

          <View className="items-center gap-4 py-4">
            <Text accessibilityRole="header" className="max-w-[640px] text-center font-extrabold text-4xl text-ink md:text-5xl">
              {t('landing.hero.title')}
            </Text>
            <Text className="max-w-[520px] text-center font-semibold text-lg text-[#4A554F]">{t('landing.hero.sub')}</Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push('/sign-in')}
              className="mt-2 min-h-14 w-full max-w-[360px] items-center justify-center rounded-2xl border-2 border-b-[6px] border-green-dark bg-green px-6 active:translate-y-0.5"
            >
              <Text className="font-extrabold text-xl text-white">{t('landing.cta')}</Text>
            </Pressable>
            <Text className="text-center font-semibold text-sm text-muted">{t('landing.ctaNote')}</Text>
          </View>

          <View className="gap-4 md:flex-row">
            {FEATURES.map((f) => (
              <View key={f.key} className="flex-1 gap-3 rounded-3xl border-2 border-b-[6px] border-line bg-white p-5">
                <View className="h-14 w-14 items-center justify-center rounded-2xl border-b-[5px] border-black/20" style={{ backgroundColor: f.color }}>
                  <Icon name={f.icon} color="#FFFFFF" size={30} strokeWidth={f.icon === 'check' ? 3.5 : 2.2} />
                </View>
                <Text accessibilityRole="header" className="font-extrabold text-xl text-ink">
                  {t(`landing.features.${f.key}.title`)}
                </Text>
                <Text className="font-semibold text-base text-[#4A554F]">{t(`landing.features.${f.key}.body`)}</Text>
              </View>
            ))}
          </View>

          <Waitlist lang={lang} />

          <Text className="text-center font-semibold text-sm text-muted">{t('landing.footer.privacy')}</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

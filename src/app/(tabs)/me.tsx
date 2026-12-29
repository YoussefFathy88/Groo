import Constants from 'expo-constants';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, Text, TextInput, View } from 'react-native';

import { Avatar } from '@/components/Avatar';
import { AvatarPickerSheet } from '@/components/AvatarPickerSheet';
import { Icon } from '@/components/Icon';
import { ReminderCard } from '@/components/ReminderCard';
import { Screen } from '@/components/Screen';
import { AVATAR_KEYS } from '@/data/avatars';
import { needsReloadFor, setAppLanguage } from '@/i18n';
import type { Language } from '@/i18n/language';
import { validAvatarKey, validateDisplayName } from '@/lib/profile';
import { supabase } from '@/lib/supabase';
import { useIsAdmin } from '@/lib/useAdmin';
import { useProfile, useUpdateProfile } from '@/lib/useProfile';
import { useSession } from '@/lib/useSession';
import { forgetThisDevice } from '@/lib/webPush';

const card = 'rounded-3xl border-2 border-b-[6px] border-line bg-white p-5';

export default function Me() {
  const { t, i18n } = useTranslation();
  const session = useSession();
  const email = session.status === 'signedIn' ? session.session.user.email : undefined;
  const profile = useProfile();
  const isAdmin = useIsAdmin().data === true;
  const update = useUpdateProfile();
  const updateLocale = useUpdateProfile(); // separate instance: its errors/rollbacks stay apart

  const savedName = profile.data?.display_name ?? '';
  const avatarKey = validAvatarKey(profile.data?.avatar, AVATAR_KEYS);

  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [nameError, setNameError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState(false);
  const [justSaved, setJustSaved] = useState(false);
  const [picking, setPicking] = useState(false);
  const [reloadHint, setReloadHint] = useState(false);

  useEffect(() => {
    if (!justSaved) return;
    const id = setTimeout(() => setJustSaved(false), 2000);
    return () => clearTimeout(id);
  }, [justSaved]);

  const startEdit = () => {
    setDraft(savedName);
    setNameError(null);
    setEditing(true);
  };

  const saveName = () => {
    // A Google name can be longer than what can be typed here: leaving it unchanged is fine.
    if (draft === savedName && savedName) {
      setEditing(false);
      return;
    }
    const check = validateDisplayName(draft);
    if (!check.ok) {
      setNameError(check.reason === 'empty' ? t('profile.nameEmpty') : t('profile.nameTooLong'));
      return;
    }
    setNameError(null);
    setEditing(false);
    if (check.name === savedName) return;
    setSaveError(false);
    update.mutate(
      { display_name: check.name },
      { onSuccess: () => setJustSaved(true), onError: () => setSaveError(true) },
    );
  };

  const pickAvatar = (key: string) => {
    setPicking(false);
    setSaveError(false);
    update.mutate({ avatar: key }, { onError: () => setSaveError(true) });
  };

  const chooseLanguage = (next: Language) => {
    if (next === i18n.language) return;
    void setAppLanguage(next);
    setReloadHint(needsReloadFor(next));
    // Best effort: keeps the profile's locale in step (used later for notifications).
    updateLocale.mutate({ locale: next }, { onError: () => {} });
  };

  const lang = i18n.language as Language;
  const version = Constants.expoConfig?.version ?? '1.0.0';

  return (
    <Screen>
      <Text accessibilityRole="header" className="font-extrabold text-3xl text-ink">
        {t('profile.title')}
      </Text>

      <View className={`${card} items-center gap-4`}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('profile.avatarLabel')}
          onPress={() => setPicking(true)}
          className="active:scale-95"
        >
          <Avatar avatarKey={avatarKey} name={savedName || email} size={104} />
          <View className="absolute -bottom-1 end-0 h-10 w-10 items-center justify-center rounded-full border-2 border-white bg-green">
            <Icon name="pen" color="#FFFFFF" size={18} strokeWidth={2.4} />
          </View>
        </Pressable>

        {editing ? (
          <View className="w-full max-w-[360px] gap-2">
            <Text className="text-start font-bold text-sm text-muted">{t('profile.nameLabel')}</Text>
            <TextInput
              autoFocus
              value={draft}
              onChangeText={(v) => {
                setDraft(v);
                setNameError(null);
              }}
              onSubmitEditing={saveName}
              maxLength={80}
              placeholder={t('profile.namePlaceholder')}
              placeholderTextColor="#9AA39E"
              accessibilityLabel={t('profile.nameLabel')}
              returnKeyType="done"
              className="min-h-12 rounded-2xl border-2 border-line px-4 text-start font-bold text-lg text-ink"
            />
            {nameError && (
              <Text accessibilityLiveRegion="polite" className="text-start font-bold text-sm text-amber-dark">
                {nameError}
              </Text>
            )}
            <View className="flex-row gap-2">
              <Pressable
                accessibilityRole="button"
                onPress={saveName}
                className="min-h-12 flex-1 items-center justify-center rounded-2xl border-b-[5px] border-green-dark bg-green active:translate-y-0.5"
              >
                <Text className="font-extrabold text-base text-white">{t('profile.save')}</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() => setEditing(false)}
                className="min-h-12 items-center justify-center rounded-2xl border-2 border-b-[5px] border-line bg-white px-5 active:translate-y-0.5"
              >
                <Text className="font-extrabold text-base text-[#4A554F]">{t('profile.cancel')}</Text>
              </Pressable>
            </View>
          </View>
        ) : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={savedName ? `${savedName}, ${t('profile.edit')}` : t('profile.edit')}
            onPress={startEdit}
            className="min-h-12 max-w-full flex-row items-center justify-center gap-2 rounded-2xl px-3 active:opacity-70"
          >
            <Text className={`min-w-0 shrink text-center font-extrabold text-2xl ${savedName ? 'text-ink' : 'text-muted'}`}>
              {savedName || t('profile.namePlaceholder')}
            </Text>
            <Icon name="pen" color="#6B7570" size={20} />
          </Pressable>
        )}

        {justSaved && (
          <Text accessibilityLiveRegion="polite" className="font-bold text-sm text-green-dark">
            {t('profile.saved')}
          </Text>
        )}
        {saveError && (
          <Text accessibilityLiveRegion="polite" className="text-center font-bold text-sm text-amber-dark">
            {t('profile.saveFailed')}
          </Text>
        )}
        {email && (
          <Text className="text-center font-semibold text-sm text-muted">
            {t('profile.signedInAs')} <Text style={{ writingDirection: 'ltr' }}>{email}</Text>
          </Text>
        )}
      </View>

      <View className={`${card} gap-3`}>
        <Text className="text-start font-extrabold text-lg text-ink">{t('profile.language')}</Text>
        <View className="flex-row gap-2">
          {(['ar', 'en'] as const).map((code) => {
            const active = lang === code;
            return (
              <Pressable
                key={code}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                onPress={() => chooseLanguage(code)}
                className={`min-h-12 flex-1 items-center justify-center rounded-2xl border-2 border-b-[5px] active:translate-y-0.5 ${active ? 'border-green-line bg-green-tint' : 'border-line bg-white'}`}
              >
                <Text className={`font-extrabold text-base ${active ? 'text-green-dark' : 'text-[#4A554F]'}`}>
                  {t(code === 'ar' ? 'profile.languageAr' : 'profile.languageEn')}
                </Text>
              </Pressable>
            );
          })}
        </View>
        {reloadHint && (
          <Text accessibilityLiveRegion="polite" className="text-start font-bold text-sm text-amber-dark">
            {t('profile.reloadHint')}
          </Text>
        )}
      </View>

      <Pressable
        accessibilityRole="button"
        onPress={() => router.push('/progress')}
        className={`${card} min-h-12 flex-row items-center gap-3 active:translate-y-0.5`}
      >
        <Icon name="calendar" color="#157A42" size={24} />
        <View className="min-w-0 flex-1">
          <Text className="text-start font-extrabold text-lg text-ink">{t('progress.title')}</Text>
          <Text className="text-start font-semibold text-sm text-muted">{t('progress.menuHint')}</Text>
        </View>
        <View style={lang === 'ar' ? { transform: [{ scaleX: -1 }] } : undefined}>
          <Icon name="forward" color="#6B7570" size={20} />
        </View>
      </Pressable>

      <ReminderCard />

      {isAdmin && (
        <Pressable
          accessibilityRole="button"
          accessibilityHint={t('admin.menuHint')}
          onPress={() => router.push('/admin')}
          className={`${card} min-h-12 flex-row items-center gap-3 active:translate-y-0.5`}
        >
          <Icon name="trophy" color="#157A42" size={24} />
          <View className="min-w-0 flex-1">
            <Text className="text-start font-extrabold text-lg text-ink">{t('admin.menu')}</Text>
            <Text className="text-start font-semibold text-sm text-muted">{t('admin.menuHint')}</Text>
          </View>
          <View style={lang === 'ar' ? { transform: [{ scaleX: -1 }] } : undefined}>
            <Icon name="forward" color="#6B7570" size={20} />
          </View>
        </Pressable>
      )}

      <Pressable
        accessibilityRole="button"
        // This browser stops getting the reminder first, so the next person here never gets it.
        onPress={() => void forgetThisDevice().finally(() => supabase.auth.signOut())}
        className="min-h-12 flex-row items-center justify-center gap-2 self-start rounded-2xl border-2 border-b-[5px] border-line bg-white px-4 active:translate-y-0.5"
      >
        <Icon name="logout" color="#4A554F" size={22} />
        <Text className="font-extrabold text-base text-[#4A554F]">{t('profile.signOut')}</Text>
      </Pressable>

      <Text className="text-center font-semibold text-xs text-muted">{t('profile.about', { version })}</Text>

      <AvatarPickerSheet
        visible={picking}
        selected={avatarKey}
        onPick={pickAvatar}
        onClose={() => setPicking(false)}
      />
    </Screen>
  );
}

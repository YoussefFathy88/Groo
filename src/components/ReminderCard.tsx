import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, Text, View } from 'react-native';

import { Icon } from '@/components/Icon';
import type { Language } from '@/i18n/language';
import { DEFAULT_MINUTES, formatSlot, parseDbTime, stepSlot, toDbTime } from '@/lib/reminders';
import { useProfile, useUpdateProfile } from '@/lib/useProfile';
import { useSession } from '@/lib/useSession';
import { currentLocalDate } from '@/lib/useToday';
import {
  currentPushSupport,
  hasPendingTaskReminders,
  subscribeThisDevice,
  unsubscribeAllDevices,
  withTimeout,
} from '@/lib/webPush';

const card = 'rounded-3xl border-2 border-b-[6px] border-line bg-white p-5';
const PERMISSION_WAIT_MS = 20_000; // an ignored browser prompt stops waiting after this
const SAVE_DELAY_MS = 700; // stepping the time saves once, after the last tap

type Problem = 'blocked' | 'failed' | 'saveFailed' | 'noAnswer' | null;

/** Profile row: daily morning reminder (web push). Off by default; native shows nothing yet. */
export function ReminderCard() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language as Language;
  const session = useSession();
  const uid = session.status === 'signedIn' ? session.session.user.id : undefined;
  const profile = useProfile();
  const update = useUpdateProfile();
  const [support] = useState(currentPushSupport);

  const saved = parseDbTime(profile.data?.reminder_time);
  const on = saved !== null;
  const [minutes, setMinutes] = useState<number | null>(null); // local pick while stepping
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Problem>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  if (support === 'unsupported') return null;
  if (support === 'needsHomeScreen') {
    return (
      <View className={`${card} gap-1`}>
        <Text className="text-start font-extrabold text-lg text-ink">{t('reminders.title')}</Text>
        <Text className="text-start font-semibold text-sm text-muted">
          {t('reminders.iosHint')}
        </Text>
      </View>
    );
  }

  const shown = minutes ?? saved ?? DEFAULT_MINUTES;

  const toggle = async () => {
    if (busy || !uid || !profile.data) return;
    setProblem(null);
    setBusy(true);
    try {
      if (!on) {
        // Permission is asked inside this tap (browsers refuse it otherwise).
        const result = await withTimeout(subscribeThisDevice(), PERMISSION_WAIT_MS);
        if (result !== 'ok') {
          setProblem(result === 'timeout' ? 'noAnswer' : result);
          return;
        }
        await update.mutateAsync({ reminder_time: toDbTime(shown) });
      } else {
        if (timer.current) clearTimeout(timer.current);
        // Task reminders (2A) use the same devices: keep them while one is still ahead.
        // If that check fails, keep the devices: turning the morning reminder off must still work.
        const keepDevices = await hasPendingTaskReminders(uid, currentLocalDate()).catch(
          () => true,
        );
        if (!keepDevices) {
          await unsubscribeAllDevices(uid);
        }
        await update.mutateAsync({ reminder_time: null });
        setMinutes(null);
      }
    } catch {
      setProblem(on ? 'saveFailed' : 'failed');
    } finally {
      setBusy(false);
    }
  };

  const step = (delta: number) => {
    const next = stepSlot(shown, delta);
    setMinutes(next);
    setProblem(null);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      update.mutate(
        { reminder_time: toDbTime(next) },
        { onSuccess: () => setMinutes(null), onError: () => setProblem('saveFailed') },
      );
    }, SAVE_DELAY_MS);
  };

  return (
    <View className={`${card} gap-3`}>
      <Pressable
        accessibilityRole="switch"
        accessibilityState={{ checked: on, disabled: busy }}
        accessibilityLabel={t('reminders.title')}
        accessibilityHint={t('reminders.subtitle')}
        disabled={busy || !profile.data}
        onPress={() => void toggle()}
        className="min-h-12 flex-row items-center gap-3 active:opacity-80"
      >
        <View className="flex-1 gap-0.5">
          <Text className="text-start font-extrabold text-lg text-ink">{t('reminders.title')}</Text>
          <Text className="text-start font-semibold text-sm text-muted">
            {busy && !on ? t('reminders.turningOn') : t('reminders.subtitle')}
          </Text>
        </View>
        {/* Calm pill switch; the knob sits at the end when on (flips with RTL). */}
        <View
          className={`h-8 w-14 justify-center rounded-full px-1 ${on ? 'items-end bg-green' : 'items-start bg-line'} ${busy ? 'opacity-60' : ''}`}
        >
          <View className="h-6 w-6 rounded-full bg-white" />
        </View>
      </Pressable>

      {on && (
        <View className="flex-row items-center gap-2">
          <Text className="flex-1 text-start font-bold text-base text-[#4A554F]">
            {t('reminders.time')}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('reminders.earlier')}
            onPress={() => step(-1)}
            className="h-12 w-12 items-center justify-center rounded-2xl border-2 border-b-[5px] border-line bg-white active:translate-y-0.5"
          >
            <Icon name="minus" color="#4A554F" size={22} strokeWidth={3} />
          </Pressable>
          <Text
            accessibilityLiveRegion="polite"
            className="min-w-[104px] text-center font-extrabold text-lg text-ink"
            style={{ writingDirection: lang === 'ar' ? 'rtl' : 'ltr' }}
          >
            {formatSlot(shown, lang)}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('reminders.later')}
            onPress={() => step(1)}
            className="h-12 w-12 items-center justify-center rounded-2xl border-2 border-b-[5px] border-line bg-white active:translate-y-0.5"
          >
            <Icon name="plus" color="#4A554F" size={22} strokeWidth={3} />
          </Pressable>
        </View>
      )}

      {problem && (
        <Text
          accessibilityLiveRegion="polite"
          className="text-start font-bold text-sm text-amber-dark"
        >
          {t(`reminders.${problem}`)}
        </Text>
      )}
    </View>
  );
}

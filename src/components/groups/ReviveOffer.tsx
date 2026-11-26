import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Text, View } from 'react-native';
import Animated, { FadeInUp, FadeOut } from 'react-native-reanimated';

import { formatNumber, type Language } from '@/i18n/language';
import type { LocalDate } from '@/lib/dates';
import { clearReviveAsk, useReviveAsk } from '@/lib/groupPrompts';
import { groupErrorKey, reviveCandidate } from '@/lib/groupView';
import { useHistory } from '@/lib/useCheckIns';
import { useMyRevives, useMyShares, useRevive } from '@/lib/useGroups';

import { Icon } from '../Icon';
import { Btn, Note } from './parts';

/**
 * After a late log (day switcher, more than 2 days back) on a shared habit:
 * "Save your group streak? (N left)", one tap. Shows only when a revive helps (groups.ts rules).
 */
export function ReviveOffer({ today, timeZone }: { today: LocalDate; timeZone: string }) {
  return useReviveBanner(today, timeZone);
}

/** The offer element, or null when no revive is needed (see GroupBanners). */
export function useReviveBanner(today: LocalDate, timeZone: string) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language as Language;
  const ask = useReviveAsk();
  const history = useHistory(today);
  const revives = useMyRevives();
  const shares = useMyShares();
  const revive = useRevive();
  // Tied to the offer's id, so a new late log starts fresh.
  const [doneId, setDoneId] = useState<number | null>(null);
  const [failed, setFailed] = useState<{ id: number; text: string } | null>(null);
  const done = !!ask && doneId === ask.id;
  const error = ask && failed?.id === ask.id ? failed.text : null;
  useEffect(() => {
    if (!done) return;
    const id = setTimeout(clearReviveAsk, 2200);
    return () => clearTimeout(id);
  }, [done]);

  const offer = useMemo(() => {
    if (!ask || !history.data || !revives.data || !shares.data) return null;
    return reviveCandidate({
      habit: ask.habit,
      date: ask.date,
      rows: history.data,
      revives: revives.data,
      shared: shares.data.some((s) => s.habit_id === ask.habit.id),
      today,
      timeZone,
    });
  }, [ask, history.data, revives.data, shares.data, today, timeZone]);

  if (!ask || (!offer && !done)) return null;

  const use = () => {
    const id = ask.id;
    setFailed(null);
    revive.mutate(
      { habitId: ask.habit.id, date: ask.date },
      {
        onSuccess: () => setDoneId(id),
        onError: (e) => setFailed({ id, text: t(groupErrorKey(e)) }),
      },
    );
  };

  return (
    <Animated.View entering={FadeInUp.springify()} exiting={FadeOut}>
      <View
        accessibilityLiveRegion="polite"
        className="gap-3 rounded-2xl border-2 border-b-[5px] border-banner-line bg-banner px-4 py-3"
      >
        <View className="flex-row items-center gap-3">
          <View className="h-9 w-9 items-center justify-center rounded-full bg-amber">
            <Icon name={done ? 'check' : 'revive'} color="#FFFFFF" size={18} strokeWidth={2.6} />
          </View>
          <View className="min-w-0 flex-1">
            {done ? (
              <Text className="text-start font-extrabold text-base text-ink">
                {t('groups.revive.done')}
              </Text>
            ) : (
              <>
                <Text className="text-start font-extrabold text-base text-ink">
                  {t('groups.revive.title')}
                </Text>
                <Text className="text-start font-semibold text-sm text-[#7A5A12]">
                  {t('groups.revive.body', {
                    count: offer?.left ?? 0,
                    n: formatNumber(offer?.left ?? 0, lang),
                  })}
                </Text>
              </>
            )}
          </View>
        </View>
        <Note text={error} />
        {!done && (
          <View className="flex-row gap-2">
            <Btn
              grow
              kind="amber"
              icon="revive"
              label={t('groups.revive.use')}
              busy={revive.isPending}
              onPress={use}
            />
            <Btn kind="secondary" label={t('groups.revive.notNow')} onPress={clearReviveAsk} />
          </View>
        )}
      </View>
    </Animated.View>
  );
}

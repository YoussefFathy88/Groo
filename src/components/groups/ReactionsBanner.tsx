import { useTranslation } from 'react-i18next';
import { Text, View } from 'react-native';
import Animated, { FadeInUp, FadeOut } from 'react-native-reanimated';

import { formatNumber, type Language } from '@/i18n/language';
import type { LocalDate } from '@/lib/dates';
import { markReactionsSeen, useReactionsSeen } from '@/lib/groupPrompts';
import { receivedToday } from '@/lib/groupView';
import { useMyId, useProfiles, useReactions } from '@/lib/useGroups';

import { Icon } from '../Icon';
import { Btn } from './parts';

/** "Ali cheered you!" / "Sara gave you a friendly nudge" until dismissed. Never shaming. */
export function ReactionsBanner({ today }: { today: LocalDate }) {
  return useReactionsBanner(today);
}

/** The banner element, or null when there is nothing new (see GroupBanners). */
export function useReactionsBanner(today: LocalDate) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language as Language;
  const me = useMyId();
  const reactions = useReactions(today);
  const seenAt = useReactionsSeen();

  const summaries =
    me.data && reactions.data && seenAt !== undefined
      ? receivedToday(reactions.data, me.data, today, seenAt)
      : [];
  const senders = summaries.map((s) => s.from[0]);
  const profiles = useProfiles(senders);
  if (summaries.length === 0) return null;

  const nameOf = (id: string) =>
    profiles.data?.find((p) => p.id === id)?.display_name.trim() || t('groups.friend');
  const latest = summaries.reduce((a, s) => (s.latest > a ? s.latest : a), '');
  const dismiss = () => markReactionsSeen(latest);

  return (
    <Animated.View entering={FadeInUp.springify()} exiting={FadeOut}>
      <View
        accessibilityLiveRegion="polite"
        className="gap-2.5 rounded-2xl border-2 border-b-[5px] border-banner-line bg-banner px-4 py-3"
      >
        {summaries.map((s) => {
          const more = s.from.length - 1;
          return (
            <View key={s.kind} className="flex-row items-center gap-3">
              <View
                className={`h-9 w-9 items-center justify-center rounded-full ${s.kind === 'cheer' ? 'bg-amber' : 'bg-green'}`}
              >
                <Icon
                  name={s.kind === 'cheer' ? 'clap' : 'bell'}
                  color="#FFFFFF"
                  size={18}
                  strokeWidth={2.4}
                />
              </View>
              <Text className="min-w-0 flex-1 text-start font-extrabold text-base text-ink">
                {t(`groups.received.${s.kind}`, {
                  count: more + 1,
                  name: nameOf(s.from[0]),
                  n: formatNumber(more, lang),
                })}
              </Text>
            </View>
          );
        })}
        <View className="flex-row justify-end">
          <Btn kind="secondary" label={t('groups.received.dismiss')} onPress={dismiss} />
        </View>
      </View>
    </Animated.View>
  );
}

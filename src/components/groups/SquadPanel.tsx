import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Text, View } from 'react-native';

import { formatNumber, type Language } from '@/i18n/language';
import type { LocalDate } from '@/lib/dates';
import { useGroups } from '@/lib/useGroups';
import { useGroupView } from '@/lib/useGroupView';

import { Avatar, Btn } from './parts';

const BOARD_ROWS = 4;

/** Desktop Today: the squad on the end side (approved desktop design). Only when I have a group. */
export function SquadPanel({ today }: { today: LocalDate }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language as Language;
  const n = (v: number) => formatNumber(v, lang);
  const groups = useGroups();
  const group = groups.data?.[0] ?? null;
  const { view } = useGroupView(group?.id ?? null, today);
  if (!group || !view) return null;
  const { summary } = view;
  const sharing = view.cards.filter((c) => c.habits.length > 0);
  const nameOf = (id: string) => view.names.get(id) ?? t('groups.friend');
  const open = () => router.navigate({ pathname: '/groups', params: { group: group.id } });

  return (
    <View className="gap-4">
      <View className="gap-2.5 rounded-[20px] border-2 border-b-[5px] border-banner-line bg-banner p-4">
        <Text
          accessibilityRole="header"
          numberOfLines={1}
          className="text-start font-extrabold text-xl text-ink"
        >
          {t('groups.panel.title')}
        </Text>
        <Text className="text-start font-semibold text-[15px] text-[#8A6A1F]">
          {summary.total === 0
            ? t('groups.summary.nobody')
            : summary.everyone
              ? t('groups.summary.everyone')
              : t('groups.panel.status', { logged: n(summary.logged), total: n(summary.total) })}
        </Text>
        {sharing.length > 0 && (
          <View className="flex-row flex-wrap gap-1.5">
            {sharing.slice(0, 10).map((c) => (
              <View key={c.userId} style={{ opacity: c.logged ? 1 : 0.4 }}>
                <Avatar avatarKey={c.avatar} name={nameOf(c.userId)} size={34} />
              </View>
            ))}
          </View>
        )}
        <Btn kind="amber" icon="squad" label={t('groups.panel.open')} onPress={open} />
      </View>
      {view.weekly.rows.some((r) => r.days > 0) && (
        <View className="gap-2.5 rounded-[20px] border-2 border-b-[5px] border-line bg-white p-4">
          <Text className="text-start font-extrabold text-xl text-ink">
            {t('groups.board.title')}
          </Text>
          {view.weekly.rows.slice(0, BOARD_ROWS).map((r) => (
            <View key={r.userId} className="flex-row items-center gap-2.5">
              <View className="h-7 w-7 items-center justify-center rounded-full bg-[#F0F0F0]">
                <Text className="font-extrabold text-sm text-[#4A554F]">{n(r.rank)}</Text>
              </View>
              <Text numberOfLines={1} className="flex-1 text-start font-bold text-base text-ink">
                {r.userId === view.me ? `${nameOf(r.userId)} ${t('groups.you')}` : nameOf(r.userId)}
              </Text>
              <Text className="font-extrabold text-base text-green-dark">
                {n(r.days)}/{n(view.weekly.elapsed)}
              </Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

import { useTranslation } from 'react-i18next';
import { Text, View } from 'react-native';

import { formatNumber, type Language } from '@/i18n/language';
import type { ShowedUpWeek } from '@/lib/groups';

import { Flame } from '../Flame';
import { Avatar } from './parts';

const MEDAL = ['#F5A524', '#B8C2CC', '#D08B5B'];

type Props = {
  week: ShowedUpWeek;
  me: string;
  nameOf: (userId: string) => string;
  avatarOf: (userId: string) => string;
  /** Desktop side panel: show its own title. */
  titled?: boolean;
};

/**
 * "Who showed up most this week": days (Saturday on) with at least one shared habit logged.
 * Zero-day members sit at the bottom, muted. Never shaming.
 */
export function ShowedUpBoard({ week, me, nameOf, avatarOf, titled }: Props) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language as Language;
  const n = (v: number) => formatNumber(v, lang);
  return (
    <View className="gap-2.5">
      {titled && (
        <Text accessibilityRole="header" className="text-start font-extrabold text-xl text-ink">
          {t('groups.board.title')}
        </Text>
      )}
      <Text className="text-start font-bold text-[13px] text-muted">
        {t('groups.board.subtitle')}
      </Text>
      {week.rows.length === 0 ? (
        <Text className="rounded-2xl bg-[#F2F4F2] px-4 py-4 text-center font-semibold text-sm text-muted">
          {t('groups.board.empty')}
        </Text>
      ) : (
        week.rows.map((r) => {
          const isMe = r.userId === me;
          const name = nameOf(r.userId);
          const none = r.days === 0;
          return (
            <View
              key={r.userId}
              style={none ? { opacity: 0.55 } : undefined}
              className={`min-h-12 flex-row items-center gap-2.5 rounded-2xl border-2 border-b-4 px-3 py-2 ${isMe ? 'border-green-line bg-[#F1FAF4]' : 'border-line bg-white'}`}
            >
              <View
                className="h-[30px] w-[30px] items-center justify-center rounded-full"
                style={{ backgroundColor: !none && r.rank <= 3 ? MEDAL[r.rank - 1] : '#F0F0F0' }}
              >
                <Text
                  className={`font-extrabold text-sm ${!none && r.rank <= 3 ? 'text-amber-ink' : 'text-[#4A554F]'}`}
                >
                  {n(r.rank)}
                </Text>
              </View>
              <Avatar avatarKey={avatarOf(r.userId)} name={name} size={36} />
              <Text
                numberOfLines={1}
                className="min-w-0 flex-1 text-start font-extrabold text-base text-ink"
              >
                {isMe ? `${name} ${t('groups.you')}` : name}
              </Text>
              <View
                accessibilityLabel={t('groups.board.daysLabel', {
                  n: n(r.days),
                  total: n(week.elapsed),
                })}
                className="flex-row items-center gap-1"
              >
                <Text className="font-extrabold text-lg text-green-dark">
                  {n(r.days)}/{n(week.elapsed)}
                </Text>
                {!none && <Flame size={16} />}
              </View>
            </View>
          );
        })
      )}
    </View>
  );
}

import { useTranslation } from 'react-i18next';
import { Pressable, Text, View } from 'react-native';

import { formatNumber, type Language } from '@/i18n/language';
import type { LeaderboardRow } from '@/lib/groups';

import { Icon } from '../Icon';
import type { IconName } from '../icons';
import { Avatar } from './parts';

export const BOARD_CATEGORIES: { key: string; icon: IconName }[] = [
  { key: 'prayer', icon: 'mosque' },
  { key: 'quran', icon: 'book' },
  { key: 'sport', icon: 'dumbbell' },
];

const MEDAL = ['#F5A524', '#B8C2CC', '#D08B5B'];

type Props = {
  category: string;
  onCategory: (key: string) => void;
  rows: LeaderboardRow[];
  weeksWon: Map<string, number>;
  me: string;
  nameOf: (userId: string) => string;
  avatarOf: (userId: string) => string;
  optedIn: boolean;
  onToggleOptIn: () => void;
  /** Desktop side panel: show its own title. */
  titled?: boolean;
};

/** Weekly board per category (resets Saturday), weeks won, "you" highlighted, my opt-in toggle. */
export function Leaderboard({
  category,
  onCategory,
  rows,
  weeksWon,
  me,
  nameOf,
  avatarOf,
  optedIn,
  onToggleOptIn,
  titled,
}: Props) {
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
      <View className="flex-row flex-wrap gap-1.5">
        {BOARD_CATEGORIES.map((c) => {
          const on = c.key === category;
          return (
            <Pressable
              key={c.key}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              onPress={() => onCategory(c.key)}
              className={`min-h-12 flex-row items-center gap-1.5 rounded-xl border-2 px-3 ${on ? 'border-green-dark bg-green' : 'border-line bg-white'}`}
            >
              <Icon name={c.icon} size={16} strokeWidth={2.4} color={on ? '#FFFFFF' : '#4A554F'} />
              <Text className={`font-extrabold text-sm ${on ? 'text-white' : 'text-[#4A554F]'}`}>
                {t(`groups.categories.${c.key}`)}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <View className="flex-row justify-between">
        <Text className="font-bold text-[13px] text-muted">{t('groups.board.thisWeek')}</Text>
        <Text className="font-bold text-[13px] text-muted">{t('groups.board.resets')}</Text>
      </View>
      {rows.length === 0 ? (
        <Text className="rounded-2xl bg-[#F2F4F2] px-4 py-4 text-center font-semibold text-sm text-muted">
          {t('groups.board.empty')}
        </Text>
      ) : (
        rows.map((r) => {
          const isMe = r.userId === me;
          const name = nameOf(r.userId);
          const won = weeksWon.get(r.userId) ?? 0;
          return (
            <View
              key={r.userId}
              className={`flex-row items-center gap-2.5 rounded-2xl border-2 border-b-4 px-3 py-2 ${isMe ? 'border-green-line bg-[#F1FAF4]' : 'border-line bg-white'}`}
            >
              <View
                className="h-[30px] w-[30px] items-center justify-center rounded-full"
                style={{ backgroundColor: r.rank <= 3 ? MEDAL[r.rank - 1] : '#F0F0F0' }}
              >
                <Text
                  className={`font-extrabold text-sm ${r.rank <= 3 ? 'text-amber-ink' : 'text-[#4A554F]'}`}
                >
                  {n(r.rank)}
                </Text>
              </View>
              <Avatar avatarKey={avatarOf(r.userId)} name={name} size={36} />
              <View className="min-w-0 flex-1">
                <Text numberOfLines={1} className="text-start font-extrabold text-base text-ink">
                  {isMe ? `${name} ${t('groups.you')}` : name}
                </Text>
                <View className="flex-row items-center gap-1">
                  <Icon name="trophy" size={13} strokeWidth={2} color="#C97C00" />
                  <Text className="text-start font-bold text-xs text-[#8A5A00]">
                    {t('groups.board.won', { count: won, n: n(won) })}
                  </Text>
                </View>
              </View>
              <Text
                accessibilityLabel={t('groups.board.points', { n: n(r.points) })}
                className="font-extrabold text-lg text-green-dark"
              >
                {n(r.points)}
              </Text>
            </View>
          );
        })
      )}
      <Pressable
        accessibilityRole="switch"
        accessibilityState={{ checked: optedIn }}
        accessibilityLabel={t('groups.board.optInLabel')}
        onPress={onToggleOptIn}
        className="min-h-14 flex-row items-center gap-3 rounded-2xl border-2 border-line bg-white px-3.5 py-2"
      >
        <View className="min-w-0 flex-1">
          <Text className="text-start font-extrabold text-base text-ink">
            {optedIn ? t('groups.board.optInOn') : t('groups.board.optInOff')}
          </Text>
          <Text className="text-start font-semibold text-[13px] text-muted">
            {t('groups.board.optInHint')}
          </Text>
        </View>
        <View
          className={`h-8 w-14 justify-center rounded-full px-1 ${optedIn ? 'items-end bg-green' : 'items-start bg-line'}`}
        >
          <View className="h-6 w-6 rounded-full bg-white" />
        </View>
      </Pressable>
    </View>
  );
}

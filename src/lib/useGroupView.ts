import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';

import type { LocalDate } from './dates';
import { categoryWeeksWon, todaySummary, weeklyLeaderboard } from './groups';
import { memberCards, toGroupMembers, toReaction } from './groupView';
import { useGroupData, useMyId, useReactions } from './useGroups';

/** Everything the group screen and the Today squad panel show for one group. */
export function useGroupView(groupId: string | null, today: LocalDate, category: string) {
  const { t } = useTranslation();
  const me = useMyId();
  const data = useGroupData(groupId, today);
  const reactions = useReactions(today);

  const view = useMemo(() => {
    if (!data.data || !me.data) return null;
    const now = new Date();
    const members = toGroupMembers(data.data, now);
    const cards = memberCards(data.data, me.data, (reactions.data ?? []).map(toReaction), today, now);
    const names = new Map(cards.map((c) => [c.userId, c.name || t('groups.friend')]));
    return {
      me: me.data,
      cards,
      names,
      summary: todaySummary(members),
      board: weeklyLeaderboard(members, category, today),
      weeksWon: categoryWeeksWon(members, category, today),
      optedIn: data.data.members.find((m) => m.user_id === me.data)?.show_on_leaderboard ?? false,
      myHabits: data.data.habits.filter((h) => h.user_id === me.data),
    };
  }, [data.data, me.data, reactions.data, today, category, t]);

  return { view, data, reactions };
}

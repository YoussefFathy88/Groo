import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';

import type { LocalDate } from './dates';
import { showedUpThisWeek, todaySummary } from './groups';
import { memberCards, toGroupMembers, toReaction } from './groupView';
import { useGroupData, useMyId, useReactions } from './useGroups';

/**
 * Everything the group screen and the Today squad panel show for one group.
 */
export function useGroupView(groupId: string | null, today: LocalDate) {
  const { t } = useTranslation();
  const me = useMyId();
  const data = useGroupData(groupId, today);
  const reactions = useReactions(today);

  // Members and streaks change only with the data, not with anything the screen picks.
  const base = useMemo(() => {
    if (!data.data || !me.data) return null;
    const now = new Date();
    const members = toGroupMembers(data.data, now);
    return {
      members,
      weekly: showedUpThisWeek(members, today),
      summary: todaySummary(members),
      myHabits: data.data.habits.filter((h) => h.user_id === me.data),
    };
  }, [data.data, me.data, today]);

  const cards = useMemo(
    () =>
      data.data && me.data
        ? memberCards(data.data, me.data, (reactions.data ?? []).map(toReaction), today, new Date())
        : null,
    [data.data, me.data, reactions.data, today],
  );

  const view = useMemo(() => {
    if (!base || !cards || !me.data) return null;
    return {
      ...base,
      me: me.data,
      cards,
      names: new Map(cards.map((c) => [c.userId, c.name || t('groups.friend')])),
    };
  }, [base, cards, me.data, t]);

  return { view, data, reactions };
}

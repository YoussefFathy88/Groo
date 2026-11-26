import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';

import type { LocalDate } from './dates';
import { categoryWeeksWon, leaderboardCategories, todaySummary, weeklyLeaderboard } from './groups';
import { memberCards, toGroupMembers, toReaction, withinBoardWindow } from './groupView';
import { useGroupData, useMyId, useReactions } from './useGroups';

/**
 * Everything the group screen and the Today squad panel show for one group.
 * `category` null = the first category with someone on the board (else 'prayer').
 */
export function useGroupView(groupId: string | null, today: LocalDate, category: string | null) {
  const { t } = useTranslation();
  const me = useMyId();
  const data = useGroupData(groupId, today);
  const reactions = useReactions(today);

  // Members and streaks change only with the data, not with the picked category.
  const base = useMemo(() => {
    if (!data.data || !me.data) return null;
    const now = new Date();
    const members = toGroupMembers(data.data, now);
    return {
      members,
      // Weeks won count only weeks inside the 90-day data window (M1); older weeks are not counted.
      boardMembers: withinBoardWindow(members, today),
      summary: todaySummary(members),
      optedIn: data.data.members.find((m) => m.user_id === me.data)?.show_on_leaderboard ?? false,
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
    const cat = category ?? leaderboardCategories(base.boardMembers)[0] ?? 'prayer';
    return {
      ...base,
      me: me.data,
      cards,
      names: new Map(cards.map((c) => [c.userId, c.name || t('groups.friend')])),
      category: cat,
      board: weeklyLeaderboard(base.boardMembers, cat, today),
      weeksWon: categoryWeeksWon(base.boardMembers, cat, today),
    };
  }, [base, cards, me.data, category, today, t]);

  return { view, data, reactions };
}

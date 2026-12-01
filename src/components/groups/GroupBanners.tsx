import type { LocalDate } from '@/lib/dates';

import { useReactionsBanner } from './ReactionsBanner';
import { useShareBanner } from './Sharing';

/**
 * The groups banners on Today: at most one at a time, by priority share > reactions.
 * (WelcomeBack is separate.) The others wait their turn.
 */
export function GroupBanners({ today }: { today: LocalDate }) {
  const share = useShareBanner('today');
  const reactions = useReactionsBanner(today);
  return share ?? reactions;
}

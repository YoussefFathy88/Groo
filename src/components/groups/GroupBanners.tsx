import type { LocalDate } from '@/lib/dates';

import { useReactionsBanner } from './ReactionsBanner';
import { useReviveBanner } from './ReviveOffer';
import { useShareBanner } from './Sharing';

/**
 * The groups banners on Today: at most one at a time, by priority revive > share > reactions.
 * (WelcomeBack is separate.) The others wait their turn.
 */
export function GroupBanners({ today, timeZone }: { today: LocalDate; timeZone: string }) {
  const revive = useReviveBanner(today, timeZone);
  const share = useShareBanner('today');
  const reactions = useReactionsBanner(today);
  return revive ?? share ?? reactions;
}

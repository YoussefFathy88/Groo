import { useSession } from './useSession';

/** The signed-in user's id, or undefined while loading / signed out. Personal queries wait for it. */
export function useUserId(): string | undefined {
  const session = useSession();
  return session.status === 'signedIn' ? session.session.user.id : undefined;
}

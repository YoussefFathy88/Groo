import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Platform, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Btn, Note } from '@/components/groups/parts';
import { Logo } from '@/components/Logo';
import { savePendingJoin } from '@/lib/groupPrompts';
import { groupErrorKey, normalizeInviteCode } from '@/lib/groupView';
import { useJoinGroup } from '@/lib/useGroups';
import { useSession } from '@/lib/useSession';

/**
 * Invite link: /join/<CODE>. Signed in: join, then open the group.
 * Signed out: sign in first, then this screen opens again and joins (exactly one join call).
 */
export default function JoinByLink() {
  const { t } = useTranslation();
  const { code: raw } = useLocalSearchParams<{ code: string }>();
  const code = normalizeInviteCode(String(raw ?? ''));
  const session = useSession();
  const join = useJoinGroup();
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);

  useEffect(() => {
    if (session.status === 'loading' || started.current) return;
    started.current = true;
    if (!code) return;
    if (session.status === 'signedOut') {
      // Web: the root layout already saved this path and returns here after sign-in.
      // Native: keep the code; the tabs layout reopens this screen after sign-in.
      if (Platform.OS === 'web') router.replace('/sign-in');
      else void savePendingJoin(code).then(() => router.replace('/sign-in'));
      return;
    }
    join.mutate(code, {
      onSuccess: (id) => router.replace({ pathname: '/groups', params: { group: id } }),
      onError: (e) => setError(t(groupErrorKey(e))),
    });
  }, [session.status, code, join, t]);

  const signedIn = session.status === 'signedIn';
  const message = code ? error : t('groups.errors.notFound');
  return (
    <SafeAreaView
      edges={['top', 'bottom']}
      className="flex-1 items-center justify-center bg-white px-6"
    >
      <View className="w-full max-w-[400px] items-center gap-4">
        <Logo height={34} />
        {message ? (
          <>
            <Note text={message} />
            <Btn
              label={t('groups.join.backToSquad')}
              onPress={() => router.replace(signedIn ? '/groups' : '/sign-in')}
            />
          </>
        ) : (
          <>
            <ActivityIndicator color="#15A655" />
            <Text
              accessibilityLiveRegion="polite"
              className="text-center font-bold text-base text-muted"
            >
              {t('groups.join.opening')}
            </Text>
          </>
        )}
      </View>
    </SafeAreaView>
  );
}

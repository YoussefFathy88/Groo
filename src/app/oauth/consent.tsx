import type { OAuthAuthorizationDetails } from '@supabase/supabase-js';
import * as Linking from 'expo-linking';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Platform, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Btn, Note } from '@/components/groups/parts';
import { Icon } from '@/components/Icon';
import { Logo } from '@/components/Logo';
import { consentErrorKey, isSafeRedirect, readAuthorizationId, redirectHost } from '@/lib/oauthConsent';
import { supabase } from '@/lib/supabase';
import { useSession } from '@/lib/useSession';

type State =
  | { kind: 'loading' }
  | { kind: 'ask'; details: OAuthAuthorizationDetails }
  | { kind: 'redirecting'; app: string }
  | { kind: 'error'; key: string };

function leaveTo(url: string) {
  if (!isSafeRedirect(url)) return false;
  if (Platform.OS === 'web') window.location.assign(url);
  else void Linking.openURL(url);
  return true;
}

/**
 * OAuth 2.1 consent (MCP, D5A): Claude / ChatGPT ask to connect. Signed out: sign in first, then
 * the root layout brings the person back here (with ?authorization_id). Approve / Deny go through
 * supabase.auth.oauth [Official: supabase.com/docs/guides/auth/oauth-server/getting-started].
 */
export default function OAuthConsent() {
  const { t } = useTranslation();
  const params = useLocalSearchParams<{ authorization_id?: string | string[] }>();
  const authorizationId = readAuthorizationId(params.authorization_id);
  const session = useSession();
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [busy, setBusy] = useState<'approve' | 'deny' | null>(null);
  const started = useRef(false);

  useEffect(() => {
    if (session.status === 'loading' || started.current) return;
    started.current = true;
    if (!authorizationId) return; // shown as an error below
    if (session.status === 'signedOut') {
      // Web: the root layout saved this URL (with its query) and returns here after sign-in.
      router.replace('/sign-in');
      return;
    }
    void supabase.auth.oauth.getAuthorizationDetails(authorizationId).then(({ data, error }) => {
      if (error || !data) {
        setState({ kind: 'error', key: consentErrorKey(error) });
        return;
      }
      if ('authorization_id' in data) {
        setState({ kind: 'ask', details: data });
        return;
      }
      // Already approved before: go straight back to the app.
      setState({ kind: 'redirecting', app: t('oauth.unknownApp') });
      if (!leaveTo(data.redirect_url)) setState({ kind: 'error', key: 'oauth.errors.generic' });
    });
  }, [session.status, authorizationId, t]);

  const view: State = authorizationId ? state : { kind: 'error', key: 'oauth.errors.missing' };

  async function decide(approve: boolean) {
    if (state.kind !== 'ask' || busy) return;
    setBusy(approve ? 'approve' : 'deny');
    const id = state.details.authorization_id;
    const { data, error } = approve
      ? await supabase.auth.oauth.approveAuthorization(id, { skipBrowserRedirect: true })
      : await supabase.auth.oauth.denyAuthorization(id, { skipBrowserRedirect: true });
    if (error || !data) {
      setBusy(null);
      setState({ kind: 'error', key: consentErrorKey(error) });
      return;
    }
    setState({ kind: 'redirecting', app: state.details.client.name || t('oauth.unknownApp') });
    if (!leaveTo(data.redirect_url)) {
      setBusy(null);
      setState({ kind: 'error', key: 'oauth.errors.generic' });
    }
  }

  return (
    <SafeAreaView edges={['top', 'bottom']} className="flex-1 bg-white">
      <ScrollView contentContainerClassName="grow items-center justify-center px-6 py-10">
        <View className="w-full max-w-[440px] items-center gap-5">
          <Logo height={34} />
          {view.kind === 'ask' ? (
            <Ask
              details={view.details}
              busy={busy}
              onApprove={() => void decide(true)}
              onDeny={() => void decide(false)}
            />
          ) : view.kind === 'error' ? (
            <View className="w-full gap-4">
              <Note text={t(view.key)} />
              <Btn label={t('oauth.openGroo')} kind="secondary" onPress={() => router.replace('/')} />
            </View>
          ) : (
            <>
              <ActivityIndicator color="#15A655" />
              <Text
                accessibilityLiveRegion="polite"
                className="text-center font-bold text-base text-muted"
              >
                {view.kind === 'redirecting'
                  ? t('oauth.redirecting', { app: view.app })
                  : t('oauth.loading')}
              </Text>
            </>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function Ask({
  details,
  busy,
  onApprove,
  onDeny,
}: {
  details: OAuthAuthorizationDetails;
  busy: 'approve' | 'deny' | null;
  onApprove: () => void;
  onDeny: () => void;
}) {
  const { t } = useTranslation();
  const app = details.client.name?.trim() || t('oauth.unknownApp');
  const host = redirectHost(details.redirect_uri) ?? t('oauth.unknownHost');
  return (
    <View className="w-full gap-5">
      <View className="gap-1">
        <Text accessibilityRole="header" className="text-center font-extrabold text-2xl text-ink">
          {t('oauth.title', { app })}
        </Text>
        {details.user?.email ? (
          <Text className="text-center font-semibold text-base text-muted">
            {t('oauth.signedInAs', { email: details.user.email })}
          </Text>
        ) : null}
      </View>

      <View className="rounded-2xl bg-[#F2F4F2] px-4 py-3">
        <Text className="text-center font-semibold text-base text-ink">
          {t('oauth.sendsBack', { host })}
        </Text>
      </View>

      <View className="gap-3 rounded-2xl border-2 border-b-[5px] border-line bg-white p-4">
        <Text className="text-start font-extrabold text-base text-ink">{t('oauth.canTitle')}</Text>
        {(['can1', 'can2', 'can3'] as const).map((k) => (
          <Row key={k} ok text={t(`oauth.${k}`)} />
        ))}
        <View className="h-0.5 bg-line" />
        <Text className="text-start font-extrabold text-base text-ink">{t('oauth.cantTitle')}</Text>
        <Row ok={false} text={t('oauth.cant1')} />
      </View>

      <View className="gap-3">
        <Btn
          label={t('oauth.approve')}
          onPress={onApprove}
          busy={busy === 'approve'}
          disabled={busy !== null}
        />
        <Btn
          label={t('oauth.deny')}
          kind="quiet"
          onPress={onDeny}
          busy={busy === 'deny'}
          disabled={busy !== null}
        />
      </View>
    </View>
  );
}

function Row({ ok, text }: { ok: boolean; text: string }) {
  return (
    <View className="min-h-8 flex-row items-center gap-3">
      <View
        aria-hidden
        className={`h-7 w-7 items-center justify-center rounded-full ${ok ? 'bg-green' : 'bg-[#F2F4F2]'}`}
      >
        <Icon name={ok ? 'check' : 'close'} color={ok ? '#FFFFFF' : '#6B7570'} size={16} strokeWidth={3} />
      </View>
      <Text className="flex-1 text-start font-semibold text-base text-ink">{text}</Text>
    </View>
  );
}

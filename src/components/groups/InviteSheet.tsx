import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, Share, Text, View } from 'react-native';

import { formatInviteCode, publicInviteLink } from '@/lib/groupView';
import type { Group } from '@/lib/useGroups';

import { Btn, Sheet, SheetHeader } from './parts';

/** The public web link a friend opens: <site>/join/<CODE>, or null when no site URL is known. */
export function groupInviteLink(code: string): string | null {
  const webOrigin =
    Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.origin : null;
  return publicInviteLink(process.env.EXPO_PUBLIC_SITE_URL, webOrigin, code);
}

const canWebShare = () =>
  Platform.OS === 'web' &&
  typeof navigator !== 'undefined' &&
  typeof navigator.share === 'function';
const canCopy = () =>
  Platform.OS === 'web' && typeof navigator !== 'undefined' && !!navigator.clipboard?.writeText;

/** Invite: the code as XXXX-XXXX plus Share (native share sheet / Web Share) and Copy (web). */
export function InviteSheet({ group, onClose }: { group: Group | null; onClose: () => void }) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const link = group ? groupInviteLink(group.invite_code) : null;
  const message = !group
    ? ''
    : link
      ? t('groups.invite.message', { name: group.name, link })
      : t('groups.invite.messageCode', {
          name: group.name,
          code: formatInviteCode(group.invite_code),
        });

  const copy = async () => {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 2500);
    } catch {
      // Clipboard blocked: the code is still on screen to read out.
    }
  };

  const share = async () => {
    try {
      if (Platform.OS === 'web') {
        if (canWebShare()) await navigator.share({ text: message });
        else await copy();
      } else {
        await Share.share({ message });
      }
    } catch {
      // The user closed the share sheet: nothing to do.
    }
  };

  return (
    <Sheet visible={group !== null} onClose={onClose}>
      {group && (
        <>
          <SheetHeader title={t('groups.invite.title')} onClose={onClose} />
          <Text className="text-start font-semibold text-base text-muted">
            {t('groups.invite.body')}
          </Text>
          <View className="items-center gap-1 rounded-3xl border-2 border-b-[5px] border-banner-line bg-banner px-4 py-4">
            <Text className="font-bold text-sm text-[#7A5A12]">{t('groups.invite.codeLabel')}</Text>
            <Text
              selectable
              accessibilityLabel={group.invite_code.split('').join(' ')}
              className="font-extrabold text-4xl tracking-widest text-ink"
              style={{ writingDirection: 'ltr' }}
            >
              {formatInviteCode(group.invite_code)}
            </Text>
          </View>
          {(Platform.OS !== 'web' || canWebShare()) && (
            <Btn label={t('groups.invite.share')} icon="share" onPress={() => void share()} />
          )}
          {canCopy() && link && (
            <Btn
              kind={canWebShare() ? 'secondary' : 'primary'}
              label={copied ? t('groups.invite.copied') : t('groups.invite.copy')}
              icon={copied ? 'check' : 'copy'}
              onPress={() => void copy()}
            />
          )}
        </>
      )}
    </Sheet>
  );
}

import { useTranslation } from 'react-i18next';
import { Modal, Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';

import { AVATAR_KEYS } from '@/data/avatars';
import { formatNumber, type Language } from '@/i18n/language';

import { Avatar } from './Avatar';
import { Icon } from './Icon';
import { SHEET_FULL_SCREEN } from '@/components/Sheet';

type Props = { visible: boolean; selected: string | null; onPick: (key: string) => void; onClose: () => void };

/** Grid of the 24 avatars. One tap picks and saves (the parent closes the sheet). */
export function AvatarPickerSheet({ visible, selected, onPick, onClose }: Props) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language as Language;
  const { width } = useWindowDimensions();
  const wide = width >= 768;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={SHEET_FULL_SCREEN} className={`flex-1 bg-[rgba(20,30,24,0.45)] ${wide ? 'items-center justify-center p-6' : 'justify-end'}`}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('profile.close')}
          onPress={onClose}
          className="absolute inset-0"
        />
        <View
          accessibilityViewIsModal
          className={`max-h-[85%] gap-3 bg-white px-5 pb-6 pt-4 ${wide ? 'w-full max-w-[460px] rounded-[28px]' : 'rounded-t-[28px]'}`}
        >
          {!wide && <View className="h-1.5 w-11 self-center rounded-full bg-line" />}
          <View className="flex-row items-center justify-between">
            <View className="flex-1">
              <Text accessibilityRole="header" className="text-start font-extrabold text-xl text-ink">
                {t('profile.pickTitle')}
              </Text>
              <Text className="text-start font-bold text-sm text-muted">{t('profile.pickHint')}</Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('profile.close')}
              onPress={onClose}
              className="h-12 w-12 items-center justify-center rounded-xl active:opacity-70"
            >
              <Icon name="close" color="#6B7570" size={20} strokeWidth={2.8} />
            </Pressable>
          </View>
          <ScrollView>
            <View className="flex-row flex-wrap justify-center gap-3">
              {AVATAR_KEYS.map((key, i) => {
                const active = key === selected;
                return (
                  <Pressable
                    key={key}
                    accessibilityRole="button"
                    accessibilityLabel={t('profile.avatarItem', { n: formatNumber(i + 1, lang) })}
                    accessibilityState={{ selected: active }}
                    onPress={() => onPick(key)}
                    className={`h-[72px] w-[72px] items-center justify-center rounded-full border-[3px] active:scale-95 ${active ? 'border-green' : 'border-transparent'}`}
                  >
                    <Avatar avatarKey={key} size={62} />
                  </Pressable>
                );
              })}
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Modal, Platform, Pressable, useWindowDimensions, View } from 'react-native';
import type { ViewStyle } from 'react-native';

// Fade, not slide: a sliding Modal moves its whole backdrop up from the bottom, so for a moment
// the top of the screen is uncovered and taps reach the page behind.
// On web the dimmed layer is pinned to the whole viewport (including the top strip and the
// area under mobile browser bars), so no tap can reach the page behind an open sheet.
export const SHEET_FULL_SCREEN: ViewStyle | undefined =
  Platform.OS === 'web'
    ? ({
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        minHeight: '100dvh',
      } as unknown as ViewStyle)
    : undefined;

type Props = {
  visible: boolean;
  onClose: () => void;
  children: ReactNode;
};

/**
 * Small sheet: bottom sheet on phone, centered dialog on desktop. Tapping outside closes it.
 * Used by the habit −/+ fix sheet and the task sheet.
 */
export function Sheet({ visible, onClose, children }: Props) {
  const { t } = useTranslation();
  const { width } = useWindowDimensions();
  const wide = width >= 768;
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View
        style={SHEET_FULL_SCREEN}
        className={`flex-1 bg-[rgba(20,30,24,0.45)] ${wide ? 'items-center justify-center p-6' : 'justify-end'}`}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('addHabit.close')}
          onPress={onClose}
          className="absolute inset-0"
        />
        {visible && (
          <View
            accessibilityViewIsModal
            className={`items-center gap-4 bg-white px-5 pb-7 pt-4 ${wide ? 'w-full max-w-[420px] rounded-[28px]' : 'rounded-t-[28px]'}`}
          >
            {!wide && <View className="h-1.5 w-11 rounded-full bg-line" />}
            {children}
          </View>
        )}
      </View>
    </Modal>
  );
}

import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Modal, Pressable, useWindowDimensions, View } from 'react-native';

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
      animationType={wide ? 'fade' : 'slide'}
      onRequestClose={onClose}
    >
      <View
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

import { useTranslation } from 'react-i18next';
import { Pressable, Text, View } from 'react-native';
import Animated, { FadeInUp, FadeOut } from 'react-native-reanimated';

import { Icon } from './Icon';

/** Warm amber "Welcome back" card after a break (approved 2026-11-26). Never red. */
export function WelcomeBack({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  return (
    <Animated.View entering={FadeInUp.springify()} exiting={FadeOut} accessibilityLiveRegion="polite">
      <View className="flex-row items-start gap-2.5 rounded-[18px] border-2 border-b-[5px] border-banner-line bg-banner py-3 pe-1.5 ps-3.5">
        <View className="h-11 w-11 items-center justify-center rounded-[14px] bg-white">
          <Icon name="sprout" color="#15A655" size={26} strokeWidth={2.3} />
        </View>
        <View className="flex-1 gap-0.5">
          <Text className="text-start font-extrabold text-[17px] text-ink">{t('welcome.title')}</Text>
          <Text className="text-start font-bold text-sm leading-[19px] text-[#7A5A12]">
            {t('welcome.sub')}
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('welcome.close')}
          onPress={onClose}
          className="h-12 w-12 items-center justify-center rounded-xl active:opacity-70"
        >
          <Icon name="close" color="#7A5A12" size={18} strokeWidth={2.8} />
        </Pressable>
      </View>
    </Animated.View>
  );
}

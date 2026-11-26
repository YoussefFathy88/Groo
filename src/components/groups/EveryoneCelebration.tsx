import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Modal, Pressable, Text, useWindowDimensions, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { Avatar, Btn } from './parts';

const COLORS = ['#15A655', '#EE9603', '#1C8CC4', '#D9437E', '#7C4DDB', '#FFD36B'];
const PIECES = 18;

type Props = {
  visible: boolean;
  members: { userId: string; name: string; avatar: string }[];
  onClose: () => void;
};

/** "Everyone logged!" (approved group design): dim overlay, avatars, light confetti. */
export function EveryoneCelebration({ visible, members, onClose }: Props) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      {visible && <Content members={members} onClose={onClose} />}
    </Modal>
  );
}

function Content({ members, onClose }: Omit<Props, 'visible'>) {
  const { t } = useTranslation();
  const { width, height } = useWindowDimensions();
  const rise = useSharedValue(0.6);
  useEffect(() => {
    rise.set(withSpring(1, { damping: 9 }));
  }, [rise]);
  const cardStyle = useAnimatedStyle(() => ({
    transform: [{ scale: rise.get() }],
    opacity: Math.min(1, (rise.get() - 0.6) / 0.3),
  }));
  const shown = members.slice(0, 8);

  return (
    <View className="flex-1 items-center justify-center overflow-hidden bg-[rgba(20,30,24,0.55)] p-6">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('groups.close')}
        onPress={onClose}
        className="absolute inset-0"
      />
      {Array.from({ length: PIECES }, (_, i) => (
        <Confetto key={i} i={i} width={width} height={height} />
      ))}
      <Animated.View style={[{ width: '100%', maxWidth: 340 }, cardStyle]}>
        <View
          accessibilityViewIsModal
          accessibilityLiveRegion="polite"
          className="items-center gap-2.5 rounded-[28px] bg-white px-6 py-7"
        >
          <View className="flex-row">
            {shown.map((m, i) => (
              <View key={m.userId} style={{ marginStart: i === 0 ? 0 : -10 }}>
                <Avatar avatarKey={m.avatar} name={m.name} size={40} ring />
              </View>
            ))}
          </View>
          <Text
            accessibilityRole="header"
            className="text-center font-extrabold text-[28px] text-ink"
          >
            {t('groups.everyone.title')}
          </Text>
          <Text className="text-center font-semibold text-base text-[#4A554F]">
            {t('groups.everyone.body')}
          </Text>
          <View className="mt-1.5 w-full">
            <Btn label={t('groups.everyone.button')} onPress={onClose} />
          </View>
        </View>
      </Animated.View>
    </View>
  );
}

function Confetto({ i, width, height }: { i: number; width: number; height: number }) {
  const y = useSharedValue(-40);
  const r = useSharedValue(0);
  useEffect(() => {
    const delay = (i % 6) * 120;
    y.set(
      withDelay(delay, withTiming(height + 40, { duration: 2200, easing: Easing.in(Easing.quad) })),
    );
    r.set(withDelay(delay, withTiming(540, { duration: 2200 })));
  }, [i, height, y, r]);
  const style = useAnimatedStyle(() => ({
    transform: [{ translateY: y.get() }, { rotate: `${r.get()}deg` }],
  }));
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        {
          position: 'absolute',
          top: 0,
          left: (i * 53) % Math.max(width - 10, 1),
          width: 10,
          height: 16,
          borderRadius: 3,
          backgroundColor: COLORS[i % COLORS.length],
        },
        style,
      ]}
    />
  );
}

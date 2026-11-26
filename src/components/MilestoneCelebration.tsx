import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Modal, Platform, Pressable, Text, useWindowDimensions, View } from 'react-native';
import Animated, {
  Easing,
  type SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { formatNumber, type Language } from '@/i18n/language';
import type { Milestone } from '@/lib/feedback';

import { BigFlame } from './Flame';

export type Celebration = { habitName: string; days: Milestone };

type Props = { celebration: Celebration | null; onClose: () => void };

const DESKTOP_MIN_WIDTH = 768;
const CONFETTI = 34;
const COLORS = ['#15A655', '#EE9603', '#1C8CC4', '#D9437E', '#7C4DDB', '#FFD36B'];
const CONFETTI_MS = 4200;

/**
 * Milestone celebration (3, 7, 14, 30, 60, 100, 365 days), approved 2026-11-26 (1A).
 * Phone (< 768px): a true full-screen overlay (no card). Desktop: a centered dialog over a dimmed page.
 * Closes with "Keep going", a tap on the backdrop, or Escape (web) / back (Android).
 */
export function MilestoneCelebration({ celebration, onClose }: Props) {
  // Keep the last content while the modal fades out, so the card doesn't go blank mid-fade.
  const [last, setLast] = useState<Celebration | null>(celebration);
  if (celebration !== null && celebration !== last) setLast(celebration);
  const shown = celebration ?? last;
  return (
    <Modal visible={celebration !== null} transparent animationType="fade" onRequestClose={onClose}>
      {shown && <Content celebration={shown} onClose={onClose} />}
    </Modal>
  );
}

/** The "Esc or click outside" hint only makes sense on web with a mouse (fine pointer). */
function hasFinePointer(): boolean {
  if (Platform.OS !== 'web' || typeof window === 'undefined' || !window.matchMedia) return false;
  try {
    return window.matchMedia('(pointer: fine)').matches;
  } catch {
    return false;
  }
}

function Content({ celebration, onClose }: { celebration: Celebration; onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language as Language;
  const { width, height } = useWindowDimensions();
  const wide = width >= DESKTOP_MIN_WIDTH;
  const n = formatNumber(celebration.days, lang);
  const title = t('milestone.days', { count: celebration.days, n });

  const enter = useSharedValue(0);
  const flick = useSharedValue(0);
  const clock = useSharedValue(0);
  useEffect(() => {
    enter.set(
      withSequence(
        withTiming(0.6, { duration: 300, easing: Easing.out(Easing.quad) }),
        withTiming(1, { duration: 200 }),
      ),
    );
    flick.set(
      withRepeat(withTiming(1, { duration: 550, easing: Easing.inOut(Easing.quad) }), -1, true),
    );
    clock.set(withTiming(CONFETTI_MS, { duration: CONFETTI_MS, easing: Easing.linear }));
  }, [enter, flick, clock]);

  // 0 → 0.6: grow from 0.6 to 1.06; 0.6 → 1: settle to 1 (celeIn in the prototype).
  const cardStyle = useAnimatedStyle(() => {
    const p = enter.get();
    const s = p <= 0.6 ? 0.6 + (0.46 * p) / 0.6 : 1.06 - (0.06 * (p - 0.6)) / 0.4;
    return { opacity: Math.min(1, p / 0.6), transform: [{ scale: s }] };
  });
  const flameStyle = useAnimatedStyle(() => ({
    transform: [{ scale: 1 + 0.07 * flick.get() }, { rotate: `${-3 + 6 * flick.get()}deg` }],
  }));

  const flameW = wide ? 150 : 190;
  const flameH = wide ? 160 : 205;

  return (
    <View
      style={{
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
        backgroundColor: wide ? 'rgba(20, 30, 24, 0.55)' : '#FFFFFF',
      }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('milestone.close')}
        onPress={onClose}
        style={{ position: 'absolute', top: 0, bottom: 0, start: 0, end: 0 }}
      />
      <View
        pointerEvents="none"
        style={{ position: 'absolute', top: 0, bottom: 0, start: 0, end: 0 }}
      >
        {Array.from({ length: CONFETTI }, (_, i) => (
          <ConfettiPiece key={i} i={i} clock={clock} fall={height + 80} />
        ))}
      </View>
      <Animated.View
        accessibilityViewIsModal
        accessibilityLiveRegion="assertive"
        role="dialog"
        aria-label={title}
        style={[
          wide
            ? {
                width: Math.min(400, width - 32),
                alignItems: 'center',
                gap: 10,
                paddingTop: 30,
                paddingHorizontal: 28,
                paddingBottom: 26,
                borderRadius: 30,
                backgroundColor: '#FFFFFF',
                borderWidth: 2,
                borderBottomWidth: 8,
                borderColor: '#E5E5E5',
              }
            : {
                flex: 1,
                width: '100%',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 12,
                paddingTop: 48,
                paddingHorizontal: 28,
                paddingBottom: 32,
              },
          cardStyle,
        ]}
      >
        <View
          style={{ width: flameW, height: flameH, alignItems: 'center', justifyContent: 'center' }}
        >
          <Animated.View
            style={[
              { position: 'absolute', top: 0, start: 0, transformOrigin: '50% 90%' },
              flameStyle,
            ]}
          >
            <BigFlame width={flameW} height={flameH} />
          </Animated.View>
          <View
            className={`min-w-14 items-center rounded-full border-[3px] border-amber-dark bg-white px-2 ${wide ? 'mt-[54px]' : 'mt-[70px]'}`}
          >
            <Text className={`font-extrabold text-ink ${wide ? 'text-[34px]' : 'text-[38px]'}`}>
              {n}
            </Text>
          </View>
        </View>
        <Text
          accessibilityRole="header"
          className={`text-center font-extrabold text-ink ${wide ? 'text-[32px]' : 'text-[34px]'}`}
        >
          {title}
        </Text>
        <Text className={`text-center font-bold text-muted ${wide ? 'text-base' : 'text-[15px]'}`}>
          {celebration.habitName}
        </Text>
        <Text className={`text-center font-bold text-ink ${wide ? 'text-[19px]' : 'text-[17px]'}`}>
          {t(`milestone.msg.${celebration.days}`)}
        </Text>
        <Pressable
          accessibilityRole="button"
          onPress={onClose}
          className={`mt-2 w-full items-center justify-center rounded-2xl border-2 border-b-[5px] border-green-dark bg-green active:translate-y-0.5 ${wide ? 'min-h-14' : 'min-h-[54px]'}`}
        >
          <Text className={`font-extrabold text-white ${wide ? 'text-xl' : 'text-[19px]'}`}>
            {t('milestone.keepGoing')}
          </Text>
        </Pressable>
        {wide && hasFinePointer() && (
          <Text className="text-center font-semibold text-[13px] text-muted">
            {t('milestone.hint')}
          </Text>
        )}
      </Animated.View>
    </View>
  );
}

/** One falling confetti bit. All bits share one clock; each has its own delay and speed. */
function ConfettiPiece({
  i,
  clock,
  fall,
}: {
  i: number;
  clock: SharedValue<number>;
  fall: number;
}) {
  const delay = (i % 7) * 120;
  const duration = 2200 + (i % 5) * 250;
  const style = useAnimatedStyle(() => {
    const raw = Math.min(1, Math.max(0, (clock.get() - delay) / duration));
    const e = 1 - (1 - raw) * (1 - raw);
    return { transform: [{ translateY: -40 + fall * e }, { rotate: `${560 * e}deg` }] };
  });
  return (
    <Animated.View
      style={[
        {
          position: 'absolute',
          top: 0,
          left: `${(i * 37) % 100}%`,
          width: i % 3 === 0 ? 10 : 7,
          height: i % 2 ? 14 : 9,
          borderRadius: i % 4 === 0 ? 999 : 3,
          backgroundColor: COLORS[i % COLORS.length],
        },
        style,
      ]}
    />
  );
}

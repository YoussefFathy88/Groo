import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, Text, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import type { Language } from '@/i18n/language';
import { formatNumber } from '@/i18n/language';
import { habitColor } from '@/lib/habitIcons';
import { type Habit, habitDisplayName } from '@/lib/habits';

import { Flame, SparkleRays, Star } from './Flame';
import { Icon } from './Icon';
import { IconBox } from './IconBox';

type Props = {
  habit: Habit;
  count: number;
  /** Current day streak (the flame). */
  streak: number;
  /** Good weeks (the star, streaks.ts `goodWeeks`). */
  goodWeeks: number;
  /** Narrow card (phone): numbers only, no unit words. The accessibility label keeps the words. */
  compact?: boolean;
  /** Streak broke and nothing logged: status says "Fresh start" instead of "Tap me". */
  freshStart?: boolean;
  /** Goes up on every tap of this card; each change plays the pop. */
  pop: number;
  /** The last tap logged something (+1): add the sparkle burst. Not on undo or a full tap. */
  sparkle?: boolean;
  onTap: () => void;
  /** Long-press / right-click: open the sheet (−/+ fix for multi-count, "Habit details"). */
  onFix?: () => void;
};

const ICON = 48;
const RAYS = 90;
const ease = Easing.out(Easing.quad);

/**
 * Today grid card. Tap = log (+1 / undo). Long-press a multi-count habit = fix sheet.
 * Done: white card + green check badge, icon box in the habit color. Never red.
 * Every tap pops the card (scale ~1.09 + small tilt, 0.4 s); a log adds a sparkle burst.
 */
export function HabitCard({
  habit,
  count,
  streak,
  goodWeeks,
  compact = false,
  freshStart,
  pop,
  sparkle = false,
  onTap,
  onFix,
}: Props) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language as Language;
  const target = habit.daily_target;
  const done = count >= target;
  const multi = target > 1;
  const saving = habit.id.startsWith('temp-');
  const n = (v: number) => formatNumber(v, lang);
  const progress = t('today.progress', { count: n(Math.min(count, target)), target: n(target) });

  const scale = useSharedValue(1);
  const tilt = useSharedValue(0);
  const spark = useSharedValue(1);

  useEffect(() => {
    if (pop === 0) return;
    // Alternate the tilt side on each tap, like the prototype.
    const side = pop % 2 === 0 ? 1.5 : -1.5;
    scale.set(
      withSequence(
        withTiming(1.09, { duration: 140, easing: ease }),
        withTiming(0.97, { duration: 140, easing: ease }),
        withTiming(1, { duration: 120, easing: ease }),
      ),
    );
    tilt.set(
      withSequence(
        withTiming(side, { duration: 140, easing: ease }),
        withTiming(0, { duration: 260, easing: ease }),
      ),
    );
    spark.set(0);
    spark.set(withTiming(1, { duration: 600, easing: ease }));
  }, [pop, scale, tilt, spark]);

  const popStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.get() }, { rotate: `${tilt.get()}deg` }],
  }));
  const sparkStyle = useAnimatedStyle(() => ({
    opacity: 1 - spark.get(),
    transform: [{ scale: 0.3 + 1.2 * spark.get() }],
  }));

  const status = done
    ? multi
      ? `${t('today.done')} ${progress}`
      : t('today.done')
    : multi
      ? null
      : freshStart
        ? t('today.freshStart')
        : t('today.tapMe');
  // Desktop web: right-click opens the same sheet as long-press (and not the browser menu).
  const contextMenu = onFix
    ? ({
        onContextMenu: (e: { preventDefault?: () => void }) => {
          e.preventDefault?.();
          onFix();
        },
      } as object)
    : {};
  const streakText = t('today.streakLabel', { count: streak, n: n(streak) });
  const weeksText = t('today.goodWeeksLabel', { count: goodWeeks, n: n(goodWeeks) });

  return (
    // NativeWind classes don't apply on Animated.View: layout goes in style.
    <Animated.View style={[{ flex: 1, flexBasis: 0, minWidth: 0 }, popStyle]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={[
          t('today.cardLabel', { name: habitDisplayName(habit, lang), count: n(count), target: n(target) }),
          streakText,
          weeksText,
        ]
          .filter(Boolean)
          .join(lang === 'ar' ? '، ' : ', ')}
        accessibilityHint={done && !multi ? t('today.cardHintUndo') : t('today.cardHintAdd')}
        accessibilityState={{ checked: done, disabled: saving }}
        accessibilityActions={
          onFix
            ? [{ name: 'longpress', label: multi ? t('today.fixAction') : t('habit.details') }]
            : undefined
        }
        onAccessibilityAction={(e) => {
          if (e.nativeEvent.actionName === 'longpress') onFix?.();
        }}
        disabled={saving}
        onPress={onTap}
        onLongPress={onFix}
        {...contextMenu}
        delayLongPress={450}
        className="min-h-[124px] flex-1 justify-between gap-3 rounded-3xl border-2 border-b-[6px] border-line bg-white p-4 active:translate-y-0.5"
        style={{ userSelect: 'none' }}
      >
        {done && (
          <View className="absolute end-3 top-3 h-7 w-7 items-center justify-center rounded-full border-2 border-green-dark bg-green">
            <Icon name="check" color="#FFFFFF" size={16} strokeWidth={3.5} />
          </View>
        )}
        <View style={{ width: ICON, height: ICON }}>
          <IconBox icon={habit.icon} size={ICON} solid={done} />
          {pop > 0 && sparkle && (
            <Animated.View
              pointerEvents="none"
              style={[
                {
                  position: 'absolute',
                  top: (ICON - RAYS) / 2,
                  start: (ICON - RAYS) / 2,
                  width: RAYS,
                  height: RAYS,
                },
                sparkStyle,
              ]}
            >
              <SparkleRays size={RAYS} />
            </Animated.View>
          )}
        </View>
        <View className="gap-1">
          <Text numberOfLines={2} className="text-start font-extrabold text-lg text-ink">
            {habitDisplayName(habit, lang)}
          </Text>
          {multi && !done && (
            <View className="flex-row items-center gap-2">
              <View className="h-3 flex-1 overflow-hidden rounded-full bg-[#EEEEEE]">
                <View
                  className="h-full rounded-full"
                  style={{
                    width: `${(100 * count) / target}%`,
                    backgroundColor: habitColor(habit.icon),
                  }}
                />
              </View>
              <Text className="font-extrabold text-sm text-ink">{progress}</Text>
            </View>
          )}
          {status !== null && (
            <Text
              className={`text-start font-extrabold text-sm ${done ? 'text-green-dark' : 'text-muted'}`}
            >
              {status}
            </Text>
          )}
          {/* The habit's two numbers: day streak at the start, good weeks at the end. */}
          <View className="flex-row items-center justify-between gap-1.5">
            <View className="min-w-0 shrink flex-row items-center gap-1">
              <Flame size={16} />
              <Text numberOfLines={1} className="shrink font-extrabold text-sm text-ink">
                {compact ? n(streak) : t('today.cardDays', { count: streak, n: n(streak) })}
              </Text>
            </View>
            <View className="min-w-0 shrink flex-row items-center gap-1">
              <Star size={16} />
              <Text numberOfLines={1} className="shrink font-extrabold text-sm text-ink">
                {compact
                  ? n(goodWeeks)
                  : t('today.cardWeeks', { count: goodWeeks, n: n(goodWeeks) })}
              </Text>
            </View>
          </View>
        </View>
      </Pressable>
    </Animated.View>
  );
}

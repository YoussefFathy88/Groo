import { useTranslation } from 'react-i18next';
import { Text, View } from 'react-native';
import Animated, { FadeInUp, FadeOut, ZoomIn } from 'react-native-reanimated';

import { SparkleRays } from '@/components/Flame';
import { Icon } from '@/components/Icon';
import type { LocalDate } from '@/lib/dates';
import { clearsToday, pickLine, showTaskToast, useTaskToast } from '@/lib/taskToast';
import type { Task } from '@/lib/tasks';

const CONFETTI = ['#15A655', '#EE9603', '#2F80ED', '#E8559A', '#8B5CF6', '#14A3A3'];

/** Floating at the bottom of the screen (Tasks tab). */
export const TOAST_SLOT = {
  position: 'absolute',
  bottom: 16,
  left: 16,
  right: 16,
  alignItems: 'center',
  gap: 8,
} as const;

/**
 * The task feedback line (2A), like the check-in message. `big` = the "today's list is clear"
 * cheer: a larger card with sparkles and a little confetti. `error` = a failed save (amber).
 * `inline`: the parent places it (Today stacks it with the check-in message in one slot).
 */
export function TaskToast({ inline = false }: { inline?: boolean }) {
  const msg = useTaskToast();
  if (!msg) return null;
  const body =
    msg.kind === 'big' ? (
      <View className="w-full max-w-[360px] items-center">
        <View className="flex-row gap-3 pb-1">
          {CONFETTI.map((c, i) => (
            // The entering animation sits on a plain wrapper; the tilt is on the inner dot.
            <Animated.View key={c} entering={ZoomIn.delay(80 * i).springify()}>
              <View
                style={{
                  width: 10,
                  height: 10,
                  borderRadius: i % 2 ? 2 : 5,
                  backgroundColor: c,
                  transform: [{ translateY: i % 2 ? -6 : 0 }, { rotate: `${i * 25}deg` }],
                }}
              />
            </Animated.View>
          ))}
        </View>
        <View className="w-full flex-row items-center justify-center gap-1 rounded-[22px] border-2 border-b-[6px] border-green-line bg-green-tint px-3 py-4">
          <SparkleRays size={34} />
          <Text className="shrink text-center font-extrabold text-lg text-green-dark">
            {msg.text}
          </Text>
          <SparkleRays size={34} />
        </View>
      </View>
    ) : msg.kind === 'error' ? (
      <View className="w-full max-w-[340px] items-center rounded-[18px] border-2 border-b-[5px] border-banner-line bg-banner px-4 py-3">
        <Text className="text-center font-extrabold text-base text-[#7A5A12]">{msg.text}</Text>
      </View>
    ) : (
      <View className="w-full max-w-[340px] flex-row items-center justify-center gap-2 rounded-[18px] border-2 border-b-[5px] border-line bg-white px-4 py-3">
        <View className="h-[26px] w-[26px] items-center justify-center rounded-full bg-green">
          <Icon name="check" color="#FFFFFF" size={14} strokeWidth={3.5} />
        </View>
        <Text className="shrink text-center font-extrabold text-base text-ink">{msg.text}</Text>
      </View>
    );
  return (
    <Animated.View
      key={msg.id}
      entering={FadeInUp.springify()}
      exiting={FadeOut}
      accessibilityLiveRegion="polite"
      pointerEvents="none"
      style={inline ? { width: '100%', alignItems: 'center' } : TOAST_SLOT}
    >
      {body}
    </Animated.View>
  );
}

/**
 * Wraps the one-tap toggle: when the tap finishes the last open task due today (or earlier),
 * a bigger cheer shows. Undo and other taps change nothing else.
 */
export function useCheerToggle(
  tasks: readonly Task[] | undefined,
  today: LocalDate,
  toggle: (task: Task) => void,
) {
  const { t } = useTranslation();
  return (task: Task) => {
    const finishing = task.done_at === null;
    const openToday = (tasks ?? []).filter(
      (x) => x.done_at === null && x.due_date !== null && x.due_date <= today,
    );
    toggle(task);
    if (finishing && clearsToday(openToday, task.id))
      showTaskToast(pickLine('allClear', t('tasks.allClear', { returnObjects: true })), 'big');
  };
}

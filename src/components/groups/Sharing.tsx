import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Text, View } from 'react-native';
import Animated, { FadeInUp, FadeOut } from 'react-native-reanimated';

import { clearShareAsk, clearShareAskAt, type SharePlace, useShareAsk } from '@/lib/groupPrompts';
import { groupErrorKey, shareChanges } from '@/lib/groupView';
import { type Habit, habitDisplayName } from '@/lib/habits';
import { type Group, useGroups, useMyShares, useSetShares, useShareHabit } from '@/lib/useGroups';
import { useHabits } from '@/lib/useHabits';

import { IconBox } from '../IconBox';
import { Btn, CheckRow, Note, Sheet, SheetHeader } from './parts';

/**
 * "Share with your groups?" right after adding a habit (optional, never blocks).
 * Shows only when the user has groups. One group: 1 tap shares. Several: pick groups (all on).
 */
export function ShareAskCard({ place }: { place: SharePlace }) {
  return useShareBanner(place);
}

/** The offer element, or null when there is nothing to offer (see GroupBanners). */
export function useShareBanner(place: SharePlace) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language === 'en' ? 'en' : 'ar';
  const ask = useShareAsk();
  const groups = useGroups();
  const share = useShareHabit();
  const [picking, setPicking] = useState(false);
  // Tied to the habit id, so a new habit starts fresh.
  const [failed, setFailed] = useState<{ id: string; text: string } | null>(null);
  const [doneId, setDoneId] = useState<string | null>(null);
  const list = groups.data ?? [];
  const habit = ask?.place === place ? ask.habit : null;
  const done = !!habit && doneId === habit.id;
  const error = habit && failed?.id === habit.id ? failed.text : null;
  // A just-added habit may still carry its temporary id; wait for the real one.
  const ready = !!habit && !habit.id.startsWith('temp-');

  // The offer goes away when this screen closes.
  useEffect(() => () => clearShareAskAt(place), [place]);
  useEffect(() => {
    if (!done) return;
    const id = setTimeout(clearShareAsk, 1800);
    return () => clearTimeout(id);
  }, [done]);

  if (!habit || list.length === 0) return null;

  const shareWith = (groupIds: string[]) => {
    const id = habit.id;
    setFailed(null);
    share.mutate(
      { habitId: id, groupIds },
      {
        onSuccess: () => {
          setPicking(false);
          setDoneId(id);
        },
        onError: (e) => setFailed({ id, text: t(groupErrorKey(e)) }),
      },
    );
  };

  return (
    <Animated.View entering={FadeInUp.springify()} exiting={FadeOut}>
      <View
        accessibilityLiveRegion="polite"
        className="gap-3 rounded-2xl border-2 border-b-[5px] border-green-line bg-green-tint px-4 py-3"
      >
        {done ? (
          <Text className="text-start font-extrabold text-base text-green-dark">
            {t('groups.shareAsk.done')}
          </Text>
        ) : (
          <>
            <View className="flex-row items-center gap-3">
              <IconBox icon={habit.icon} size={40} />
              <View className="min-w-0 flex-1">
                <Text className="text-start font-extrabold text-base text-ink">
                  {t('groups.shareAsk.title', { name: habitDisplayName(habit, lang) })}
                </Text>
                <Text className="text-start font-semibold text-sm text-muted">
                  {t('groups.shareAsk.body')}
                </Text>
              </View>
            </View>
            <Note text={error} />
            <View className="flex-row gap-2">
              <Btn
                grow
                icon="squad"
                label={list.length === 1 ? t('groups.shareAsk.share') : t('groups.shareAsk.pick')}
                disabled={!ready}
                busy={share.isPending}
                onPress={() => (list.length === 1 ? shareWith([list[0].id]) : setPicking(true))}
              />
              <Btn kind="secondary" label={t('groups.shareAsk.notNow')} onPress={clearShareAsk} />
            </View>
          </>
        )}
      </View>
      <PickGroupsSheet
        key={picking ? 'open' : 'closed'}
        visible={picking}
        habit={habit}
        groups={list}
        busy={share.isPending}
        error={error}
        onClose={() => setPicking(false)}
        onSave={shareWith}
      />
    </Animated.View>
  );
}

function PickGroupsSheet({
  visible,
  habit,
  groups,
  busy,
  error,
  onClose,
  onSave,
}: {
  visible: boolean;
  habit: Habit;
  groups: Group[];
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onSave: (ids: string[]) => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language === 'en' ? 'en' : 'ar';
  // Remounted on open (key), so it starts with every group picked.
  const [picked, setPicked] = useState<Set<string>>(() => new Set(groups.map((g) => g.id)));
  const toggle = (id: string) =>
    setPicked((old) => {
      const next = new Set(old);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  return (
    <Sheet visible={visible} onClose={onClose}>
      <SheetHeader
        title={t('groups.shareAsk.sheetTitle', { name: habitDisplayName(habit, lang) })}
        onClose={onClose}
      />
      <Text className="text-start font-semibold text-base text-muted">
        {t('groups.shareAsk.sheetBody')}
      </Text>
      <View className="gap-2">
        {groups.map((g) => (
          <CheckRow
            key={g.id}
            label={g.name}
            checked={picked.has(g.id)}
            onToggle={() => toggle(g.id)}
          />
        ))}
      </View>
      <Note text={error} />
      <Btn
        label={busy ? t('groups.shared.saving') : t('groups.shareAsk.share')}
        busy={busy}
        disabled={picked.size === 0}
        onPress={() => onSave([...picked])}
      />
    </Sheet>
  );
}

/** "Your shared habits" in a group: pick which of my habits this group sees. */
export function EditSharesSheet({ group, onClose }: { group: Group | null; onClose: () => void }) {
  const shares = useMyShares();
  return (
    <Sheet visible={group !== null} onClose={onClose}>
      {/* Mounted per open (key), so it starts from the current shares once they are loaded. */}
      {group && shares.data && (
        <EditSharesForm
          key={group.id}
          group={group}
          current={shares.data.filter((s) => s.group_id === group.id).map((s) => s.habit_id)}
          onClose={onClose}
        />
      )}
    </Sheet>
  );
}

function EditSharesForm({
  group,
  current,
  onClose,
}: {
  group: Group;
  current: string[];
  onClose: () => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language === 'en' ? 'en' : 'ar';
  const habits = useHabits();
  const save = useSetShares();
  const [picked, setPicked] = useState<Set<string>>(() => new Set(current));
  const [error, setError] = useState<string | null>(null);

  const toggle = (id: string) =>
    setPicked((old) => {
      const next = new Set(old);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const submit = () => {
    const { add, remove } = shareChanges(current, picked);
    if (!add.length && !remove.length) return onClose();
    setError(null);
    save.mutate(
      { groupId: group.id, add, remove },
      { onSuccess: onClose, onError: (e) => setError(t(groupErrorKey(e))) },
    );
  };

  const list = (habits.data ?? []).filter((h) => !h.id.startsWith('temp-'));
  return (
    <>
      <SheetHeader title={t('groups.shared.sheetTitle', { name: group.name })} onClose={onClose} />
      <Text className="text-start font-semibold text-base text-muted">
        {t('groups.shared.sheetBody')}
      </Text>
      {list.length === 0 ? (
        <Text className="text-start font-semibold text-base text-muted">
          {t('groups.shared.noHabits')}
        </Text>
      ) : (
        <View className="gap-2">
          {list.map((h) => (
            <CheckRow
              key={h.id}
              label={habitDisplayName(h, lang)}
              checked={picked.has(h.id)}
              onToggle={() => toggle(h.id)}
              leading={<IconBox icon={h.icon} size={36} />}
            />
          ))}
        </View>
      )}
      <Note text={error} />
      <Btn
        label={save.isPending ? t('groups.shared.saving') : t('groups.shared.save')}
        busy={save.isPending}
        onPress={submit}
      />
    </>
  );
}

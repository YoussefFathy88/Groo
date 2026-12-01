import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import Animated, { FadeInUp, FadeOut } from 'react-native-reanimated';

import { CreateJoinSheet, type CreateJoinMode } from '@/components/groups/CreateJoinSheet';
import { EveryoneCelebration } from '@/components/groups/EveryoneCelebration';
import { InviteSheet } from '@/components/groups/InviteSheet';
import { RenameGroupSheet } from '@/components/groups/RenameGroupSheet';
import { MemberList } from '@/components/groups/MemberList';
import { Btn, DESKTOP_MIN_WIDTH } from '@/components/groups/parts';
import { ReactionsBanner } from '@/components/groups/ReactionsBanner';
import { ShowedUpBoard } from '@/components/groups/ShowedUpBoard';
import { EditSharesSheet } from '@/components/groups/Sharing';
import { Icon } from '@/components/Icon';
import { IconBox } from '@/components/IconBox';
import { Screen } from '@/components/Screen';
import { formatNumber, type Language } from '@/i18n/language';
import { habitDisplayName } from '@/lib/habits';
import type { LocalDate } from '@/lib/dates';
import { readMarker, writeMarker } from '@/lib/groupPrompts';
import { groupErrorKey, type GroupErrorKey, type MemberCard } from '@/lib/groupView';
import { type Group, useGroups, useLeaveGroup, useReact } from '@/lib/useGroups';
import { useGroupView } from '@/lib/useGroupView';
import { useToday } from '@/lib/useToday';

export default function Groups() {
  const { t } = useTranslation();
  const groups = useGroups();
  const today = useToday();
  const params = useLocalSearchParams<{ group?: string }>();
  const [selected, setSelected] = useState<string | null>(params.group ?? null);
  const [sheet, setSheet] = useState<CreateJoinMode | null>(null);
  const [toast, showToast] = useToast();
  // A join (link or sheet) opens that group: follow the route param when it changes.
  const [lastParam, setLastParam] = useState(params.group);
  if (params.group !== lastParam) {
    setLastParam(params.group);
    if (params.group) setSelected(params.group);
  }

  const list = groups.data ?? [];
  const group = list.find((g) => g.id === selected) ?? list[0] ?? null;

  const refetch = groups.refetch;
  useFocusEffect(
    useCallback(() => {
      void refetch();
    }, [refetch]),
  );

  const opened = (id: string) => {
    setSheet(null);
    setSelected(id);
  };

  return (
    <View className="flex-1">
      <Screen>
        {groups.isPending ? (
          <ActivityIndicator color="#15A655" className="py-10" />
        ) : groups.isError ? (
          <LoadError onRetry={() => void groups.refetch()} />
        ) : group === null ? (
          <>
            <Text accessibilityRole="header" className="font-extrabold text-3xl text-ink">
              {t('groups.title')}
            </Text>
            <ReactionsBanner today={today} />
            <EmptyGroups onPick={setSheet} />
          </>
        ) : (
          <GroupScreen
            key={group.id}
            group={group}
            groups={list}
            today={today}
            onPick={setSelected}
            onNew={() => setSheet('create')}
            onJoin={() => setSheet('join')}
            showToast={showToast}
          />
        )}
      </Screen>
      <CreateJoinSheet mode={sheet} onClose={() => setSheet(null)} onDone={opened} />
      <Toast text={toast} />
    </View>
  );
}

function LoadError({ onRetry }: { onRetry: () => void }) {
  const { t } = useTranslation();
  return (
    <View
      accessibilityLiveRegion="polite"
      className="items-center gap-3 rounded-3xl border-2 border-banner-line bg-banner px-5 py-6"
    >
      <Text className="text-center font-bold text-base text-[#7A5A12]">
        {t('groups.loadError')}
      </Text>
      <Btn kind="secondary" label={t('groups.retry')} onPress={onRetry} />
    </View>
  );
}

function EmptyGroups({ onPick }: { onPick: (m: CreateJoinMode) => void }) {
  const { t } = useTranslation();
  return (
    <View className="items-center gap-2 rounded-3xl border-2 border-b-[6px] border-banner-line bg-banner px-5 py-8">
      <View className="h-16 w-16 items-center justify-center rounded-2xl bg-green">
        <Icon name="squad" color="#FFFFFF" size={36} />
      </View>
      <Text className="text-center font-extrabold text-2xl text-ink">
        {t('groups.empty.title')}
      </Text>
      <Text className="max-w-md text-center font-semibold text-base text-muted">
        {t('groups.empty.body')}
      </Text>
      <View className="mt-3 w-full max-w-[360px] gap-2.5">
        <Pressable
          accessibilityRole="button"
          onPress={() => onPick('create')}
          className="min-h-14 flex-row items-center justify-center gap-2 rounded-2xl border-2 border-b-[6px] border-green-dark bg-green px-6 active:translate-y-0.5"
        >
          <Icon name="plus" color="#FFFFFF" size={22} strokeWidth={2.8} />
          <Text className="font-extrabold text-lg text-white">{t('groups.empty.create')}</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={() => onPick('join')}
          className="min-h-14 flex-row items-center justify-center gap-2 rounded-2xl border-2 border-b-[6px] border-green-line bg-green-tint px-6 active:translate-y-0.5"
        >
          <Icon name="invite" color="#157A42" size={22} strokeWidth={2.4} />
          <Text className="font-extrabold text-lg text-green-dark">{t('groups.empty.join')}</Text>
        </Pressable>
      </View>
    </View>
  );
}

type GroupScreenProps = {
  group: Group;
  groups: Group[];
  today: LocalDate;
  onPick: (id: string) => void;
  onNew: () => void;
  onJoin: () => void;
  showToast: (text: string) => void;
};

function GroupScreen({ group, groups, today, onPick, onNew, onJoin, showToast }: GroupScreenProps) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language as Language;
  const n = (v: number) => formatNumber(v, lang);
  const wide = useWindowDimensions().width >= DESKTOP_MIN_WIDTH;
  const [tab, setTab] = useState<'today' | 'rank'>('today');
  const [inviting, setInviting] = useState(false);
  const [editing, setEditing] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [celebrate, setCelebrate] = useState(false);
  const { view, data, reactions } = useGroupView(group.id, today);
  const react = useReact(today);

  const refetchData = data.refetch;
  const refetchReactions = reactions.refetch;
  useFocusEffect(
    useCallback(() => {
      void refetchData();
      void refetchReactions();
    }, [refetchData, refetchReactions]),
  );

  // "Everyone logged!" once per group per day (needs at least 2 people sharing).
  const everyone = !!view && view.summary.everyone && view.summary.total >= 2;
  useEffect(() => {
    if (!everyone) return;
    let alive = true;
    const key = `everyone.${group.id}`;
    void readMarker(key).then((seen) => {
      if (!alive || seen === today) return;
      writeMarker(key, today);
      setCelebrate(true);
    });
    return () => {
      alive = false;
    };
  }, [everyone, group.id, today]);

  const nameOf = (m: MemberCard) => m.name || t('groups.friend');
  const isOwner = !!view?.cards.find((c) => c.isMe)?.isOwner;

  const act = (m: MemberCard) => {
    if (m.action !== 'cheer') return;
    showToast(t('groups.cheerToast', { name: nameOf(m) }));
    react.mutate(
      { groupId: group.id, toUser: m.userId, kind: 'cheer' },
      {
        onError: (e) =>
          showToast(
            t(
              groupErrorKey(e) === 'groups.errors.offline'
                ? 'groups.errors.offline'
                : 'groups.sendError',
            ),
          ),
      },
    );
  };

  const board = view && (
    <ShowedUpBoard
      titled={wide}
      week={view.weekly}
      me={view.me}
      nameOf={(id) => view.names.get(id) ?? t('groups.friend')}
      avatarOf={(id) => view.cards.find((c) => c.userId === id)?.avatar ?? ''}
    />
  );

  const summary = view?.summary;
  const members = view && (
    <MemberList members={view.cards} nameOf={nameOf} onAct={act} wide={wide} />
  );

  return (
    <>
      {/* Group switcher + invite */}
      <View className="flex-row items-center justify-between gap-2.5">
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerClassName="gap-1.5"
          className="shrink"
        >
          {groups.map((g) => {
            const on = g.id === group.id;
            return (
              <Pressable
                key={g.id}
                accessibilityRole="tab"
                accessibilityState={{ selected: on }}
                onPress={() => onPick(g.id)}
                className={`min-h-12 justify-center rounded-xl border-2 px-3.5 ${on ? 'border-ink bg-ink' : 'border-line bg-white'}`}
              >
                <Text
                  numberOfLines={1}
                  className={`max-w-[180px] font-extrabold text-[17px] ${on ? 'text-white' : 'text-[#4A554F]'}`}
                >
                  {g.name}
                </Text>
              </Pressable>
            );
          })}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('groups.newGroup')}
            onPress={onNew}
            className="min-h-12 min-w-12 items-center justify-center rounded-xl border-2 border-dashed border-green-line bg-green-tint px-2.5"
          >
            <Icon name="plus" color="#157A42" size={20} strokeWidth={2.8} />
          </Pressable>
        </ScrollView>
        <View className="flex-row items-center gap-1.5">
          {isOwner && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('groups.rename.button')}
              onPress={() => setRenaming(true)}
              className="h-12 w-12 items-center justify-center rounded-xl border-2 border-green-line bg-green-tint active:translate-y-0.5"
            >
              <Icon name="pen" color="#157A42" size={20} strokeWidth={2.6} />
            </Pressable>
          )}
          <Btn
            kind="secondary"
            icon="invite"
            label={t('groups.invite.button')}
            onPress={() => setInviting(true)}
          />
        </View>
      </View>

      <ReactionsBanner today={today} />

      {data.isError && !view ? (
        <LoadError onRetry={() => void data.refetch()} />
      ) : !view || !summary ? (
        <ActivityIndicator color="#15A655" className="py-10" />
      ) : (
        <>
          {/* n of m logged today */}
          <View className="gap-2.5 rounded-[20px] border-2 border-b-[5px] border-banner-line bg-banner px-4 py-3.5">
            <View className="flex-row items-center justify-between gap-2">
              <View className="min-w-0 flex-1">
                <Text
                  className={`text-start font-extrabold text-ink ${wide ? 'text-2xl' : 'text-xl'}`}
                >
                  {summary.total === 0
                    ? t('groups.summary.nobody')
                    : summary.everyone
                      ? t('groups.summary.everyone')
                      : t('groups.summary.title', {
                          logged: n(summary.logged),
                          total: n(summary.total),
                        })}
                </Text>
                <Text className="text-start font-semibold text-sm text-[#7A5A12]">
                  {summary.total === 0
                    ? t('groups.summary.nobodySub')
                    : summary.everyone
                      ? t('groups.summary.fullDay')
                      : t('groups.summary.left', { n: n(summary.total - summary.logged) })}
                </Text>
              </View>
              {summary.total > 0 && (
                <Text className="font-extrabold text-[26px] text-amber-dark">
                  {n(summary.logged)}/{n(summary.total)}
                </Text>
              )}
            </View>
            {summary.total > 0 && (
              <View className="h-3.5 overflow-hidden rounded-full border-2 border-banner-line bg-white">
                <View
                  className="h-full rounded-full bg-amber"
                  style={{ width: `${(100 * summary.logged) / summary.total}%` }}
                />
              </View>
            )}
          </View>

          {wide ? (
            <View className="flex-row items-start gap-5">
              <View className="min-w-0 flex-[3] gap-2.5">
                <Text
                  accessibilityRole="header"
                  className="text-start font-extrabold text-xl text-ink"
                >
                  {t('groups.tabs.today')}
                </Text>
                {members}
              </View>
              <View className="min-w-0 flex-[2] rounded-[20px] border-2 border-b-[5px] border-line p-4">
                {board}
              </View>
            </View>
          ) : (
            <>
              <View accessibilityRole="tablist" className="flex-row rounded-2xl bg-[#F2F4F2] p-1">
                {(['today', 'rank'] as const).map((k) => (
                  <Pressable
                    key={k}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: tab === k }}
                    onPress={() => setTab(k)}
                    className={`min-h-12 flex-1 items-center justify-center rounded-xl ${tab === k ? 'bg-white' : ''}`}
                    style={tab === k ? { boxShadow: '0 2px 0 #DDE2DE' } : undefined}
                  >
                    <Text
                      className={`font-extrabold text-base ${tab === k ? 'text-ink' : 'text-muted'}`}
                    >
                      {t(`groups.tabs.${k}`)}
                    </Text>
                  </Pressable>
                ))}
              </View>
              {tab === 'today' ? members : board}
            </>
          )}

          <SharedHabits habits={view.myHabits} onEdit={() => setEditing(true)} />
          <LeaveGroup groupId={group.id} onJoin={onJoin} onError={(key) => showToast(t(key))} />
        </>
      )}

      <InviteSheet group={inviting ? group : null} onClose={() => setInviting(false)} />
      <RenameGroupSheet group={renaming ? group : null} onClose={() => setRenaming(false)} />
      <EditSharesSheet group={editing ? group : null} onClose={() => setEditing(false)} />
      <EveryoneCelebration
        visible={celebrate}
        members={(view?.cards ?? [])
          .filter((c) => c.habits.length > 0)
          .map((c) => ({ userId: c.userId, name: nameOf(c), avatar: c.avatar }))}
        onClose={() => setCelebrate(false)}
      />
    </>
  );
}

function SharedHabits({
  habits,
  onEdit,
}: {
  habits: { id: string; name: string; icon: string; category_key: string | null }[];
  onEdit: () => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language === 'en' ? 'en' : 'ar';
  return (
    <View className="gap-3 rounded-[20px] border-2 border-b-[5px] border-line bg-white p-4">
      <View className="flex-row items-center justify-between gap-2">
        <Text
          accessibilityRole="header"
          className="flex-1 text-start font-extrabold text-lg text-ink"
        >
          {t('groups.shared.title')}
        </Text>
        <Btn kind="secondary" label={t('groups.shared.edit')} onPress={onEdit} />
      </View>
      {habits.length === 0 ? (
        <Text className="text-start font-semibold text-base text-muted">
          {t('groups.shared.none')}
        </Text>
      ) : (
        <View className="flex-row flex-wrap gap-2">
          {habits.map((h) => (
            <View
              key={h.id}
              className="flex-row items-center gap-2 rounded-xl border-2 border-line px-2 py-1.5"
            >
              <IconBox icon={h.icon} size={28} />
              <Text numberOfLines={1} className="max-w-[160px] font-bold text-sm text-ink">
                {habitDisplayName(h, lang)}
              </Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

/** Leave (two taps: the button asks once more). */
function LeaveGroup({
  groupId,
  onJoin,
  onError,
}: {
  groupId: string;
  onJoin: () => void;
  onError: (key: GroupErrorKey) => void;
}) {
  const { t } = useTranslation();
  const leave = useLeaveGroup();
  const [confirm, setConfirm] = useState(false);
  useEffect(() => {
    if (!confirm) return;
    const id = setTimeout(() => setConfirm(false), 4000);
    return () => clearTimeout(id);
  }, [confirm]);
  return (
    <View className="flex-row flex-wrap justify-center gap-2 pb-4">
      <Btn kind="tint" icon="invite" label={t('groups.empty.join')} onPress={onJoin} />
      <Btn
        kind="danger"
        icon="logout"
        label={
          leave.isPending
            ? t('groups.leaving')
            : confirm
              ? t('groups.leaveConfirm')
              : t('groups.leave')
        }
        busy={leave.isPending}
        onPress={() =>
          confirm
            ? leave.mutate(groupId, {
                onError: (e) => {
                  setConfirm(false);
                  onError(groupErrorKey(e));
                },
              })
            : setConfirm(true)
        }
      />
    </View>
  );
}

type ToastMsg = { text: string; id: number };

function useToast(): [ToastMsg | null, (text: string) => void] {
  const [msg, setMsg] = useState<ToastMsg | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const show = (text: string) => {
    clearTimeout(timer.current);
    setMsg({ text, id: Date.now() });
    timer.current = setTimeout(() => setMsg(null), 2400);
  };
  return [msg, show];
}

function Toast({ text }: { text: ToastMsg | null }) {
  if (!text) return null;
  return (
    <Animated.View
      key={text.id}
      entering={FadeInUp.springify()}
      exiting={FadeOut}
      accessibilityLiveRegion="polite"
      pointerEvents="none"
      style={{ position: 'absolute', bottom: 16, left: 16, right: 16, alignItems: 'center' }}
    >
      <View className="w-full max-w-[340px] items-center rounded-[18px] border-2 border-b-[5px] border-line bg-white px-4 py-3">
        <Text className="text-center font-extrabold text-base text-ink">{text.text}</Text>
      </View>
    </Animated.View>
  );
}

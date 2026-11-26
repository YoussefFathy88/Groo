// Groups data: loading and saving with TanStack Query. RLS decides what each user may see:
// only their groups, co-members' profiles, and the habits + check-ins shared to a common group.
// No realtime in M1: queries refetch on focus and after every action.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { addDays, type LocalDate } from './dates';
import {
  type GroupCheckInRow,
  type GroupData,
  groupDataStart,
  type MemberRow,
  type ProfileRow,
  type ReactionRow,
  type ReviveRow,
  type SharedHabitRow,
} from './groupView';
import { historyStart } from './history';
import { supabase } from './supabase';

export type Group = { id: string; name: string; invite_code: string; created_at: string };

const GROUPS_KEY = ['groups'] as const;
const GROUP_KEY = ['group'] as const;
export const groupKey = (id: string, today: LocalDate) => [...GROUP_KEY, id, today] as const;
const REACTIONS_KEY = ['reactions'] as const;
const reactionsKey = (today: LocalDate) => [...REACTIONS_KEY, today] as const;
const MY_SHARES_KEY = ['myShares'] as const;
const MY_REVIVES_KEY = ['myRevives'] as const;
const ME_KEY = ['me'] as const;

const PAGE = 1000;

async function myId(): Promise<string> {
  const { data } = await supabase.auth.getSession();
  const id = data.session?.user.id;
  if (!id) throw new Error('not signed in');
  return id;
}

/** The signed-in user's id (cached; the cache is cleared on sign-out). */
export function useMyId() {
  return useQuery({ queryKey: ME_KEY, queryFn: myId, staleTime: Infinity });
}

/** My groups, oldest first. RLS returns only groups I belong to. */
export function useGroups() {
  return useQuery({
    queryKey: GROUPS_KEY,
    queryFn: async (): Promise<Group[]> => {
      const { data, error } = await supabase
        .from('groups')
        .select('id, name, invite_code, created_at')
        .order('created_at', { ascending: true });
      if (error) throw error;
      return data;
    },
  });
}

/**
 * One group's members, profiles, shared habits and their check-ins + revives. My own check-ins
 * cover 400 days, friends' the last 90 (GROUP_DATA_DAYS). Read in pages of 1000 (PostgREST limit).
 */
export function useGroupData(groupId: string | null, today: LocalDate) {
  return useQuery({
    queryKey: groupKey(groupId ?? '', today),
    enabled: !!groupId,
    queryFn: async ({ signal }): Promise<GroupData> => {
      const id = groupId as string;
      const [members, shares] = await Promise.all([
        supabase
          .from('group_members')
          .select('user_id, role, joined_at, show_on_leaderboard')
          .eq('group_id', id)
          .order('joined_at', { ascending: true })
          .abortSignal(signal),
        supabase.from('group_habits').select('habit_id').eq('group_id', id).abortSignal(signal),
      ]);
      if (members.error) throw members.error;
      if (shares.error) throw shares.error;
      const userIds = (members.data as MemberRow[]).map((m) => m.user_id);
      const habitIds = shares.data.map((s: { habit_id: string }) => s.habit_id);

      const [profiles, habits, revives] = await Promise.all([
        supabase
          .from('profiles')
          .select('id, display_name, avatar, timezone')
          .in('id', userIds)
          .abortSignal(signal),
        habitIds.length
          ? supabase
              .from('habits')
              .select(
                'id, user_id, name, icon, daily_target, category_key, rest_days_per_week, created_at',
              )
              .in('id', habitIds)
              .is('archived_at', null)
              .order('created_at', { ascending: true })
              .abortSignal(signal)
          : Promise.resolve({ data: [], error: null }),
        habitIds.length
          ? supabase
              .from('revives')
              .select('habit_id, local_date, used_on')
              .in('habit_id', habitIds)
              .abortSignal(signal)
          : Promise.resolve({ data: [], error: null }),
      ]);
      if (profiles.error) throw profiles.error;
      if (habits.error) throw habits.error;
      if (revives.error) throw revives.error;

      // My own shared habits: the full 400 days (as Today). Friends': the last 90 days only.
      const me = await myId();
      const rows = habits.data as SharedHabitRow[];
      const mine = rows.filter((h) => h.user_id === me).map((h) => h.id);
      const theirs = rows.filter((h) => h.user_id !== me).map((h) => h.id);
      // Up to 2 days ahead: friends in other timezones may already be on tomorrow.
      const to = addDays(today, 2);
      const [own, friends] = await Promise.all([
        pagedCheckIns(mine, historyStart(today), to, signal),
        pagedCheckIns(theirs, groupDataStart(today), to, signal),
      ]);
      const checkIns = [...own, ...friends];

      return {
        members: members.data as MemberRow[],
        profiles: profiles.data as ProfileRow[],
        habits: habits.data as SharedHabitRow[],
        checkIns,
        revives: revives.data as ReviveRow[],
      };
    },
  });
}

/** Check-ins of some habits between two local days, read in pages of 1000. */
async function pagedCheckIns(
  habitIds: string[],
  from: LocalDate,
  to: LocalDate,
  signal: AbortSignal,
): Promise<GroupCheckInRow[]> {
  const out: GroupCheckInRow[] = [];
  for (let offset = 0; habitIds.length > 0; offset += PAGE) {
    const { data, error } = await supabase
      .from('check_ins')
      .select('habit_id, local_date, count, logged_on')
      .in('habit_id', habitIds)
      .gte('local_date', from)
      .lte('local_date', to)
      .order('local_date', { ascending: true })
      .order('id', { ascending: true })
      .range(offset, offset + PAGE - 1)
      .abortSignal(signal);
    if (error) throw error;
    out.push(...data);
    if (data.length < PAGE) break;
  }
  return out;
}

/** Cheers and nudges I sent or received since yesterday (RLS: sender and receiver only). */
export function useReactions(today: LocalDate) {
  return useQuery({
    queryKey: reactionsKey(today),
    queryFn: async (): Promise<ReactionRow[]> => {
      const { data, error } = await supabase
        .from('reactions')
        .select('group_id, from_user, to_user, kind, local_date, created_at')
        .gte('local_date', addDays(today, -1))
        .order('created_at', { ascending: false });
      if (error) throw error;
      return data;
    },
  });
}

export type Share = { group_id: string; habit_id: string };

/** Which of my habits are shared to which of my groups. */
export function useMyShares() {
  return useQuery({
    queryKey: MY_SHARES_KEY,
    queryFn: async (): Promise<Share[]> => {
      const me = await myId();
      const { data, error } = await supabase
        .from('group_habits')
        .select('group_id, habit_id')
        .eq('user_id', me);
      if (error) throw error;
      return data;
    },
  });
}

/** My own revives (the monthly allowance and the group streak of my habits). */
export function useMyRevives() {
  return useQuery({
    queryKey: MY_REVIVES_KEY,
    queryFn: async (): Promise<ReviveRow[]> => {
      const me = await myId();
      const { data, error } = await supabase
        .from('revives')
        .select('habit_id, local_date, used_on')
        .eq('user_id', me);
      if (error) throw error;
      return data;
    },
  });
}

function useInvalidateGroups() {
  const qc = useQueryClient();
  return () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: GROUPS_KEY }),
      qc.invalidateQueries({ queryKey: GROUP_KEY }),
      qc.invalidateQueries({ queryKey: MY_SHARES_KEY }),
    ]);
}

/** Create a group; I become its owner. Returns the new group. */
export function useCreateGroup() {
  const invalidate = useInvalidateGroups();
  return useMutation({
    mutationFn: async (name: string): Promise<Group> => {
      const { data, error } = await supabase.rpc('create_group', { group_name: name });
      if (error) throw error;
      return data as Group;
    },
    onSettled: invalidate,
  });
}

/** Join by code (the DB ignores case, spaces and dashes). Returns the group id. */
export function useJoinGroup() {
  const invalidate = useInvalidateGroups();
  return useMutation({
    mutationFn: async (code: string): Promise<string> => {
      const { data, error } = await supabase.rpc('join_group', { code });
      if (error) throw error;
      return data as string;
    },
    onSettled: invalidate,
  });
}

export function useLeaveGroup() {
  const invalidate = useInvalidateGroups();
  return useMutation({
    mutationFn: async (groupId: string): Promise<void> => {
      const { error } = await supabase.rpc('leave_group', { group_id: groupId });
      if (error) throw error;
    },
    onSettled: invalidate,
  });
}

/** Show or hide me on this group's leaderboard. Optimistic. */
export function useSetLeaderboardOptIn(groupId: string, today: LocalDate) {
  const qc = useQueryClient();
  const key = groupKey(groupId, today);
  return useMutation({
    mutationFn: async (show: boolean) => {
      const me = await myId();
      const { error } = await supabase
        .from('group_members')
        .update({ show_on_leaderboard: show })
        .eq('group_id', groupId)
        .eq('user_id', me);
      if (error) throw error;
    },
    onMutate: async (show) => {
      await qc.cancelQueries({ queryKey: key });
      const previous = qc.getQueryData<GroupData>(key);
      const me = qc.getQueryData<string>(ME_KEY);
      qc.setQueryData<GroupData>(key, (old) =>
        old && me
          ? {
              ...old,
              members: old.members.map((m) =>
                m.user_id === me ? { ...m, show_on_leaderboard: show } : m,
              ),
            }
          : old,
      );
      return { previous };
    },
    onError: (_e, _v, ctx) => qc.setQueryData(key, ctx?.previous),
    onSettled: () => qc.invalidateQueries({ queryKey: key }),
  });
}

const UNIQUE_VIOLATION = '23505';

export type ReactInput = { groupId: string; toUser: string; kind: 'cheer' | 'nudge' };

/** Cheer or nudge a friend. Optimistic; "already sent today" counts as sent. */
export function useReact(today: LocalDate) {
  const qc = useQueryClient();
  const key = reactionsKey(today);
  return useMutation({
    mutationFn: async ({ groupId, toUser, kind }: ReactInput) => {
      const { error } = await supabase
        .from('reactions')
        .insert({ group_id: groupId, to_user: toUser, kind });
      if (error && error.code !== UNIQUE_VIOLATION) throw error;
    },
    onMutate: async (input) => {
      await qc.cancelQueries({ queryKey: key });
      const previous = qc.getQueryData<ReactionRow[]>(key);
      const me = qc.getQueryData<string>(ME_KEY);
      if (me) {
        const row: ReactionRow = {
          group_id: input.groupId,
          from_user: me,
          to_user: input.toUser,
          kind: input.kind,
          local_date: today,
          created_at: new Date().toISOString(),
        };
        qc.setQueryData<ReactionRow[]>(key, (old) => [row, ...(old ?? [])]);
      }
      return { previous };
    },
    onError: (_e, _v, ctx) => qc.setQueryData(key, ctx?.previous),
    onSettled: () => qc.invalidateQueries({ queryKey: key }),
  });
}

/** Set which of my habits are shared with one group (inserts + deletes the difference). */
export function useSetShares() {
  const invalidate = useInvalidateGroups();
  return useMutation({
    mutationFn: async (input: { groupId: string; add: string[]; remove: string[] }) => {
      if (input.add.length) {
        const { error } = await supabase.from('group_habits').upsert(
          input.add.map((habit_id) => ({ group_id: input.groupId, habit_id })),
          { onConflict: 'group_id,habit_id', ignoreDuplicates: true },
        );
        if (error) throw error;
      }
      if (input.remove.length) {
        const { error } = await supabase
          .from('group_habits')
          .delete()
          .eq('group_id', input.groupId)
          .in('habit_id', input.remove);
        if (error) throw error;
      }
    },
    onSettled: invalidate,
  });
}

/** Share one habit with several groups at once (after adding a habit). */
export function useShareHabit() {
  const invalidate = useInvalidateGroups();
  return useMutation({
    mutationFn: async (input: { habitId: string; groupIds: string[] }) => {
      if (!input.groupIds.length) return;
      const { error } = await supabase.from('group_habits').upsert(
        input.groupIds.map((group_id) => ({ group_id, habit_id: input.habitId })),
        { onConflict: 'group_id,habit_id', ignoreDuplicates: true },
      );
      if (error) throw error;
    },
    onSettled: invalidate,
  });
}

/** Display names of some users (co-members only, by RLS). */
export function useProfiles(ids: string[]) {
  const sorted = [...new Set(ids)].sort();
  return useQuery({
    queryKey: ['profiles', sorted.join(',')],
    enabled: sorted.length > 0,
    queryFn: async (): Promise<ProfileRow[]> => {
      const { data, error } = await supabase
        .from('profiles')
        .select('id, display_name, avatar, timezone')
        .in('id', sorted);
      if (error) throw error;
      return data;
    },
  });
}

/** Use one revive on a late-logged day of my habit. The DB checks the rules again. */
export function useRevive() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { habitId: string; date: LocalDate }) => {
      const { error } = await supabase
        .from('revives')
        .insert({ habit_id: input.habitId, local_date: input.date });
      if (error && error.code !== UNIQUE_VIOLATION) throw error;
    },
    onSettled: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: MY_REVIVES_KEY }),
        qc.invalidateQueries({ queryKey: GROUP_KEY }),
      ]),
  });
}

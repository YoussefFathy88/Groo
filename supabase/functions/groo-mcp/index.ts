// Groo MCP server (D5A, S1A/S2A, 2026-11-29). Claude / ChatGPT read + log habits and
// add / list / complete tasks for the signed-in person only. No groups, cheers or nudges.
//
// Stateless Streamable HTTP: a fresh McpServer per request (Edge Functions keep no state).
// Auth: Supabase Auth OAuth 2.1 server. withOAuthProtectedResource serves RFC 9728 metadata at
// /functions/v1/groo-mcp/oauth-protected-resource and adds WWW-Authenticate to every 401.
// withSupabase({ auth: 'user' }) verifies the token against the project JWKS and gives a client
// that runs as the CALLER, so RLS applies (never the service role). The DB also closes every
// group table to tokens with a client_id claim (migration 20261129140000_mcp_scope.sql).
// Docs: supabase.com/docs/guides/getting-started/byo-mcp, @supabase/server docs/mcp.md.

import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { pipeline } from '@supabase/middleware';
import { withOAuthProtectedResource, withSupabase } from '@supabase/server';
import { createMcpHandler, McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';

import {
  checkDueOn,
  cleanTitle,
  doneSince,
  localToday,
  nextLogCount,
  pickTasks,
  toTaskOut,
  type TaskRow,
} from './logic.ts';

// deno-lint-ignore no-explicit-any
type Db = any; // No generated Database types yet; RLS and DB checks guard every write.

const TASK_COLUMNS = 'id, title, due_date, done_at, created_at';

function json(data: unknown) {
  return { content: [{ type: 'text' as const, text: JSON.stringify(data) }] };
}

function fail(message: string) {
  return { content: [{ type: 'text' as const, text: message }], isError: true };
}

/** The caller's local today, from their profile timezone (the same rule the DB uses). */
async function today(db: Db): Promise<{ date: string; timeZone: string }> {
  const { data, error } = await db.from('profiles').select('timezone').maybeSingle();
  if (error) throw new Error('Could not read your profile.');
  const timeZone = data?.timezone || 'UTC';
  return { date: localToday(new Date(), timeZone), timeZone };
}

function buildServer(db: Db): McpServer {
  const server = new McpServer({ name: 'groo', version: '1.0.0' });

  server.registerTool(
    'list_habits',
    {
      title: 'List today\'s habits',
      description:
        "Lists the person's active Groo habits for their local today, with today's progress. " +
        'Each habit has a daily target (for example Prayer = 5); `count` is how many are logged ' +
        'today and `done` is true when the target is reached. Use the `id` with log_habit.',
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async () => {
      const { date } = await today(db);
      const [habits, checkIns] = await Promise.all([
        db
          .from('habits')
          .select('id, name, icon, daily_target, created_at')
          .is('archived_at', null)
          .order('created_at'),
        db.from('check_ins').select('habit_id, count').eq('local_date', date),
      ]);
      if (habits.error || checkIns.error) return fail('Could not load your habits. Try again.');
      const counts = new Map<string, number>(
        (checkIns.data ?? []).map((c: { habit_id: string; count: number }) => [c.habit_id, c.count]),
      );
      return json({
        date,
        habits: (habits.data ?? []).map(
          (h: { id: string; name: string; icon: string; daily_target: number }) => {
            const count = counts.get(h.id) ?? 0;
            return {
              id: h.id,
              name: h.name,
              icon: h.icon,
              target: h.daily_target,
              count,
              done: count >= h.daily_target,
            };
          },
        ),
      });
    },
  );

  server.registerTool(
    'log_habit',
    {
      title: 'Log a habit',
      description:
        'Logs one more of a habit for the person\'s local today (+1, like one tap in the app). ' +
        'It never goes past the daily target: when the habit is already full it changes nothing ' +
        'and returns done = true. Get habit ids from list_habits. Only call this when the person ' +
        'says they did it.',
      inputSchema: z.object({
        habit_id: z.string().uuid().describe('The habit id from list_habits.'),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    async ({ habit_id }) => {
      const habit = await db
        .from('habits')
        .select('id, daily_target')
        .eq('id', habit_id)
        .is('archived_at', null)
        .maybeSingle();
      if (habit.error) return fail('Could not load that habit. Try again.');
      if (!habit.data) return fail('Habit not found. Call list_habits to get the current ids.');
      const target: number = habit.data.daily_target;
      const { date } = await today(db);

      // Optimistic retry: another device may log at the same moment.
      for (let attempt = 0; attempt < 3; attempt++) {
        const current = await db
          .from('check_ins')
          .select('count')
          .eq('habit_id', habit_id)
          .eq('local_date', date)
          .maybeSingle();
        if (current.error) return fail('Could not read today\'s log. Try again.');
        const count: number = current.data?.count ?? 0;
        const next = nextLogCount(count, target);
        if (next === null) {
          return json({ count, target, done: true, note: 'Already done for today. Nothing changed.' });
        }
        if (!current.data) {
          const ins = await db.from('check_ins').insert({ habit_id, local_date: date, count: next });
          if (!ins.error) return json({ count: next, target, done: next >= target });
          if (ins.error.code !== '23505') return fail('Could not log the habit. Try again.');
        } else {
          const upd = await db
            .from('check_ins')
            .update({ count: next })
            .eq('habit_id', habit_id)
            .eq('local_date', date)
            .eq('count', count)
            .select('count');
          if (upd.error) return fail('Could not log the habit. Try again.');
          if ((upd.data ?? []).length === 1) return json({ count: next, target, done: next >= target });
        }
      }
      return fail('The habit changed at the same time. Call list_habits and try again.');
    },
  );

  server.registerTool(
    'list_tasks',
    {
      title: 'List tasks',
      description:
        "Lists the person's private Groo tasks (a simple to-do list, no times). " +
        '`today`: tasks due today or earlier that are still open. `upcoming`: open tasks with a day ' +
        'after today. `later`: open tasks with no day (the backlog). With include_done = true, tasks ' +
        'of that list done recently are added after the open ones (for today: done today).',
      inputSchema: z.object({
        when: z.enum(['today', 'upcoming', 'later']).describe('Which list to show.'),
        include_done: z.boolean().optional().describe('Also list recently done tasks. Default false.'),
      }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ when, include_done }) => {
      const { date, timeZone } = await today(db);
      // Filter in SQL, so old done tasks never push open ones past the row limit:
      // the right list's days, open tasks always, done ones only when asked and recent.
      let query = db.from('tasks').select(TASK_COLUMNS);
      if (when === 'later') query = query.is('due_date', null);
      else if (when === 'today') query = query.lte('due_date', date);
      else query = query.gt('due_date', date);
      query = include_done
        ? query.or(`done_at.is.null,done_at.gte.${doneSince(new Date()).toISOString()}`)
        : query.is('done_at', null);
      const { data, error } = await query
        .order('done_at', { ascending: false, nullsFirst: true })
        .order('created_at')
        .limit(500);
      if (error) return fail('Could not load your tasks. Try again.');
      return json({ date, when, tasks: pickTasks(data as TaskRow[], when, date, timeZone, !!include_done) });
    },
  );

  server.registerTool(
    'add_task',
    {
      title: 'Add a task',
      description:
        'Adds a task to the person\'s private Groo to-do list. Without due_on it goes to "Later" ' +
        '(no day). With due_on (YYYY-MM-DD, today or later in their timezone) it shows on that day. ' +
        'Title: 1-120 characters. Tasks have no time of day.',
      inputSchema: z.object({
        title: z.string().describe('What to do, 1-120 characters.'),
        due_on: z
          .string()
          .optional()
          .describe('The day as YYYY-MM-DD (today or later). Leave out for "Later".'),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    async ({ title, due_on }) => {
      const t = cleanTitle(title);
      if (!t.ok) return fail(t.error);
      const { date } = await today(db);
      const due = checkDueOn(due_on, date);
      if (!due.ok) return fail(due.error);
      const { data, error } = await db
        .from('tasks')
        .insert({ title: t.title, due_date: due.due })
        .select(TASK_COLUMNS)
        .single();
      if (error) return fail('Could not add the task. Try again.');
      return json(toTaskOut(data as TaskRow));
    },
  );

  server.registerTool(
    'complete_task',
    {
      title: 'Complete a task',
      description:
        'Marks a task as done (done = true, the default) or opens it again (done = false). ' +
        'Get task ids from list_tasks.',
      inputSchema: z.object({
        task_id: z.string().uuid().describe('The task id from list_tasks or add_task.'),
        done: z.boolean().optional().describe('true = done (default), false = not done again.'),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async ({ task_id, done }) => {
      const { data, error } = await db
        .from('tasks')
        .update({ done_at: done === false ? null : new Date().toISOString() })
        .eq('id', task_id)
        .select(TASK_COLUMNS);
      if (error) return fail('Could not update the task. Try again.');
      if (!data || data.length === 0) return fail('Task not found. Call list_tasks to get the current ids.');
      return json(toTaskOut(data[0] as TaskRow));
    },
  );

  return server;
}

Deno.serve(
  pipeline([withOAuthProtectedResource(), withSupabase({ auth: 'user' })], async (req, ctx) => {
    // Only OAuth-issued tokens (they carry client_id). The app's own session tokens are refused,
    // so a leaked app token can't be used here, and the DB's client_id rules always apply.
    const claims = ctx.jwtClaims as Record<string, unknown> | null;
    if (!claims || typeof claims.client_id !== 'string' || claims.client_id === '') {
      return Response.json(
        { error: 'invalid_token', error_description: 'Connect Groo through OAuth to use this server.' },
        { status: 401 },
      );
    }
    const db: Db = ctx.supabase;
    const handler = createMcpHandler(() => buildServer(db), {
      onerror: (error: Error) => console.error('groo-mcp request failed', error),
    });
    return handler.fetch(req);
  }),
);

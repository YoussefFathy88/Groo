// send-reminders: the morning reminder (2026-11-29, D3A + S1A/S2A/S5A, docs/server-plan.md)
// and task reminders (2026-12-01, 2A: one push per task at its day + time).
// Called every 15 minutes by pg_cron through pg_net (private.invoke_send_reminders), with a
// shared secret. Not reachable by app users: verify_jwt is off, the secret is the gate.
//
// Env (function secrets; local: supabase/functions/.env, gitignored):
//   REMINDERS_SECRET, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT (mailto: or https:)
//   SUPABASE_URL and the admin key are set by Supabase itself (key choice: ../_shared/serviceKey.ts).
//   The admin key is used only here, on the server; it never reaches the app.
//
// Body: {} for a real run. {"dryRun": true} builds and encrypts every push but sends nothing,
// changes nothing, and returns the previews (for local testing).

import { createClient } from 'npm:@supabase/supabase-js@2.117.3';
import { pickServiceKey } from '../_shared/serviceKey.ts';
import webpush from 'npm:web-push@3.6.7';

import { isPushEndpoint } from './endpoint.ts';
import { buildReminder, buildTaskReminder, type DueHabit, type DueTask, type ReminderMessage } from './message.ts';

type Subscription = { endpoint: string; p256dh: string; auth: string };
type DueRow = {
  user_id: string;
  locale: string;
  local_date: string;
  habits: DueHabit[];
  tasks: DueTask[];
  subscriptions: Subscription[] | null;
};
type DueTaskReminder = {
  task_id: string;
  user_id: string;
  locale: string;
  title: string;
  category_key: string | null;
  category_name: string | null;
  subscriptions: Subscription[] | null;
};
type PushError = { statusCode?: number };

const env = (name: string) => Deno.env.get(name) ?? '';
const SECRET = env('REMINDERS_SECRET');
const TTL_SECONDS = 4 * 60 * 60; // a morning reminder is useless after a few hours
const TASK_TTL_SECONDS = 2 * 60 * 60; // a task reminder is for that moment
const PARALLEL = 10;

let vapidReady = false;
function setupVapid(): boolean {
  if (vapidReady) return true;
  try {
    webpush.setVapidDetails(env('VAPID_SUBJECT'), env('VAPID_PUBLIC_KEY'), env('VAPID_PRIVATE_KEY'));
    vapidReady = true;
  } catch (e) {
    console.error('VAPID keys missing or invalid', String((e as Error).message ?? e));
  }
  return vapidReady;
}

/** Constant-time compare, so the secret cannot be guessed byte by byte from timings. */
function sameSecret(given: string, expected: string): boolean {
  const a = new TextEncoder().encode(given);
  const b = new TextEncoder().encode(expected);
  let diff = a.length ^ b.length;
  for (let i = 0; i < b.length; i++) diff |= (a[i] ?? 0) ^ b[i];
  return diff === 0 && b.length > 0;
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

/** Run `work` over `items`, at most `limit` at a time. */
async function eachLimited<T>(items: readonly T[], limit: number, work: (item: T) => Promise<void>) {
  let next = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) await work(items[next++]);
  });
  await Promise.all(runners);
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'method not allowed' });
  if (!sameSecret(req.headers.get('x-reminders-secret') ?? '', SECRET)) {
    return json(401, { error: 'unauthorized' });
  }
  if (!setupVapid()) return json(500, { error: 'push keys not configured' });
  const input = await req.json().catch(() => ({}));
  const dryRun = input?.dryRun === true;

  const db = createClient(env('SUPABASE_URL'), pickServiceKey((n) => Deno.env.get(n)), {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data, error } = await db.rpc('reminders_due');
  if (error) {
    console.error('reminders_due failed', error.code, error.message);
    return json(500, { error: 'could not load due reminders' });
  }
  const due = (data ?? []) as DueRow[];

  const stats = { due: due.length, sent: 0, nothingToDo: 0, removed: 0, failed: 0, badEndpoint: 0 };
  const taskStats = { due: 0, sent: 0, removed: 0, failed: 0, badEndpoint: 0 };
  const done: string[] = []; // users to mark as reminded today
  const previews: unknown[] = [];

  /**
   * Send one payload to every device of a user. True when no retry is needed (at least one
   * device accepted it, or a device turned out to be gone). Only transient failures on every
   * device return false, so the next run (inside the 2-hour window) tries again.
   */
  const sendToDevices = async (
    subs: Subscription[] | null,
    message: ReminderMessage,
    options: { TTL: number; urgency: 'normal'; topic: string },
    counts: { sent: number; removed: number; failed: number; badEndpoint: number },
    preview: Record<string, unknown>,
  ): Promise<boolean> => {
    const payload = JSON.stringify(message);
    let settled = false;
    for (const sub of subs ?? []) {
      // The DB only accepts known push services; check again so a bad row never gets a POST.
      if (!isPushEndpoint(sub.endpoint)) {
        counts.badEndpoint++;
        if (!dryRun) await db.from('push_subscriptions').delete().eq('endpoint', sub.endpoint);
        continue;
      }
      const target = { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } };

      if (dryRun) {
        try {
          const details = webpush.generateRequestDetails(target, payload, options);
          previews.push({
            ...preview,
            message,
            request: {
              method: details.method,
              endpointHost: new URL(details.endpoint).host,
              headers: Object.keys(details.headers),
              encryptedBytes: details.body?.length ?? 0,
            },
          });
        } catch (e) {
          previews.push({ ...preview, message, error: String((e as Error).message ?? e) });
        }
        continue;
      }

      try {
        await webpush.sendNotification(target, payload, options);
        counts.sent++;
        settled = true;
        await db.from('push_subscriptions').update({ last_ok_at: new Date().toISOString() }).eq('endpoint', sub.endpoint);
      } catch (e) {
        const status = (e as PushError).statusCode;
        if (status === 404 || status === 410) {
          // The browser unsubscribed or the push service dropped it: forget this device.
          await db.from('push_subscriptions').delete().eq('endpoint', sub.endpoint);
          counts.removed++;
          settled = true;
        } else {
          counts.failed++;
          console.error('push failed', status ?? 'no status');
        }
      }
    }
    return settled;
  };

  // 1. Morning reminders.
  await eachLimited(due, PARALLEL, async (user) => {
    const message = buildReminder(user.locale, user.habits ?? [], user.tasks ?? []);
    if (!message) {
      stats.nothingToDo++;
      done.push(user.user_id); // all done already: no push, and no retry later today
      return;
    }
    const options = { TTL: TTL_SECONDS, urgency: 'normal' as const, topic: 'daily-reminder' };
    const preview = { kind: 'daily', user_id: user.user_id, local_date: user.local_date };
    if (await sendToDevices(user.subscriptions, message, options, stats, preview)) done.push(user.user_id);
  });

  if (!dryRun && done.length > 0) {
    const { error: markError } = await db.rpc('mark_reminded', { p_user_ids: done });
    if (markError) console.error('mark_reminded failed', markError.code, markError.message);
  }

  // 2. Task reminders (2A): one push per task, whether or not the morning reminder is on.
  const { data: taskData, error: taskError } = await db.rpc('task_reminders_due');
  if (taskError) {
    console.error('task_reminders_due failed', taskError.code, taskError.message);
  } else {
    const dueTasks = (taskData ?? []) as DueTaskReminder[];
    taskStats.due = dueTasks.length;
    const sentTasks: string[] = [];
    await eachLimited(dueTasks, PARALLEL, async (task) => {
      const message = buildTaskReminder(task.locale, task.task_id, task.title, {
        key: task.category_key,
        name: task.category_name,
      });
      // Topic: max 32 URL-safe chars; the uuid without dashes is exactly 32 hex digits.
      const options = { TTL: TASK_TTL_SECONDS, urgency: 'normal' as const, topic: task.task_id.replace(/-/g, '') };
      const preview = { kind: 'task', user_id: task.user_id, task_id: task.task_id };
      if (await sendToDevices(task.subscriptions, message, options, taskStats, preview)) sentTasks.push(task.task_id);
    });
    if (!dryRun && sentTasks.length > 0) {
      const { error: markError } = await db.rpc('mark_task_reminded', { p_task_ids: sentTasks });
      if (markError) console.error('mark_task_reminded failed', markError.code, markError.message);
    }
  }

  return json(200, dryRun ? { dryRun, ...stats, tasks: taskStats, previews } : { ...stats, tasks: taskStats });
});

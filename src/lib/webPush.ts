// Web push for the morning reminder and task reminders (web only; native shows nothing for now).
// The service worker is public/sw.js. Pushes come from supabase/functions/send-reminders.

import { Platform } from 'react-native';

import { base64UrlToBytes, pushSupport } from './reminders';
import { supabase } from './supabase';

const VAPID_PUBLIC_KEY = process.env.EXPO_PUBLIC_VAPID_PUBLIC_KEY ?? '';

export type Support = 'supported' | 'needsHomeScreen' | 'unsupported';

/** What this device can do. Native, the static export (no window) and a missing key: unsupported. */
export function currentPushSupport(): Support {
  if (Platform.OS !== 'web' || typeof window === 'undefined' || !VAPID_PUBLIC_KEY)
    return 'unsupported';
  const nav = window.navigator;
  const isIOS =
    /iPad|iPhone|iPod/.test(nav.userAgent) ||
    (nav.platform === 'MacIntel' && nav.maxTouchPoints > 1);
  const isStandalone =
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (nav as Navigator & { standalone?: boolean }).standalone === true;
  return pushSupport({
    hasServiceWorker: 'serviceWorker' in nav,
    hasPushManager: 'PushManager' in window,
    hasNotification: 'Notification' in window,
    isIOS,
    isStandalone,
  });
}

export type SubscribeResult = 'ok' | 'blocked' | 'failed';

/** Wait for a promise, but give up after `ms` (a browser prompt nobody answers never resolves). */
export async function withTimeout<T>(work: Promise<T>, ms: number): Promise<T | 'timeout'> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<'timeout'>((resolve) => {
    timer = setTimeout(() => resolve('timeout'), ms);
  });
  try {
    return await Promise.race([work, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Ask for notification permission (call straight from the tap), then subscribe this browser
 * and save it. A fresh subscription every time, so a browser shared by two accounts never
 * keeps sending one person's reminders to the other.
 */
export async function subscribeThisDevice(): Promise<SubscribeResult> {
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return 'blocked';
  try {
    await navigator.serviceWorker.register('/sw.js');
    const registration = await navigator.serviceWorker.ready;
    const old = await registration.pushManager.getSubscription();
    if (old) {
      await supabase.from('push_subscriptions').delete().eq('endpoint', old.endpoint);
      await old.unsubscribe();
    }
    const sub = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: base64UrlToBytes(VAPID_PUBLIC_KEY),
    });
    const keys = sub.toJSON().keys ?? {};
    if (!keys.p256dh || !keys.auth) throw new Error('subscription without keys');
    // The RPC checks the push service host, the 5-device cap, and moves an endpoint another
    // account saved on this browser to this account.
    const { error } = await supabase.rpc('register_push_subscription', {
      p_endpoint: sub.endpoint,
      p_p256dh: keys.p256dh,
      p_auth: keys.auth,
    });
    if (error) {
      await sub.unsubscribe().catch(() => {});
      throw error;
    }
    return 'ok';
  } catch {
    return 'failed';
  }
}

/**
 * Task reminders (2A): make sure this browser gets pushes, without a fresh subscription when it
 * already has a saved one for this account. Asks for permission (call straight from the tap:
 * when permission was never asked, nothing is awaited before the browser prompt).
 */
export async function ensureThisDevice(): Promise<SubscribeResult> {
  if (Notification.permission === 'denied') return 'blocked';
  if (Notification.permission === 'granted') {
    try {
      const registration = await navigator.serviceWorker.getRegistration('/');
      const sub = await registration?.pushManager.getSubscription();
      if (sub) {
        // RLS: only rows of the signed-in account are visible, so a browser saved by another
        // account subscribes again (and moves to this account).
        const { data, error } = await supabase
          .from('push_subscriptions')
          .select('id')
          .eq('endpoint', sub.endpoint)
          .limit(1);
        if (!error && data.length > 0) return 'ok';
      }
    } catch {
      // Fall through to a fresh subscription.
    }
  }
  return subscribeThisDevice();
}

/**
 * Does the user still have a task reminder ahead (open task, a day from today on)? Then turning
 * the morning reminder off keeps the devices, so task reminders keep coming.
 */
export async function hasPendingTaskReminders(userId: string, today: string): Promise<boolean> {
  const { data, error } = await supabase
    .from('tasks')
    .select('id')
    .eq('user_id', userId)
    .not('remind_at', 'is', null)
    .is('done_at', null)
    .is('reminder_sent_at', null)
    .gte('due_date', today)
    .limit(1);
  if (error) throw error;
  return data.length > 0;
}

/** Turn reminders off everywhere: forget all of this user's devices and this browser's push. */
export async function unsubscribeAllDevices(userId: string): Promise<void> {
  const { error } = await supabase.from('push_subscriptions').delete().eq('user_id', userId);
  if (error) throw error;
  await unsubscribeBrowser();
}

/** Before sign-out: forget this browser only (best effort, never blocks signing out for long). */
export async function forgetThisDevice(): Promise<void> {
  if (currentPushSupport() !== 'supported') return;
  const work = (async () => {
    const registration = await navigator.serviceWorker.getRegistration('/');
    const sub = await registration?.pushManager.getSubscription();
    if (!sub) return;
    await supabase.from('push_subscriptions').delete().eq('endpoint', sub.endpoint);
    await sub.unsubscribe();
  })().catch(() => {});
  await Promise.race([work, new Promise((resolve) => setTimeout(resolve, 2000))]);
}

async function unsubscribeBrowser() {
  if (currentPushSupport() !== 'supported') return;
  try {
    const registration = await navigator.serviceWorker.getRegistration('/');
    const sub = await registration?.pushManager.getSubscription();
    await sub?.unsubscribe();
  } catch {
    // The row is gone already, so no push reaches this browser anyway.
  }
}

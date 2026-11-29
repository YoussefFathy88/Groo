// Pure rules for the morning reminder (2026-11-29, D3A + S5A). No React, no network.
// The time is a local wall-clock time in 15-minute steps, stored as profiles.reminder_time.

import { formatNumber, type Language } from '@/i18n/language';

export const STEP_MINUTES = 15;
export const DAY_MINUTES = 24 * 60;
/** First pick when the reminder is turned on: a calm morning time. */
export const DEFAULT_MINUTES = 8 * 60;

/** Snap any minute of the day down to its 15-minute slot (07:29 -> 07:15), wrapping the day. */
export function toSlot(minutes: number): number {
  const m = ((Math.floor(minutes) % DAY_MINUTES) + DAY_MINUTES) % DAY_MINUTES;
  return m - (m % STEP_MINUTES);
}

/** One step earlier or later (-1 / +1), wrapping around midnight. */
export function stepSlot(minutes: number, steps: number): number {
  return toSlot(toSlot(minutes) + steps * STEP_MINUTES);
}

/** "07:30" or "07:30:00" (Postgres time) -> 450. Anything else -> null. */
export function parseDbTime(value: string | null | undefined): number | null {
  if (!value) return null;
  const match = /^(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(value);
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (h > 23 || m > 59) return null;
  return toSlot(h * 60 + m);
}

/** 450 -> "07:30" (what the DB column takes). Always on a slot. */
export function toDbTime(minutes: number): string {
  const m = toSlot(minutes);
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

/** 12-hour clock for people: "7:30 AM" / "٧:٣٠ ص". */
export function formatSlot(minutes: number, language: Language): string {
  const m = toSlot(minutes);
  const h24 = Math.floor(m / 60);
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  const min = formatNumber(m % 60, language).padStart(2, formatNumber(0, language));
  const pm = h24 >= 12;
  const suffix = language === 'ar' ? (pm ? 'م' : 'ص') : pm ? 'PM' : 'AM';
  return `${formatNumber(h12, language)}:${min} ${suffix}`;
}

export type PushEnv = {
  hasServiceWorker: boolean;
  hasPushManager: boolean;
  hasNotification: boolean;
  isIOS: boolean;
  isStandalone: boolean;
};

/**
 * Can this browser get reminders? iPhone/iPad Safari only gets web push from a home-screen
 * app, so it shows a one-line hint instead of the switch.
 */
export function pushSupport(e: PushEnv): 'supported' | 'needsHomeScreen' | 'unsupported' {
  if (e.hasServiceWorker && e.hasPushManager && e.hasNotification) return 'supported';
  if (e.isIOS && !e.isStandalone) return 'needsHomeScreen';
  return 'unsupported';
}

/** VAPID public key (base64url) -> bytes for pushManager.subscribe. */
export function base64UrlToBytes(value: string): Uint8Array<ArrayBuffer> {
  const padded = value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (value.length % 4)) % 4);
  const raw = atob(padded);
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

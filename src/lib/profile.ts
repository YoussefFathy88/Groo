// Pure helpers for the profile: name checks, avatar keys, saved-language choice. No React.
import { pickLanguage, type Language } from '@/i18n/language';

export const NAME_MAX = 30;

export type NameCheck = { ok: true; name: string } | { ok: false; reason: 'empty' | 'tooLong' };

/** Display name rules: trimmed, 1-30 characters (DB allows 40). Counts characters, not UTF-16 units. */
export function validateDisplayName(raw: string): NameCheck {
  const name = raw.trim().replace(/\s+/g, ' ');
  if (name.length === 0) return { ok: false, reason: 'empty' };
  if ([...name].length > NAME_MAX) return { ok: false, reason: 'tooLong' };
  return { ok: true, name };
}

/** Saved choice beats the phone language (decided 2026-11-26). Unknown saved values are ignored. */
export function resolveLanguage(saved: string | null | undefined, phoneCode: string | null | undefined): Language {
  if (saved === 'ar' || saved === 'en') return saved;
  return pickLanguage(phoneCode);
}

/** The avatar key if it is one of the known keys, otherwise null (show the initial instead). */
export function validAvatarKey(key: string | null | undefined, known: readonly string[]): string | null {
  return key && known.includes(key) ? key : null;
}

/** First letter to show on the default avatar. Falls back to the email, then "?". */
export function initialOf(name: string | null | undefined, email?: string | null): string {
  const source = (name?.trim() || email?.trim() || '').replace(/^[^\p{L}\p{N}]+/u, '');
  const first = [...source][0];
  return first ? first.toLocaleUpperCase() : '?';
}

const PALETTE = ['#15A655', '#EE9603', '#5199E4', '#E5588A', '#8A63D2', '#1FA7A0'] as const;

/** A stable brand color for the default avatar, from the name. */
export function colorForName(name: string | null | undefined): string {
  let hash = 0;
  for (const ch of name ?? '') hash = (hash * 31 + (ch.codePointAt(0) ?? 0)) >>> 0;
  return PALETTE[hash % PALETTE.length]!;
}

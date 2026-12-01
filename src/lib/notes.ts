// Notes (2026-12-01, 1A): one optional plain-text note on each task and each habit. Private.
// Pure rules only: no React, no network.

export const NOTE_MAX = 2000;

export type NoteCheck = { ok: true; note: string | null } | { ok: false; reason: 'tooLong' };

/**
 * Trim a typed note (line breaks inside stay). Empty = no note (null).
 * Over 2000 characters is refused (the DB refuses it too).
 */
export function cleanNote(raw: string | null | undefined): NoteCheck {
  const note = (raw ?? '').replace(/\r\n?/g, '\n').trim();
  if (note.length === 0) return { ok: true, note: null };
  if (note.length > NOTE_MAX) return { ok: false, reason: 'tooLong' };
  return { ok: true, note };
}

/** True when saving `raw` would change the stored note (compares the cleaned text). */
export function noteChanged(raw: string, saved: string | null): boolean {
  const check = cleanNote(raw);
  return check.ok && check.note !== (saved ?? null);
}

/** The direction for a note's text, so Arabic and English notes read naturally either way. */
export function noteDirection(lang: string): 'rtl' | 'ltr' {
  return lang === 'ar' ? 'rtl' : 'ltr';
}

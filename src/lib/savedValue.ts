// A value kept across sign-in (invite code, next path) that goes stale after an hour, so an old
// link never fires days later. Stored as JSON {value, savedAt}. Pure, no storage access here.

export const SAVED_MAX_AGE_MS = 60 * 60 * 1000;

export function packSaved(value: string, now: number = Date.now()): string {
  return JSON.stringify({ value, savedAt: now });
}

/** The value if it is well-formed and younger than `maxAgeMs`, else null. */
export function unpackSaved(
  raw: string | null | undefined,
  now: number = Date.now(),
  maxAgeMs: number = SAVED_MAX_AGE_MS,
): string | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return null;
    const { value, savedAt } = parsed as { value?: unknown; savedAt?: unknown };
    if (typeof value !== 'string' || typeof savedAt !== 'number') return null;
    const age = now - savedAt;
    return age >= 0 && age <= maxAgeMs ? value : null;
  } catch {
    return null;
  }
}

// Waitlist calls to the Edge Function `join-waitlist` (the DB itself is closed to the app).
import { FunctionsFetchError, FunctionsHttpError } from '@supabase/supabase-js';

import { supabase } from '@/lib/supabase';
import type { Language } from '@/i18n';

import { confirmStatus, type ConfirmStatus } from './waitlist';

export type JoinFailure = { status: number | null; network?: boolean };

function failureOf(error: unknown): JoinFailure {
  if (error instanceof FunctionsHttpError)
    return { status: (error.context as Response | undefined)?.status ?? null };
  if (error instanceof FunctionsFetchError) return { status: null, network: true };
  return { status: null };
}

/** Ask to join. On success the person gets a confirmation email (or nothing, if already confirmed). */
export async function joinWaitlist(
  email: string,
  locale: Language,
  turnstileToken: string,
): Promise<JoinFailure | null> {
  const { error } = await supabase.functions.invoke('join-waitlist', {
    body: { action: 'join', email, locale, turnstileToken },
  });
  return error ? failureOf(error) : null;
}

/** Confirm the link's token. */
export async function confirmWaitlist(token: string): Promise<ConfirmStatus> {
  const { data, error } = await supabase.functions.invoke('join-waitlist', {
    body: { action: 'confirm', confirmToken: token },
  });
  return error ? 'error' : confirmStatus(data);
}

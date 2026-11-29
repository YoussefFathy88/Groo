// Morning reminder text (2026-11-29, D3A). Pure: no Deno, no network, so jest tests it too
// (src/lib/reminderMessage.test.ts). Egyptian Arabic + casual English, short, never pushy.

export type DueHabit = { name: string; icon: string; count: number; target: number };
export type DueTask = { title: string; due_date: string };
export type ReminderMessage = { title: string; body: string; url: string; tag: string; lang: 'ar' | 'en' };

const num = (n: number, lang: 'ar' | 'en') =>
  new Intl.NumberFormat(lang === 'ar' ? 'ar-EG' : 'en-US').format(n);

/** Arabic counted nouns: 1 = singular + "واحدة", 2 = dual, 3-10 = plural, 11+ = singular. */
function arCount(n: number, one: string, two: string, few: string): string {
  if (n === 1) return `${one} واحدة`;
  if (n === 2) return two;
  if (n <= 10) return `${num(n, 'ar')} ${few}`;
  return `${num(n, 'ar')} ${one}`;
}

function arBody(habits: number, tasks: number): string {
  const parts: string[] = [];
  if (habits > 0) parts.push(arCount(habits, 'عادة', 'عادتين', 'عادات'));
  if (tasks > 0) parts.push(arCount(tasks, 'مهمة', 'مهمتين', 'مهام'));
  // "و" sticks to the next word in Arabic: "٣ عادات و٢ مهام".
  return `عندك ${parts.join(' و')} النهارده. يلا بينا!`;
}

function enBody(habits: number, tasks: number): string {
  const parts: string[] = [];
  if (habits > 0) parts.push(`${num(habits, 'en')} ${habits === 1 ? 'habit' : 'habits'}`);
  if (tasks > 0) parts.push(`${num(tasks, 'en')} ${tasks === 1 ? 'task' : 'tasks'}`);
  return `${parts.join(' and ')} today. Small steps, let's go!`;
}

/** The notification for one user, or null when there is nothing left to do today (no push). */
export function buildReminder(
  locale: string | null | undefined,
  habits: readonly DueHabit[],
  tasks: readonly DueTask[],
): ReminderMessage | null {
  if (habits.length === 0 && tasks.length === 0) return null;
  const lang = locale === 'en' ? 'en' : 'ar';
  return {
    lang,
    title: lang === 'ar' ? 'صباح الفل!' : 'Good morning!',
    body: lang === 'ar' ? arBody(habits.length, tasks.length) : enBody(habits.length, tasks.length),
    url: '/',
    tag: 'groo-daily-reminder', // a newer reminder replaces an unread older one
  };
}

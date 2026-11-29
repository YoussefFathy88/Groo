// The push text lives with the Edge Function (supabase/functions/send-reminders/message.ts);
// it is plain TypeScript, so jest checks it here.
import { buildReminder, type DueHabit, type DueTask } from '../../supabase/functions/send-reminders/message';

const habit = (name: string): DueHabit => ({ name, icon: 'star', count: 0, target: 1 });
const task = (title: string): DueTask => ({ title, due_date: '2026-11-29' });
const habits = (n: number) => Array.from({ length: n }, (_, i) => habit(`h${i}`));
const tasks = (n: number) => Array.from({ length: n }, (_, i) => task(`t${i}`));

describe('buildReminder', () => {
  it('sends nothing when the day is already done', () => {
    expect(buildReminder('en', [], [])).toBeNull();
    expect(buildReminder('ar', [], [])).toBeNull();
  });

  it('writes casual English with counts', () => {
    expect(buildReminder('en', habits(3), tasks(2))?.body).toBe("3 habits and 2 tasks today. Small steps, let's go!");
    expect(buildReminder('en', habits(1), [])?.body).toBe("1 habit today. Small steps, let's go!");
    expect(buildReminder('en', [], tasks(1))?.body).toBe("1 task today. Small steps, let's go!");
    expect(buildReminder('en', habits(1), tasks(1))?.title).toBe('Good morning!');
  });

  it('writes Egyptian Arabic with Arabic counting rules', () => {
    expect(buildReminder('ar', habits(3), tasks(2))?.body).toBe('عندك ٣ عادات ومهمتين النهارده. يلا بينا!');
    expect(buildReminder('ar', habits(1), [])?.body).toBe('عندك عادة واحدة النهارده. يلا بينا!');
    expect(buildReminder('ar', habits(2), [])?.body).toBe('عندك عادتين النهارده. يلا بينا!');
    expect(buildReminder('ar', habits(11), tasks(1))?.body).toBe('عندك ١١ عادة ومهمة واحدة النهارده. يلا بينا!');
    expect(buildReminder('ar', [], tasks(5))?.body).toBe('عندك ٥ مهام النهارده. يلا بينا!');
    expect(buildReminder('ar', habits(1), [])?.title).toBe('صباح الفل!');
  });

  it('falls back to Arabic for an unknown locale and opens the app at /', () => {
    const msg = buildReminder(null, habits(1), []);
    expect(msg?.lang).toBe('ar');
    expect(msg?.url).toBe('/');
    expect(msg?.tag).toBe('groo-daily-reminder');
  });
});

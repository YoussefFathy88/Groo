// The push text lives with the Edge Function (supabase/functions/send-reminders/message.ts);
// it is plain TypeScript, so jest checks it here.
import {
  buildReminder,
  buildTaskReminder,
  shortTitle,
  type DueHabit,
  type DueTask,
} from '../../supabase/functions/send-reminders/message';

describe('buildTaskReminder', () => {
  const id = '11111111-2222-3333-4444-555555555555';

  it('uses the task text as the title and opens the Tasks tab', () => {
    expect(buildTaskReminder('en', id, 'Call mama')).toEqual({
      lang: 'en',
      title: 'Call mama',
      body: "Here's your task reminder. You've got this!",
      url: '/tasks',
      tag: `groo-task-${id}`,
    });
  });

  it('speaks Egyptian Arabic by default', () => {
    const m = buildTaskReminder(null, id, 'اتصل بماما');
    expect(m.lang).toBe('ar');
    expect(m.body).toBe('فكّرتك بالمهمة دي. يلا نخلّصها!');
  });

  it('starts the body with the category: defaults follow the language, renamed keep theirs', () => {
    expect(buildTaskReminder('en', id, 'Report', { key: 'work', name: null }).body).toBe(
      "Work · Here's your task reminder. You've got this!",
    );
    expect(buildTaskReminder('ar', id, 'تقرير', { key: 'work', name: null }).body).toBe(
      'شغل · فكّرتك بالمهمة دي. يلا نخلّصها!',
    );
    expect(buildTaskReminder('en', id, 'x', { key: 'family', name: 'Home' }).body).toMatch(/^Home · /);
    expect(buildTaskReminder('en', id, 'x', { key: null, name: 'Gym' }).body).toMatch(/^Gym · /);
    const plain = "Here's your task reminder. You've got this!";
    expect(buildTaskReminder('en', id, 'x', { key: null, name: null }).body).toBe(plain);
    expect(buildTaskReminder('en', id, 'x', null).body).toBe(plain);
  });

  it('gives each task its own tag, so reminders never replace each other', () => {
    expect(buildTaskReminder('en', 'a', 'x').tag).not.toBe(buildTaskReminder('en', 'b', 'x').tag);
  });

  it('trims long titles to 80 characters without splitting an emoji', () => {
    const t = shortTitle('a'.repeat(79) + '💪💪');
    expect(Array.from(t)).toHaveLength(80);
    expect(t.endsWith('…')).toBe(true);
    expect(shortTitle('  short  ')).toBe('short');
    expect(Array.from(shortTitle('b'.repeat(80)))).toHaveLength(80);
    expect(buildTaskReminder('en', id, 'c'.repeat(120)).title).toHaveLength(80);
  });
});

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
    expect(buildReminder('en', habits(3), tasks(2))?.body).toBe(
      "3 habits and 2 tasks today. Small steps, let's go!",
    );
    expect(buildReminder('en', habits(1), [])?.body).toBe("1 habit today. Small steps, let's go!");
    expect(buildReminder('en', [], tasks(1))?.body).toBe("1 task today. Small steps, let's go!");
    expect(buildReminder('en', habits(1), tasks(1))?.title).toBe('Good morning!');
  });

  it('writes Egyptian Arabic with Arabic counting rules', () => {
    expect(buildReminder('ar', habits(3), tasks(2))?.body).toBe(
      'عندك ٣ عادات ومهمتين النهارده. يلا بينا!',
    );
    expect(buildReminder('ar', habits(1), [])?.body).toBe('عندك عادة واحدة النهارده. يلا بينا!');
    expect(buildReminder('ar', habits(2), [])?.body).toBe('عندك عادتين النهارده. يلا بينا!');
    expect(buildReminder('ar', habits(11), tasks(1))?.body).toBe(
      'عندك ١١ عادة ومهمة واحدة النهارده. يلا بينا!',
    );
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

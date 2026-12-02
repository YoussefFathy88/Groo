import {
  categoryName,
  cleanCategoryName,
  groupByCategory,
  groupTodayTasks,
  nextColor,
  parseDayFolded,
  parseFolded,
  saveDayFolded,
  patchCategory,
  sectionKey,
  sortCategories,
  type TaskCategory,
  toggleFolded,
  uncategorize,
  usesCategories,
  withCategory,
  withoutCategory,
} from './taskCategories';
import type { Task } from './tasks';

let seq = 0;
function task(p: Partial<Task> = {}): Task {
  seq += 1;
  return {
    id: `t${seq}`,
    title: `Task ${seq}`,
    due_date: null,
    done_at: null,
    note: null,
    remind_at: null,
    category_id: null,
    created_at: `2026-11-01T10:00:${String(seq % 60).padStart(2, '0')}.000Z`,
    ...p,
  };
}

const cat = (id: string, p: Partial<TaskCategory> = {}): TaskCategory => ({
  id,
  key: null,
  name: id,
  color: 'green',
  created_at: '2026-12-01T10:00:00.000Z',
  ...p,
});
const work = cat('w', { key: 'work', name: null, color: 'blue' });
const study = cat('s', { key: 'study', name: null, color: 'purple' });
const family = cat('f', { key: 'family', name: null, color: 'orange' });
const gym = cat('g', { name: 'Gym', created_at: '2026-12-02T10:00:00.000Z' });
const names = { work: 'Work', study: 'Study', family: 'Family' } as const;
const tr = (k: keyof typeof names) => names[k];

describe('categoryName', () => {
  test('a default shows its translation until renamed', () => {
    expect(categoryName(work, tr)).toBe('Work');
    expect(categoryName({ ...work, name: 'Job' }, tr)).toBe('Job');
    expect(categoryName(gym, tr)).toBe('Gym');
  });
});

describe('cleanCategoryName', () => {
  test('trims and accepts', () => {
    expect(cleanCategoryName('  Gym ', [])).toEqual({ ok: true, name: 'Gym' });
  });
  test('refuses empty, over 20 characters, and a name already used (any case)', () => {
    expect(cleanCategoryName('   ', [])).toEqual({ ok: false, reason: 'empty' });
    expect(cleanCategoryName('x'.repeat(21), [])).toEqual({ ok: false, reason: 'tooLong' });
    expect(cleanCategoryName('x'.repeat(20), []).ok).toBe(true);
    expect(cleanCategoryName('work', ['Work', 'Study'])).toEqual({ ok: false, reason: 'taken' });
    expect(cleanCategoryName('شغل', ['شغل'])).toEqual({ ok: false, reason: 'taken' });
  });
  test('counts emoji as one character', () => {
    expect(cleanCategoryName('💪'.repeat(20), []).ok).toBe(true);
  });
});

describe('nextColor', () => {
  test('picks the first unused palette color', () => {
    expect(nextColor([work, study, family])).toBe('green');
    expect(nextColor([work, study, family, gym])).toBe('pink');
  });
});

describe('sortCategories', () => {
  test('defaults order when nothing is used yet, user ones after (oldest first)', () => {
    const later = cat('h', { name: 'Home', created_at: '2026-12-03T00:00:00.000Z' });
    expect(sortCategories([later, gym, family, study, work], []).map((c) => c.id)).toEqual([
      'w',
      's',
      'f',
      'g',
      'h',
    ]);
  });
  test('most used first, done tasks count too', () => {
    const tasks = [
      task({ category_id: 'g' }),
      task({ category_id: 'g', done_at: '2026-12-01T10:00:00Z' }),
      task({ category_id: 'f' }),
    ];
    expect(sortCategories([work, study, family, gym], tasks).map((c) => c.id)).toEqual([
      'g',
      'f',
      'w',
      's',
    ]);
  });
});

describe('usesCategories', () => {
  test('only when an open task has a category that exists', () => {
    expect(usesCategories([task()], [work])).toBe(false);
    expect(
      usesCategories([task({ category_id: 'w', done_at: '2026-12-01T00:00:00Z' })], [work]),
    ).toBe(false);
    expect(usesCategories([task({ category_id: 'gone' })], [work])).toBe(false);
    expect(usesCategories([task({ category_id: 'w' })], [work])).toBe(true);
  });
});

describe('groupByCategory', () => {
  const today = '2026-12-02';
  test('one section per used category, Other last, empty ones hidden, done left out', () => {
    const a = task({ category_id: 'w', due_date: '2026-12-05' });
    const b = task({ category_id: 'w', due_date: '2026-12-01' }); // overdue
    const c = task({ category_id: 'w' }); // no day
    const d = task({ category_id: 'g', due_date: today });
    const e = task(); // Other
    const f = task({ category_id: 'gone' }); // deleted category = Other
    const g = task({ category_id: 'w', done_at: '2026-12-02T08:00:00Z' });
    const sections = groupByCategory([a, b, c, d, e, f, g], [work, study, family, gym], today);
    expect(sections.map((s) => sectionKey(s.category))).toEqual(['w', 'g', 'other']);
    expect(sections[0].tasks.map((t) => t.id)).toEqual([b.id, a.id, c.id]);
    expect(sections[0].today).toBe(1); // the overdue one counts as today
    expect(sections[1].today).toBe(1);
    expect(sections[2].tasks.map((t) => t.id)).toEqual([f.id, e.id]);
    expect(sections[2].today).toBe(0);
  });
  test('tasks without a day: newest first', () => {
    const old = task({ category_id: 'w', created_at: '2026-11-01T00:00:00.000Z' });
    const fresh = task({ category_id: 'w', created_at: '2026-11-20T00:00:00.000Z' });
    expect(groupByCategory([old, fresh], [work], today)[0].tasks.map((t) => t.id)).toEqual([
      fresh.id,
      old.id,
    ]);
  });
});

describe('folded sections', () => {
  test('parse is safe on bad input', () => {
    expect(parseFolded(null)).toEqual([]);
    expect(parseFolded('nope')).toEqual([]);
    expect(parseFolded('{"a":1}')).toEqual([]);
    expect(parseFolded('["w", 3, "other"]')).toEqual(['w', 'other']);
  });
  test('toggle adds and removes', () => {
    expect(toggleFolded([], 'w')).toEqual(['w']);
    expect(toggleFolded(['w', 'other'], 'w')).toEqual(['other']);
  });
});

describe('groupTodayTasks', () => {
  const cats = [work, study, family, gym];
  test('one category (or none) = null, Today stays flat', () => {
    expect(groupTodayTasks([], cats, [])).toBeNull();
    const a = task({ category_id: 'w' });
    const b = task({ category_id: 'w', done_at: '2026-12-02T08:00:00Z' });
    expect(groupTodayTasks([a, b], cats, [a, b])).toBeNull();
    const c = task();
    const d = task({ category_id: 'gone' }); // deleted category counts as Other
    expect(groupTodayTasks([c, d], cats, [c, d])).toBeNull();
  });
  test('2+ categories: chip order, Other last, list order kept inside', () => {
    const a = task({ category_id: 'w' });
    const b = task(); // Other
    const c = task({ category_id: 'g' });
    const d = task({ category_id: 'w', done_at: '2026-12-02T08:00:00Z' });
    const e = task({ category_id: 'gone' });
    const later = [task({ category_id: 'g' }), task({ category_id: 'g' })]; // Gym most used
    const sections = groupTodayTasks([a, b, c, d, e], cats, [a, b, c, d, e, ...later])!;
    expect(sections.map((s) => sectionKey(s.category))).toEqual(['g', 'w', 'other']);
    expect(sections[1].tasks.map((t) => t.id)).toEqual([a.id, d.id]);
    expect(sections[2].tasks.map((t) => t.id)).toEqual([b.id, e.id]);
  });
  test('Other plus one category is 2 sections; a done task counts', () => {
    const a = task({ category_id: 's', done_at: '2026-12-02T08:00:00Z' });
    const b = task();
    expect(groupTodayTasks([a, b], cats, [a, b])!.map((s) => sectionKey(s.category))).toEqual([
      's',
      'other',
    ]);
  });
});

describe('day-scoped folded sections (Today)', () => {
  test('same day keeps the folds', () => {
    expect(parseDayFolded(saveDayFolded('2026-12-02', ['w', 'other']), '2026-12-02')).toEqual([
      'w',
      'other',
    ]);
  });
  test('a new day starts all open', () => {
    expect(parseDayFolded(saveDayFolded('2026-12-02', ['w']), '2026-12-03')).toEqual([]);
  });
  test('bad input = nothing folded', () => {
    expect(parseDayFolded(null, '2026-12-02')).toEqual([]);
    expect(parseDayFolded('nope', '2026-12-02')).toEqual([]);
    expect(parseDayFolded('["w"]', '2026-12-02')).toEqual([]);
    expect(parseDayFolded('null', '2026-12-02')).toEqual([]);
    expect(parseDayFolded('{"date":"2026-12-02","folded":"w"}', '2026-12-02')).toEqual([]);
    expect(parseDayFolded('{"date":"2026-12-02","folded":["w",3]}', '2026-12-02')).toEqual(['w']);
  });
});

describe('cache helpers', () => {
  test('add, patch, remove a category', () => {
    expect(withCategory([work], gym).map((c) => c.id)).toEqual(['w', 'g']);
    expect(withCategory([work, gym], { ...gym, name: 'X' }).find((c) => c.id === 'g')?.name).toBe(
      'X',
    );
    expect(patchCategory([work], 'w', { color: 'teal' })[0].color).toBe('teal');
    expect(withoutCategory([work, gym], 'w')).toEqual([gym]);
    expect(withCategory(undefined, gym)).toEqual([gym]);
  });
  test('deleting a category moves its tasks to Other', () => {
    const a = task({ category_id: 'w' });
    const b = task({ category_id: 'g' });
    expect(uncategorize([a, b], 'w').map((t) => t.category_id)).toEqual([null, 'g']);
  });
});

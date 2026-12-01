import { cleanCategoryName, reservedNames, visibleChips } from './taskCategories';
import { shouldRetryWithoutCategory } from './tasks';

describe('shouldRetryWithoutCategory', () => {
  test('only a foreign key error on a task with a category is retried', () => {
    expect(shouldRetryWithoutCategory({ code: '23503' }, { category_id: 'c1' })).toBe(true);
    expect(shouldRetryWithoutCategory({ code: '23503' }, { category_id: null })).toBe(false);
    expect(shouldRetryWithoutCategory({ code: '23503' }, {})).toBe(false);
    expect(shouldRetryWithoutCategory({ code: '42501' }, { category_id: 'c1' })).toBe(false);
    expect(shouldRetryWithoutCategory(null, { category_id: 'c1' })).toBe(false);
  });
});

const EN: Record<string, string> = {
  work: 'Work',
  study: 'Study',
  family: 'Family',
  other: 'Other',
};
const AR: Record<string, string> = { work: 'شغل', study: 'مذاكرة', family: 'عيلة', other: 'تانية' };
const en = (k: string) => EN[k];
const ar = (k: string) => AR[k];

describe('reservedNames', () => {
  test('blocks default names and Other in both languages, whatever the UI language', () => {
    const reserved = reservedNames([en, ar]);
    expect(cleanCategoryName('work', reserved)).toEqual({ ok: false, reason: 'taken' });
    expect(cleanCategoryName('Study', reserved)).toEqual({ ok: false, reason: 'taken' });
    expect(cleanCategoryName('شغل', reserved)).toEqual({ ok: false, reason: 'taken' });
    expect(cleanCategoryName('تانية', reserved)).toEqual({ ok: false, reason: 'taken' });
    expect(cleanCategoryName('other', reserved)).toEqual({ ok: false, reason: 'taken' });
    expect(cleanCategoryName('Gym', reserved).ok).toBe(true);
  });
  test('a default being edited may keep its own names', () => {
    const reserved = reservedNames([en, ar], 'work');
    expect(cleanCategoryName('شغل', reserved).ok).toBe(true);
    expect(cleanCategoryName('Work', reserved).ok).toBe(true);
    expect(cleanCategoryName('Study', reserved).ok).toBe(false);
  });
});

describe('visibleChips', () => {
  const list = ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => ({ id }));
  test('top 4, the rest behind More', () => {
    const r = visibleChips(list, { max: 4, expanded: false, keep: [] });
    expect(r.shown.map((c) => c.id)).toEqual(['a', 'b', 'c', 'd']);
    expect(r.hidden).toBe(2);
  });
  test('the guessed and the picked one always show', () => {
    const r = visibleChips(list, { max: 4, expanded: false, keep: ['f', null] });
    expect(r.shown.map((c) => c.id)).toEqual(['a', 'b', 'c', 'd', 'f']);
    expect(r.hidden).toBe(1);
  });
  test('expanded shows all', () => {
    expect(visibleChips(list, { max: 4, expanded: true, keep: [] })).toEqual({
      shown: list,
      hidden: 0,
    });
  });
});

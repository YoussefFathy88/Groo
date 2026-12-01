import { clearsToday, pickLine } from './taskToast';

describe('clearsToday', () => {
  test('only when this tap finishes the last open task of today', () => {
    expect(clearsToday([{ id: 'a' }], 'a')).toBe(true);
    expect(clearsToday([{ id: 'a' }, { id: 'b' }], 'a')).toBe(false);
    expect(clearsToday([], 'a')).toBe(false); // a task for later, nothing due today
    expect(clearsToday([{ id: 'b' }], 'a')).toBe(false);
  });
});

describe('pickLine', () => {
  test('never repeats the last line of the same list', () => {
    const list = ['one', 'two', 'three'];
    let last = pickLine('test', list);
    for (let i = 0; i < 30; i++) {
      const next = pickLine('test', list);
      expect(next).not.toBe(last);
      last = next;
    }
  });
  test('empty or odd input gives an empty line', () => {
    expect(pickLine('x', [])).toBe('');
    expect(pickLine('x', 'not a list')).toBe('');
  });
});

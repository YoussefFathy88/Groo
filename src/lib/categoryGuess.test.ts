import { guessCategory, normalize, words } from './categoryGuess';
import type { TaskCategory } from './taskCategories';

type Cat = Pick<TaskCategory, 'id' | 'key' | 'name'>;
const work: Cat = { id: 'w', key: 'work', name: null };
const study: Cat = { id: 's', key: 'study', name: null };
const family: Cat = { id: 'f', key: 'family', name: null };
const gym: Cat = { id: 'g', key: null, name: 'Gym' };
const all = [work, study, family, gym];

describe('normalize', () => {
  test('Arabic letters and case', () => {
    expect(normalize('أمّي')).toBe('امي');
    expect(normalize('مذاكرة')).toBe('مذاكره');
    expect(normalize('مستشفى')).toBe('مستشفي');
    expect(normalize('EMAIL')).toBe('email');
  });
  test('words splits on spaces and punctuation', () => {
    expect(words('Call mom, then gym!')).toEqual(['call', 'mom', 'then', 'gym']);
  });
});

describe('guessCategory', () => {
  test('English words for the defaults', () => {
    expect(guessCategory('Send the report to the client', all)).toBe('w');
    expect(guessCategory('Revise chapter 3 for the exam', all)).toBe('s');
    expect(guessCategory('Call mom', all)).toBe('f');
  });
  test('Arabic words, with or without ال and spelling variants', () => {
    expect(guessCategory('اخلص التقرير', all)).toBe('w');
    expect(guessCategory('امتحان الفيزيا', all)).toBe('s');
    expect(guessCategory('مذاكرة', all)).toBe('s');
    expect(guessCategory('مذاكره كيميا', all)).toBe('s');
    expect(guessCategory('اكلم أمي', all)).toBe('f');
    expect(guessCategory('عزومة العيلة', all)).toBe('f');
    expect(guessCategory('وللمكتب ورق', all)).toBe('w');
  });
  test('a user category matches by its name as a word', () => {
    expect(guessCategory('Leg day at the gym', all)).toBe('g');
    expect(guessCategory('gymnastics video', all)).toBeNull(); // not a whole word
    const home: Cat = { id: 'h', key: null, name: 'البيت' };
    expect(guessCategory('تنضيف البيت', [...all, home])).toBe('h');
    const two: Cat = { id: 't', key: null, name: 'Side project' };
    expect(guessCategory('ship the side project', [two])).toBe('t');
  });
  test('a renamed default still matches its words and its new name', () => {
    const job: Cat = { ...work, name: 'Job' };
    expect(guessCategory('meeting at 3', [job])).toBe('w');
    expect(guessCategory('job search', [job])).toBe('w');
  });
  test('never guesses when unsure', () => {
    expect(guessCategory('Buy bread', all)).toBeNull();
    expect(guessCategory('', all)).toBeNull();
    expect(guessCategory('Email mom', all)).toBeNull(); // work and family both match
    expect(guessCategory('Call mom', [work, study])).toBeNull(); // Family deleted
  });
});

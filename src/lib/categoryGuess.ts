// Groo's small guess of a task's category while typing (1A). Pure, no network, no AI.
// Only Work / Study / Family have word lists; a user category matches when its name is typed as a
// word. A guess is returned only when exactly one category matches: never when unsure.

import type { DefaultKey, TaskCategory } from './taskCategories';

/** Lowercase; Arabic: no tashkeel or tatweel, أ إ آ → ا, ى → ي, ة → ه. */
export function normalize(text: string): string {
  return text
    .toLocaleLowerCase()
    .replace(/[ً-ْٰـ]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه');
}

/** Words of the text (letters and digits, any script). */
export function words(text: string): string[] {
  return normalize(text)
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length > 0);
}

/** A word and its forms without Arabic prefixes: "ال", and "و / ب / ل / ف" before it ("والشغل"). */
function forms(word: string): string[] {
  const out = [word];
  const strip = (w: string) => {
    if (w.startsWith('ال') && w.length > 3) out.push(w.slice(2));
    if (w.startsWith('لل') && w.length > 3) out.push(w.slice(2));
  };
  strip(word);
  if (/^[وبلف]/.test(word) && word.length > 3) {
    out.push(word.slice(1));
    strip(word.slice(1));
  }
  return out;
}

const RAW_WORDS: Record<DefaultKey, string[]> = {
  work: [
    'work',
    'job',
    'meeting',
    'meetings',
    'email',
    'emails',
    'client',
    'clients',
    'boss',
    'office',
    'report',
    'deadline',
    'project',
    'presentation',
    'invoice',
    'shift',
    'شغل',
    'اجتماع',
    'ميتنج',
    'ميتينج',
    'ايميل',
    'عميل',
    'مدير',
    'مكتب',
    'تقرير',
    'مشروع',
    'ديدلاين',
    'فاتورة',
    'شركة',
    'شيفت',
    'برزنتيشن',
  ],
  study: [
    'study',
    'exam',
    'exams',
    'homework',
    'lecture',
    'lectures',
    'class',
    'quiz',
    'assignment',
    'revise',
    'revision',
    'course',
    'chapter',
    'university',
    'school',
    'lesson',
    'lessons',
    'مذاكرة',
    'اذاكر',
    'ذاكر',
    'امتحان',
    'امتحانات',
    'واجب',
    'محاضرة',
    'محاضرات',
    'سكشن',
    'درس',
    'دروس',
    'كورس',
    'مراجعة',
    'جامعة',
    'مدرسة',
    'كويز',
    'شابتر',
  ],
  family: [
    'mom',
    'mum',
    'mama',
    'mother',
    'dad',
    'papa',
    'father',
    'family',
    'brother',
    'sister',
    'grandma',
    'grandpa',
    'kids',
    'son',
    'daughter',
    'wife',
    'husband',
    'aunt',
    'uncle',
    'cousin',
    'ماما',
    'بابا',
    'امي',
    'ابويا',
    'ابوي',
    'اخويا',
    'اختي',
    'اخوي',
    'عيلة',
    'عائلة',
    'جدتي',
    'جدي',
    'تيتا',
    'جدو',
    'ولادي',
    'مراتي',
    'جوزي',
    'خالتي',
    'عمتي',
    'خالي',
    'عمي',
  ],
};

const WORDS: Record<DefaultKey, Set<string>> = {
  work: new Set(RAW_WORDS.work.map(normalize)),
  study: new Set(RAW_WORDS.study.map(normalize)),
  family: new Set(RAW_WORDS.family.map(normalize)),
};

/** Its name typed as a word (or a run of words for a two-word name), "ال" allowed in front. */
function nameMatches(name: string, textWords: readonly string[]): boolean {
  const target = words(name);
  if (target.length === 0) return false;
  for (let i = 0; i + target.length <= textWords.length; i++) {
    const ok = target.every((w, j) => forms(textWords[i + j]).includes(w));
    if (ok) return true;
  }
  return false;
}

/**
 * The id of the one category the text points to, or null (nothing matches, or more than one
 * does). Defaults match by their word list (also after a rename); any named category matches
 * when its name is in the text.
 */
export function guessCategory(
  text: string,
  categories: readonly Pick<TaskCategory, 'id' | 'key' | 'name'>[],
): string | null {
  const textWords = words(text);
  if (textWords.length === 0) return null;
  const all = textWords.flatMap(forms);
  const matched = categories.filter(
    (c) =>
      (c.key !== null && all.some((w) => WORDS[c.key!].has(w))) ||
      (c.name !== null && nameMatches(c.name, textWords)),
  );
  return matched.length === 1 ? matched[0].id : null;
}

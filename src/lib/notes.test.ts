import { cleanNote, NOTE_MAX, noteChanged, noteDirection } from './notes';

describe('cleanNote', () => {
  it('trims and keeps inner line breaks', () => {
    expect(cleanNote('  first line\nsecond line \n')).toEqual({
      ok: true,
      note: 'first line\nsecond line',
    });
  });
  it('turns Windows line breaks into \\n', () => {
    expect(cleanNote('a\r\nb\rc')).toEqual({ ok: true, note: 'a\nb\nc' });
  });
  it('empty or only spaces means no note', () => {
    expect(cleanNote('')).toEqual({ ok: true, note: null });
    expect(cleanNote('   \n\t ')).toEqual({ ok: true, note: null });
    expect(cleanNote(null)).toEqual({ ok: true, note: null });
    expect(cleanNote(undefined)).toEqual({ ok: true, note: null });
  });
  it('accepts exactly 2000 characters, refuses more', () => {
    expect(cleanNote('x'.repeat(NOTE_MAX))).toEqual({ ok: true, note: 'x'.repeat(NOTE_MAX) });
    expect(cleanNote('x'.repeat(NOTE_MAX + 1))).toEqual({ ok: false, reason: 'tooLong' });
  });
  it('the limit counts the trimmed text', () => {
    expect(cleanNote(`  ${'x'.repeat(NOTE_MAX)}  `).ok).toBe(true);
  });
  it('keeps Arabic text as typed', () => {
    expect(cleanNote(' اجري ٥ كيلو\nقبل الشغل ')).toEqual({
      ok: true,
      note: 'اجري ٥ كيلو\nقبل الشغل',
    });
  });
});

describe('noteChanged', () => {
  it('ignores spaces around the same text', () => {
    expect(noteChanged('  hello ', 'hello')).toBe(false);
  });
  it('clearing a saved note is a change; empty stays empty', () => {
    expect(noteChanged('  ', 'hello')).toBe(true);
    expect(noteChanged('', null)).toBe(false);
  });
  it('new text is a change; too long is never saved', () => {
    expect(noteChanged('hi', null)).toBe(true);
    expect(noteChanged('x'.repeat(NOTE_MAX + 1), null)).toBe(false);
  });
});

describe('noteDirection', () => {
  it('Arabic reads right to left, English left to right', () => {
    expect(noteDirection('ar')).toBe('rtl');
    expect(noteDirection('en')).toBe('ltr');
  });
});

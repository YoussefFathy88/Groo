import { packSaved, SAVED_MAX_AGE_MS, unpackSaved } from './savedValue';

describe('saved values', () => {
  const t0 = 1_000_000;
  it('round-trips while fresh', () => {
    expect(unpackSaved(packSaved('/join/ABCDEFGH', t0), t0 + 1000)).toBe('/join/ABCDEFGH');
    expect(unpackSaved(packSaved('X', t0), t0 + SAVED_MAX_AGE_MS)).toBe('X');
  });
  it('expires after an hour', () => {
    expect(unpackSaved(packSaved('X', t0), t0 + SAVED_MAX_AGE_MS + 1)).toBeNull();
  });
  it('ignores bad or legacy values and clocks going back', () => {
    expect(unpackSaved(null)).toBeNull();
    expect(unpackSaved('/join/ABCDEFGH')).toBeNull(); // old plain-string format
    expect(unpackSaved('{"value":1,"savedAt":1}')).toBeNull();
    expect(unpackSaved('null')).toBeNull();
    expect(unpackSaved(packSaved('X', t0), t0 - 5)).toBeNull();
  });
});

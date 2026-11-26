import { AVATAR_KEYS, avatarSvg } from '@/data/avatars';
import profileAr from '@/i18n/features/profile.ar.json';
import profileEn from '@/i18n/features/profile.en.json';

import { colorForName, initialOf, resolveLanguage, validAvatarKey, validateDisplayName } from './profile';

describe('validateDisplayName', () => {
  it('trims and collapses spaces', () => {
    expect(validateDisplayName('  Joe   Fathy ')).toEqual({ ok: true, name: 'Joe Fathy' });
  });
  it('rejects empty and blank', () => {
    expect(validateDisplayName('')).toEqual({ ok: false, reason: 'empty' });
    expect(validateDisplayName('   ')).toEqual({ ok: false, reason: 'empty' });
  });
  it('allows exactly 30 characters, rejects 31', () => {
    expect(validateDisplayName('a'.repeat(30)).ok).toBe(true);
    expect(validateDisplayName('a'.repeat(31))).toEqual({ ok: false, reason: 'tooLong' });
  });
  it('counts emoji and Arabic as single characters', () => {
    expect(validateDisplayName('😀'.repeat(30)).ok).toBe(true);
    expect(validateDisplayName('يوسف')).toEqual({ ok: true, name: 'يوسف' });
  });
});

describe('resolveLanguage', () => {
  it('saved choice beats the phone', () => {
    expect(resolveLanguage('ar', 'en')).toBe('ar');
    expect(resolveLanguage('en', 'ar')).toBe('en');
  });
  it('falls back to the phone, Arabic-first', () => {
    expect(resolveLanguage(null, 'en')).toBe('en');
    expect(resolveLanguage(null, 'fr')).toBe('ar');
    expect(resolveLanguage(undefined, undefined)).toBe('ar');
  });
  it('ignores unknown saved values', () => {
    expect(resolveLanguage('de', 'en')).toBe('en');
  });
});

describe('avatars', () => {
  it('has 20 unique avatars with real SVG', () => {
    expect(AVATAR_KEYS).toHaveLength(20);
    expect(new Set(AVATAR_KEYS).size).toBe(20);
    for (const key of AVATAR_KEYS) expect(avatarSvg(key)).toMatch(/^<svg /);
  });
  it('falls back for empty or unknown keys', () => {
    expect(validAvatarKey('', AVATAR_KEYS)).toBeNull();
    expect(validAvatarKey('nope', AVATAR_KEYS)).toBeNull();
    expect(validAvatarKey('a05', AVATAR_KEYS)).toBe('a05');
    expect(avatarSvg('')).toBeNull();
    expect(avatarSvg('nope')).toBeNull();
  });
});

describe('default avatar', () => {
  it('uses the first letter, then the email, then ?', () => {
    expect(initialOf('joe')).toBe('J');
    expect(initialOf('  يوسف')).toBe('ي');
    expect(initialOf('', 'sam@x.com')).toBe('S');
    expect(initialOf('', '')).toBe('?');
  });
  it('gives a stable color per name', () => {
    expect(colorForName('Joe')).toBe(colorForName('Joe'));
    expect(colorForName('Joe')).toMatch(/^#[0-9A-F]{6}$/);
  });
});

describe('profile strings', () => {
  it('Arabic and English have the same keys', () => {
    expect(Object.keys(profileAr.profile).sort()).toEqual(Object.keys(profileEn.profile).sort());
  });
});

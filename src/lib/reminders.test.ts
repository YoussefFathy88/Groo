import {
  base64UrlToBytes,
  DEFAULT_MINUTES,
  formatSlot,
  parseDbTime,
  pushSupport,
  stepSlot,
  toDbTime,
  toSlot,
} from './reminders';

describe('15-minute slots', () => {
  it('snaps down to the slot', () => {
    expect(toSlot(7 * 60 + 29)).toBe(7 * 60 + 15);
    expect(toSlot(7 * 60 + 30)).toBe(7 * 60 + 30);
    expect(toSlot(0)).toBe(0);
    expect(toSlot(23 * 60 + 59)).toBe(23 * 60 + 45);
  });

  it('wraps around the day', () => {
    expect(toSlot(24 * 60)).toBe(0);
    expect(toSlot(-15)).toBe(23 * 60 + 45);
  });

  it('steps earlier and later, across midnight', () => {
    expect(stepSlot(DEFAULT_MINUTES, 1)).toBe(8 * 60 + 15);
    expect(stepSlot(DEFAULT_MINUTES, -1)).toBe(7 * 60 + 45);
    expect(stepSlot(23 * 60 + 45, 1)).toBe(0);
    expect(stepSlot(0, -1)).toBe(23 * 60 + 45);
    expect(stepSlot(8 * 60 + 7, 0)).toBe(8 * 60);
  });
});

describe('DB time', () => {
  it('parses Postgres time values', () => {
    expect(parseDbTime('07:30:00')).toBe(450);
    expect(parseDbTime('07:30')).toBe(450);
    expect(parseDbTime('23:45:00')).toBe(23 * 60 + 45);
  });

  it('rejects empty or broken values', () => {
    expect(parseDbTime(null)).toBeNull();
    expect(parseDbTime(undefined)).toBeNull();
    expect(parseDbTime('')).toBeNull();
    expect(parseDbTime('7:30')).toBeNull();
    expect(parseDbTime('25:00')).toBeNull();
    expect(parseDbTime('12:60')).toBeNull();
  });

  it('writes HH:MM on a slot', () => {
    expect(toDbTime(450)).toBe('07:30');
    expect(toDbTime(0)).toBe('00:00');
    expect(toDbTime(23 * 60 + 50)).toBe('23:45');
    expect(parseDbTime(toDbTime(615))).toBe(615);
  });
});

describe('formatSlot', () => {
  it('shows a 12-hour clock in English', () => {
    expect(formatSlot(450, 'en')).toBe('7:30 AM');
    expect(formatSlot(0, 'en')).toBe('12:00 AM');
    expect(formatSlot(12 * 60, 'en')).toBe('12:00 PM');
    expect(formatSlot(21 * 60 + 5, 'en')).toBe('9:00 PM');
  });

  it('uses Arabic digits and ص / م in Arabic', () => {
    expect(formatSlot(450, 'ar')).toBe('٧:٣٠ ص');
    expect(formatSlot(8 * 60, 'ar')).toBe('٨:٠٠ ص');
    expect(formatSlot(13 * 60 + 15, 'ar')).toBe('١:١٥ م');
  });
});

describe('pushSupport', () => {
  const full = { hasServiceWorker: true, hasPushManager: true, hasNotification: true, isIOS: false, isStandalone: false };

  it('is supported when the browser has all three APIs', () => {
    expect(pushSupport(full)).toBe('supported');
    expect(pushSupport({ ...full, isIOS: true, isStandalone: true })).toBe('supported');
  });

  it('asks iPhone users to add Groo to the home screen', () => {
    expect(pushSupport({ ...full, hasPushManager: false, hasNotification: false, isIOS: true })).toBe('needsHomeScreen');
  });

  it('is unsupported elsewhere', () => {
    expect(pushSupport({ ...full, hasPushManager: false })).toBe('unsupported');
    expect(pushSupport({ ...full, hasPushManager: false, isIOS: true, isStandalone: true })).toBe('unsupported');
  });
});

describe('base64UrlToBytes', () => {
  it('decodes base64url without padding', () => {
    expect(Array.from(base64UrlToBytes('AQID_-8'))).toEqual([1, 2, 3, 255, 239]);
    expect(base64UrlToBytes('').length).toBe(0);
  });
});

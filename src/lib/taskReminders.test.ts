import {
  dayPatch,
  defaultReminderMinutes,
  minutesOfDay,
  reminderDay,
  reminderPassed,
  stepWithinDay,
} from './taskReminders';

const TODAY = '2026-12-01';
const at = (h: number, m: number) => h * 60 + m;

describe('defaultReminderMinutes', () => {
  it('picks the next 15-minute slot at least 15 minutes away', () => {
    expect(defaultReminderMinutes(at(10, 0))).toBe(at(10, 15));
    expect(defaultReminderMinutes(at(10, 1))).toBe(at(10, 30));
    expect(defaultReminderMinutes(at(10, 7))).toBe(at(10, 30));
    expect(defaultReminderMinutes(at(10, 14))).toBe(at(10, 30));
    expect(defaultReminderMinutes(at(10, 15))).toBe(at(10, 30));
  });

  it('wraps past midnight', () => {
    expect(defaultReminderMinutes(at(23, 50))).toBe(at(0, 15));
    expect(defaultReminderMinutes(at(23, 45))).toBe(at(0, 0));
  });
});

describe('reminderDay', () => {
  it('keeps the day of a task that has one', () => {
    expect(reminderDay('2026-12-05', at(9, 0), TODAY, at(12, 0))).toEqual({
      day: '2026-12-05',
      picked: null,
    });
  });

  it('gives a task without a day today when the time is still ahead', () => {
    expect(reminderDay(null, at(18, 0), TODAY, at(12, 0))).toEqual({ day: TODAY, picked: 'today' });
  });

  it('gives tomorrow when the time already passed today (or is now)', () => {
    expect(reminderDay(null, at(9, 0), TODAY, at(12, 0))).toEqual({
      day: '2026-12-02',
      picked: 'tomorrow',
    });
    expect(reminderDay(null, at(12, 0), TODAY, at(12, 0)).picked).toBe('tomorrow');
    // Default pick late at night wraps to just after midnight: that is tomorrow.
    expect(reminderDay(null, defaultReminderMinutes(at(23, 50)), TODAY, at(23, 50)).day).toBe(
      '2026-12-02',
    );
  });

  it('moves a task due today to tomorrow when the default time wrapped past midnight (23:50)', () => {
    const next = defaultReminderMinutes(at(23, 50));
    expect(reminderDay(TODAY, next, TODAY, at(23, 50))).toEqual({
      day: '2026-12-02',
      picked: 'tomorrow',
    });
  });

  it('keeps today for a task due today when the time is still ahead', () => {
    expect(reminderDay(TODAY, at(18, 0), TODAY, at(12, 0))).toEqual({ day: TODAY, picked: null });
  });

  it('moves an overdue task to today (time ahead) or tomorrow (time gone)', () => {
    expect(reminderDay('2026-11-28', at(18, 0), TODAY, at(12, 0))).toEqual({
      day: TODAY,
      picked: 'today',
    });
    expect(reminderDay('2026-11-28', at(9, 0), TODAY, at(12, 0))).toEqual({
      day: '2026-12-02',
      picked: 'tomorrow',
    });
  });

  it('rolls over the month end', () => {
    expect(reminderDay(null, at(1, 0), '2026-12-31', at(8, 0)).day).toBe('2027-01-01');
  });
});

describe('reminderPassed', () => {
  it('is false for a later day or a time still ahead today', () => {
    expect(reminderPassed('2026-12-02', at(1, 0), TODAY, at(23, 0))).toBe(false);
    expect(reminderPassed(TODAY, at(13, 0), TODAY, at(12, 59))).toBe(false);
    expect(reminderPassed(null, at(1, 0), TODAY, at(23, 0))).toBe(false);
  });

  it('is true for an earlier day or a time already reached today', () => {
    expect(reminderPassed('2026-11-30', at(23, 45), TODAY, at(0, 5))).toBe(true);
    expect(reminderPassed(TODAY, at(12, 0), TODAY, at(12, 0))).toBe(true);
  });
});

describe('dayPatch', () => {
  it('clears the reminder with the day', () => {
    expect(dayPatch(null)).toEqual({ due_date: null, remind_at: null });
    expect(dayPatch('2026-12-03')).toEqual({ due_date: '2026-12-03' });
  });
});

describe('minutesOfDay', () => {
  it('reads the local clock', () => {
    expect(minutesOfDay(new Date(2026, 11, 1, 7, 45))).toBe(at(7, 45));
  });
});

describe('stepWithinDay', () => {
  it('steps by 15 minutes', () => {
    expect(stepWithinDay(at(10, 0), 1)).toBe(at(10, 15));
    expect(stepWithinDay(at(10, 0), -1)).toBe(at(9, 45));
  });

  it('stops at 23:45 and 00:00 instead of wrapping past midnight', () => {
    expect(stepWithinDay(at(23, 45), 1)).toBe(at(23, 45));
    expect(stepWithinDay(at(0, 0), -1)).toBe(0);
  });
});

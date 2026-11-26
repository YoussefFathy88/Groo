import {
  feedbackFor,
  type FeedbackInput,
  isFreshStart,
  milestoneReached,
  MILESTONES,
  nextMessageIndex,
  shouldShowWelcomeBack,
} from './feedback';

describe('milestoneReached', () => {
  it.each(MILESTONES.map((m) => [m]))('celebrates reaching %i', (m) => {
    expect(milestoneReached(m - 1, m)).toBe(m);
  });

  it('ignores non-milestone days', () => {
    expect(milestoneReached(3, 4)).toBeNull();
    expect(milestoneReached(0, 1)).toBeNull();
    expect(milestoneReached(99, 101)).toBeNull();
  });

  it('never celebrates when the streak did not go up', () => {
    expect(milestoneReached(7, 7)).toBeNull();
    expect(milestoneReached(8, 7)).toBeNull();
  });

  it('celebrates a jump onto a milestone (a repaired streak)', () => {
    expect(milestoneReached(2, 7)).toBe(7);
  });
});

describe('nextMessageIndex', () => {
  it('never repeats the last message, for any random value', () => {
    for (let last = 0; last < 7; last++) {
      for (const r of [0, 0.1, 0.5, 0.86, 0.9999]) {
        const i = nextMessageIndex(7, last, () => r);
        expect(i).not.toBe(last);
        expect(i).toBeGreaterThanOrEqual(0);
        expect(i).toBeLessThan(7);
      }
    }
  });

  it('can reach every other message', () => {
    const seen = new Set<number>();
    for (let k = 0; k < 6; k++) seen.add(nextMessageIndex(7, 3, () => k / 6 + 0.001));
    expect([...seen].sort()).toEqual([0, 1, 2, 4, 5, 6]);
  });

  it('picks any message the first time', () => {
    expect(nextMessageIndex(5, null, () => 0)).toBe(0);
    expect(nextMessageIndex(5, null, () => 0.99)).toBe(4);
  });

  it('handles 0 or 1 messages and an out-of-range last index', () => {
    expect(nextMessageIndex(1, 0)).toBe(0);
    expect(nextMessageIndex(0, null)).toBe(0);
    expect(nextMessageIndex(3, 9, () => 0.5)).toBe(1);
  });

  it('a long random run has no back-to-back repeats', () => {
    let last: number | null = null;
    for (let k = 0; k < 500; k++) {
      const i = nextMessageIndex(7, last);
      expect(i).not.toBe(last);
      last = i;
    }
  });
});

const base: FeedbackInput = {
  prevCount: 0,
  nextCount: 1,
  target: 1,
  isToday: true,
  prevStreak: 1,
  nextStreak: 2,
  comeback: false,
};

describe('feedbackFor', () => {
  it('cheers a 1-time habit', () => {
    expect(feedbackFor(base)).toEqual({ kind: 'cheer' });
  });

  it('shows progress for a partial multi-count habit', () => {
    expect(feedbackFor({ ...base, target: 5, prevCount: 2, nextCount: 3 })).toEqual({
      kind: 'progress',
    });
  });

  it('shows all done when a multi-count habit gets full', () => {
    expect(feedbackFor({ ...base, target: 5, prevCount: 4, nextCount: 5 })).toEqual({
      kind: 'allDone',
    });
  });

  it('celebrates a milestone on the first log of today', () => {
    expect(feedbackFor({ ...base, prevStreak: 2, nextStreak: 3 })).toEqual({
      kind: 'milestone',
      days: 3,
    });
  });

  it('celebrates on the first tap of a multi-count habit only', () => {
    const first = { ...base, target: 5, prevStreak: 6, nextStreak: 7 };
    expect(feedbackFor(first)).toEqual({ kind: 'milestone', days: 7 });
    expect(feedbackFor({ ...first, prevCount: 1, nextCount: 2, prevStreak: 7 })).toEqual({
      kind: 'progress',
    });
  });

  it('never celebrates a past day (late log): normal toast', () => {
    expect(feedbackFor({ ...base, isToday: false, prevStreak: 2, nextStreak: 3 })).toEqual({
      kind: 'cheer',
    });
  });

  it('skips the milestone when the history is not loaded', () => {
    expect(feedbackFor({ ...base, prevStreak: null, nextStreak: null })).toEqual({
      kind: 'cheer',
    });
  });

  it('shows the comeback message on the first log of today after a break', () => {
    expect(feedbackFor({ ...base, prevStreak: 0, nextStreak: 1, comeback: true })).toEqual({
      kind: 'comeback',
    });
    expect(feedbackFor({ ...base, isToday: false, comeback: true })).toEqual({ kind: 'cheer' });
  });

  it('a milestone wins over the comeback', () => {
    expect(feedbackFor({ ...base, prevStreak: 2, nextStreak: 3, comeback: true })).toEqual({
      kind: 'milestone',
      days: 3,
    });
  });
});

describe('shouldShowWelcomeBack', () => {
  const today = '2026-11-26';
  const broken = { current: 0, longest: 5 };
  const going = { current: 4, longest: 4 };
  const fresh = { current: 0, longest: 0 };

  it('shows when a habit lost its streak and nothing is logged today', () => {
    expect(
      shouldShowWelcomeBack({ streaks: [going, broken], loggedYesterday: false, loggedToday: false, dismissedOn: null, today }),
    ).toBe(true);
  });

  it('hides once something is logged today', () => {
    expect(
      shouldShowWelcomeBack({ streaks: [broken], loggedYesterday: false, loggedToday: true, dismissedOn: null, today }),
    ).toBe(false);
  });

  it('hides when anything was logged yesterday (no real break)', () => {
    expect(
      shouldShowWelcomeBack({
        streaks: [broken],
        loggedYesterday: true,
        loggedToday: false,
        dismissedOn: null,
        today,
      }),
    ).toBe(false);
  });

  it('hides when closed today, shows again the next day', () => {
    expect(
      shouldShowWelcomeBack({ streaks: [broken], loggedYesterday: false, loggedToday: false, dismissedOn: today, today }),
    ).toBe(false);
    expect(
      shouldShowWelcomeBack({
        streaks: [broken],
        loggedYesterday: false, loggedToday: false,
        dismissedOn: '2026-11-25',
        today,
      }),
    ).toBe(true);
  });

  it('never shows for new habits or running streaks', () => {
    expect(
      shouldShowWelcomeBack({ streaks: [fresh, going], loggedYesterday: false, loggedToday: false, dismissedOn: null, today }),
    ).toBe(false);
    expect(
      shouldShowWelcomeBack({ streaks: [], loggedYesterday: false, loggedToday: false, dismissedOn: null, today }),
    ).toBe(false);
  });
});

describe('isFreshStart', () => {
  it('only for a broken streak that is not logged', () => {
    expect(isFreshStart({ current: 0, longest: 3 }, 0)).toBe(true);
    expect(isFreshStart({ current: 0, longest: 3 }, 1)).toBe(false);
    expect(isFreshStart({ current: 0, longest: 0 }, 0)).toBe(false);
    expect(isFreshStart({ current: 2, longest: 3 }, 0)).toBe(false);
    expect(isFreshStart(undefined, 0)).toBe(false);
  });
});

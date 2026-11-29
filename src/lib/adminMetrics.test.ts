import { barHeights, latest, returnRate, total, type Cohort } from './adminMetrics';

const cohort = (p: Partial<Cohort>): Cohort => ({
  day: '2026-11-01',
  signups: 0,
  d1_returned: 0,
  d7_returned: 0,
  d1_ready: true,
  d7_ready: true,
  ...p,
});

describe('returnRate', () => {
  it('uses only cohorts whose window has passed', () => {
    const cohorts = [
      cohort({ signups: 4, d1_returned: 2, d7_returned: 3 }),
      cohort({ signups: 6, d1_returned: 3, d7_returned: 0, d7_ready: false }),
    ];
    expect(returnRate(cohorts, 'd1')).toEqual({ percent: 50, of: 10 });
    expect(returnRate(cohorts, 'd7')).toEqual({ percent: 75, of: 4 });
  });

  it('is null when no cohort is ready', () => {
    expect(returnRate([cohort({ signups: 3, d1_ready: false })], 'd1')).toBeNull();
    expect(returnRate([], 'd7')).toBeNull();
  });
});

describe('series helpers', () => {
  const series = [
    { day: 'a', count: 0 },
    { day: 'b', count: 2 },
    { day: 'c', count: 4 },
  ];
  it('totals, scales and reads the last day', () => {
    expect(total(series)).toBe(6);
    expect(barHeights(series)).toEqual([0, 0.5, 1]);
    expect(latest(series)).toBe(4);
  });
  it('handles empty and all-zero series', () => {
    expect(barHeights([{ day: 'a', count: 0 }])).toEqual([0]);
    expect(latest([])).toBe(0);
  });
});

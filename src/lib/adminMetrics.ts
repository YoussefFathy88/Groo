/** Shape of public.admin_metrics() (migration 20261129180000_admin_metrics.sql). Aggregates only. */
export type DayCount = { day: string; count: number };
export type Cohort = {
  day: string;
  signups: number;
  d1_returned: number;
  d7_returned: number;
  d1_ready: boolean;
  d7_ready: boolean;
};
export type AdminMetrics = {
  generated_at: string;
  total_users: number;
  signups_by_day: DayCount[];
  cohorts: Cohort[];
  daily_active: DayCount[];
  active_groups: number;
  total_groups: number;
  total_habits: number;
  total_check_ins: number;
  total_tasks: number;
  waitlist_total: number;
  waitlist_confirmed: number | null;
};

/** Return rate in whole percent over the cohorts whose window has passed. null = no data yet. */
export function returnRate(cohorts: Cohort[], kind: 'd1' | 'd7'): { percent: number; of: number } | null {
  const ready = cohorts.filter((c) => (kind === 'd1' ? c.d1_ready : c.d7_ready));
  const signups = ready.reduce((s, c) => s + c.signups, 0);
  if (signups === 0) return null;
  const back = ready.reduce((s, c) => s + (kind === 'd1' ? c.d1_returned : c.d7_returned), 0);
  return { percent: Math.round((back / signups) * 100), of: signups };
}

/** Sum of a day series. */
export function total(series: DayCount[]): number {
  return series.reduce((s, d) => s + d.count, 0);
}

/** Bar heights 0..1 against the largest value (all zero stays zero). */
export function barHeights(series: DayCount[]): number[] {
  const max = Math.max(0, ...series.map((d) => d.count));
  return series.map((d) => (max === 0 ? 0 : d.count / max));
}

/** Last value of a series (today), 0 when empty. */
export function latest(series: DayCount[]): number {
  return series.length ? series[series.length - 1].count : 0;
}

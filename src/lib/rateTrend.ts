/** Pure helpers for the dashboard gold/silver rate trend chart. Rates are in whatever unit the caller supplies. */

export interface RatePoint {
  date: string; // AD date, YYYY-MM-DD
  rate: number;
}

export const RATE_RANGES = [
  { key: "7D", days: 7, label: "Past week" },
  { key: "1M", days: 30, label: "Past month" },
  { key: "3M", days: 90, label: "Past 3 months" },
  { key: "6M", days: 180, label: "Past 6 months" },
  { key: "1Y", days: 365, label: "Past year" },
] as const;

export type RateRangeKey = (typeof RATE_RANGES)[number]["key"];
export const DEFAULT_RATE_RANGE: RateRangeKey = "1M";

export function parseRateRange(value: string | null | undefined): RateRangeKey {
  return RATE_RANGES.find((r) => r.key === value)?.key ?? DEFAULT_RATE_RANGE;
}

/** Next longer (dir = 1) or shorter (dir = -1) period; stays put at either end. */
export function stepRateRange(key: RateRangeKey, dir: 1 | -1): RateRangeKey {
  const i = RATE_RANGES.findIndex((r) => r.key === key);
  return RATE_RANGES[Math.min(RATE_RANGES.length - 1, Math.max(0, i + dir))].key;
}

export function addDays(dateKey: string, days: number): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

export interface RateRow {
  date: string;
  gold: number | null;
  silver: number | null;
}

/**
 * One row per calendar day ending today. A day without a saved rate carries the
 * last saved rate forward (the rate that was in force), including from before the window.
 */
export function buildRateSeries(gold: RatePoint[], silver: RatePoint[], days: number, todayKey: string): RateRow[] {
  const start = addDays(todayKey, -(days - 1));
  const before = (pts: RatePoint[]) => {
    let last: number | null = null;
    let lastDate = "";
    for (const p of pts) if (p.date < start && p.date >= lastDate) { last = p.rate; lastDate = p.date; }
    return last;
  };
  const g = new Map(gold.map((p) => [p.date, p.rate]));
  const s = new Map(silver.map((p) => [p.date, p.rate]));
  let lastG = before(gold);
  let lastS = before(silver);
  const rows: RateRow[] = [];
  for (let i = 0; i < days; i++) {
    const date = addDays(start, i);
    lastG = g.get(date) ?? lastG;
    lastS = s.get(date) ?? lastS;
    rows.push({ date, gold: lastG, silver: lastS });
  }
  return rows;
}

export interface RateStats {
  first: number;
  last: number;
  change: number;
  changePct: number;
  high: number;
  highDate: string;
  low: number;
  lowDate: string;
  average: number;
}

export function rateStats(rows: RateRow[], metal: "gold" | "silver"): RateStats | null {
  const pts = rows.filter((r) => r[metal] != null).map((r) => ({ date: r.date, rate: r[metal] as number }));
  if (!pts.length) return null;
  let high = pts[0];
  let low = pts[0];
  let sum = 0;
  for (const p of pts) {
    if (p.rate > high.rate) high = p;
    if (p.rate < low.rate) low = p;
    sum += p.rate;
  }
  const first = pts[0].rate;
  const last = pts[pts.length - 1].rate;
  return {
    first,
    last,
    change: last - first,
    changePct: first ? ((last - first) / first) * 100 : 0,
    high: high.rate,
    highDate: high.date,
    low: low.rate,
    lowDate: low.date,
    average: sum / pts.length,
  };
}

/** Days inside the window that have a rate actually saved for them. */
export function recordedDays(points: RatePoint[], days: number, todayKey: string): number {
  const start = addDays(todayKey, -(days - 1));
  return new Set(points.filter((p) => p.date >= start && p.date <= todayKey).map((p) => p.date)).size;
}

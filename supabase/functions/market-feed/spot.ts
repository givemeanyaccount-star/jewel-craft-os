// Day movement for live world prices. Pure helpers (no Deno APIs) so the app's tests can run them.
// The live price feed gives no previous close, so the reference is the last price we
// saw in the previous session; on the first run it is seeded from the futures market's day move.

export interface SpotQuote {
  usd_per_oz: number;
  updated_at: string | null;
  source: string;
  day: string;
  prev_close: number | null;
  change: number | null;
  change_pct: number | null;
}

/** Sessions roll over at 22:00 UTC (5 pm New York), when bullion trading pauses. */
export const tradingDay = (now: number) => new Date(now + 2 * 3600_000).toISOString().slice(0, 10);

const daysApart = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);

/** The previous close we can carry from what was saved earlier, or null when a seed is needed. */
export function carriedPrevClose(prev: Partial<SpotQuote> | null | undefined, now: number): number | null {
  const day = tradingDay(now);
  if (!prev?.day) return null;
  if (prev.day === day) return prev.prev_close && prev.prev_close > 0 ? prev.prev_close : null;
  // Up to four days back covers weekends and holidays.
  if (prev.day < day && daysApart(prev.day, day) <= 4 && prev.usd_per_oz && prev.usd_per_oz > 0) return prev.usd_per_oz;
  return null;
}

export function withDayChange(
  prev: Partial<SpotQuote> | null | undefined,
  quote: { usd_per_oz: number; updated_at: string | null; source: string },
  now: number,
  seedPct: number | null,
): SpotQuote {
  let prevClose = carriedPrevClose(prev, now);
  if (prevClose == null && seedPct != null && Number.isFinite(seedPct) && Math.abs(seedPct) < 20) {
    prevClose = quote.usd_per_oz / (1 + seedPct / 100);
  }
  const round = (n: number, d = 2) => Math.round(n * 10 ** d) / 10 ** d;
  const change = prevClose ? round(quote.usd_per_oz - prevClose) : null;
  return {
    ...quote,
    day: tradingDay(now),
    prev_close: prevClose ? round(prevClose) : null,
    change,
    change_pct: prevClose && change != null ? round((change / prevClose) * 100) : null,
  };
}

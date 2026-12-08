import { describe, it, expect } from "vitest";
import { tradingDay, withDayChange } from "../../supabase/functions/market-feed/spot";

const q = (p: number) => ({ usd_per_oz: p, updated_at: null, source: "test" });
const at = (iso: string) => Date.parse(iso);

describe("live price day movement", () => {
  it("rolls the session at 22:00 UTC", () => {
    expect(tradingDay(at("2026-12-08T21:59:00Z"))).toBe("2026-12-08");
    expect(tradingDay(at("2026-12-08T22:00:00Z"))).toBe("2026-12-09");
  });

  it("keeps the same previous close through the day and reports the move against it", () => {
    const first = withDayChange(null, q(3780), at("2026-12-08T10:00:00Z"), 0.5);
    expect(first.prev_close).toBeCloseTo(3761.19, 2);
    const later = withDayChange(first, q(3750), at("2026-12-08T15:00:00Z"), null);
    expect(later.prev_close).toBe(first.prev_close);
    expect(later.change).toBeCloseTo(-11.19, 2);
    expect(later.change_pct).toBeCloseTo(-0.3, 2);
  });

  it("uses yesterday's last price as the new day's previous close, also across a weekend", () => {
    const fri = withDayChange(null, q(3800), at("2026-12-04T20:00:00Z"), 0);
    const mon = withDayChange(fri, q(3838), at("2026-12-07T09:00:00Z"), null);
    expect(mon.prev_close).toBe(3800);
    expect(mon.change).toBe(38);
    expect(mon.change_pct).toBe(1);
  });

  it("shows no movement when there is nothing to compare with", () => {
    const stale = { usd_per_oz: 3000, day: "2026-11-01", prev_close: 2990 };
    const r = withDayChange(stale, q(3780), at("2026-12-08T10:00:00Z"), null);
    expect([r.prev_close, r.change, r.change_pct]).toEqual([null, null, null]);
  });
});

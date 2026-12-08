import { describe, it, expect } from "vitest";
import { buildRateSeries, rateStats, recordedDays, stepRateRange, parseRateRange, addDays } from "./rateTrend";

const today = "2026-12-08";

describe("rate trend", () => {
  it("covers exactly the chosen number of days ending today", () => {
    const rows = buildRateSeries([], [], 30, today);
    expect(rows).toHaveLength(30);
    expect(rows[0].date).toBe("2026-11-09");
    expect(rows[29].date).toBe(today);
  });

  it("carries the last saved rate forward over days with no rate, including from before the period", () => {
    const gold = [
      { date: "2026-11-28", rate: 100 },
      { date: "2026-12-04", rate: 110 },
      { date: "2026-12-07", rate: 105 },
    ];
    const rows = buildRateSeries(gold, [], 7, today);
    expect(rows.map((r) => r.gold)).toEqual([100, 100, 110, 110, 110, 105, 105]);
    expect(rows.every((r) => r.silver === null)).toBe(true);
    expect(recordedDays(gold, 7, today)).toBe(2);
  });

  it("reports change, highest, lowest and average for the period", () => {
    const rows = buildRateSeries(
      [{ date: "2026-12-05", rate: 200 }, { date: "2026-12-06", rate: 260 }, { date: "2026-12-07", rate: 180 }, { date: "2026-12-08", rate: 220 }],
      [], 4, today,
    );
    const s = rateStats(rows, "gold")!;
    expect(s.change).toBe(20);
    expect(s.changePct).toBeCloseTo(10);
    expect([s.high, s.highDate]).toEqual([260, "2026-12-06"]);
    expect([s.low, s.lowDate]).toEqual([180, "2026-12-07"]);
    expect(s.average).toBe(215);
    expect(rateStats(rows, "silver")).toBeNull();
  });

  it("steps the period longer and shorter without going past the ends", () => {
    expect(stepRateRange("7D", 1)).toBe("1M");
    expect(stepRateRange("1M", -1)).toBe("7D");
    expect(stepRateRange("7D", -1)).toBe("7D");
    expect(stepRateRange("1Y", 1)).toBe("1Y");
    expect(parseRateRange("nonsense")).toBe("1M");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });
});

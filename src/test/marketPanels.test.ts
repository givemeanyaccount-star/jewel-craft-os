import { describe, expect, it } from "vitest";
import { timeAgo, worldPerTolaNpr } from "@/components/dashboard/MarketPanels";

describe("world price reference", () => {
  it("converts dollars per ounce to rupees per tola", () => {
    // 3110.35 $/oz = 100 $/g → 1166.38 $/tola → × 150 = 174,957
    expect(worldPerTolaNpr(3110.35, 150)).toBe(174957);
  });
  it("gives nothing when a price or the exchange rate is missing", () => {
    expect(worldPerTolaNpr(null, 150)).toBeNull();
    expect(worldPerTolaNpr(3000, null)).toBeNull();
  });
});

describe("timeAgo", () => {
  const now = new Date("2026-12-08T12:00:00Z").getTime();
  it("uses minutes, hours then days", () => {
    expect(timeAgo("2026-12-08T11:55:00Z", now)).toBe("5 min ago");
    expect(timeAgo("2026-12-08T09:00:00Z", now)).toBe("3 h ago");
    expect(timeAgo("2026-12-06T12:00:00Z", now)).toBe("2 d ago");
    expect(timeAgo(null, now)).toBe("");
  });
});

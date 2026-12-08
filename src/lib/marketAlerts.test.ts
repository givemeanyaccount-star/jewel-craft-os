import { describe, it, expect } from "vitest";
import { breakingReason, pickAlerts } from "../../supabase/functions/market-feed/breaking";

describe("bullion market alerts", () => {
  it("flags big events that can move bullion", () => {
    expect(breakingReason("Gold hits record high as dollar slides")).toBe("Sharp price move");
    expect(breakingReason("Silver plunges 8% in biggest drop since 2020")).toBe("Sharp price move");
    expect(breakingReason("Fed cuts interest rates by half a point")).toBe("Interest rate decision");
    expect(breakingReason("India raises import duty on gold to 15%")).toBe("Duty or import rule change");
    expect(breakingReason("Gold jumps as missile strikes rattle markets")).toBe("World event moving bullion");
  });

  it("ignores routine price updates, previews and unrelated news", () => {
    expect(breakingReason("Gold price rises, silver falls in Nepali market")).toBeNull();
    expect(breakingReason("Gold retreats from over two-week high; Fed rate decision in focus")).toBeNull();
    expect(breakingReason("Gold subdued as markets await US Fed decision")).toBeNull();
    expect(breakingReason("Can Gold Really Reach $20,000? The Market Conditions Behind the Forecast")).toBeNull();
    expect(breakingReason("Oil surges after pipeline attack")).toBeNull();
    expect(breakingReason("Eldorado Gold starts copper concentrate shipments")).toBeNull();
  });

  it("only alerts on recent headlines and one per story", () => {
    const now = Date.parse("2026-12-08T12:00:00Z");
    const h = (title: string, at: string, url: string) => ({ title, url, source: "S", published_at: at });
    const alerts = pickAlerts([
      h("Gold hits record high as dollar slides", "2026-12-08T10:00:00Z", "https://a/1"),
      h("Gold hits record high as dollar slides", "2026-12-08T09:00:00Z", "https://b/1"),
      h("Fed cuts interest rates by half a point", "2026-12-07T10:00:00Z", "https://a/2"),
      h("Gold price rises in Nepali market", "2026-12-08T11:00:00Z", "https://a/3"),
    ], now);
    expect(alerts.map((a) => a.url)).toEqual(["https://a/1"]);
    expect(alerts[0].reason).toBe("Sharp price move");
  });
});

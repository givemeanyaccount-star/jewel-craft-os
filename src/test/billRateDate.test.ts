import { describe, it, expect } from "vitest";
import { footerRateDate } from "@/lib/billRateDate";

describe("footerRateDate", () => {
  it("uses the order date when the bill was priced at the order-date rate", () => {
    expect(footerRateDate({ order_date: "2026-11-20", rate_basis: "order", issued_at: "2026-12-07T08:00:00" })).toBe("2026-11-20");
  });
  it("uses the bill date when an ordered bill was priced at the sale-day rate", () => {
    expect(footerRateDate({ order_date: "2026-11-20", rate_basis: "sale", issued_at: "2026-12-07T08:00:00" })).toBe("2026-12-07");
  });
  it("uses the bill date when there is no order date", () => {
    expect(footerRateDate({ order_date: null, rate_basis: "order", issued_at: "2026-12-07T08:00:00" })).toBe("2026-12-07");
  });
  it("falls back to today for an undated draft", () => {
    expect(footerRateDate({}, new Date(2026, 11, 7))).toBe("2026-12-07");
  });
});

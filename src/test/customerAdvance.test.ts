import { describe, it, expect } from "vitest";
import { reconcile, CUSTOMER_ADVANCE_REF, isAdvanceRow, classifyPayment } from "@/lib/format";

describe("customer advance balance on a bill", () => {
  it.each([
    { method: "cash", reference: "ADVANCE" },
    { method: "advance" },
  ])("recognizes sale-time advance %j without counting it twice", (payment) => {
    const row = { ...payment, amount: 199000, paid_at: "2026-11-25T06:15:00Z" };
    expect(isAdvanceRow(row)).toBe(true);
    expect(classifyPayment(row)).toBe("advance");
    const rec = reconcile({ total: 199000, payments: [row], balanceDue: 0 });
    expect(rec.advanceApplied).toBe(199000);
    expect(rec.netPayable).toBe(0);
    expect(rec.modeRows).toEqual([]);
    expect(rec.totalReceived).toBe(199000);
    expect(rec.balanceDue).toBe(0);
  });

  it("combines dated sale-time, saved and order advances with the remaining cash payment", () => {
    const rec = reconcile({
      total: 100000,
      payments: [
        { amount: 10000, method: "cash", reference: "ADVANCE", paid_at: "2026-11-25T06:15:00Z" },
        { amount: 20000, method: "cash", reference: CUSTOMER_ADVANCE_REF },
        { amount: 30000, method: "bank_transfer", order_id: "order-1" },
        { amount: 40000, method: "cash" },
      ],
    });
    expect(rec.advanceApplied).toBe(60000);
    expect(rec.netPayable).toBe(40000);
    expect(rec.modeRows).toEqual([["cash", 40000]]);
    expect(rec.totalReceived).toBe(100000);
    expect(rec.balanceDue).toBe(0);
  });

  it("keeps old metal and ordinary cash out of the advance deduction", () => {
    expect(isAdvanceRow({ method: "old_gold", reference: "ADVANCE", order_id: "order-1" })).toBe(false);
    expect(isAdvanceRow({ method: "cash" })).toBe(false);
    expect(isAdvanceRow(null)).toBe(false);
  });

  it("counts saved advances paid on two dates as advance, not sale payments", () => {
    const rec = reconcile({
      total: 100000, oldGoldCredit: 0, vat: 0, sdTax: 0, roundOff: 0, balanceDue: 0, keptOnOrder: 0,
      payments: [
        { amount: 20000, method: "cash", reference: CUSTOMER_ADVANCE_REF, paid_at: "2026-09-01T06:15:00Z" },
        { amount: 30000, method: "esewa", reference: CUSTOMER_ADVANCE_REF, paid_at: "2026-10-01T06:15:00Z" },
        { amount: 50000, method: "cash" },
      ] as any,
    });
    expect(rec.advanceApplied).toBe(50000);
    expect(rec.netPayable).toBe(50000);
    expect(rec.modeRows).toEqual([["cash", 50000]]);
  });
});

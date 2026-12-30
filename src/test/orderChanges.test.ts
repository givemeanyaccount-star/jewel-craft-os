import { describe, expect, it } from "vitest";
import {
  advanceEditable, describeChanges, diffOrderLine, orderHeaderEditProblem, orderLineEditProblem,
} from "@/lib/orderChanges";

const base = { description: "Ring", metal: "gold", purity: "22K", quantity: 1, expected_gross_weight: 10, rate: 15000, wastage_input: 5, wastage_type: "percentage", photos: [] };

describe("order change rules", () => {
  it("lists old and new values of what was edited", () => {
    const changes = diffOrderLine(base, { ...base, rate: 15500, quantity: 2 });
    expect(describeChanges(changes)).toBe("Qty: 1 → 2; Rate/g: 15000.00 → 15500.00");
    expect(diffOrderLine(base, { ...base })).toEqual([]);
  });

  it("refuses to save when nothing changed", () => {
    expect(orderLineEditProblem({ changes: [], issued: false, receivedQty: 0 })).toMatch(/Nothing/);
  });

  it("locks metal and purity once pieces are received", () => {
    const changes = diffOrderLine(base, { ...base, purity: "24K" });
    expect(orderLineEditProblem({ changes, issued: true, receivedQty: 1, reason: "customer asked" })).toMatch(/Metal and purity/);
    expect(orderLineEditProblem({ changes, issued: false, receivedQty: 0 })).toBeNull();
  });

  it("needs a reason after metal is issued to the karigar", () => {
    const changes = diffOrderLine(base, { ...base, rate: 16000 });
    expect(orderLineEditProblem({ changes, issued: true, receivedQty: 0, reason: " " })).toMatch(/reason/);
    expect(orderLineEditProblem({ changes, issued: true, receivedQty: 0, reason: "new rate agreed" })).toBeNull();
  });

  it("never allows a billed or cancelled item to change", () => {
    const changes = diffOrderLine(base, { ...base, rate: 16000 });
    expect(orderLineEditProblem({ changes, status: "billed", issued: true, receivedQty: 1, reason: "fix" })).toMatch(/billed or cancelled/);
  });

  it("keeps order dates sensible", () => {
    const changes = [{ field: "order_date", label: "Order date", from: "a", to: "b" }];
    expect(orderHeaderEditProblem({ changes, order_date: "2026-12-31", today: "2026-12-30" })).toMatch(/future/);
    expect(orderHeaderEditProblem({ changes, order_date: "2026-12-20", promised_date: "2026-12-10", today: "2026-12-30" })).toMatch(/before/);
    expect(orderHeaderEditProblem({ changes, order_date: "2026-12-20", promised_date: "2026-12-25", today: "2026-12-30" })).toBeNull();
  });

  it("lets only advances that are not on a bill be changed", () => {
    expect(advanceEditable({ amount: 5000, method: "cash", invoice_id: null })).toBe(true);
    expect(advanceEditable({ amount: 5000, method: "cash", invoice_id: "x" })).toBe(false);
    expect(advanceEditable({ amount: -5000, method: "cash", invoice_id: null })).toBe(false);
    expect(advanceEditable({ amount: 5000, method: "old_gold", reference: "OG-26-00001" })).toBe(false);
    expect(advanceEditable({ amount: 5000, method: "old_gold", reference: "OG-PENDING" })).toBe(true);
  });
});

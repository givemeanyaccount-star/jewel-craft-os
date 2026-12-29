import { describe, expect, it } from "vitest";
import { orderEstimateBill, isOldMetalPending, OLD_METAL_PENDING_REF } from "@/lib/orders";

describe("order estimate bill", () => {
  it("charges SD tax only on what is left after old metal", () => {
    const b = orderEstimateBill({
      lines: [{ amount: 100000 }],
      advances: [{ method: "old_gold", amount: 40000 }, { method: "cash", amount: 10000 }],
      vatEnabled: false, sdTaxRate: 0.5,
    });
    expect(b.tax.sdTax).toBe(300);
    expect(b.grossEstimate).toBe(100300);
    expect(b.netEstimate).toBe(60300);
    expect(b.balance).toBe(50300);
  });

  it("charges SD tax on the full goods value without old metal", () => {
    const b = orderEstimateBill({ lines: [{ amount: 100000 }], vatEnabled: false, sdTaxRate: 0.5 });
    expect(b.tax.sdTax).toBe(500);
    expect(b.balance).toBe(100500);
  });

  it("keeps stones out of SD tax and adds VAT on them only when enabled", () => {
    const off = orderEstimateBill({ lines: [{ amount: 110000, stones: 10000 }], vatEnabled: false, sdTaxRate: 0.5, vatRate: 13 });
    expect(off.tax.sdTax).toBe(500);
    expect(off.tax.vat).toBe(0);
    const on = orderEstimateBill({ lines: [{ amount: 110000, stones: 10000 }], vatEnabled: true, sdTaxRate: 0.5, vatRate: 13 });
    expect(on.tax.vat).toBe(1300);
    expect(on.grossEstimate).toBe(111800);
  });

  it("never shows a negative balance when old metal and advances exceed the estimate", () => {
    const b = orderEstimateBill({
      lines: [{ amount: 50000 }], advances: [{ method: "old_gold", amount: 60000 }, { method: "cash", amount: 5000 }],
      vatEnabled: false, sdTaxRate: 0.5,
    });
    expect(b.tax.sdTax).toBe(0);
    expect(b.balance).toBe(0);
  });

  it("recognises an old metal advance waiting for its receipt", () => {
    expect(isOldMetalPending({ method: "old_gold", reference: OLD_METAL_PENDING_REF })).toBe(true);
    expect(isOldMetalPending({ method: "old_gold", reference: "OG-00012" })).toBe(false);
    expect(isOldMetalPending({ method: "cash", reference: OLD_METAL_PENDING_REF })).toBe(false);
  });
});

import { describe, expect, it } from "vitest";
import { buildSalePaymentRows } from "@/lib/salePayments";
import { isAdvanceRow } from "@/lib/format";

const ctx = { invoiceId: "inv", customerId: "cust", userId: "u", today: "2026-12-20", now: "2026-12-20T10:00:00.000Z" };

describe("sale payment rows", () => {
  it("gives a dated advance and a cash payment the same fields, each with a paid date", () => {
    const rows = buildSalePaymentRows([
      { method: "advance", amount: 158000, paid_on: "2026-11-08" },
      { method: "cash", amount: 25000 },
      { method: "cheque", amount: 1000, cheque_no: " 4455 NIC " },
      { method: "cash", amount: 0 },
    ], ctx);
    expect(rows).toHaveLength(3);
    const keys = rows.map((r) => Object.keys(r).sort().join(","));
    expect(new Set(keys).size).toBe(1);
    expect(rows.every((r) => !!r.paid_at)).toBe(true);
    expect(rows[0]).toMatchObject({ amount: 158000, method: "cash", reference: "ADVANCE", paid_at: "2026-11-08T06:15:00.000Z" });
    expect(isAdvanceRow(rows[0])).toBe(true);
    expect(rows[1]).toMatchObject({ amount: 25000, method: "cash", reference: null, notes: null, paid_at: ctx.now });
    expect(isAdvanceRow(rows[1])).toBe(false);
    expect(rows[2].notes).toBe("Cheque no. 4455 NIC");
  });
});

import { describe, expect, it } from "vitest";
import { customerSalesLedger, type CustomerLedgerSale, type CustomerLedgerPayment } from "@/lib/customerSalesLedger";

const sale: CustomerLedgerSale = { id: "bill", invoice_number: "INV-1", issued_at: "2026-12-01T10:00:00Z", status: "partial", total: 1000, amount_paid: 500, balance_due: 500, old_gold_credit: 200 };
const payment: CustomerLedgerPayment = { id: "p1", invoice_id: "bill", amount: 200, paid_at: "2026-12-02T10:00:00Z", method: "cash", reference: null, notes: null };

describe("customer sales ledger", () => {
  it("shows each sale's recorded credit due without deducting old metal twice", () => {
    const ledger = customerSalesLedger([sale], [payment]);
    expect(ledger.outstanding).toBe(500);
    expect(ledger.billed).toBe(1000);
    expect(ledger.paid).toBe(500);
    expect(ledger.unpaidCount).toBe(1);
  });
  it("shows settlement and the dated payments after credit is paid", () => {
    const ledger = customerSalesLedger([{ ...sale, status: "paid", amount_paid: 1000, balance_due: 0 }], [payment, { ...payment, id: "p2", amount: 800, paid_at: "2026-12-09T10:00:00Z" }]);
    expect(ledger.outstanding).toBe(0);
    expect(ledger.unpaidCount).toBe(0);
    expect(ledger.rows[0].lastPaymentAt).toBe("2026-12-09T10:00:00Z");
    expect(ledger.rows[0].payments.map((p) => p.amount)).toEqual([200, 800]);
  });
  it("keeps refunds dated but does not call them a received payment", () => {
    const ledger = customerSalesLedger([sale], [{ ...payment, id: "refund", amount: -100, paid_at: "2026-12-10T10:00:00Z" }, payment]);
    expect(ledger.rows[0].lastPaymentAt).toBe(payment.paid_at);
    expect(ledger.rows[0].payments.map((p) => p.amount)).toEqual([200, -100]);
  });
  it("excludes cancelled, refunded and draft sales from outstanding totals", () => {
    const ledger = customerSalesLedger([sale, ...["cancelled", "refunded", "draft"].map((status) => ({ ...sale, id: status, status }))], []);
    expect(ledger.rows).toHaveLength(4);
    expect(ledger.outstanding).toBe(500);
  });
  it("does not apply unapplied customer or order advances to a sale", () => {
    const ledger = customerSalesLedger([sale], [{ ...payment, invoice_id: null, amount: 500 }]);
    expect(ledger.rows[0].payments).toEqual([]);
    expect(ledger.outstanding).toBe(500);
    expect(ledger.rows[0].lastPaymentAt).toBeNull();
  });
});
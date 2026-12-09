import { describe, expect, it } from "vitest";
import {
  buildMovements, dayPosition, expenseSummary, partyLedger, purchaseDue, salesWithDue, type CashBookEntry,
} from "@/lib/cashBook";

const DAY = "2026-12-09";
const at = (day: string) => `${day}T06:00:00Z`;
const pay = (id: string, amount: number, method: string, day = DAY, extra: any = {}) => ({ id, amount, method, paid_at: at(day), ...extra });
const entry = (id: string, over: Partial<CashBookEntry>): CashBookEntry => ({
  id, entry_no: `CB-${id}`, entry_date: DAY, direction: "out", kind: "expense", category: "Tea / coffee",
  instrument: "cash", amount: 100, created_at: at(DAY), ...over,
});

describe("day book", () => {
  it("adds cash in, takes cash out and carries yesterday's cash forward", () => {
    const moves = buildMovements({
      payments: [pay("old", 5000, "cash", "2026-12-08"), pay("a", 20000, "cash"), pay("refund", -1500, "cash")],
      entries: [entry("tea", { amount: 250 })],
    });
    const p = dayPosition(moves, DAY);
    expect(p.openingCash).toBe(5000);
    expect(p.cashIn).toBe(20000);
    expect(p.cashOut).toBe(1750);
    expect(p.closingCash).toBe(23250);
  });

  it("keeps received cheques in hand until deposited and counts them with the cash that should be present", () => {
    const moves = buildMovements({
      payments: [pay("cash", 10000, "cash"), pay("chq", 40000, "cheque"), pay("chq-old", 15000, "cheque", "2026-12-08")],
      entries: [entry("dep", { kind: "transfer", category: "cheque_deposit", instrument: "cheque", amount: 15000 })],
    });
    const p = dayPosition(moves, DAY);
    expect(p.openingCheques).toBe(15000);
    expect(p.chequesReceived).toBe(40000);
    expect(p.chequesDeposited).toBe(15000);
    expect(p.chequesInHand).toBe(40000);
    expect(p.shouldBePresent).toBe(50000);
  });

  it("does not take a cheque the shop writes out of the drawer", () => {
    const moves = buildMovements({
      payments: [pay("cash", 10000, "cash")],
      entries: [entry("party", { kind: "party_payment", category: "Gold / bullion", instrument: "cheque", amount: 90000 })],
    });
    const p = dayPosition(moves, DAY);
    expect(p.chequesIssued).toBe(90000);
    expect(p.shouldBePresent).toBe(10000);
    expect(p.totalOut).toBe(90000);
  });

  it("moves cash to the bank without calling it spending", () => {
    const moves = buildMovements({
      payments: [pay("cash", 10000, "cash")],
      entries: [entry("bank", { kind: "transfer", category: "cash_to_bank", amount: 6000 })],
    });
    const p = dayPosition(moves, DAY);
    expect(p.closingCash).toBe(4000);
    expect(p.totalOut).toBe(0);
  });

  it("leaves out old metal credit, credit sales, wallet money and cancelled entries from the drawer", () => {
    const moves = buildMovements({
      payments: [pay("og", 50000, "old_gold"), pay("cr", 7000, "credit"), pay("wallet", 3000, "esewa")],
      entries: [entry("void", { amount: 999, voided_at: at(DAY) })],
    });
    const p = dayPosition(moves, DAY);
    expect(p.shouldBePresent).toBe(0);
    expect(p.bankIn).toBe(3000);
    expect(p.rows).toHaveLength(1);
  });

  it("counts standalone old metal bought and karigar payments as money out", () => {
    const moves = buildMovements({
      oldMetal: [{ id: "o", receipt_number: "OG-1", total_amount: 8000, payment_method: "cash", purchased_at: at(DAY) }],
      karigarPayments: [{ id: "k", amount: 2000, payment_date: DAY, method: "Cash", created_at: at(DAY) }],
    });
    expect(dayPosition(moves, DAY).cashOut).toBe(10000);
  });

  it("lists the day's sales that still have payment due", () => {
    const sale = (id: string, due: number, status = "partial", day = DAY) =>
      ({ id, invoice_number: id, issued_at: at(day), status, total: 1000, amount_paid: 1000 - due, balance_due: due });
    const due = salesWithDue([sale("a", 400), sale("b", 0, "paid"), sale("c", 300, "cancelled"), sale("d", 200, "partial", "2026-12-08")], DAY);
    expect(due.rows.map((r) => r.id)).toEqual(["a"]);
    expect(due.totalDue).toBe(400);
  });
});

describe("party ledger", () => {
  const purchases = [
    { id: "p1", purchase_no: "PUR-1", purchase_date: "2026-12-01", supplier_id: "s", total_amount: 100000 },
    { id: "p2", purchase_no: "PUR-2", purchase_date: "2026-12-05", supplier_id: "s", total_amount: 50000 },
  ];
  const payments = [
    entry("x", { kind: "party_payment", category: "Gold / bullion", amount: 60000, entry_date: "2026-12-02", supplier_id: "s", purchase_id: "p1" }),
    entry("y", { kind: "party_payment", category: "Stones", amount: 20000, entry_date: "2026-12-06", supplier_id: "s", voided_at: at(DAY) }),
  ];

  it("shows what is still owed after each purchase and payment", () => {
    const ledger = partyLedger(purchases, payments);
    expect(ledger.rows.map((r) => r.balance)).toEqual([100000, 40000, 90000]);
    expect(ledger.billed).toBe(150000);
    expect(ledger.paid).toBe(60000);
    expect(ledger.due).toBe(90000);
  });

  it("works out the amount still due on one purchase", () => {
    expect(purchaseDue(purchases[0], payments)).toBe(40000);
    expect(purchaseDue(purchases[1], payments)).toBe(50000);
  });
});

describe("expenses ledger", () => {
  it("totals expenses by what they were for and ignores cancelled ones", () => {
    const summary = expenseSummary([
      entry("1", { amount: 120 }), entry("2", { amount: 80 }), entry("3", { category: "Stationery", amount: 500 }),
      entry("4", { category: "Advertisement", amount: 9000, voided_at: at(DAY) }),
      entry("5", { kind: "other", category: "Other payment", amount: 700 }),
    ]);
    expect(summary.total).toBe(700);
    expect(summary.byCategory).toEqual([{ category: "Stationery", amount: 500 }, { category: "Tea / coffee", amount: 200 }]);
  });
});

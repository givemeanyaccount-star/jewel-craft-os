import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  computeInvoiceTaxes,
  discountForTargetTotal,
  discountForTargetRefund,
  solveTargetTotal,
  solveTargetRefund,
  advanceReceivedFromPayments,
  refundPaidFromPayments,
  netPayableOf,
  refundDueOf,
  refundDueOfCredits,
  changeReturnedFromPayments,
  CHANGE_NOTE,
  classifyPayment,
  reconcile,
  round2,
} from "@/lib/format";
import { paymentModeSummary, paymentLedgerRows, ledgerNet } from "@/lib/paymentLedger";

/**
 * End-to-end check of the order-advance money trail:
 *
 *   Order advances ──► POS (old metal advance = pre-tax credit, cash advance = post-tax deduction,
 *                           excess advance = refund; both advances are adjustable per bill)
 *                 ──► checkout writes invoice + attaches/splits advance rows + a negative refund row
 *                 ──► InvoiceDetail / printed bill re-derive the same Net Payable and refund
 *
 * POS, InvoiceDetail and PrintDocument must all land on identical numbers.
 */

type Payment = { id: string; order_id: string | null; invoice_id: string | null; method: string; amount: number };

const SETTINGS = { vatRate: 13, vatEnabled: true, sdTaxRate: 0.5 };

/** POS pricing state for a bill pulled from an order. */
function posState(opts: {
  subtotal: number;
  stonesTotal: number;
  walkInOldMetal?: number;
  orderPayments: Payment[];
  manualPaid?: number;
  applyCash?: number;      // defaults to the whole cash advance
  applyOldMetal?: number;  // defaults to the whole old metal advance
  refundInput?: number;    // undefined = refund the whole excess
  targetNetPayable?: number;
  targetRefund?: number;
}) {
  const manualPaid = round2(opts.manualPaid ?? 0);
  // POS.loadOrder: split the order advances by type.
  const advanceOldMetal = round2(
    opts.orderPayments.filter((p) => p.method === "old_gold").reduce((a, p) => a + p.amount, 0),
  );
  const advanceCash = round2(
    opts.orderPayments.filter((p) => p.method !== "old_gold").reduce((a, p) => a + p.amount, 0),
  );
  const appliedOldMetalAdv = round2(Math.max(0, Math.min(opts.applyOldMetal ?? advanceOldMetal, advanceOldMetal)));
  const advanceRequested = round2(Math.max(0, Math.min(opts.applyCash ?? advanceCash, advanceCash)));
  // Applied old-metal advance joins the old metal credit so the SD tax base is right.
  const oldGoldCredit = round2((opts.walkInOldMetal ?? 0) + appliedOldMetalAdv);

  const base = { subtotal: opts.subtotal, stonesTotal: opts.stonesTotal, oldGoldCredit, ...SETTINGS };

  let discount = 0;
  if (opts.targetRefund != null) {
    discount = discountForTargetRefund({ ...base, advanceApplied: advanceRequested, targetRefund: opts.targetRefund });
  } else if (opts.targetNetPayable != null) {
    discount = discountForTargetTotal({ ...base, targetTotal: round2(opts.targetNetPayable + advanceRequested) });
  }

  const tax = computeInvoiceTaxes({ ...base, discount });
  const refundDue = refundDueOf(tax.total, advanceRequested);
  const refund = opts.refundInput == null
    ? refundDue
    : round2(Math.max(0, Math.min(opts.refundInput, refundDue)));
  const advanceConsumed = round2(advanceRequested - (refundDue - refund));
  const appliedAdvance = round2(advanceConsumed - refund);
  const netPayable = netPayableOf(tax.total, appliedAdvance);
  const paid = round2(manualPaid + appliedAdvance);
  const balance = round2(Math.max(0, tax.total - paid));

  return {
    discount, tax, advanceCash, advanceOldMetal, appliedOldMetalAdv, oldGoldCredit,
    advanceRequested, refundDue, refund, advanceConsumed, appliedAdvance, netPayable, paid, balance,
  };
}

/** POS.checkout: persist the invoice and attach/split the advances, exactly as the page does. */
function checkout(state: ReturnType<typeof posState>, orderPayments: Payment[], orderId: string) {
  const invoiceId = "inv-1";
  const invoice = {
    id: invoiceId,
    subtotal: state.tax.subtotal,
    stones_total: state.tax.stonesTotal,
    discount: state.tax.discount,
    vat_amount: state.tax.vat,
    sd_tax: state.tax.sdTax,
    old_gold_credit: state.tax.oldGoldCredit,
    total: state.tax.total,
    amount_paid: state.paid,
    balance_due: state.balance,
  };

  const rows: Payment[] = orderPayments.map((p) => ({ ...p }));

  const consume = (isOldMetal: boolean, want: number) => {
    let remaining = round2(want);
    for (const p of [...rows]) {
      if (remaining <= 0.004) break;
      if ((p.method === "old_gold") !== isOldMetal) continue;
      if (p.invoice_id != null || p.amount <= 0) continue;
      if (p.amount <= remaining + 0.004) {
        p.invoice_id = invoiceId;
        remaining = round2(remaining - p.amount);
      } else {
        p.amount = round2(p.amount - remaining);
        rows.push({ id: `${p.id}-split`, order_id: orderId, invoice_id: invoiceId, method: p.method, amount: remaining });
        remaining = 0;
      }
    }
  };
  consume(true, state.appliedOldMetalAdv);
  consume(false, state.advanceConsumed);

  if (state.refund > 0.004) {
    rows.push({ id: "refund", order_id: null, invoice_id: invoiceId, method: "cash", amount: round2(-state.refund) });
  }

  return { invoice, payments: rows };
}

/** What InvoiceDetail and PrintDocument each read: payments filtered to this invoice. */
function readSurface(invoice: { total: number }, payments: Payment[], invoiceId: string) {
  const attached = payments.filter((p) => p.invoice_id === invoiceId);
  const advanceReceived = advanceReceivedFromPayments(attached);
  const refundPaid = refundPaidFromPayments(attached);
  return { advanceReceived, refundPaid, netPayable: netPayableOf(invoice.total, advanceReceived) };
}

const scenarios = [
  {
    name: "cash advance only, fully consumed",
    subtotal: 250000, stonesTotal: 0, target: 180000,
    orderPayments: [{ id: "p1", order_id: "o1", invoice_id: null, method: "cash", amount: 25000 }],
  },
  {
    name: "old metal advance only (pre-tax credit, no advance line on the bill)",
    subtotal: 250000, stonesTotal: 0, target: 150000,
    orderPayments: [{ id: "p1", order_id: "o1", invoice_id: null, method: "old_gold", amount: 40000 }],
  },
  {
    name: "old metal + cash advance together",
    subtotal: 320000, stonesTotal: 20000, target: 175000,
    orderPayments: [
      { id: "p1", order_id: "o1", invoice_id: null, method: "old_gold", amount: 45000 },
      { id: "p2", order_id: "o1", invoice_id: null, method: "bank_transfer", amount: 30000 },
    ],
  },
  {
    name: "walk-in old metal plus both advance types and a fractional target",
    subtotal: 412345.67, stonesTotal: 12345.67, walkInOldMetal: 33333.33, target: 149999.99,
    orderPayments: [
      { id: "p1", order_id: "o1", invoice_id: null, method: "old_gold", amount: 21111.11 },
      { id: "p2", order_id: "o1", invoice_id: null, method: "fonepay", amount: 17777.77 },
    ],
  },
] as const;

describe("Net Payable is identical across POS, InvoiceDetail and the printed bill", () => {
  for (const s of scenarios) {
    it(s.name, () => {
      const orderPayments = s.orderPayments.map((p) => ({ ...p })) as Payment[];
      const pos = posState({
        subtotal: s.subtotal,
        stonesTotal: s.stonesTotal,
        walkInOldMetal: (s as any).walkInOldMetal,
        orderPayments,
        targetNetPayable: s.target,
      });

      const { invoice, payments } = checkout(pos, orderPayments, "o1");
      const invoiceDetail = readSurface(invoice, payments, invoice.id);
      const printed = readSurface(invoice, payments, invoice.id);

      // Same advance figure and same Net Payable everywhere.
      expect(invoiceDetail.advanceReceived).toBe(pos.appliedAdvance);
      expect(printed.advanceReceived).toBe(pos.appliedAdvance);
      expect(invoiceDetail.netPayable).toBe(pos.netPayable);
      expect(printed.netPayable).toBe(pos.netPayable);

      // The auto-discount hits the requested Net Payable when one was asked for.
      if (s.target != null) expect(pos.netPayable).toBeCloseTo(s.target, 2);

      // Old-metal advances never appear as an advance line — they live in the credit.
      expect(invoiceDetail.advanceReceived).toBe(
        round2(payments.filter((p) => p.invoice_id === invoice.id && p.method !== "old_gold")
          .reduce((a, p) => a + p.amount, 0)),
      );
      expect(invoice.old_gold_credit).toBe(pos.oldGoldCredit);

      // Money is conserved: nothing of the order advance is lost or double-counted.
      const totalAfter = round2(payments.reduce((a, p) => a + p.amount, 0));
      const totalBefore = round2(s.orderPayments.reduce((a, p) => a + p.amount, 0));
      expect(totalAfter).toBe(totalBefore);

      // Ledger identity: total = net payable + advance; balance = total − paid.
      expect(round2(pos.netPayable + pos.appliedAdvance)).toBe(pos.tax.total);
      expect(invoice.balance_due).toBe(round2(invoice.total - invoice.amount_paid));
    });
  }

  it("refunds the excess when the advance is larger than the bill", () => {
    const orderPayments: Payment[] = [
      { id: "p1", order_id: "o1", invoice_id: null, method: "cash", amount: 120000 },
    ];
    const pos = posState({ subtotal: 90000, stonesTotal: 0, orderPayments });
    const { invoice, payments } = checkout(pos, orderPayments, "o1");
    const read = readSurface(invoice, payments, invoice.id);

    expect(pos.refundDue).toBe(round2(120000 - invoice.total));
    expect(pos.refund).toBe(pos.refundDue);
    expect(pos.netPayable).toBe(0);
    expect(read.refundPaid).toBe(pos.refund);
    expect(read.netPayable).toBe(0);
    // Every rupee of the advance is either credited or handed back.
    expect(round2(pos.appliedAdvance + pos.refund)).toBe(120000);
    // Invoice payment rows sum to what the invoice says was paid.
    const attached = round2(payments.filter((p) => p.invoice_id === invoice.id).reduce((a, p) => a + p.amount, 0));
    expect(attached).toBe(invoice.amount_paid);
    expect(invoice.balance_due).toBe(0);
  });

  it("keeps part of the excess on the order when a smaller refund is paid out", () => {
    const orderPayments: Payment[] = [
      { id: "p1", order_id: "o1", invoice_id: null, method: "cash", amount: 120000 },
    ];
    const pos = posState({ subtotal: 90000, stonesTotal: 0, orderPayments, refundInput: 5000 });
    const { invoice, payments } = checkout(pos, orderPayments, "o1");
    const read = readSurface(invoice, payments, invoice.id);

    expect(pos.refund).toBe(5000);
    expect(read.refundPaid).toBe(5000);
    const leftOnOrder = round2(payments.filter((p) => p.invoice_id == null).reduce((a, p) => a + p.amount, 0));
    expect(leftOnOrder).toBe(round2(pos.refundDue - 5000));
    expect(round2(payments.reduce((a, p) => a + p.amount, 0))).toBe(round2(120000 - 5000));
    expect(read.netPayable).toBe(0);
  });

  it("clamps an over-typed refund to the maximum refundable", () => {
    const orderPayments: Payment[] = [
      { id: "p1", order_id: "o1", invoice_id: null, method: "cash", amount: 120000 },
    ];
    const over = posState({ subtotal: 90000, stonesTotal: 0, orderPayments, refundInput: 999999 });
    const capped = posState({ subtotal: 90000, stonesTotal: 0, orderPayments });

    expect(over.refund).toBe(over.refundDue);
    expect(over.refund).toBe(capped.refund);
    expect(over.appliedAdvance).toBe(capped.appliedAdvance);

    const a = checkout(over, orderPayments.map((p) => ({ ...p })), "o1");
    const b = checkout(capped, orderPayments.map((p) => ({ ...p })), "o1");
    expect(a.invoice).toEqual(b.invoice);
    expect(readSurface(a.invoice, a.payments, a.invoice.id))
      .toEqual(readSurface(b.invoice, b.payments, b.invoice.id));
    // Money conserved: advance out = refund + what settled the bill.
    expect(round2(over.appliedAdvance + over.refund)).toBe(120000);
  });



  it("saves the old metal advance for later items when it is not adjusted on this bill", () => {
    const orderPayments: Payment[] = [
      { id: "p1", order_id: "o1", invoice_id: null, method: "old_gold", amount: 60000 },
    ];
    const applied = posState({ subtotal: 200000, stonesTotal: 0, orderPayments });
    const half = posState({ subtotal: 200000, stonesTotal: 0, orderPayments, applyOldMetal: 25000 });
    const none = posState({ subtotal: 200000, stonesTotal: 0, orderPayments, applyOldMetal: 0 });

    expect(applied.oldGoldCredit).toBe(60000);
    expect(half.oldGoldCredit).toBe(25000);
    expect(none.oldGoldCredit).toBe(0);
    // Less credit applied ⇒ a bigger bill (and a bigger SD tax base).
    expect(none.tax.total).toBeGreaterThan(half.tax.total);
    expect(half.tax.total).toBeGreaterThan(applied.tax.total);

    const { invoice, payments } = checkout(half, orderPayments, "o1");
    expect(invoice.old_gold_credit).toBe(25000);
    const leftOnOrder = round2(payments.filter((p) => p.invoice_id == null).reduce((a, p) => a + p.amount, 0));
    expect(leftOnOrder).toBe(35000);
    expect(round2(payments.reduce((a, p) => a + p.amount, 0))).toBe(60000);
  });

  it("solves the discount so the refund equals the target", () => {
    const orderPayments: Payment[] = [
      { id: "p1", order_id: "o1", invoice_id: null, method: "cash", amount: 150000 },
    ];
    const pos = posState({ subtotal: 120000, stonesTotal: 8000, orderPayments, targetRefund: 45000 });
    const { invoice, payments } = checkout(pos, orderPayments, "o1");
    const read = readSurface(invoice, payments, invoice.id);

    // The solver works to the nearest paisa.
    expect(Math.abs(pos.refund - 45000)).toBeLessThanOrEqual(0.02);
    expect(read.refundPaid).toBe(pos.refund);
    expect(Math.abs(round2(invoice.total + pos.refund) - 150000)).toBeLessThanOrEqual(0.02);
    expect(read.netPayable).toBe(0);
  });

  it("reconciles the bill identically for the invoice screen and the printed bill", () => {
    const orderPayments: Payment[] = [
      { id: "p1", order_id: "o1", invoice_id: null, method: "old_gold", amount: 40000 },
      { id: "p2", order_id: "o1", invoice_id: null, method: "cash", amount: 60000 },
    ];
    // Only part of the cash advance is applied; the rest stays on the order.
    const pos = posState({ subtotal: 300000, stonesTotal: 10000, orderPayments, applyCash: 35000, manualPaid: 50000 });
    const { invoice, payments } = checkout(pos, orderPayments, "o1");
    const attached = payments.filter((p) => p.invoice_id === invoice.id);
    const kept = round2(payments.filter((p) => p.invoice_id == null).reduce((a, p) => a + p.amount, 0));
    // At-sale cash isn't part of the order rows in this model; add it as the POS would.
    attached.push({ id: "s1", order_id: null, invoice_id: invoice.id, method: "cash", amount: 50000 });

    const rec = reconcile({
      total: invoice.total,
      oldGoldCredit: invoice.old_gold_credit,
      vat: invoice.vat_amount,
      sdTax: invoice.sd_tax,
      balanceDue: null,
      keptOnOrder: kept,
      payments: attached,
    });

    expect(rec.advanceApplied).toBe(pos.appliedAdvance);
    expect(rec.netPayable).toBe(netPayableOf(invoice.total, pos.appliedAdvance));
    expect(rec.atSaleTotal).toBe(50000);
    expect(rec.keptOnOrder).toBe(kept);
    expect(rec.taxes).toBe(round2(invoice.vat_amount + invoice.sd_tax));
    expect(rec.totalReceived).toBe(
      round2(rec.oldGold + rec.advanceApplied + rec.atSaleTotal - rec.refundPaid),
    );
    expect(rec.balanceDue).toBe(round2(Math.max(0, rec.netPayable - rec.atSaleTotal + rec.refundPaid)));
  });


  it("refunds the surplus when the old metal trade-in exceeds the bill (no order)", () => {
    const tax = computeInvoiceTaxes({
      subtotal: 100000, stonesTotal: 0, discount: 0, oldGoldCredit: 150000, ...SETTINGS,
    });
    expect(tax.total).toBe(0);                 // the bill never goes negative
    expect(tax.creditApplied).toBe(tax.grossTotal);
    expect(round2(tax.creditUnused)).toBe(round2(150000 - tax.grossTotal));

    const refund = refundDueOfCredits(tax.grossTotal, 150000);
    expect(refund).toBe(tax.creditUnused);

    // Persisted as a negative payment row; money conserves.
    const payments = [
      { id: "r1", order_id: null, invoice_id: "i1", method: "cash", amount: -refund },
    ];
    const rec = reconcile({
      total: tax.total, oldGoldCredit: tax.creditApplied, vat: tax.vat, sdTax: tax.sdTax,
      balanceDue: null, payments,
    });
    expect(rec.refundPaid).toBe(refund);
    expect(rec.netPayable).toBe(0);
    expect(rec.balanceDue).toBe(0);
    expect(round2(rec.oldGold + refund)).toBe(150000);
  });

  it("back-solves the discount from a target refund when the excess comes from old metal", () => {
    const base = { subtotal: 200000, stonesTotal: 0, oldGoldCredit: 260000, ...SETTINGS };
    const d = discountForTargetRefund({ ...base, advanceApplied: 0, targetRefund: 80000 });
    const tax = computeInvoiceTaxes({ ...base, discount: d });
    expect(Math.abs(refundDueOfCredits(tax.grossTotal, 260000) - 80000)).toBeLessThanOrEqual(0.05);
  });

  it("records over-tendered cash as change returned, not as extra revenue", () => {
    const tax = computeInvoiceTaxes({ subtotal: 50000, stonesTotal: 0, ...SETTINGS });
    const tendered = round2(tax.total + 2500);
    const change = round2(tendered - tax.total);
    const payments = [
      { id: "s1", order_id: null, invoice_id: "i1", method: "cash", amount: tendered },
      { id: "c1", order_id: null, invoice_id: "i1", method: "cash", amount: -change, notes: `${CHANGE_NOTE} on invoice INV-1` },
    ];
    expect(changeReturnedFromPayments(payments)).toBe(change);
    expect(refundPaidFromPayments(payments)).toBe(0);   // change is not a refund

    const rec = reconcile({ total: tax.total, oldGoldCredit: 0, vat: tax.vat, sdTax: tax.sdTax, balanceDue: null, payments });
    expect(rec.changeReturned).toBe(change);
    expect(rec.balanceDue).toBe(0);
    expect(rec.totalReceived).toBe(tax.total);
  });

  it("keeps all three surfaces on the shared helpers (no local re-implementation)", () => {
    const root = path.resolve(__dirname, "../..");
    for (const f of ["src/pages/POS.tsx", "src/pages/InvoiceDetail.tsx", "src/components/PrintDocument.tsx"]) {
      const src = readFileSync(path.join(root, f), "utf8");
      expect(src, `${f} should use the shared net-payable helpers`)
        .toMatch(/netPayableOf|reconcile\(/);
      expect(src, `${f} should not hand-roll the net payable subtraction`)
        .not.toMatch(/(total|netTotal)[^\n]*-\s*(applied)?[aA]dvance(Received)?/);
    }
  });
});

describe("payment-mode and ledger rows for payouts", () => {
  const pays = [
    { id: "a1", order_id: "o1", invoice_id: "i1", method: "cash", amount: 5000, notes: "Advance applied" },
    { id: "s1", order_id: null, invoice_id: "i1", method: "cash", amount: 4000 },
    { id: "s2", order_id: null, invoice_id: "i1", method: "fonepay", amount: 1000 },
    { id: "r1", order_id: null, invoice_id: "i1", method: "cash", amount: -1500, reference: "REFUND", notes: "Refund of excess old metal on invoice INV-1" },
    { id: "c1", order_id: null, invoice_id: "i1", method: "cash", amount: -500, reference: "CHANGE", notes: `${CHANGE_NOTE} on invoice INV-1` },
  ];

  it("classifies every row and nets out per mode", () => {
    expect(pays.map(classifyPayment)).toEqual(["advance", "sale", "sale", "refund", "change"]);
    const s = paymentModeSummary(pays);
    const cash = s.rows.find((r) => r.method === "cash")!;
    expect(cash.received).toBe(9000);
    expect(cash.paidOut).toBe(2000);
    expect(cash.net).toBe(7000);
    expect(s.net).toBe(ledgerNet(pays));
    expect(s.net).toBe(8000);
  });

  it("emits balanced ledger rows for refunds and change", () => {
    const rows = paymentLedgerRows(pays);
    expect(rows).toHaveLength(5);
    const refund = rows.find((r) => r.kind === "refund")!;
    expect(refund.debit).toBe("Customer Receivable");
    expect(refund.credit).toBe("Cash Account");
    expect(refund.amount).toBe(1500);
    const change = rows.find((r) => r.kind === "change")!;
    expect(change.credit).toBe("Cash Account");
    expect(rows.reduce((t, r) => t + r.signedAmount, 0)).toBe(ledgerNet(pays));
  });

  it("reconciliation payout rows match the ledger totals", () => {
    const rec = reconcile({ total: 8000, oldGoldCredit: 0, payments: pays as any });
    expect(rec.refundRows).toEqual([["cash", 1500]]);
    expect(rec.changeRows).toEqual([["cash", 500]]);
    const paidOut = [...rec.refundRows, ...rec.changeRows].reduce((s, [, v]) => s + v, 0);
    expect(paidOut).toBe(paymentModeSummary(pays).paidOut);
    expect(rec.totalReceived).toBe(ledgerNet(pays));
  });
});

describe("target total snapping", () => {
  const cases = [
    { subtotal: 187342.37, stonesTotal: 0, target: 150000 },
    { subtotal: 187342.37, stonesTotal: 23111.11, target: 150000 },
    { subtotal: 250000.55, stonesTotal: 10000, oldGoldCredit: 43211.77, target: 175000 },
    { subtotal: 99999.99, stonesTotal: 1234.56, target: 88888 },
  ];
  for (const c of cases) {
    it(`hits ${c.target} exactly for subtotal ${c.subtotal}`, () => {
      const opts = { subtotal: c.subtotal, stonesTotal: c.stonesTotal, oldGoldCredit: c.oldGoldCredit ?? 0 };
      const d = discountForTargetTotal({ ...opts, targetTotal: c.target });
      const total = computeInvoiceTaxes({ ...opts, discount: d }).total;
      expect(Math.abs(total - c.target)).toBeLessThanOrEqual(0.01);
    });
  }

  it("hits a target refund exactly", () => {
    const opts = { subtotal: 50000, stonesTotal: 5000, oldGoldCredit: 120000 };
    const d = discountForTargetRefund({ ...opts, advanceApplied: 20000, targetRefund: 95000 });
    const gross = computeInvoiceTaxes({ ...opts, discount: d }).grossTotal;
    const refund = refundDueOfCredits(gross, 140000);
    expect(Math.abs(refund - 95000)).toBeLessThanOrEqual(0.01);
  });
});


describe("exact round-off solving", () => {
  const cases = [
    { subtotal: 187342.37, stonesTotal: 0, target: 150000 },
    { subtotal: 187342.37, stonesTotal: 23111.11, target: 150000 },
    { subtotal: 250000.55, stonesTotal: 10000, oldGoldCredit: 43211.77, target: 175000 },
    { subtotal: 99999.99, stonesTotal: 1234.56, target: 88888 },
    { subtotal: 123456.78, stonesTotal: 999.99, oldGoldCredit: 5555.55, target: 100000 },
    { subtotal: 61111.11, stonesTotal: 0, target: 60000.5 },
  ];
  for (const c of cases) {
    it(`lands exactly on ${c.target} for subtotal ${c.subtotal}`, () => {
      const opts = { subtotal: c.subtotal, stonesTotal: c.stonesTotal, oldGoldCredit: c.oldGoldCredit ?? 0 };
      const sol = solveTargetTotal({ ...opts, targetTotal: c.target });
      expect(sol.reachable).toBe(true);
      expect(Math.abs(sol.roundOff)).toBeLessThan(1);
      // recomputing with the persisted discount + round-off reproduces the entered amount
      const tax = computeInvoiceTaxes({ ...opts, discount: sol.discount, roundOff: sol.roundOff });
      expect(tax.total).toBe(round2(c.target));
      expect(sol.reached).toBe(round2(c.target));
    });
  }

  it("keeps the plain solver's discount and only absorbs the sub-rupee remainder", () => {
    const opts = { subtotal: 187342.37, stonesTotal: 23111.11, oldGoldCredit: 0 };
    const sol = solveTargetTotal({ ...opts, targetTotal: 150000 });
    expect(sol.discount).toBe(discountForTargetTotal({ ...opts, targetTotal: 150000 }));
  });

  it("reports an unreachable target instead of faking a round-off", () => {
    const opts = { subtotal: 10000, stonesTotal: 0, oldGoldCredit: 0 };
    const sol = solveTargetTotal({ ...opts, targetTotal: 50000 });
    expect(sol.reachable).toBe(false);
    expect(sol.roundOff).toBe(0);
  });

  it("lands a target refund exactly", () => {
    const opts = { subtotal: 50000, stonesTotal: 5000, oldGoldCredit: 120000 };
    const sol = solveTargetRefund({ ...opts, advanceApplied: 20000, targetRefund: 95000 });
    expect(sol.reachable).toBe(true);
    const gross = computeInvoiceTaxes({ ...opts, discount: sol.discount, roundOff: sol.roundOff }).grossTotal;
    expect(refundDueOfCredits(gross, 140000)).toBe(95000);
  });

  it("shows the same rounded total on POS, the invoice screen and the printed bill", () => {
    const opts = { subtotal: 187342.37, stonesTotal: 23111.11, oldGoldCredit: 0 };
    const target = 150000;
    const sol = solveTargetTotal({ ...opts, targetTotal: target });
    // POS
    const tax = computeInvoiceTaxes({ ...opts, discount: sol.discount, roundOff: sol.roundOff });
    // persisted invoice row
    const inv = { total: tax.total, old_gold_credit: tax.creditApplied, round_off: sol.roundOff,
      vat_amount: tax.vat, sd_tax: tax.sdTax, discount: sol.discount };
    // invoice screen / printed bill both read the same reconcile()
    const rec = reconcile({
      total: inv.total, oldGoldCredit: inv.old_gold_credit, vat: inv.vat_amount,
      sdTax: inv.sd_tax, roundOff: inv.round_off, payments: [],
    });
    expect(rec.netPayable).toBe(target);
    expect(rec.roundOff).toBe(sol.roundOff);
    // and recomputing the bill from the saved figures reproduces the same total
    expect(computeInvoiceTaxes({ ...opts, discount: inv.discount, roundOff: inv.round_off }).total).toBe(target);
  });

  it("a zero round-off leaves totals identical to the legacy behaviour", () => {
    const opts = { subtotal: 100000, stonesTotal: 0, oldGoldCredit: 0, discount: 1000 };
    expect(computeInvoiceTaxes({ ...opts, roundOff: 0 })).toEqual(computeInvoiceTaxes(opts));
  });
});

describe("old metal worth more than the bill", () => {
  it("shows the full metal value and the amount returned", () => {
    const tax = computeInvoiceTaxes({ subtotal: 100000, stonesTotal: 0, discount: 0, oldGoldCredit: 150000, ...SETTINGS });
    const back = tax.creditUnused;
    const rec = reconcile({
      total: tax.total, oldGoldCredit: tax.creditApplied, vat: tax.vat, sdTax: tax.sdTax, balanceDue: 0,
      payments: [{ method: "cash", amount: -back, reference: "REFUND", notes: "Refund of excess old metal on invoice INV-1" }],
    });
    expect(rec.oldMetalValue).toBe(150000);
    expect(rec.refundPaid).toBe(back);
    expect(rec.totalReceived).toBe(tax.grossTotal);
    expect(rec.netPayable).toBe(0);
  });

  it("keeps a refunded advance out of the metal value", () => {
    const rec = reconcile({
      total: 0, oldGoldCredit: 100000, balanceDue: 0,
      payments: [
        { method: "cash", amount: 20000, order_id: "o1" },
        { method: "cash", amount: -70000, reference: "REFUND", notes: "Refund of excess old metal and advance on invoice INV-1" },
      ],
    });
    expect(rec.oldMetalValue).toBe(150000);
    expect(rec.totalReceived).toBe(100000);
  });

  it("leaves a later sales-return refund out of the metal value", () => {
    const rec = reconcile({
      total: 50000, oldGoldCredit: 30000, balanceDue: 0,
      payments: [{ method: "cash", amount: 50000 }, { method: "cash", amount: -10000, reference: "REFUND", notes: "Refund on return" }],
    });
    expect(rec.oldMetalValue).toBe(30000);
  });
});

describe("target of zero and refund-by-discount", () => {
  const rates = { vatRate: 13, vatEnabled: false, sdTaxRate: 0.5 };
  const payable = (o: any, sol: any, advance = 0) => {
    const tax = computeInvoiceTaxes({ ...o, discount: sol.discount, roundOff: sol.roundOff });
    return { tax, net: Math.round(Math.max(0, tax.total - advance) * 100) / 100 };
  };

  it.each([
    ["old metal only", { subtotal: 200350, stonesTotal: 0, oldGoldCredit: 200000 }, 0],
    ["advance only", { subtotal: 50210, stonesTotal: 0, oldGoldCredit: 0 }, 50000],
    ["old metal and advance", { subtotal: 260480, stonesTotal: 0, oldGoldCredit: 200000 }, 60000],
    ["bill with stones", { subtotal: 215000, stonesTotal: 15000, oldGoldCredit: 150000, vatEnabled: true }, 65000],
  ])("customer pays 0 with %s writes off only the remainder", (_n, o: any, advance: number) => {
    const opts = { ...rates, ...o };
    const before = computeInvoiceTaxes(opts);
    const owed = Math.round((before.total - advance) * 100) / 100;
    expect(owed).toBeGreaterThan(0);
    const sol = solveTargetTotal({ ...opts, targetTotal: advance });
    expect(sol.reachable).toBe(true);
    const { tax, net } = payable(opts, sol, advance);
    expect(net).toBe(0);
    // Nothing is due back: the bill lands exactly on the credits, not below them.
    expect(tax.creditUnused).toBe(0);
    expect(tax.total).toBe(advance);
    // The write-off is about what was owed, never a large slice of the bill.
    expect(sol.discount).toBeLessThanOrEqual(owed + 1);
  });

  it("payable 10 with old metal, refund 500 → discount about 510", () => {
    const opts = { ...rates, sdTaxRate: 0, subtotal: 200010, stonesTotal: 0, oldGoldCredit: 200000 };
    expect(computeInvoiceTaxes(opts).total).toBe(10);
    const sol = solveTargetRefund({ ...opts, advanceApplied: 0, targetRefund: 500 });
    expect(sol.reachable).toBe(true);
    expect(sol.reached).toBe(500);
    expect(sol.discount).toBe(510);
    expect(computeInvoiceTaxes({ ...opts, discount: sol.discount, roundOff: sol.roundOff }).creditUnused).toBe(500);
  });

  it.each([
    ["advance", { subtotal: 50010, stonesTotal: 0, oldGoldCredit: 0 }, 50000],
    ["old metal and advance", { subtotal: 250010, stonesTotal: 0, oldGoldCredit: 200000 }, 50000],
  ])("refund 500 from a bill with an amount to pay, with %s", (_n, o: any, advance: number) => {
    const opts = { ...rates, ...o };
    const sol = solveTargetRefund({ ...opts, advanceApplied: advance, targetRefund: 500 });
    expect(sol.reachable).toBe(true);
    expect(sol.reached).toBe(500);
  });

  it("refuses a refund larger than old metal plus advance", () => {
    const opts = { ...rates, subtotal: 30000, stonesTotal: 0, oldGoldCredit: 10000 };
    const sol = solveTargetRefund({ ...opts, advanceApplied: 5000, targetRefund: 15001 });
    expect(sol.reachable).toBe(false);
  });
});

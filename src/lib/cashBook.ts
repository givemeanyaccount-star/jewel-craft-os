import { round2 } from "@/lib/format";
import {
  isStandaloneOldMetalPayout, nepalDate, paymentActivityLabel, type DayClosePayment, type OldMetalPayout,
} from "@/lib/dayClose";

/** A hand-written cash book entry: expense, party payment, bank transfer or other money in/out. */
export interface CashBookEntry {
  id: string;
  entry_no: string;
  entry_date: string;
  direction: "in" | "out";
  kind: "expense" | "party_payment" | "transfer" | "other";
  category: string;
  instrument: string;
  amount: number | string;
  party_name?: string | null;
  supplier_id?: string | null;
  purchase_id?: string | null;
  cheque_no?: string | null;
  cheque_bank?: string | null;
  reference?: string | null;
  notes?: string | null;
  created_by_email?: string | null;
  created_at: string;
  voided_at?: string | null;
  voided_by_email?: string | null;
  void_reason?: string | null;
}

export interface KarigarPayout {
  id: string;
  amount: number | string;
  payment_date: string;
  method?: string | null;
  reference?: string | null;
  created_at: string;
  karigars?: { name?: string | null } | null;
}

export interface CashSale {
  id: string;
  invoice_number: string;
  issued_at: string;
  status: string;
  total: number | string;
  amount_paid: number | string;
  balance_due: number | string;
  customers?: { full_name?: string | null } | null;
}

export interface PartyPurchase {
  id: string;
  purchase_no: string;
  purchase_date: string;
  invoice_no?: string | null;
  supplier_id?: string | null;
  total_amount: number | string;
  payment_status?: string | null;
}

export const EXPENSE_CATEGORIES = [
  "Tea / coffee", "Stationery", "Advertisement", "Utilities", "Rent", "Transport",
  "Repairs & maintenance", "Staff welfare", "Other expense",
];
export const PARTY_PAYMENT_CATEGORIES = ["Gold / bullion", "Silver", "Finished items", "Stones", "Other purchase"];
export const OTHER_IN_CATEGORIES = ["Owner's capital", "Loan received", "Scrap / misc. sale", "Other income", "Opening balance"];
export const OTHER_OUT_CATEGORIES = ["Owner's drawings", "Loan repaid", "Other payment", "Opening balance correction"];
export const TRANSFER_LABEL: Record<string, string> = {
  cash_to_bank: "Cash deposited to bank",
  bank_to_cash: "Cash withdrawn from bank",
  cheque_deposit: "Cheque deposited to bank",
};
export const CASH_BOOK_INSTRUMENTS = ["cash", "cheque", "bank_transfer", "esewa", "khalti", "fonepay", "other"];

export type Bucket = "cash" | "cheque" | "bank";

/** One line of the day book, whatever record it came from. */
export interface Movement {
  id: string;
  source: "payment" | "old_metal" | "karigar" | "entry";
  date: string;
  at: string;
  direction: "in" | "out";
  instrument: string;
  bucket: Bucket;
  amount: number;
  particulars: string;
  party: string;
  ref: string;
  /** Money moving between the drawer and the bank; not income or spending. */
  transfer: string | null;
  link?: string;
  recordedBy?: string | null;
  entry?: CashBookEntry;
}

const money = (value: unknown) => Number(value ?? 0) || 0;

export function bucketOf(instrument: string): Bucket {
  if (instrument === "cash") return "cash";
  if (instrument === "cheque") return "cheque";
  return "bank";
}

/** Karigar payments store the method as typed text. */
export function instrumentFromText(text: string | null | undefined): string {
  const value = String(text ?? "").toLowerCase().trim();
  if (!value || value.includes("cash")) return "cash";
  if (/cheque|check|chq/.test(value)) return "cheque";
  for (const wallet of ["esewa", "khalti", "fonepay"]) if (value.includes(wallet)) return wallet;
  return "bank_transfer";
}

/**
 * Every real money movement, from sale payments, standalone old-metal payouts,
 * karigar payments and hand-written entries. Old-metal trade-in and credit are
 * left out because no money changes hands; cancelled entries are left out too.
 */
export function buildMovements(input: {
  payments?: DayClosePayment[];
  oldMetal?: OldMetalPayout[];
  karigarPayments?: KarigarPayout[];
  entries?: CashBookEntry[];
}): Movement[] {
  const payments = input.payments ?? [];
  const rows: Movement[] = [];
  const tradeInReceipts = new Set(payments.filter((p) => p.method === "old_gold" && p.reference).map((p) => String(p.reference)));

  for (const payment of payments) {
    if (payment.method === "old_gold" || payment.method === "credit") continue;
    const amount = money(payment.amount);
    if (!amount) continue;
    rows.push({
      id: `pay-${payment.id}`, source: "payment", date: nepalDate(payment.paid_at), at: payment.paid_at,
      direction: amount > 0 ? "in" : "out", instrument: payment.method, bucket: bucketOf(payment.method),
      amount: round2(Math.abs(amount)), particulars: paymentActivityLabel(payment),
      party: payment.customers?.full_name ?? "",
      ref: payment.invoices?.invoice_number ?? payment.orders?.order_no ?? "",
      transfer: null,
      link: payment.invoice_id ? `/invoices/${payment.invoice_id}` : payment.order_id ? `/orders/${payment.order_id}` : undefined,
    });
  }

  for (const purchase of input.oldMetal ?? []) {
    if (!isStandaloneOldMetalPayout(purchase, tradeInReceipts)) continue;
    const amount = Math.max(0, money(purchase.total_amount));
    if (!amount) continue;
    rows.push({
      id: `og-${purchase.id}`, source: "old_metal", date: nepalDate(purchase.purchased_at), at: purchase.purchased_at,
      direction: "out", instrument: purchase.payment_method, bucket: bucketOf(purchase.payment_method),
      amount: round2(amount), particulars: "Old metal bought", party: purchase.customer_name ?? "",
      ref: purchase.receipt_number, transfer: null,
    });
  }

  for (const payout of input.karigarPayments ?? []) {
    const amount = Math.max(0, money(payout.amount));
    if (!amount) continue;
    const instrument = instrumentFromText(payout.method);
    rows.push({
      id: `kp-${payout.id}`, source: "karigar", date: payout.payment_date, at: payout.created_at,
      direction: "out", instrument, bucket: bucketOf(instrument), amount: round2(amount),
      particulars: "Karigar payment", party: payout.karigars?.name ?? "", ref: payout.reference ?? "", transfer: null,
    });
  }

  for (const entry of input.entries ?? []) {
    if (entry.voided_at) continue;
    const label = entry.kind === "transfer" ? (TRANSFER_LABEL[entry.category] ?? entry.category)
      : entry.kind === "party_payment" ? `Party payment · ${entry.category}`
      : entry.kind === "expense" ? `Expense · ${entry.category}` : entry.category;
    rows.push({
      id: `cb-${entry.id}`, source: "entry", date: entry.entry_date, at: entry.created_at,
      direction: entry.direction, instrument: entry.instrument, bucket: bucketOf(entry.instrument),
      amount: round2(money(entry.amount)), particulars: label, party: entry.party_name ?? "",
      ref: entry.entry_no, transfer: entry.kind === "transfer" ? entry.category : null,
      link: entry.supplier_id ? `/cash-book/parties/${entry.supplier_id}` : undefined,
      recordedBy: entry.created_by_email, entry,
    });
  }

  return rows.sort((a, b) => a.date.localeCompare(b.date) || a.at.localeCompare(b.at));
}

/** What a movement does to the cash and the cheques physically kept in the shop. */
export function drawerEffect(m: Movement): { cash: number; cheques: number } {
  const sign = m.direction === "in" ? 1 : -1;
  if (m.bucket === "cash") return { cash: sign * m.amount, cheques: 0 };
  if (m.bucket === "cheque") {
    // A received cheque sits in the drawer until it is deposited. A cheque the
    // shop writes leaves the bank account, never the drawer.
    if (m.direction === "in") return { cash: 0, cheques: m.amount };
    return { cash: 0, cheques: m.transfer === "cheque_deposit" ? -m.amount : 0 };
  }
  return { cash: 0, cheques: 0 };
}

export interface DayPosition {
  rows: Movement[];
  openingCash: number;
  cashIn: number;
  cashOut: number;
  closingCash: number;
  openingCheques: number;
  chequesReceived: number;
  chequesDeposited: number;
  chequesInHand: number;
  chequesIssued: number;
  bankIn: number;
  bankOut: number;
  /** Cash plus undeposited cheques that should be in the shop at close. */
  shouldBePresent: number;
  /** All money received and paid on the day, without bank transfers. */
  totalIn: number;
  totalOut: number;
}

export function dayPosition(movements: Movement[], date: string): DayPosition {
  const p: DayPosition = {
    rows: [], openingCash: 0, cashIn: 0, cashOut: 0, closingCash: 0, openingCheques: 0, chequesReceived: 0,
    chequesDeposited: 0, chequesInHand: 0, chequesIssued: 0, bankIn: 0, bankOut: 0, shouldBePresent: 0, totalIn: 0, totalOut: 0,
  };
  for (const m of movements) {
    if (!m.date || m.date > date) continue;
    const effect = drawerEffect(m);
    if (m.date < date) { p.openingCash += effect.cash; p.openingCheques += effect.cheques; continue; }
    p.rows.push(m);
    if (m.bucket === "cash") { if (m.direction === "in") p.cashIn += m.amount; else p.cashOut += m.amount; }
    else if (m.bucket === "cheque") {
      if (m.direction === "in") p.chequesReceived += m.amount;
      else if (m.transfer === "cheque_deposit") p.chequesDeposited += m.amount;
      else p.chequesIssued += m.amount;
    } else if (m.direction === "in") p.bankIn += m.amount; else p.bankOut += m.amount;
    if (!m.transfer) { if (m.direction === "in") p.totalIn += m.amount; else p.totalOut += m.amount; }
  }
  p.closingCash = p.openingCash + p.cashIn - p.cashOut;
  p.chequesInHand = p.openingCheques + p.chequesReceived - p.chequesDeposited;
  p.shouldBePresent = p.closingCash + p.chequesInHand;
  for (const key of Object.keys(p) as (keyof DayPosition)[]) {
    if (typeof p[key] === "number") (p as any)[key] = round2(p[key] as number);
  }
  return p;
}

/** Sales billed on the day that still have payment due, using each bill's stored balance. */
export function salesWithDue(sales: CashSale[], date: string) {
  const rows = sales.filter((s) => nepalDate(s.issued_at) === date
    && !["cancelled", "refunded", "draft"].includes(s.status) && money(s.balance_due) > 0.004);
  return { rows, totalDue: round2(rows.reduce((sum, s) => sum + money(s.balance_due), 0)) };
}

export interface PartyLedgerRow {
  id: string;
  date: string;
  type: "purchase" | "payment";
  ref: string;
  particulars: string;
  billed: number;
  paid: number;
  balance: number;
  link?: string;
  entry?: CashBookEntry;
  purchase?: PartyPurchase;
}

/** One party's purchases and payments in date order, with the amount still owed after each line. */
export function partyLedger(purchases: PartyPurchase[], entries: CashBookEntry[]) {
  const lines: Omit<PartyLedgerRow, "balance">[] = [
    ...purchases.map((p) => ({
      id: `pur-${p.id}`, date: p.purchase_date, type: "purchase" as const, ref: p.purchase_no,
      particulars: p.invoice_no ? `Purchase · party bill ${p.invoice_no}` : "Purchase",
      billed: round2(money(p.total_amount)), paid: 0, link: `/purchases/${p.id}`, purchase: p,
    })),
    ...entries.filter((e) => e.kind === "party_payment" && !e.voided_at).map((e) => ({
      id: `pay-${e.id}`, date: e.entry_date, type: "payment" as const, ref: e.entry_no,
      particulars: `Payment · ${e.category}`, billed: 0, paid: round2(money(e.amount)), entry: e,
    })),
  ].sort((a, b) => a.date.localeCompare(b.date) || (a.type === b.type ? a.ref.localeCompare(b.ref) : a.type === "purchase" ? -1 : 1));
  let balance = 0;
  const rows: PartyLedgerRow[] = lines.map((line) => {
    balance = round2(balance + line.billed - line.paid);
    return { ...line, balance };
  });
  const billed = round2(rows.reduce((sum, r) => sum + r.billed, 0));
  const paid = round2(rows.reduce((sum, r) => sum + r.paid, 0));
  return { rows, billed, paid, due: round2(billed - paid) };
}

export function partyBalances<T extends { id: string }>(parties: T[], purchases: PartyPurchase[], entries: CashBookEntry[]) {
  return parties.map((party) => {
    const ledger = partyLedger(purchases.filter((p) => p.supplier_id === party.id), entries.filter((e) => e.supplier_id === party.id));
    return { party, billed: ledger.billed, paid: ledger.paid, due: ledger.due, lines: ledger.rows.length };
  });
}

/** Amount still owed on one purchase after the payments recorded against it. */
export function purchaseDue(purchase: PartyPurchase, entries: CashBookEntry[]): number {
  const paid = entries.filter((e) => e.purchase_id === purchase.id && !e.voided_at).reduce((sum, e) => sum + money(e.amount), 0);
  return round2(Math.max(0, money(purchase.total_amount) - paid));
}

export function expenseSummary(entries: CashBookEntry[]) {
  const live = entries.filter((e) => e.kind === "expense" && !e.voided_at);
  const map = new Map<string, number>();
  for (const e of live) map.set(e.category, (map.get(e.category) ?? 0) + money(e.amount));
  const byCategory = Array.from(map, ([category, amount]) => ({ category, amount: round2(amount) })).sort((a, b) => b.amount - a.amount);
  return { rows: live, total: round2(live.reduce((sum, e) => sum + money(e.amount), 0)), byCategory };
}

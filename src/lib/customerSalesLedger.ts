import { round2 } from "@/lib/format";

export interface CustomerLedgerSale {
  id: string;
  invoice_number: string;
  issued_at: string;
  status: string;
  total: number | string;
  amount_paid: number | string;
  balance_due: number | string;
  old_gold_credit: number | string;
}

export interface CustomerLedgerPayment {
  id: string;
  invoice_id: string | null;
  amount: number | string;
  paid_at: string;
  method: string;
  reference: string | null;
  notes: string | null;
}

export function customerSalesLedger(sales: CustomerLedgerSale[], payments: CustomerLedgerPayment[]) {
  const byInvoice = new Map<string, CustomerLedgerPayment[]>();
  for (const payment of payments) {
    if (!payment.invoice_id) continue;
    const list = byInvoice.get(payment.invoice_id) ?? [];
    list.push(payment);
    byInvoice.set(payment.invoice_id, list);
  }
  const rows = [...sales].sort((a, b) => b.issued_at.localeCompare(a.issued_at)).map((sale) => {
    const active = !["draft", "cancelled", "refunded"].includes(sale.status);
    const history = [...(byInvoice.get(sale.id) ?? [])].sort((a, b) => a.paid_at.localeCompare(b.paid_at) || a.id.localeCompare(b.id));
    const receipts = history.filter((payment) => Number(payment.amount) > 0 && payment.method !== "credit");
    return {
      ...sale, active, payments: history,
      due: active ? round2(Math.max(0, Number(sale.balance_due))) : 0,
      lastPaymentAt: receipts.at(-1)?.paid_at ?? null,
    };
  });
  const active = rows.filter((row) => row.active);
  return {
    rows,
    billed: round2(active.reduce((sum, row) => sum + Number(row.total), 0)),
    paid: round2(active.reduce((sum, row) => sum + Number(row.amount_paid), 0)),
    outstanding: round2(active.reduce((sum, row) => sum + row.due, 0)),
    unpaidCount: active.filter((row) => row.due > 0).length,
  };
}
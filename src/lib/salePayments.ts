/** Payment lines entered at the counter, turned into rows for the payments table. */
export interface SalePayLine { method: string; amount: number | string; paid_on?: string; cheque_no?: string; }

export interface SalePaymentRow {
  invoice_id: string;
  customer_id: string | null;
  created_by: string | null;
  amount: number;
  method: string;
  paid_at: string;
  reference: string | null;
  notes: string | null;
}

/**
 * Every row carries the same set of fields. Rows saved together must match in
 * shape: a field present on one row and absent on another is sent as empty, and
 * an empty paid date makes the database refuse the whole batch.
 */
export function buildSalePaymentRows(
  lines: SalePayLine[],
  ctx: { invoiceId: string; customerId: string | null; userId: string | null; today: string; now: string },
): SalePaymentRow[] {
  return lines.filter((p) => Number(p.amount) > 0).map((p) => {
    const base = { invoice_id: ctx.invoiceId, customer_id: ctx.customerId, created_by: ctx.userId, amount: Number(p.amount) };
    if (p.method === "advance") {
      const day = p.paid_on || ctx.today;
      return { ...base, method: "cash", paid_at: new Date(`${day}T12:00:00+05:45`).toISOString(),
        reference: "ADVANCE", notes: `Advance paid on ${day}` };
    }
    const cheque = p.method === "cheque" ? p.cheque_no?.trim() : "";
    return { ...base, method: p.method, paid_at: ctx.now, reference: null, notes: cheque ? `Cheque no. ${cheque}` : null };
  });
}

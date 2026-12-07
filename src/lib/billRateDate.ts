import { toADDate } from "@/lib/nepaliDate";

interface RateDateDoc {
  order_date?: string | null;
  rate_basis?: string | null;
  issued_at?: string | null;
  created_at?: string | null;
}

/**
 * Date (YYYY-MM-DD) whose gold rate is printed at the bottom of a bill:
 * the order date when the bill was priced at the order-date rate, otherwise the bill's own date.
 */
export function footerRateDate(doc: RateDateDoc, today: Date = new Date()): string {
  if (doc.order_date && doc.rate_basis === "order") return doc.order_date.slice(0, 10);
  return toADDate(doc.issued_at ?? doc.created_at ?? null) || toADDate(today);
}

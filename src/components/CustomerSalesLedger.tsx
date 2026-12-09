import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronDown, ChevronRight, RefreshCw, Search } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { customerSalesLedger, type CustomerLedgerSale, type CustomerLedgerPayment } from "@/lib/customerSalesLedger";
import { npr } from "@/lib/format";
import { paymentLedgerRows } from "@/lib/paymentLedger";
import { DateText } from "@/components/DateText";
import { StatStrip } from "@/components/StatStrip";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";

export function CustomerSalesLedger({ customerId }: { customerId: string }) {
  const [sales, setSales] = useState<CustomerLedgerSale[]>([]);
  const [payments, setPayments] = useState<CustomerLedgerPayment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [search, setSearch] = useState("");
  const [unpaidOnly, setUnpaidOnly] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    async function loadSales() {
      const all: CustomerLedgerSale[] = [];
      for (let offset = 0; ; offset += 500) {
        const result = await supabase.from("invoices")
          .select("id, invoice_number, issued_at, status, total, amount_paid, balance_due, old_gold_credit")
          .eq("customer_id", customerId).order("issued_at", { ascending: false }).order("id")
          .range(offset, offset + 499);
        if (result.error) throw result.error;
        all.push(...(result.data ?? []));
        if (!active || (result.data?.length ?? 0) < 500) return all;
      }
    }
    async function loadPayments() {
      const all: CustomerLedgerPayment[] = [];
      for (let offset = 0; ; offset += 500) {
        const result = await supabase.from("payments")
          .select("id, invoice_id, amount, paid_at, method, reference, notes")
          .eq("customer_id", customerId).not("invoice_id", "is", null)
          .order("paid_at").order("id").range(offset, offset + 499);
        if (result.error) throw result.error;
        all.push(...(result.data ?? []));
        if (!active || (result.data?.length ?? 0) < 500) return all;
      }
    }
    Promise.all([loadSales(), loadPayments()]).then(([bills, receipts]) => {
      if (!active) return;
      setSales(bills);
      setPayments(receipts);
    }).catch((err: { message?: string }) => {
      if (active) setError(err.message ?? "Unable to load customer ledger.");
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [customerId, version]);

  const ledger = useMemo(() => customerSalesLedger(sales, payments), [sales, payments]);
  const rows = ledger.rows.filter((row) => (!unpaidOnly || row.due > 0)
    && row.invoice_number.toLowerCase().includes(search.trim().toLowerCase()));

  if (loading) return <Skeleton className="h-64" />;
  if (error) return <div className="space-y-3 py-6" role="alert"><p className="text-sm text-destructive">Ledger could not be loaded: {error}</p><Button variant="outline" onClick={() => setVersion((v) => v + 1)}>Retry</Button></div>;

  return <section aria-label="Customer sales ledger" className="space-y-3">
    <StatStrip items={[
      { label: "Sales", value: String(ledger.rows.filter((row) => row.active).length), sub: "Posted bills" },
      { label: "Bill amount", value: npr(ledger.billed), sub: "After old metal credit" },
      { label: "Paid / advance applied", value: npr(ledger.paid) },
      { label: "Credit due", value: npr(ledger.outstanding), sub: `${ledger.unpaidCount} unpaid bill${ledger.unpaidCount === 1 ? "" : "s"}` },
    ]} />
    <div className="flex flex-wrap items-center gap-3">
      <div className="relative min-w-0 flex-1 basis-48"><Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" /><Input aria-label="Search ledger bills" className="pl-8" placeholder="Search bill number…" value={search} onChange={(e) => setSearch(e.target.value)} /></div>
      <label className="flex items-center gap-2 text-sm"><Checkbox checked={unpaidOnly} onCheckedChange={(checked) => setUnpaidOnly(checked === true)} />Unpaid only</label>
      <Button size="icon" variant="outline" aria-label="Refresh ledger" title="Refresh ledger" onClick={() => setVersion((v) => v + 1)}><RefreshCw className="h-4 w-4" /></Button>
    </div>
    <div className="max-h-[36rem] overflow-y-auto divide-y border-y">
      {rows.length === 0 && <p className="py-10 text-center text-sm text-muted-foreground">{unpaidOnly ? "No unpaid bills." : "No sales match this view."}</p>}
      {rows.map((sale) => {
        const expanded = openId === sale.id;
        const history = paymentLedgerRows(sale.payments.map((payment) => ({ ...payment, amount: Number(payment.amount) })));
        return <div key={sale.id} className="py-3">
          <div className="flex items-start gap-2">
            <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0" aria-label={`${expanded ? "Hide" : "Show"} payments for ${sale.invoice_number}`} aria-expanded={expanded} onClick={() => setOpenId(expanded ? null : sale.id)}>{expanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}</Button>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0"><Link className="break-all text-sm font-medium text-primary hover:underline" to={`/invoices/${sale.id}`}>{sale.invoice_number}</Link><div className="text-xs text-muted-foreground">Sale <DateText value={sale.issued_at} /></div></div>
                <Badge variant={sale.due > 0 ? "destructive" : "outline"}>{!sale.active ? sale.status : sale.due > 0 ? "Credit due" : "Settled"}</Badge>
              </div>
              <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-2 text-sm sm:grid-cols-3">
                <div><dt className="text-xs text-muted-foreground">Bill amount</dt><dd className="break-words tabular-nums">{npr(Number(sale.total))}</dd></div>
                <div><dt className="text-xs text-muted-foreground">Paid / advance applied</dt><dd className="break-words tabular-nums">{npr(Number(sale.amount_paid))}</dd></div>
                <div><dt className="text-xs text-muted-foreground">Credit due</dt><dd className={`break-words font-semibold tabular-nums ${sale.due > 0 ? "text-destructive" : "text-foreground"}`}>{npr(sale.due)}</dd></div>
              </dl>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs"><span className="text-muted-foreground">Last payment: <DateText value={sale.lastPaymentAt} empty="No dated receipt" /></span>{sale.due > 0 && <Button variant="outline" size="sm" asChild><Link to={`/invoices/${sale.id}`}>Open bill / payment</Link></Button>}</div>
              {expanded && <div className="mt-3 border-t pt-3">
                {Number(sale.old_gold_credit) > 0 && <p className="mb-2 text-xs text-muted-foreground">Old metal credit applied: {npr(Number(sale.old_gold_credit))}</p>}
                <h3 className="mb-2 text-xs font-semibold">Dated payment history</h3>
                {history.length === 0 ? <p className="text-xs text-muted-foreground">No dated payment entries on this bill.</p> : <div className="space-y-3">{history.map((payment) => <div key={payment.id} className="flex items-start justify-between gap-3 text-sm"><div className="min-w-0"><div>{payment.kindLabel} · {payment.methodLabel}</div><div className="text-xs text-muted-foreground"><DateText value={payment.date} withTime /></div>{payment.description && <div className="break-words text-xs text-muted-foreground">{payment.description}</div>}</div><span className={`shrink-0 tabular-nums ${payment.signedAmount < 0 ? "text-destructive" : "text-foreground"}`}>{npr(payment.signedAmount)}</span></div>)}</div>}
              </div>}
            </div>
          </div>
        </div>;
      })}
    </div>
  </section>;
}
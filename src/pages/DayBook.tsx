import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router-dom";
import { AppLayout } from "@/components/AppLayout";
import { CashEntryDialog, VoidEntryDialog } from "@/components/cashbook/CashEntryDialog";
import { DateField } from "@/components/DateField";
import { StatStrip } from "@/components/StatStrip";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { CASH_BOOK_KEY, useCashEntries } from "@/hooks/useCashBook";
import { usePermission } from "@/hooks/usePermission";
import { supabase } from "@/integrations/supabase/client";
import {
  buildMovements, dayPosition, salesWithDue, TRANSFER_LABEL, type CashBookEntry, type CashSale, type KarigarPayout, type Movement,
} from "@/lib/cashBook";
import { loadAllPages, type DayClosePayment, type OldMetalPayout } from "@/lib/dayClose";
import { nepalToday } from "@/lib/fiscalYear";
import { npr } from "@/lib/format";
import { toBSLong } from "@/lib/nepaliDate";
import { modeLabel } from "@/lib/paymentLedger";
import { Ban, ChevronLeft, ChevronRight, Download, Plus, Printer } from "lucide-react";

function shiftDay(date: string, amount: number): string {
  const value = new Date(`${date}T12:00:00Z`);
  value.setUTCDate(value.getUTCDate() + amount);
  return value.toISOString().slice(0, 10);
}
const timeInNepal = (value: string) =>
  new Date(value).toLocaleTimeString("en-NP", { timeZone: "Asia/Kathmandu", hour: "2-digit", minute: "2-digit" });
const csvCell = (value: unknown) => `"${String(value ?? "").replace(/"/g, '""')}"`;

function modeText(m: Movement): string {
  const cheque = m.entry?.cheque_no ? ` ${m.entry.cheque_no}${m.entry.cheque_bank ? `, ${m.entry.cheque_bank}` : ""}` : "";
  return `${modeLabel(m.instrument)}${cheque}`;
}

function Line({ label, value, strong }: { label: string; value: number; strong?: boolean }) {
  return (
    <div className={`flex items-baseline justify-between gap-3 ${strong ? "border-t pt-2 text-base font-semibold" : "text-sm"}`}>
      <span className={strong ? "" : "text-muted-foreground"}>{label}</span>
      <span className="whitespace-nowrap tabular-nums">{npr(value)}</span>
    </div>
  );
}

export default function DayBook() {
  const { hasPermission } = usePermission();
  const canView = hasPermission("cashbook_view") || hasPermission("cashbook_manage");
  const canManage = hasPermission("cashbook_manage");
  const today = nepalToday();
  const [searchParams, setSearchParams] = useSearchParams();
  const requested = searchParams.get("date") ?? "";
  const date = /^\d{4}-\d{2}-\d{2}$/.test(requested) && requested <= today ? requested : today;
  const [entryOpen, setEntryOpen] = useState(false);
  const [voiding, setVoiding] = useState<CashBookEntry | null>(null);

  function setDate(next: string) {
    setSearchParams((prev) => {
      const params = new URLSearchParams(prev);
      if (!next || next >= today) params.delete("date"); else params.set("date", next);
      return params;
    }, { replace: true });
  }

  const entries = useCashEntries();
  const money = useQuery({
    queryKey: [...CASH_BOOK_KEY, "money"],
    enabled: canView,
    queryFn: async () => {
      const [payments, oldMetal, karigarPayments] = await Promise.all([
        loadAllPages<DayClosePayment>((from, to) => supabase.from("payments")
          .select("id, amount, method, paid_at, reference, notes, customer_id, invoice_id, order_id, customers(full_name), invoices(invoice_number, issued_at), orders(order_no)")
          .order("paid_at", { ascending: true }).range(from, to) as any),
        loadAllPages<OldMetalPayout>((from, to) => supabase.from("old_gold_purchases")
          .select("id, receipt_number, customer_name, total_amount, payment_method, purchased_at, linked_invoice_id")
          .order("purchased_at", { ascending: true }).range(from, to) as any),
        loadAllPages<KarigarPayout>((from, to) => supabase.from("karigar_payments")
          .select("id, amount, payment_date, method, reference, created_at, karigars(name)")
          .order("payment_date", { ascending: true }).range(from, to) as any),
      ]);
      return { payments, oldMetal, karigarPayments };
    },
  });
  const sales = useQuery({
    queryKey: [...CASH_BOOK_KEY, "sales", date],
    enabled: canView,
    queryFn: () => loadAllPages<CashSale>((from, to) => supabase.from("invoices")
      .select("id, invoice_number, issued_at, status, total, amount_paid, balance_due, customers(full_name)")
      .gte("issued_at", `${date}T00:00:00+05:45`).lt("issued_at", `${shiftDay(date, 1)}T00:00:00+05:45`)
      .order("issued_at", { ascending: true }).range(from, to) as any),
  });

  const movements = useMemo(() => buildMovements({ ...(money.data ?? {}), entries: entries.data ?? [] }), [money.data, entries.data]);
  const position = useMemo(() => dayPosition(movements, date), [movements, date]);
  const due = useMemo(() => salesWithDue(sales.data ?? [], date), [sales.data, date]);
  const dayEntries = useMemo(() => (entries.data ?? []).filter((e) => e.entry_date === date), [entries.data, date]);

  function exportCsv() {
    const lines = [
      ["Day book", date, toBSLong(date)],
      [],
      ["Time", "Voucher / bill", "Particulars", "Party", "Paid by", "Money in", "Money out", "Recorded by"],
      ...position.rows.map((m) => [timeInNepal(m.at), m.ref, m.particulars, m.party, modeText(m),
        m.direction === "in" ? m.amount : "", m.direction === "out" ? m.amount : "", m.recordedBy ?? ""]),
      [],
      ["Opening cash", position.openingCash], ["Cash received", position.cashIn], ["Cash paid out", position.cashOut],
      ["Cash that should be in hand", position.closingCash],
      ["Opening cheques in hand", position.openingCheques], ["Cheques received", position.chequesReceived],
      ["Cheques deposited to bank", position.chequesDeposited], ["Cheques in hand", position.chequesInHand],
      ["Cash and cheques that should be present", position.shouldBePresent],
      ["Own cheques paid out", position.chequesIssued], ["Bank and wallet received", position.bankIn], ["Bank and wallet paid", position.bankOut],
      [],
      ["Sales with payment due", "", "", "", "Bill total", "Paid", "Due"],
      ...due.rows.map((s) => [s.invoice_number, s.customers?.full_name ?? "", "", "", Number(s.total), Number(s.amount_paid), Number(s.balance_due)]),
    ];
    const blob = new Blob([lines.map((line) => line.map(csvCell).join(",")).join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a"); anchor.href = url; anchor.download = `day-book-${date}.csv`; anchor.click();
    URL.revokeObjectURL(url);
  }

  if (!canView) {
    return <AppLayout title="Day Book"><Alert><AlertTitle>No access</AlertTitle><AlertDescription>Ask an admin to allow the cash book for your role.</AlertDescription></Alert></AppLayout>;
  }
  const loading = money.isLoading || entries.isLoading;
  const failure = (money.error ?? entries.error ?? sales.error) as Error | null;

  return (
    <AppLayout title="Day Book" actions={
      <>
        <Button size="sm" variant="outline" onClick={exportCsv} disabled={loading}><Download className="h-4 w-4" /><span className="hidden lg:inline"> CSV</span></Button>
        <Button size="sm" variant="outline" onClick={() => window.print()}><Printer className="h-4 w-4" /><span className="hidden lg:inline"> Print</span></Button>
        {canManage && <Button size="sm" onClick={() => setEntryOpen(true)}><Plus className="mr-1 h-4 w-4" /> New entry</Button>}
      </>
    }>
      <div className="mb-3 flex flex-wrap items-end gap-2">
        <Button size="icon" variant="outline" className="no-print" aria-label="Previous day" onClick={() => setDate(shiftDay(date, -1))}><ChevronLeft className="h-4 w-4" /></Button>
        <DateField showToggle className="w-44" value={date} max={today} clearable={false} onChange={(value) => setDate(value || today)} />
        <Button size="icon" variant="outline" className="no-print" aria-label="Next day" disabled={date >= today} onClick={() => setDate(shiftDay(date, 1))}><ChevronRight className="h-4 w-4" /></Button>
        {date !== today && <Button size="sm" variant="ghost" className="no-print" onClick={() => setDate(today)}>Today</Button>}
        <span className="pb-2 text-sm text-muted-foreground">{toBSLong(date)}</span>
      </div>

      {failure && <Alert variant="destructive" className="mb-3"><AlertTitle>Could not load the day book</AlertTitle><AlertDescription>{failure.message}</AlertDescription></Alert>}

      <div className="mb-3 grid gap-3 lg:grid-cols-3">
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-sm font-semibold">Cash</CardTitle></CardHeader>
          <CardContent className="space-y-1.5">
            <Line label="Opening cash" value={position.openingCash} />
            <Line label="Cash received" value={position.cashIn} />
            <Line label="Cash paid out" value={position.cashOut} />
            <Line label="Cash that should be in hand" value={position.closingCash} strong />
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-sm font-semibold">Cheques</CardTitle></CardHeader>
          <CardContent className="space-y-1.5">
            <Line label="Opening cheques in hand" value={position.openingCheques} />
            <Line label="Cheques received" value={position.chequesReceived} />
            <Line label="Deposited to bank" value={position.chequesDeposited} />
            <Line label="Cheques in hand" value={position.chequesInHand} strong />
          </CardContent>
        </Card>
        <Card className="border-primary/40 bg-primary/5">
          <CardHeader className="pb-2"><CardTitle className="text-sm font-semibold">Should be present at close</CardTitle></CardHeader>
          <CardContent className="space-y-1.5">
            <div className="text-2xl font-semibold tabular-nums" data-testid="should-be-present">{npr(position.shouldBePresent)}</div>
            <p className="text-xs text-muted-foreground">Cash {npr(position.closingCash)} + cheques in hand {npr(position.chequesInHand)}</p>
            {position.chequesIssued > 0 && <p className="text-xs text-muted-foreground">Own cheques paid out today: {npr(position.chequesIssued)} (from the bank, not the drawer)</p>}
          </CardContent>
        </Card>
      </div>

      <StatStrip items={[
        { label: "Money in today", value: npr(position.totalIn), sub: "All payment modes" },
        { label: "Money out today", value: npr(position.totalOut), sub: "All payment modes" },
        { label: "Bank & wallets", value: `${npr(position.bankIn)} in`, sub: `${npr(position.bankOut)} out` },
        { label: "Due on today's sales", value: npr(due.totalDue), sub: `${due.rows.length} bill${due.rows.length === 1 ? "" : "s"}` },
      ]} />

      <Card className="mb-3">
        <CardHeader className="pb-2"><CardTitle className="text-sm font-semibold">Transactions</CardTitle></CardHeader>
        <CardContent className="p-0">
          {loading ? <p className="p-4 text-sm text-muted-foreground">Loading…</p>
            : position.rows.length === 0 ? <p className="p-4 text-sm text-muted-foreground">No money came in or went out on this day.</p> : (
            <>
              <div className="hidden md:block">
                <Table>
                  <TableHeader><TableRow>
                    <TableHead className="w-16">Time</TableHead><TableHead>Voucher / bill</TableHead><TableHead>Particulars</TableHead>
                    <TableHead>Party</TableHead><TableHead>Paid by</TableHead>
                    <TableHead className="text-right">Money in</TableHead><TableHead className="text-right">Money out</TableHead><TableHead className="w-10 no-print" />
                  </TableRow></TableHeader>
                  <TableBody>
                    {position.rows.map((m) => (
                      <TableRow key={m.id}>
                        <TableCell className="text-xs text-muted-foreground">{timeInNepal(m.at)}</TableCell>
                        <TableCell className="font-medium">{m.link ? <Link to={m.link} className="hover:underline">{m.ref || "Open"}</Link> : m.ref || "—"}</TableCell>
                        <TableCell>
                          {m.particulars}
                          {m.entry?.notes && <div className="text-xs text-muted-foreground">{m.entry.notes}</div>}
                        </TableCell>
                        <TableCell>{m.party || "—"}</TableCell>
                        <TableCell>{modeText(m)}</TableCell>
                        <TableCell className="text-right tabular-nums">{m.direction === "in" ? npr(m.amount) : ""}</TableCell>
                        <TableCell className="text-right tabular-nums">{m.direction === "out" ? npr(m.amount) : ""}</TableCell>
                        <TableCell className="no-print">
                          {m.entry && canManage && (
                            <Button size="icon" variant="ghost" className="h-7 w-7" aria-label={`Cancel entry ${m.entry.entry_no}`} onClick={() => setVoiding(m.entry!)}>
                              <Ban className="h-4 w-4 text-muted-foreground" />
                            </Button>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              <div className="divide-y md:hidden">
                {position.rows.map((m) => (
                  <div key={m.id} className="flex items-start justify-between gap-3 px-3 py-2 text-sm">
                    <div className="min-w-0">
                      <div className="truncate font-medium">{m.particulars}</div>
                      <div className="truncate text-xs text-muted-foreground">
                        {timeInNepal(m.at)} · {m.link ? <Link to={m.link} className="underline">{m.ref || "Open"}</Link> : m.ref || "—"}{m.party ? ` · ${m.party}` : ""} · {modeText(m)}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <span className={`tabular-nums font-medium ${m.direction === "out" ? "text-destructive" : ""}`}>{m.direction === "out" ? "−" : "+"}{npr(m.amount)}</span>
                      {m.entry && canManage && (
                        <Button size="icon" variant="ghost" className="h-7 w-7 no-print" aria-label={`Cancel entry ${m.entry.entry_no}`} onClick={() => setVoiding(m.entry!)}>
                          <Ban className="h-4 w-4 text-muted-foreground" />
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </CardContent>
      </Card>

      <Card className="mb-3">
        <CardHeader className="pb-2"><CardTitle className="text-sm font-semibold">Sales with payment due</CardTitle></CardHeader>
        <CardContent className="p-0">
          {due.rows.length === 0 ? <p className="p-4 text-sm text-muted-foreground">Every sale billed on this day is fully paid.</p> : (
            <div className="divide-y">
              {due.rows.map((s) => (
                <div key={s.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
                  <div className="min-w-0">
                    <Link to={`/invoices/${s.id}`} className="font-medium hover:underline">{s.invoice_number}</Link>
                    <span className="ml-2 text-muted-foreground">{s.customers?.full_name ?? "Walk-in customer"}</span>
                  </div>
                  <div className="flex items-center gap-4 text-xs tabular-nums">
                    <span>Bill {npr(Number(s.total))}</span><span>Paid {npr(Number(s.amount_paid))}</span>
                    <span className="font-semibold text-destructive">Due {npr(Number(s.balance_due))}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2"><CardTitle className="text-sm font-semibold">Entry audit</CardTitle></CardHeader>
        <CardContent className="p-0">
          {dayEntries.length === 0 ? <p className="p-4 text-sm text-muted-foreground">No entries were written by hand for this day.</p> : (
            <div className="divide-y">
              {dayEntries.map((e) => (
                <div key={e.id} className="px-3 py-2 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className={e.voided_at ? "text-muted-foreground line-through" : ""}>
                      <span className="font-medium">{e.entry_no}</span>
                      <span className="ml-2">{e.kind === "transfer" ? TRANSFER_LABEL[e.category] ?? e.category : e.category}</span>
                      <span className="ml-2 tabular-nums">{e.direction === "in" ? "+" : "−"}{npr(Number(e.amount))}</span>
                    </div>
                    {e.voided_at && <Badge variant="destructive">Cancelled</Badge>}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    Recorded by {e.created_by_email ?? "—"} on {toBSLong(e.created_at)} at {timeInNepal(e.created_at)}
                    {e.voided_at && <> · Cancelled by {e.voided_by_email ?? "—"} on {toBSLong(e.voided_at)} at {timeInNepal(e.voided_at)}: {e.void_reason}</>}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <CashEntryDialog open={entryOpen} onOpenChange={setEntryOpen} defaults={{ date }} />
      <VoidEntryDialog entry={voiding} onClose={() => setVoiding(null)} />
    </AppLayout>
  );
}

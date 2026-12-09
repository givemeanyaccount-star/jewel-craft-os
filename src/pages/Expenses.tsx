import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { AppLayout } from "@/components/AppLayout";
import { CashEntryDialog, VoidEntryDialog } from "@/components/cashbook/CashEntryDialog";
import { DateField } from "@/components/DateField";
import { DateText } from "@/components/DateText";
import { StatStrip } from "@/components/StatStrip";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useCashEntries } from "@/hooks/useCashBook";
import { usePermission } from "@/hooks/usePermission";
import { expenseSummary, type CashBookEntry } from "@/lib/cashBook";
import { nepalToday } from "@/lib/fiscalYear";
import { npr } from "@/lib/format";
import { modeLabel } from "@/lib/paymentLedger";
import { Ban, Plus } from "lucide-react";

const ALL = "all";
const isDate = (value: string | null) => !!value && /^\d{4}-\d{2}-\d{2}$/.test(value);

export default function Expenses() {
  const { hasPermission } = usePermission();
  const canView = hasPermission("cashbook_view") || hasPermission("cashbook_manage");
  const canManage = hasPermission("cashbook_manage");
  const today = nepalToday();
  const [searchParams, setSearchParams] = useSearchParams();
  const from = isDate(searchParams.get("from")) ? searchParams.get("from")! : `${today.slice(0, 8)}01`;
  const to = isDate(searchParams.get("to")) ? searchParams.get("to")! : today;
  const category = searchParams.get("for") ?? ALL;
  const [entryOpen, setEntryOpen] = useState(false);
  const [voiding, setVoiding] = useState<CashBookEntry | null>(null);
  const entries = useCashEntries();

  function setParam(key: string, value: string) {
    setSearchParams((prev) => {
      const params = new URLSearchParams(prev);
      if (!value || value === ALL) params.delete(key); else params.set(key, value);
      return params;
    }, { replace: true });
  }

  const inRange = useMemo(() => (entries.data ?? []).filter((e) => e.kind === "expense" && e.entry_date >= from && e.entry_date <= to),
    [entries.data, from, to]);
  const categories = useMemo(() => Array.from(new Set(inRange.map((e) => e.category))).sort(), [inRange]);
  const shown = useMemo(() => inRange.filter((e) => category === ALL || e.category === category)
    .sort((a, b) => b.entry_date.localeCompare(a.entry_date) || b.created_at.localeCompare(a.created_at)), [inRange, category]);
  const summary = useMemo(() => expenseSummary(shown), [shown]);

  if (!canView) {
    return <AppLayout title="Expenses"><Alert><AlertTitle>No access</AlertTitle><AlertDescription>Ask an admin to allow the cash book for your role.</AlertDescription></Alert></AppLayout>;
  }

  return (
    <AppLayout title="Expenses" actions={canManage ? <Button size="sm" onClick={() => setEntryOpen(true)}><Plus className="mr-1 h-4 w-4" /> New expense</Button> : undefined}>
      <div className="mb-3 flex flex-wrap items-end gap-3">
        <div><Label>From</Label><DateField className="w-40" value={from} max={to} clearable={false} onChange={(value) => setParam("from", value)} /></div>
        <div><Label>To</Label><DateField showToggle className="w-40" value={to} min={from} max={today} clearable={false} onChange={(value) => setParam("to", value)} /></div>
        <div className="min-w-[180px]">
          <Label>Expense for</Label>
          <Select value={categories.includes(category) ? category : ALL} onValueChange={(value) => setParam("for", value)}>
            <SelectTrigger aria-label="Expense for"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>All expenses</SelectItem>
              {categories.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      </div>

      {entries.error && <Alert variant="destructive" className="mb-3"><AlertTitle>Could not load expenses</AlertTitle><AlertDescription>{(entries.error as Error).message}</AlertDescription></Alert>}

      <StatStrip items={[
        { label: "Total spent", value: npr(summary.total) },
        { label: "Entries", value: String(summary.rows.length) },
        { label: "Largest head", value: summary.byCategory[0]?.category ?? "—", sub: summary.byCategory[0] ? npr(summary.byCategory[0].amount) : undefined },
        { label: "Paid in cash", value: npr(summary.rows.filter((e) => e.instrument === "cash").reduce((sum, e) => sum + Number(e.amount), 0)) },
      ]} />

      {summary.byCategory.length > 1 && (
        <div className="mb-3 flex flex-wrap gap-2">
          {summary.byCategory.map((row) => (
            <button key={row.category} type="button" onClick={() => setParam("for", row.category)}
              className="rounded-md border bg-card px-2.5 py-1 text-xs hover:bg-accent">
              {row.category} <span className="ml-1 font-semibold tabular-nums">{npr(row.amount)}</span>
            </button>
          ))}
        </div>
      )}

      <Card>
        <CardContent className="p-0">
          {entries.isLoading ? <p className="p-4 text-sm text-muted-foreground">Loading…</p>
            : shown.length === 0 ? <p className="p-4 text-sm text-muted-foreground">No expenses recorded for these dates.</p> : (
            <div className="divide-y">
              {shown.map((e) => (
                <div key={e.id} className="flex items-start justify-between gap-3 px-3 py-2 text-sm">
                  <div className={`min-w-0 ${e.voided_at ? "text-muted-foreground" : ""}`}>
                    <div className={`font-medium ${e.voided_at ? "line-through" : ""}`}>{e.category}{e.party_name ? ` · ${e.party_name}` : ""}</div>
                    <div className="text-xs text-muted-foreground">
                      <DateText value={e.entry_date} /> · {e.entry_no} · {modeLabel(e.instrument)}{e.cheque_no ? ` ${e.cheque_no}` : ""}
                      {e.reference ? ` · Bill ${e.reference}` : ""} · {e.created_by_email ?? "—"}
                    </div>
                    {e.notes && <div className="text-xs text-muted-foreground">{e.notes}</div>}
                    {e.voided_at && <div className="text-xs text-destructive">Cancelled by {e.voided_by_email ?? "—"}: {e.void_reason}</div>}
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    {e.voided_at ? <Badge variant="destructive">Cancelled</Badge> : <span className="font-medium tabular-nums">{npr(Number(e.amount))}</span>}
                    {!e.voided_at && canManage && (
                      <Button size="icon" variant="ghost" className="h-7 w-7" aria-label={`Cancel entry ${e.entry_no}`} onClick={() => setVoiding(e)}>
                        <Ban className="h-4 w-4 text-muted-foreground" />
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <CashEntryDialog open={entryOpen} onOpenChange={setEntryOpen} defaults={{ type: "expense" }} lockType />
      <VoidEntryDialog entry={voiding} onClose={() => setVoiding(null)} />
    </AppLayout>
  );
}

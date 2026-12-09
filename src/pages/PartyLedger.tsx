import { useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { AppLayout } from "@/components/AppLayout";
import { CashEntryDialog, VoidEntryDialog } from "@/components/cashbook/CashEntryDialog";
import { DateText } from "@/components/DateText";
import { StatStrip } from "@/components/StatStrip";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useCashEntries, useParties, usePartyPurchases } from "@/hooks/useCashBook";
import { usePermission } from "@/hooks/usePermission";
import { partyLedger, type CashBookEntry } from "@/lib/cashBook";
import { npr } from "@/lib/format";
import { modeLabel } from "@/lib/paymentLedger";
import { ArrowLeft, Ban, Plus, Printer } from "lucide-react";

export default function PartyLedger() {
  const { id } = useParams();
  const { hasPermission } = usePermission();
  const canView = hasPermission("cashbook_view") || hasPermission("cashbook_manage");
  const canManage = hasPermission("cashbook_manage");
  const parties = useParties();
  const purchases = usePartyPurchases();
  const entries = useCashEntries();
  const [payOpen, setPayOpen] = useState(false);
  const [voiding, setVoiding] = useState<CashBookEntry | null>(null);

  const party = (parties.data ?? []).find((p) => p.id === id);
  const ledger = useMemo(() => partyLedger(
    (purchases.data ?? []).filter((p) => p.supplier_id === id),
    (entries.data ?? []).filter((e) => e.supplier_id === id),
  ), [purchases.data, entries.data, id]);
  const cancelled = (entries.data ?? []).filter((e) => e.supplier_id === id && e.voided_at);

  if (!canView) {
    return <AppLayout title="Party Ledger"><Alert><AlertTitle>No access</AlertTitle><AlertDescription>Ask an admin to allow the cash book for your role.</AlertDescription></Alert></AppLayout>;
  }
  if (parties.isLoading) return <AppLayout title="Party Ledger"><p className="text-sm text-muted-foreground">Loading…</p></AppLayout>;
  if (!party) {
    return (
      <AppLayout title="Party Ledger">
        <Alert><AlertTitle>Party not found</AlertTitle><AlertDescription><Link to="/cash-book/parties" className="underline">Back to party ledgers</Link></AlertDescription></Alert>
      </AppLayout>
    );
  }

  return (
    <AppLayout title={party.name} actions={
      <>
        <Button size="sm" variant="outline" asChild><Link to="/cash-book/parties"><ArrowLeft className="h-4 w-4" /><span className="hidden lg:inline"> Parties</span></Link></Button>
        <Button size="sm" variant="outline" onClick={() => window.print()}><Printer className="h-4 w-4" /><span className="hidden lg:inline"> Print</span></Button>
        {canManage && <Button size="sm" onClick={() => setPayOpen(true)}><Plus className="mr-1 h-4 w-4" /> Record payment</Button>}
      </>
    }>
      <p className="mb-3 text-sm text-muted-foreground">
        {[party.contact_person, party.phone, party.address, party.city, party.pan_vat_number ? `PAN/VAT ${party.pan_vat_number}` : ""].filter(Boolean).join(" · ") || "No contact details saved"}
      </p>

      <StatStrip items={[
        { label: "Purchased", value: npr(ledger.billed) },
        { label: "Paid", value: npr(ledger.paid) },
        { label: ledger.due < -0.004 ? "Advance with party" : "Due to party", value: npr(Math.abs(ledger.due)) },
        { label: "Entries", value: String(ledger.rows.length) },
      ]} />

      <Card className="mb-3">
        <CardContent className="p-0">
          {ledger.rows.length === 0 ? (
            <p className="p-4 text-sm text-muted-foreground">
              Nothing recorded yet. Purchases from this party are added under Purchases; payments are recorded here.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader><TableRow>
                  <TableHead>Date</TableHead><TableHead>Voucher</TableHead><TableHead>Particulars</TableHead>
                  <TableHead className="text-right">Purchased</TableHead><TableHead className="text-right">Paid</TableHead>
                  <TableHead className="text-right">Balance due</TableHead><TableHead className="w-10 no-print" />
                </TableRow></TableHeader>
                <TableBody>
                  {ledger.rows.map((row) => (
                    <TableRow key={row.id}>
                      <TableCell className="whitespace-nowrap"><DateText value={row.date} /></TableCell>
                      <TableCell className="font-medium">{row.link && hasPermission("purchase_manage") ? <Link to={row.link} className="hover:underline">{row.ref}</Link> : row.ref}</TableCell>
                      <TableCell>
                        {row.particulars}
                        {row.entry && (
                          <div className="text-xs text-muted-foreground">
                            {modeLabel(row.entry.instrument)}{row.entry.cheque_no ? ` ${row.entry.cheque_no}` : ""}{row.entry.cheque_bank ? `, ${row.entry.cheque_bank}` : ""}
                            {row.entry.notes ? ` · ${row.entry.notes}` : ""}
                          </div>
                        )}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{row.billed ? npr(row.billed) : ""}</TableCell>
                      <TableCell className="text-right tabular-nums">{row.paid ? npr(row.paid) : ""}</TableCell>
                      <TableCell className="text-right font-medium tabular-nums">{npr(row.balance)}</TableCell>
                      <TableCell className="no-print">
                        {row.entry && canManage && (
                          <Button size="icon" variant="ghost" className="h-7 w-7" aria-label={`Cancel entry ${row.entry.entry_no}`} onClick={() => setVoiding(row.entry!)}>
                            <Ban className="h-4 w-4 text-muted-foreground" />
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {cancelled.length > 0 && (
        <Card className="no-print">
          <CardContent className="divide-y p-0">
            {cancelled.map((e) => (
              <div key={e.id} className="px-3 py-2 text-xs text-muted-foreground">
                <span className="line-through">{e.entry_no} · {npr(Number(e.amount))}</span> — cancelled by {e.voided_by_email ?? "—"}: {e.void_reason}
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      <CashEntryDialog open={payOpen} onOpenChange={setPayOpen} defaults={{ type: "party", supplierId: party.id }} lockType />
      <VoidEntryDialog entry={voiding} onClose={() => setVoiding(null)} />
    </AppLayout>
  );
}

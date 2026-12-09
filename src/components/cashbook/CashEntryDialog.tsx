import { useEffect, useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { DateField } from "@/components/DateField";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NumberField } from "@/components/ui/number-field";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { CASH_BOOK_KEY, useCashEntries, useParties, usePartyPurchases } from "@/hooks/useCashBook";
import { supabase } from "@/integrations/supabase/client";
import {
  CASH_BOOK_INSTRUMENTS, EXPENSE_CATEGORIES, OTHER_IN_CATEGORIES, OTHER_OUT_CATEGORIES, PARTY_PAYMENT_CATEGORIES,
  TRANSFER_LABEL, purchaseDue,
} from "@/lib/cashBook";
import { nepalToday } from "@/lib/fiscalYear";
import { npr } from "@/lib/format";
import { modeLabel } from "@/lib/paymentLedger";
import { toast } from "sonner";

export type EntryType = "expense" | "party" | "in" | "out" | "cash_to_bank" | "bank_to_cash" | "cheque_deposit";

const TYPE_LABEL: Record<EntryType, string> = {
  expense: "Expense (petty cash)",
  party: "Payment to party",
  in: "Other money in",
  out: "Other money out",
  cash_to_bank: TRANSFER_LABEL.cash_to_bank,
  bank_to_cash: TRANSFER_LABEL.bank_to_cash,
  cheque_deposit: TRANSFER_LABEL.cheque_deposit,
};
const TYPE_ORDER: EntryType[] = ["expense", "party", "in", "out", "cash_to_bank", "bank_to_cash", "cheque_deposit"];
const NO_PURCHASE = "none";

export interface EntryDefaults {
  type?: EntryType;
  date?: string;
  supplierId?: string;
  purchaseId?: string;
  amount?: number;
}

function categoriesFor(type: EntryType): string[] {
  if (type === "expense") return EXPENSE_CATEGORIES;
  if (type === "party") return PARTY_PAYMENT_CATEGORIES;
  if (type === "in") return OTHER_IN_CATEGORIES;
  if (type === "out") return OTHER_OUT_CATEGORIES;
  return [];
}

export function CashEntryDialog({ open, onOpenChange, defaults, lockType = false }: {
  open: boolean; onOpenChange: (open: boolean) => void; defaults?: EntryDefaults; lockType?: boolean;
}) {
  const queryClient = useQueryClient();
  const today = nepalToday();
  const [type, setType] = useState<EntryType>("expense");
  const [date, setDate] = useState(today);
  const [category, setCategory] = useState(EXPENSE_CATEGORIES[0]);
  const [detail, setDetail] = useState("");
  const [instrument, setInstrument] = useState("cash");
  const [amount, setAmount] = useState(0);
  const [supplierId, setSupplierId] = useState("");
  const [purchaseId, setPurchaseId] = useState(NO_PURCHASE);
  const [partyName, setPartyName] = useState("");
  const [chequeNo, setChequeNo] = useState("");
  const [chequeBank, setChequeBank] = useState("");
  const [reference, setReference] = useState("");
  const [notes, setNotes] = useState("");

  const parties = useParties();
  const purchases = usePartyPurchases();
  const entries = useCashEntries();

  useEffect(() => {
    if (!open) return;
    const nextType = defaults?.type ?? "expense";
    setType(nextType); setDate(defaults?.date && defaults.date <= today ? defaults.date : today);
    setCategory(categoriesFor(nextType)[0] ?? nextType); setDetail(""); setInstrument(nextType === "cheque_deposit" ? "cheque" : "cash");
    setAmount(defaults?.amount ?? 0); setSupplierId(defaults?.supplierId ?? ""); setPurchaseId(defaults?.purchaseId ?? NO_PURCHASE);
    setPartyName(""); setChequeNo(""); setChequeBank(""); setReference(""); setNotes("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  function changeType(next: EntryType) {
    setType(next); setCategory(categoriesFor(next)[0] ?? next); setDetail("");
    if (next === "cheque_deposit") setInstrument("cheque");
    else if (next === "cash_to_bank" || next === "bank_to_cash") setInstrument("cash");
    if (next !== "party") { setSupplierId(""); setPurchaseId(NO_PURCHASE); }
  }

  const isTransfer = type === "cash_to_bank" || type === "bank_to_cash" || type === "cheque_deposit";
  const categories = categoriesFor(type);
  const openPurchases = useMemo(() => (purchases.data ?? [])
    .filter((p) => p.supplier_id === supplierId)
    .map((p) => ({ purchase: p, due: purchaseDue(p, entries.data ?? []) }))
    .filter((row) => row.due > 0.004 || row.purchase.id === purchaseId), [purchases.data, entries.data, supplierId, purchaseId]);

  const save = useMutation({
    mutationFn: async () => {
      if (!(amount > 0)) throw new Error("Enter an amount above zero");
      if (type === "party" && !supplierId) throw new Error("Choose the party being paid");
      const typed = detail.trim();
      const payload = {
        entry_date: date,
        direction: type === "in" || type === "bank_to_cash" ? "in" : "out",
        kind: isTransfer ? "transfer" : type === "expense" ? "expense" : type === "party" ? "party_payment" : "other",
        category: isTransfer ? type : category.startsWith("Other") && typed ? typed : category,
        instrument, amount,
        supplier_id: type === "party" ? supplierId : "",
        purchase_id: type === "party" && purchaseId !== NO_PURCHASE ? purchaseId : "",
        party_name: type === "party" ? "" : partyName,
        cheque_no: chequeNo, cheque_bank: chequeBank, reference, notes,
      };
      const { error } = await supabase.rpc("record_cash_book_entry", { _entry: payload });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: CASH_BOOK_KEY });
      toast.success("Entry recorded");
      onOpenChange(false);
    },
    onError: (cause: Error) => toast.error(cause.message),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{lockType ? TYPE_LABEL[type] : "New cash book entry"}</DialogTitle>
          <DialogDescription>Entries cannot be edited later. A mistake is cancelled with a reason and entered again.</DialogDescription>
        </DialogHeader>

        <div className="grid gap-3 sm:grid-cols-2">
          {!lockType && (
            <div className="sm:col-span-2">
              <Label>Entry type</Label>
              <Select value={type} onValueChange={(value) => changeType(value as EntryType)}>
                <SelectTrigger aria-label="Entry type"><SelectValue /></SelectTrigger>
                <SelectContent>{TYPE_ORDER.map((t) => <SelectItem key={t} value={t}>{TYPE_LABEL[t]}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          )}
          <div>
            <Label>Date</Label>
            <DateField showToggle value={date} max={today} clearable={false} onChange={(value) => setDate(value || today)} />
          </div>
          <div>
            <Label htmlFor="cash-entry-amount">Amount (NPR)</Label>
            <NumberField id="cash-entry-amount" value={amount} onChange={setAmount} />
          </div>

          {type === "party" && (
            <div className="sm:col-span-2">
              <Label>Party</Label>
              <Select value={supplierId} onValueChange={(value) => { setSupplierId(value); setPurchaseId(NO_PURCHASE); }}>
                <SelectTrigger aria-label="Party"><SelectValue placeholder={parties.data?.length ? "Select party" : "Add a party under Suppliers first"} /></SelectTrigger>
                <SelectContent>{(parties.data ?? []).map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          )}
          {type === "party" && supplierId && openPurchases.length > 0 && (
            <div className="sm:col-span-2">
              <Label>Against purchase (optional)</Label>
              <Select value={purchaseId} onValueChange={setPurchaseId}>
                <SelectTrigger aria-label="Against purchase"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={NO_PURCHASE}>On account, no specific purchase</SelectItem>
                  {openPurchases.map(({ purchase, due }) => (
                    <SelectItem key={purchase.id} value={purchase.id}>{purchase.purchase_no} · due {npr(due)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          {!isTransfer && (
            <div>
              <Label>{type === "party" ? "Payment for" : type === "expense" ? "Expense for" : "Reason"}</Label>
              <Select value={category} onValueChange={setCategory}>
                <SelectTrigger aria-label="Category"><SelectValue /></SelectTrigger>
                <SelectContent>{categories.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          )}
          {!isTransfer && (
            <div>
              <Label>Paid by</Label>
              <Select value={instrument} onValueChange={setInstrument}>
                <SelectTrigger aria-label="Paid by"><SelectValue /></SelectTrigger>
                <SelectContent>{CASH_BOOK_INSTRUMENTS.map((m) => <SelectItem key={m} value={m}>{modeLabel(m)}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          )}
          {!isTransfer && category.startsWith("Other") && (
            <div className="sm:col-span-2">
              <Label htmlFor="cash-entry-detail">What was it for?</Label>
              <Input id="cash-entry-detail" value={detail} maxLength={80} placeholder="e.g. Courier, festival decoration" onChange={(e) => setDetail(e.target.value)} />
            </div>
          )}
          {type !== "party" && !isTransfer && (
            <div className="sm:col-span-2">
              <Label htmlFor="cash-entry-party">{type === "in" ? "Received from" : "Paid to"} (optional)</Label>
              <Input id="cash-entry-party" value={partyName} maxLength={200} onChange={(e) => setPartyName(e.target.value)} />
            </div>
          )}
          {instrument === "cheque" && (
            <>
              <div><Label htmlFor="cash-entry-cheque">Cheque no.</Label><Input id="cash-entry-cheque" value={chequeNo} maxLength={60} onChange={(e) => setChequeNo(e.target.value)} /></div>
              <div><Label htmlFor="cash-entry-bank">Bank</Label><Input id="cash-entry-bank" value={chequeBank} maxLength={120} onChange={(e) => setChequeBank(e.target.value)} /></div>
            </>
          )}
          <div className="sm:col-span-2">
            <Label htmlFor="cash-entry-ref">Bill / receipt no. (optional)</Label>
            <Input id="cash-entry-ref" value={reference} maxLength={120} onChange={(e) => setReference(e.target.value)} />
          </div>
          <div className="sm:col-span-2">
            <Label htmlFor="cash-entry-notes">Notes (optional)</Label>
            <Textarea id="cash-entry-notes" rows={2} value={notes} maxLength={1000} onChange={(e) => setNotes(e.target.value)} />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={() => save.mutate()} disabled={save.isPending}>{save.isPending ? "Saving…" : "Record entry"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Cancels an entry without deleting it, so the original and the reason stay on record. */
export function VoidEntryDialog({ entry, onClose }: { entry: { id: string; entry_no: string; amount: number | string } | null; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [reason, setReason] = useState("");
  useEffect(() => { if (entry) setReason(""); }, [entry]);
  const cancel = useMutation({
    mutationFn: async () => {
      if (reason.trim().length < 3) throw new Error("Give a reason for cancelling this entry");
      const { error } = await supabase.rpc("void_cash_book_entry", { _id: entry!.id, _reason: reason });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: CASH_BOOK_KEY }); toast.success("Entry cancelled"); onClose(); },
    onError: (cause: Error) => toast.error(cause.message),
  });
  return (
    <Dialog open={!!entry} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Cancel entry {entry?.entry_no}</DialogTitle>
          <DialogDescription>{npr(Number(entry?.amount ?? 0))} will be removed from the totals. The entry stays in the audit list as cancelled.</DialogDescription>
        </DialogHeader>
        <div>
          <Label htmlFor="void-reason">Reason</Label>
          <Textarea id="void-reason" rows={2} value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Keep entry</Button>
          <Button variant="destructive" onClick={() => cancel.mutate()} disabled={cancel.isPending}>{cancel.isPending ? "Cancelling…" : "Cancel entry"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

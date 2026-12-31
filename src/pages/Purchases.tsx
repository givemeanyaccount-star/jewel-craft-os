import { DateText } from "@/components/DateText";
import { useEffect, useState } from "react";
import { DateField } from "@/components/DateField";
import { useNavigate, useSearchParams } from "react-router-dom";
import { AppLayout } from "@/components/AppLayout";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NumberField } from "@/components/ui/number-field";
import { MakingChargeFields } from "@/components/MakingChargeFields";
import { purchaseMakingAmount } from "@/lib/makingCharges";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Plus, Trash2, ShoppingCart, Eye, Printer, Pencil, AlertCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { npr, gms, computeNetWeight, computeFineWeight, nextNumber, round2 } from "@/lib/format";
import { useAuth } from "@/hooks/useAuth";
import { uploadImage, getSignedUrls } from "@/lib/storage";
import { toast } from "sonner";
import { OldGoldForm } from "@/components/OldGoldForm";
import { openPrintPreview } from "@/components/PrintPreview";

import { ImageCaptureButton } from "@/components/ImageCapture";
import { PuritySelect } from "@/components/PuritySelect";
import { METALS, defaultPurity } from "@/lib/purity";
import logoUrl from "@/assets/logo.png";

const METAL_LABEL: Record<string, string> = { gold: "Gold", silver: "Silver" };
const PAYMENT_METHODS = ["cash", "cheque", "bank_transfer", "esewa", "khalti", "fonepay", "other"];

export default function Purchases() {
  const [params] = useSearchParams();
  const initialTab = params.get("tab") === "oldgold" || params.get("missingId") === "1" ? "oldgold" : "stock";
  return (
    <AppLayout title="Purchases">
      <Tabs defaultValue={initialTab}>
        <TabsList>
          <TabsTrigger value="stock">Stock Purchases</TabsTrigger>
          <TabsTrigger value="oldgold">Old Metal Purchases</TabsTrigger>
        </TabsList>
        <TabsContent value="stock" className="mt-4"><StockPurchasesTab /></TabsContent>
        <TabsContent value="oldgold" className="mt-4"><OldGoldPurchasesTab /></TabsContent>
      </Tabs>
    </AppLayout>
  );
}

function blankItem() {
  return { item_name: "", metal: "gold", purity: defaultPurity("gold"), gross_weight: 0, stone_weight: 0, rate_per_gram: 0, making_charge: 0, making_basis: "fixed", quantity: 1 };
}

function StockPurchasesTab() {
  const [list, setList] = useState<any[]>([]);
  const [open, setOpen] = useState(false);
  const nav = useNavigate();

  useEffect(() => { load(); }, []);
  async function load() {
    const { data } = await supabase.from("purchases").select("*, suppliers(name), purchase_items(id)").order("purchase_date", { ascending: false }).limit(300);
    setList(data ?? []);
  }

  return (
    <div>
      <div className="mb-3 flex justify-end">
        <Button size="sm" onClick={() => setOpen(true)}><Plus className="mr-1 h-4 w-4" /> New Purchase</Button>
      </div>
      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader><TableRow>
              <TableHead>Purchase No</TableHead><TableHead>Supplier</TableHead><TableHead>Date</TableHead>
              <TableHead>Items</TableHead><TableHead>Payment</TableHead><TableHead className="text-right">Total</TableHead>
            </TableRow></TableHeader>
            <TableBody>
              {list.length === 0 ? <TableRow><TableCell colSpan={6} className="py-8 text-center text-muted-foreground">No purchases yet</TableCell></TableRow>
                : list.map((p) => (
                  <TableRow key={p.id} className="cursor-pointer" onClick={() => nav(`/purchases/${p.id}`)}>
                    <TableCell className="font-medium">{p.purchase_no}</TableCell>
                    <TableCell>{p.suppliers?.name ?? "—"}</TableCell>
                    <TableCell><DateText value={p.purchase_date} /></TableCell>
                    <TableCell>{p.purchase_items?.length ?? 0}</TableCell>
                    <TableCell className="capitalize">{p.payment_status}</TableCell>
                    <TableCell className="text-right font-medium">{npr(p.total_amount)}</TableCell>
                  </TableRow>
                ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <NewPurchaseDialog open={open} onOpenChange={setOpen} onSaved={(id: string) => { setOpen(false); load(); nav(`/purchases/${id}`); }} />
    </div>
  );
}

function NewPurchaseDialog({ open, onOpenChange, onSaved }: any) {
  const { user } = useAuth();
  const [suppliers, setSuppliers] = useState<any[]>([]);
  const [form, setForm] = useState<any>({});
  const [items, setItems] = useState<any[]>([blankItem()]);
  const [saving, setSaving] = useState(false);
  // Blank means the whole bill is paid now, so the usual cash purchase needs no extra typing.
  const [paidNow, setPaidNow] = useState<number | null>(null);
  const [payMethod, setPayMethod] = useState("cash");
  const [chequeNo, setChequeNo] = useState("");

  useEffect(() => {
    if (!open) return;
    setPaidNow(null); setPayMethod("cash"); setChequeNo("");
    supabase.from("suppliers").select("id, name").order("name").then(({ data }) => setSuppliers(data ?? []));
    setForm({ supplier_id: "", purchase_date: new Date().toISOString().slice(0, 10), invoice_no: "", notes: "" });
    setItems([blankItem()]);
  }, [open]);

  function updateItem(i: number, patch: any) {
    setItems((prev) => prev.map((it, idx) => (idx === i ? { ...it, ...patch } : it)));
  }
  function itemTotal(it: any) {
    const net = computeNetWeight(Number(it.gross_weight) || 0, Number(it.stone_weight) || 0);
    return (net * (Number(it.rate_per_gram) || 0) + purchaseMakingAmount(Number(it.making_charge) || 0, it.making_basis, net)) * (Number(it.quantity) || 1);
  }
  const grandTotal = round2(items.reduce((sum, it) => sum + itemTotal(it), 0));
  const paying = round2(Math.min(grandTotal, Math.max(0, paidNow ?? grandTotal)));
  const dueAfter = round2(grandTotal - paying);

  async function save() {
    if (!items.length || items.some((it) => !it.item_name?.trim())) return toast.error("Every line item needs a name");
    if (dueAfter > 0 && !form.supplier_id) return toast.error("Choose the supplier so the amount due goes to their ledger");
    setSaving(true);
    try {
      const { data: purchaseNo, error: numErr } = await supabase.rpc("next_document_number", { p_prefix: "PUR", p_pad: 5 });
      if (numErr) throw numErr;
      const { data: purchase, error } = await supabase.from("purchases").insert({
        purchase_no: purchaseNo,
        supplier_id: form.supplier_id || null,
        purchase_date: form.purchase_date,
        invoice_no: form.invoice_no || null,
        total_amount: grandTotal,
        payment_status: "unpaid",
        notes: form.notes || null,
        created_by: user?.id,
      }).select("id").single();
      if (error) throw error;

      const rows = items.map((it) => {
        const net = computeNetWeight(Number(it.gross_weight) || 0, Number(it.stone_weight) || 0);
        return {
          purchase_id: purchase.id,
          item_name: it.item_name.trim(),
          metal: it.metal, purity: it.purity,
          gross_weight: Number(it.gross_weight) || 0,
          stone_weight: Number(it.stone_weight) || 0,
          net_weight: net,
          rate_per_gram: Number(it.rate_per_gram) || 0,
          making_charge: purchaseMakingAmount(Number(it.making_charge) || 0, it.making_basis, net),
          quantity: Number(it.quantity) || 1,
          total_cost: itemTotal(it),
        };
      });
      const { error: itemErr } = await supabase.from("purchase_items").insert(rows);
      if (itemErr) throw itemErr;

      if (paying > 0) {
        // The payment goes through the cash book so the day book and the party ledger both show it.
        const { error: payErr } = await supabase.rpc("record_cash_book_entry", { _entry: {
          entry_date: form.purchase_date, direction: "out", kind: "party_payment",
          category: items.every((it) => it.metal === "diamond") ? "Stones" : items.every((it) => it.metal === "silver") ? "Silver"
            : items.some((it) => it.metal === "gold") ? "Gold / bullion" : "Other purchase",
          instrument: payMethod, amount: paying, purchase_id: purchase.id, supplier_id: form.supplier_id || "",
          cheque_no: chequeNo, reference: form.invoice_no || "",
        } });
        if (payErr) toast.error(`Purchase saved, but the payment was not recorded: ${payErr.message}`);
      }

      toast.success(`Purchase ${purchaseNo} recorded`);
      onSaved(purchase.id);
    } catch (e: any) { toast.error(e.message); } finally { setSaving(false); }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-4xl overflow-y-auto">
        <DialogHeader><DialogTitle className="flex items-center gap-2"><ShoppingCart className="h-5 w-5" /> New Purchase</DialogTitle></DialogHeader>

        <div className="grid gap-3 md:grid-cols-4">
          <div className="md:col-span-2">
            <Label>Supplier</Label>
            <Select value={form.supplier_id} onValueChange={(v) => setForm({ ...form, supplier_id: v })}>
              <SelectTrigger><SelectValue placeholder="Select supplier" /></SelectTrigger>
              <SelectContent>{suppliers.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div><Label>Purchase date</Label><DateField showToggle value={form.purchase_date ?? ""} onChange={(v) => setForm({ ...form, purchase_date: v })} /></div>
          <div><Label>Supplier's invoice no.</Label><Input value={form.invoice_no ?? ""} onChange={(e) => setForm({ ...form, invoice_no: e.target.value })} /></div>
        </div>

        <div className="mt-4 space-y-3">
          <div className="flex items-center justify-between">
            <Label className="text-sm font-medium">Line Items</Label>
            <Button size="sm" variant="outline" onClick={() => setItems([...items, blankItem()])}><Plus className="mr-1 h-3 w-3" /> Add Item</Button>
          </div>
          {items.map((it, i) => (
            <div key={i} className="grid grid-cols-2 gap-2 rounded border p-3 md:grid-cols-8">
              <div className="col-span-2"><Label className="text-xs">Item name</Label><Input value={it.item_name} onChange={(e) => updateItem(i, { item_name: e.target.value })} /></div>
              <div>
                <Label className="text-xs">Metal</Label>
                <Select value={it.metal} onValueChange={(v) => updateItem(i, {
                  metal: v, purity: defaultPurity(v),
                  ...(v !== "silver" ? { making_charge: purchaseMakingAmount(Number(it.making_charge) || 0, it.making_basis, computeNetWeight(Number(it.gross_weight) || 0, Number(it.stone_weight) || 0)), making_basis: "fixed" } : {}),
                })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{METALS.map((m) => <SelectItem key={m} value={m}>{METAL_LABEL[m]}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div>
                <Label className="text-xs">Purity</Label>
                <PuritySelect value={it.purity} onChange={(v) => updateItem(i, { purity: v })} metal={it.metal} allowPercent />
              </div>
              <div><Label className="text-xs">Gross (g)</Label><NumberField decimals={3} value={it.gross_weight} onChange={(v) => updateItem(i, { gross_weight: v })} /></div>
              <div><Label className="text-xs">Stone (g)</Label><NumberField decimals={3} value={it.stone_weight} onChange={(v) => updateItem(i, { stone_weight: v })} /></div>
              <div><Label className="text-xs">Rate/g</Label><NumberField value={it.rate_per_gram} onChange={(v) => updateItem(i, { rate_per_gram: v })} /></div>
              <div className="col-span-2"><Label className="text-xs">Making / lump-sum cost (NPR)</Label>
                {it.metal === "silver" ? <MakingChargeFields metal="silver" value={Number(it.making_charge) || 0} basis={it.making_basis ?? "fixed"}
                  onChange={(value, basis) => updateItem(i, { making_charge: value, making_basis: basis })} />
                  : <NumberField value={it.making_charge} onChange={(v) => updateItem(i, { making_charge: v })} />}
              </div>
              <div><Label className="text-xs">Qty</Label><NumberField decimals={0} value={it.quantity} onChange={(v) => updateItem(i, { quantity: v })} /></div>
              <div className="col-span-2 flex items-end justify-between">
                <div><span className="text-xs text-muted-foreground block">Net wt</span>{gms(computeNetWeight(Number(it.gross_weight) || 0, Number(it.stone_weight) || 0))}</div>
                <div className="text-right"><span className="text-xs text-muted-foreground block">Line total</span>{npr(itemTotal(it))}</div>
              </div>
              <div className="flex items-end">
                {items.length > 1 && <Button size="icon" variant="ghost" onClick={() => setItems(items.filter((_, idx) => idx !== i))}><Trash2 className="h-4 w-4 text-destructive" /></Button>}
              </div>
            </div>
          ))}
        </div>

        <div className="mt-2 rounded bg-secondary p-3 text-center">
          <div className="text-xs text-muted-foreground">Grand Total</div>
          <div className="text-2xl font-semibold">{npr(grandTotal)}</div>
        </div>

        <div className="grid gap-3 md:grid-cols-4">
          <div>
            <Label htmlFor="purchase-paid-now">Paid now (NPR)</Label>
            <NumberField id="purchase-paid-now" value={paidNow ?? grandTotal} onChange={(v) => setPaidNow(v)} />
          </div>
          <div>
            <Label>Paid by</Label>
            <Select value={payMethod} onValueChange={setPayMethod}>
              <SelectTrigger aria-label="Paid by"><SelectValue /></SelectTrigger>
              <SelectContent>{PAYMENT_METHODS.map((m) => <SelectItem key={m} value={m} className="capitalize">{m.replace("_", " ")}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          {payMethod === "cheque" && (
            <div><Label htmlFor="purchase-cheque">Cheque no. and bank</Label><Input id="purchase-cheque" value={chequeNo} onChange={(e) => setChequeNo(e.target.value)} /></div>
          )}
          <div className="flex items-end pb-2 text-sm">
            {dueAfter > 0 ? <span className="font-medium text-destructive">Due to supplier: {npr(dueAfter)}</span>
              : <span className="text-muted-foreground">Paid in full</span>}
          </div>
        </div>

        <div><Label>Notes</Label><Textarea rows={2} value={form.notes ?? ""} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={save} disabled={saving}>{saving ? "Saving..." : "Record Purchase"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ============ OLD GOLD PURCHASES ============

export function isMissingId(p: any) {
  return !p?.id_doc_type || !p?.id_doc_number || !p?.id_doc_image_url;
}

function OldGoldPurchasesTab() {
  const [params] = useSearchParams();
  const [list, setList] = useState<any[]>([]);
  const [detail, setDetail] = useState<any>(null);
  const [editing, setEditing] = useState<any>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [onlyMissing, setOnlyMissing] = useState(params.get("missingId") === "1");
  const { hasRole } = useAuth();
  const canWrite = hasRole("admin") || hasRole("manager") || hasRole("sales");

  useEffect(() => { load(); }, []);
  async function load() {
    const { data } = await supabase.from("old_gold_purchases").select("*, customers(full_name, phone)").order("purchased_at", { ascending: false }).limit(300);
    setList(data ?? []);
  }

  const missingCount = list.filter(isMissingId).length;
  const shown = onlyMissing ? list.filter(isMissingId) : list;

  return (
    <div>
      <div className="mb-3 flex items-start justify-between gap-3">
        <p className="text-sm text-muted-foreground">Cash buyback: customer sells gold/silver to the shop. Automatically linked to your Customer CRM.</p>
        {canWrite && (
          <Button size="sm" onClick={() => setAddOpen(true)}>
            <Plus className="mr-1 h-4 w-4" /> New Old Metal Purchase
          </Button>
        )}
      </div>

      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogHeader><DialogTitle>New Old Metal Purchase</DialogTitle></DialogHeader>
          <OldGoldForm compact onSaved={() => { load(); setAddOpen(false); }} />
        </DialogContent>
      </Dialog>

      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-medium text-muted-foreground">Purchase History</h3>
        <div className="flex items-center gap-2">
          {missingCount > 0 && <Badge variant="outline" className="text-amber-600">{missingCount} missing ID</Badge>}
          <Button size="sm" variant={onlyMissing ? "default" : "outline"} onClick={() => setOnlyMissing(!onlyMissing)}>
            <AlertCircle className="mr-1 h-4 w-4" /> Only missing ID
          </Button>
        </div>
      </div>
      <Card><CardContent className="p-0">
        <Table>
          <TableHeader><TableRow>
            <TableHead>Receipt</TableHead><TableHead>Customer</TableHead><TableHead>Date</TableHead>
            <TableHead>Metal</TableHead><TableHead className="text-right">Net wt</TableHead>
            <TableHead className="text-right">Amount</TableHead><TableHead className="w-20" />
          </TableRow></TableHeader>
          <TableBody>
            {shown.length === 0 ? <TableRow><TableCell colSpan={7} className="text-center text-muted-foreground py-8">{onlyMissing ? "No purchases missing ID info" : "No purchases yet"}</TableCell></TableRow>
              : shown.map((p) => (
                <TableRow key={p.id} className="cursor-pointer" onClick={() => setDetail(p)}>
                  <TableCell className="font-medium">
                    {p.receipt_number}
                    {isMissingId(p) && <Badge variant="outline" className="ml-2 text-amber-600">Missing ID</Badge>}
                  </TableCell>
                  <TableCell><div>{p.customers?.full_name ?? p.customer_name}</div><div className="text-xs text-muted-foreground">{p.customers?.phone ?? p.customer_phone}</div></TableCell>
                  <TableCell><DateText value={p.purchased_at} /></TableCell>
                  <TableCell className="capitalize">{p.metal} {p.purity}</TableCell>
                  <TableCell className="text-right">{gms(p.net_weight)}</TableCell>
                  <TableCell className="text-right font-medium">{npr(p.total_amount)}</TableCell>
                  <TableCell onClick={(e) => e.stopPropagation()}>
                    <div className="flex">
                      <Button size="icon" variant="ghost" onClick={() => setDetail(p)}><Eye className="h-4 w-4" /></Button>
                      {canWrite && <Button size="icon" variant="ghost" onClick={() => setEditing(p)}><Pencil className="h-4 w-4" /></Button>}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
          </TableBody>
        </Table>
      </CardContent></Card>

      <ReceiptDialog purchase={detail} onOpenChange={(v: boolean) => !v && setDetail(null)} />
      <EditOldGoldDialog purchase={editing} onOpenChange={(v: boolean) => !v && setEditing(null)} onSaved={() => { setEditing(null); load(); }} />
    </div>
  );
}

function EditOldGoldDialog({ purchase, onOpenChange, onSaved }: { purchase: any; onOpenChange: (v: boolean) => void; onSaved: () => void }) {
  const [form, setForm] = useState<any>({});
  const [idFile, setIdFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!purchase) return;
    setForm({ ...purchase });
    setIdFile(null);
  }, [purchase?.id]);

  if (!purchase) return null;

  const net = computeNetWeight(Number(form.gross_weight || 0), Number(form.stone_weight || 0));
  const fine = computeFineWeight(net, form.purity || "", form.metal);
  const total = round2(Math.max(0, fine * Number(form.rate_per_gram || 0) - Number(form.deduction || 0)));

  async function save() {
    setSaving(true);
    try {
      let idPath: string | null = form.id_doc_image_url ?? null;
      if (idFile) idPath = await uploadImage("customer-docs", idFile, "oldgold-ids/");

      const { error } = await supabase.from("old_gold_purchases").update({
        id_doc_type: form.id_doc_type || null,
        id_doc_number: form.id_doc_number || null,
        id_doc_image_url: idPath,
        metal: form.metal, purity: form.purity,
        gross_weight: Number(form.gross_weight) || 0,
        stone_weight: Number(form.stone_weight) || 0,
        net_weight: net, fine_weight: fine,
        rate_per_gram: Number(form.rate_per_gram) || 0,
        deduction: Number(form.deduction) || 0,
        total_amount: total,
        payment_method: form.payment_method,
        notes: form.notes || null,
      }).eq("id", purchase.id);
      if (error) throw error;

      // Back-fill the linked customer's ID details when they have none on file.
      if (purchase.customer_id && form.id_doc_type && form.id_doc_number && idPath) {
        const { data: cust } = await supabase.from("customers").select("id_doc_type, id_doc_number, id_doc_image_url").eq("id", purchase.customer_id).single();
        if (cust && (!cust.id_doc_type || !cust.id_doc_number || !cust.id_doc_image_url)) {
          await supabase.from("customers").update({
            id_doc_type: form.id_doc_type, id_doc_number: form.id_doc_number, id_doc_image_url: idPath,
          }).eq("id", purchase.customer_id);
        }
      }
      toast.success("Purchase updated");
      onSaved();
    } catch (e: any) { toast.error(e.message); } finally { setSaving(false); }
  }

  return (
    <Dialog open={!!purchase} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader><DialogTitle>Edit {purchase.receipt_number}</DialogTitle></DialogHeader>

        <div className="grid gap-3 md:grid-cols-2">
          <div className="md:col-span-2">
            <Label className="mb-1 block">ID document</Label>
            <div className="grid grid-cols-2 gap-2">
              <Select value={form.id_doc_type ?? undefined} onValueChange={(v) => setForm({ ...form, id_doc_type: v })}>
                <SelectTrigger><SelectValue placeholder="ID type" /></SelectTrigger>
                <SelectContent>{["citizenship", "passport", "license", "national_id", "other"].map((t) => <SelectItem key={t} value={t} className="capitalize">{t.replace("_", " ")}</SelectItem>)}</SelectContent>
              </Select>
              <Input placeholder="ID number" value={form.id_doc_number ?? ""} onChange={(e) => setForm({ ...form, id_doc_number: e.target.value })} />
            </div>
            <div className="mt-2 flex items-center gap-2">
              {idFile && <img src={URL.createObjectURL(idFile)} className="h-12 w-12 rounded object-cover" />}
              <ImageCaptureButton label={idFile ? "Retake ID Photo" : form.id_doc_image_url ? "Replace ID Photo" : "Capture ID Photo"} title="Add ID Photo" onCapture={setIdFile} />
              {!idFile && form.id_doc_image_url && <span className="text-xs text-muted-foreground">Photo on file</span>}
            </div>
          </div>

          <div><Label>Metal</Label>
            <Select value={form.metal} onValueChange={(v) => setForm({ ...form, metal: v, purity: defaultPurity(v) })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>{METALS.map((m) => <SelectItem key={m} value={m} className="capitalize">{m}</SelectItem>)}</SelectContent>
            </Select></div>
          <div><Label>Purity</Label>
            <PuritySelect value={form.purity} onChange={(v) => setForm({ ...form, purity: v })} metal={form.metal} allowPercent />
          </div>
          <div><Label>Gross wt (g)</Label><NumberField decimals={3} value={form.gross_weight ?? 0} onChange={(v) => setForm({ ...form, gross_weight: v })} /></div>
          <div><Label>Stone wt (g)</Label><NumberField decimals={3} value={form.stone_weight ?? 0} onChange={(v) => setForm({ ...form, stone_weight: v })} /></div>
          <div><Label>Net (auto)</Label><Input readOnly value={net.toFixed(3)} className="bg-muted" /></div>
          <div><Label>Fine (auto)</Label><Input readOnly value={fine.toFixed(3)} className="bg-muted" /></div>
          <div><Label>Rate per gram (fine)</Label><NumberField value={form.rate_per_gram ?? 0} onChange={(v) => setForm({ ...form, rate_per_gram: v })} /></div>
          <div><Label>Deduction</Label><NumberField value={form.deduction ?? 0} onChange={(v) => setForm({ ...form, deduction: v })} /></div>
          <div><Label>Payment method</Label>
            <Select value={form.payment_method} onValueChange={(v) => setForm({ ...form, payment_method: v })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>{PAYMENT_METHODS.map((m) => <SelectItem key={m} value={m} className="capitalize">{m.replace("_", " ")}</SelectItem>)}</SelectContent>
            </Select></div>
          <div className="md:col-span-2 rounded bg-secondary p-3 text-center">
            <div className="text-xs text-muted-foreground">Total paid to customer</div>
            <div className="text-2xl font-semibold">{npr(total)}</div>
          </div>
          <div className="md:col-span-2"><Label>Notes</Label><Textarea rows={2} value={form.notes ?? ""} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={save} disabled={saving}>{saving ? "Saving..." : "Save changes"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ReceiptDialog({ purchase, onOpenChange }: { purchase: any; onOpenChange: (v: boolean) => void }) {
  const [photoUrls, setPhotoUrls] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!purchase) return;
    const paths = [purchase.id_doc_image_url].filter(Boolean);
    if (paths.length) getSignedUrls("customer-docs", paths).then(setPhotoUrls);
  }, [purchase]);

  if (!purchase) return null;

  return (
    <Dialog open={!!purchase} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
        <DialogHeader><DialogTitle>Receipt {purchase.receipt_number}</DialogTitle></DialogHeader>

        <div id={`ogp-print-${purchase.id}`} className="rounded border bg-white p-6 text-black">
          <div className="mb-4 flex items-center justify-between border-b-2 border-black pb-4">
            <div className="flex items-center gap-3">
              <img src={logoUrl} alt="JewelMaster" className="h-12 w-12 object-contain" />
              <div>
                <div className="text-lg font-bold tracking-tight">JewelMaster</div>
                <div className="text-[9px] uppercase tracking-[0.2em] text-gray-600">Fine Jewellery · Kathmandu, Nepal</div>
              </div>
            </div>
            <div className="text-right">
              <div className="text-[9px] uppercase tracking-widest text-gray-500">Old Metal Purchase Receipt</div>
              <div className="text-base font-semibold">{purchase.receipt_number}</div>
              <div className="text-[9px] text-gray-600">{new Date(purchase.purchased_at).toLocaleString()}</div>
            </div>
          </div>

          <div className="mb-3 text-sm">
            <div><strong>Customer:</strong> {purchase.customers?.full_name ?? purchase.customer_name} {(purchase.customers?.phone ?? purchase.customer_phone) && `· ${purchase.customers?.phone ?? purchase.customer_phone}`}</div>
          </div>

          <table className="w-full border-collapse text-sm">
            <tbody>
              <Row2 label="Metal / Purity" value={`${purchase.metal} ${purchase.purity}`} />
              <Row2 label="Gross weight" value={gms(purchase.gross_weight)} />
              <Row2 label="Stone weight" value={gms(purchase.stone_weight)} />
              <Row2 label="Net weight" value={gms(purchase.net_weight)} />
              <Row2 label="Fine weight" value={gms(purchase.fine_weight)} />
              <Row2 label="Rate per gram (fine)" value={npr(purchase.rate_per_gram)} />
              <Row2 label="Deduction" value={npr(purchase.deduction)} />
              <Row2 label="Payment method" value={purchase.payment_method?.replace("_", " ")} />
            </tbody>
          </table>
          <div className="mt-3 text-right text-base font-semibold">Total paid: {npr(purchase.total_amount)}</div>
          {purchase.notes && <div className="mt-2 text-xs text-gray-600">Notes: {purchase.notes}</div>}

          {photoUrls[purchase.id_doc_image_url] && (
            <div className="mt-4 flex gap-3">
              <div><div className="mb-1 text-[9px] text-gray-500">ID</div><img src={photoUrls[purchase.id_doc_image_url]} className="h-20 w-20 rounded object-cover" /></div>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Close</Button>
          <Button onClick={() => printReceipt(purchase.id)}><Printer className="mr-1 h-4 w-4" /> Print</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Row2({ label, value }: { label: string; value: any }) {
  return <tr className="border-b"><td className="py-1 text-gray-600">{label}</td><td className="py-1 text-right capitalize">{value ?? "—"}</td></tr>;
}

function printReceipt(id: string) {
  const el = document.getElementById(`ogp-print-${id}`);
  if (!el) return;
  openPrintPreview({
    title: "Old Metal Purchase Receipt",
    fileName: "Old-Gold-Purchase-Receipt",
    page: "a4",
    html: el.innerHTML,
    css: `table{width:100%}`,
  });
}


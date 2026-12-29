import { DateText } from "@/components/DateText";
import { useEffect, useMemo, useState } from "react";
import { DateField } from "@/components/DateField";
import { useNavigate } from "react-router-dom";
import { AppLayout } from "@/components/AppLayout";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { NumberField } from "@/components/ui/number-field";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Plus, Trash2, ClipboardList } from "lucide-react";
import { toast } from "sonner";
import { npr, computeNetWeight, round2, gramsToTola } from "@/lib/format";
import { StatStrip } from "@/components/StatStrip";
import { orderTotals } from "@/lib/listTotals";
import { useAuth } from "@/hooks/useAuth";
import { usePermission } from "@/hooks/usePermission";
import { CustomerSelector, PickedCustomer } from "@/components/CustomerSelector";
import { AdvanceDialog } from "@/components/AdvanceDialog";
import { useKarigars } from "@/components/KarigarSelect";
import {
  OrderLineFields, OrderLine, blankOrderLine, lineNet, lineEstimate,
} from "@/components/orders/OrderLineFields";
import {
  ORDER_STATUS_LABEL, ORDER_ITEM_LABEL, ORDER_ITEM_COLOR,
  fetchRateOn, nextOrderNo, todayISO, logOrderItemStatus, saveLinePhotos, orderEstimateBill,
} from "@/lib/orders";
import { useAppSettings } from "@/hooks/useAppSettings";


export default function Orders() {
  const [list, setList] = useState<any[]>([]);
  const [statusFilter, setStatusFilter] = useState("active");
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(false);
  const { hasPermission } = usePermission();
  const nav = useNavigate();

  useEffect(() => { load(); }, []);

  async function load() {
    const { data, error } = await supabase
      .from("orders")
      .select("*, customers(full_name, phone), order_items(id, description, status, estimated_amount, expected_net_weight, quantity)")
      .order("created_at", { ascending: false });
    if (error) toast.error(error.message);
    setList(data ?? []);
  }

  const filtered = useMemo(() => {
    const s = search.trim().toLowerCase();
    return list.filter((o) => {
      if (statusFilter === "active" && (o.status === "completed" || o.status === "cancelled")) return false;
      if (statusFilter !== "active" && statusFilter !== "all" && o.status !== statusFilter) return false;
      if (!s) return true;
      return `${o.order_no} ${o.customers?.full_name ?? ""} ${o.customers?.phone ?? ""}`.toLowerCase().includes(s);
    });
  }, [list, statusFilter, search]);
  const totals = useMemo(() => orderTotals(filtered), [filtered]);

  return (
    <AppLayout
      title="Orders"
      actions={hasPermission("order_manage") ? (
        <Button size="sm" onClick={() => setOpen(true)}><Plus className="mr-1 h-4 w-4" /> New Order</Button>
      ) : null}
    >
      <Card>
        <CardContent className="p-4">
          <div className="mb-3 flex flex-col gap-2 sm:flex-row">
            <Input placeholder="Search order no, customer, phone..." value={search} onChange={(e) => setSearch(e.target.value)} className="sm:max-w-xs" />
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="sm:w-48"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="active">Active orders</SelectItem>
                <SelectItem value="all">All</SelectItem>
                {Object.entries(ORDER_STATUS_LABEL).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>

          <StatStrip items={[
            { label: "Orders", value: String(totals.count) },
            { label: "Est. value", value: npr(totals.value) },
            { label: "Advance held", value: npr(totals.advance) },
            { label: "Expected weight", value: `${totals.weight.toFixed(3)} g`, sub: `${gramsToTola(totals.weight).toFixed(3)} tola` },
          ]} />

          {/* Phone: one card per order, so the amounts and status are visible without sideways scrolling. */}
          <div className="space-y-2 sm:hidden">
            {filtered.length === 0 ? (
              <div className="py-8 text-center text-sm text-muted-foreground">
                <ClipboardList className="mx-auto mb-2 h-6 w-6" /> No orders
              </div>
            ) : filtered.map((o) => {
              const overdue = o.promised_date && new Date(o.promised_date) < new Date() && !["completed", "cancelled"].includes(o.status);
              return (
                <button key={o.id} type="button" onClick={() => nav(`/orders/${o.id}`)}
                  className="w-full rounded-md border p-3 text-left active:bg-accent">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium">{o.order_no}</span>
                    <Badge variant="outline">{ORDER_STATUS_LABEL[o.status] ?? o.status}</Badge>
                  </div>
                  <div className="truncate text-sm">{o.customers?.full_name ?? "-"}</div>
                  <div className="mt-1 text-xs text-muted-foreground">
                    Ordered <DateText value={o.order_date} />
                    {o.promised_date && <> · <span className={overdue ? "font-medium text-destructive" : ""}>Due <DateText value={o.promised_date} /></span></>}
                    {` · ${(o.order_items ?? []).length} item${(o.order_items ?? []).length === 1 ? "" : "s"}`}
                  </div>
                  <div className="mt-1.5 flex justify-between gap-2 text-sm">
                    <span><span className="text-muted-foreground">Estimate </span>{npr(o.estimated_total)}</span>
                    <span><span className="text-muted-foreground">Advance </span>{npr(o.advance_paid)}</span>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="hidden sm:block">
          <Table>
            <TableHeader><TableRow>
              <TableHead>Order</TableHead>
              <TableHead>Customer</TableHead>
              <TableHead>Order date</TableHead>
              <TableHead>Promised</TableHead>
              <TableHead>Items</TableHead>
              <TableHead className="text-right">Estimate</TableHead>
              <TableHead className="text-right">Advance</TableHead>
              <TableHead>Status</TableHead>
            </TableRow></TableHeader>
            <TableBody>
              {filtered.length === 0 ? (
                <TableRow><TableCell colSpan={8} className="py-8 text-center text-muted-foreground">
                  <ClipboardList className="mx-auto mb-2 h-6 w-6" /> No orders
                </TableCell></TableRow>
              ) : filtered.map((o) => {
                const overdue = o.promised_date && new Date(o.promised_date) < new Date() && !["completed", "cancelled"].includes(o.status);
                return (
                  <TableRow key={o.id} className="cursor-pointer" onClick={() => nav(`/orders/${o.id}`)}>
                    <TableCell className="font-medium">{o.order_no}</TableCell>
                    <TableCell>{o.customers?.full_name ?? "-"}</TableCell>
                    <TableCell><DateText value={o.order_date} /></TableCell>
                    <TableCell className={overdue ? "text-destructive font-medium" : ""}><DateText value={o.promised_date} /></TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1">
                        {(o.order_items ?? []).slice(0, 3).map((it: any) => (
                          <Badge key={it.id} variant="secondary" className={ORDER_ITEM_COLOR[it.status]}>{ORDER_ITEM_LABEL[it.status]}</Badge>
                        ))}
                        {(o.order_items ?? []).length > 3 && <span className="text-xs text-muted-foreground">+{o.order_items.length - 3}</span>}
                      </div>
                    </TableCell>
                    <TableCell className="text-right">{npr(o.estimated_total)}</TableCell>
                    <TableCell className="text-right">{npr(o.advance_paid)}</TableCell>
                    <TableCell><Badge variant="outline">{ORDER_STATUS_LABEL[o.status] ?? o.status}</Badge></TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
          </div>
        </CardContent>
      </Card>

      <NewOrderDialog open={open} onOpenChange={setOpen} onSaved={(id) => { setOpen(false); load(); nav(`/orders/${id}`, { state: { justCreated: true } }); }} />
    </AppLayout>
  );
}

export function NewOrderDialog({ open, onOpenChange, onSaved, initialCustomer }: {
  open: boolean; onOpenChange: (v: boolean) => void; onSaved: (orderId: string) => void;
  initialCustomer?: PickedCustomer | null;
}) {
  const { user } = useAuth();
  const { karigars, refresh } = useKarigars();
  const [customer, setCustomer] = useState<PickedCustomer | null>(initialCustomer ?? null);
  const [createdOrder, setCreatedOrder] = useState<{ id: string; order_no: string } | null>(null);
  const [orderDate, setOrderDate] = useState(todayISO());
  const [promised, setPromised] = useState("");
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState<OrderLine[]>([blankOrderLine(todayISO())]);
  const [cats, setCats] = useState<any[]>([]);
  const { settings } = useAppSettings();
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setCreatedOrder(null);
    setCustomer(initialCustomer ?? null);
    setOrderDate(todayISO()); setPromised(""); setNotes("");
    setLines([blankOrderLine(todayISO())]);
    supabase.from("categories").select("id, name").order("name").then(({ data }) => setCats(data ?? []));
  }, [open]);

  function patch(key: string, p: Partial<OrderLine>) {
    setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...p } : l)));
  }

  async function pullRate(l: OrderLine) {
    const r = await fetchRateOn(l.metal, l.purity, orderDate);
    if (!r.rate) return toast.warning(`No ${l.metal} ${l.purity} rate on or before ${orderDate}`);
    patch(l.key, { rate: r.rate, rate_date: r.effective_date });
    if (!r.exact) toast.info(`Using rate from ${r.effective_date} (nearest before ${orderDate})`);
  }

  const total = round2(lines.reduce((a, l) => a + lineEstimate(l), 0));
  const bill = orderEstimateBill({
    lines: lines.map((l) => ({ amount: lineEstimate(l), stones: Number(l.stone_value || 0) * Number(l.quantity || 1) })),
    vatEnabled: settings.vat_enabled, vatRate: settings.vat_rate, sdTaxRate: settings.sd_tax_rate,
  });

  async function save() {
    if (!customer) return toast.error("Select a customer");
    if (!lines.some((l) => l.description.trim())) return toast.error("Add at least one item");
    setSaving(true);
    try {
      const order_no = await nextOrderNo();
      const { data: order, error } = await supabase.from("orders").insert({
        order_no, customer_id: customer.id, order_date: orderDate,
        promised_date: promised || null, notes: notes || null,
        estimated_total: total, advance_paid: 0, created_by: user?.id,
      } as any).select().single();
      if (error) throw error;

      const kept = lines.filter((l) => l.description.trim());
      const rows = [] as any[];
      for (const l of kept) {
        const net = lineNet(l);
        rows.push({
          order_id: order.id,
          description: l.description.trim(),
          notes: l.notes?.trim() || null,
          category_id: l.category_id,
          metal: l.metal, purity: l.purity,
          quantity: Number(l.quantity || 1),
          expected_gross_weight: Number(l.expected_gross_weight || 0),
          expected_stone_weight: Number(l.expected_stone_weight || 0),
          expected_net_weight: net,
          rate: Number(l.rate || 0), rate_date: l.rate_date || orderDate,
          making_input: Number(l.making_input || 0), making_type: l.making_type,
          wastage_input: Number(l.wastage_input || 0), wastage_type: l.wastage_type,
          stone_value: Number(l.stone_value || 0),
          estimated_amount: lineEstimate(l),
          photos: await saveLinePhotos(l.photos, l.newFiles),
          karigar_id: l.karigar_id, karigar_name: l.karigar_name || null,
          status: l.karigar_id ? "assigned" : "pending",
        });
      }
      const { data: created, error: lErr } = await supabase.from("order_items").insert(rows as any).select("id, status, karigar_id, karigar_name");
      if (lErr) throw lErr;

      await Promise.all((created ?? []).map((it: any) => logOrderItemStatus({
        order_item_id: it.id, status: it.status, karigar_id: it.karigar_id, karigar_name: it.karigar_name,
        note: "Order booked", changed_by: user?.id,
      })));

      toast.success(`Order ${order_no} saved — now record any advance or old metal`);
      setCreatedOrder({ id: order.id, order_no });
    } catch (e: any) { toast.error(e.message); } finally { setSaving(false); }
  }

  if (createdOrder) {
    return (
      <AdvanceDialog
        open onOpenChange={() => {}}
        orderId={createdOrder.id} orderNo={createdOrder.order_no}
        customerId={customer!.id} customer={customer}
        userId={user?.id}
        onDone={() => { const id = createdOrder.id; setCreatedOrder(null); onSaved(id); }}
      />
    );
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] max-w-5xl overflow-y-auto">
        <DialogHeader><DialogTitle>New Order</DialogTitle></DialogHeader>

        <div className="grid gap-3 sm:grid-cols-3">
          <div className="sm:col-span-3"><CustomerSelector value={customer} onChange={setCustomer} /></div>
          <div><Label>Order date</Label><DateField showToggle value={orderDate} onChange={(v) => setOrderDate(v)} /></div>
          <div><Label>Promised delivery</Label><DateField showToggle value={promised} onChange={(v) => setPromised(v)} /></div>
          <p className="self-end text-xs text-muted-foreground">Advance and old metal are recorded on the next step, after the items are saved.</p>
        </div>

        <div className="mt-2 space-y-3">
          {lines.map((l, idx) => (
            <div key={l.key} className="rounded-md border p-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-sm font-medium">Item {idx + 1}</span>
                {lines.length > 1 && (
                  <Button size="icon" variant="ghost" onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                )}
              </div>
              <OrderLineFields
                line={l} patch={(p) => patch(l.key, p)} cats={cats} karigars={karigars}
                onKarigarCreated={refresh} onFetchRate={() => pullRate(l)}
              />
            </div>
          ))}
          <Button variant="outline" size="sm" onClick={() => setLines((ls) => [...ls, blankOrderLine(orderDate)])}>
            <Plus className="mr-1 h-4 w-4" /> Add item
          </Button>
        </div>

        <div><Label>Notes</Label><Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} /></div>

        <DialogFooter className="flex-col items-stretch gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="text-sm">
            <span className="text-muted-foreground">Items {npr(bill.goods)} · SD tax {npr(bill.tax.sdTax)}{bill.tax.vat > 0 ? ` · VAT ${npr(bill.tax.vat)}` : ""} · </span>
            Estimate <strong>{npr(bill.grossEstimate)}</strong>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button onClick={save} disabled={saving}>{saving ? "Saving..." : "Save & add advance"}</Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}


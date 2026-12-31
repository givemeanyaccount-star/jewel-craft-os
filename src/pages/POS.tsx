import { buildSalePaymentRows } from "@/lib/salePayments";
import { toBSLong } from "@/lib/nepaliDate";
import { nepalToday as todayISO } from "@/lib/fiscalYear";
import { DraftBillPreview } from "@/components/PrintDocument";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DateField } from "@/components/DateField";
import { DateText } from "@/components/DateText";
import { useLocation, useNavigate } from "react-router-dom";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  loadPosDraft, savePosDraft, clearPosDraft, draftHasContent,
  fetchSharedHeldBills, parkBillShared, claimSharedHeldBill, discardSharedHeldBill,
  type SharedHeldBill,
} from "@/hooks/usePosDraft";
import { useUnsavedGuard } from "@/hooks/useUnsavedGuard";
import { AppLayout } from "@/components/AppLayout";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NumberField } from "@/components/ui/number-field";
import { UnitNumberField, useWeightUnit } from "@/components/ui/unit-number-field";
import { LineChargeFields } from "@/components/LineChargeFields";
import { SaleItemEditor } from "@/components/pos/SaleItemEditor";
import { needsSaleCreditConfirmation } from "@/lib/saleCreditConfirmation";
import { Kbd } from "@/components/ui/kbd";
import { usePosShortcuts } from "@/hooks/usePosShortcuts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { toast } from "sonner";
import { Plus, Trash2, Search, ShoppingCart, RefreshCw, UserPlus, Coins, Pencil, ClipboardList, PauseCircle, Layers, Eye } from "lucide-react";
import {
  npr, computeLineTotal,
  nextNumber, computeInvoiceTaxes, solveTargetTotal, solveTargetRefund,
  round2, netPayableOf, refundDueOf, refundDueOfCredits, CHANGE_NOTE, REFUND_NOTE, gramsToTola,
  gmsWithTola, computeNetWeight,
  CUSTOMER_ADVANCE_REF,
} from "@/lib/format";

import { fetchLatestFineRates, billFineRate, fineEquivalentNote, type FineRates } from "@/lib/fineEquivalent";
import { useAuth } from "@/hooks/useAuth";
import { usePermission } from "@/hooks/usePermission";
import { QRScanButton } from "@/components/QRScanButton";
import { PuritySelect } from "@/components/PuritySelect";
import { useAppSettings } from "@/hooks/useAppSettings";
import { ItemDialog } from "@/pages/Inventory";
import { OldGoldForm, OldGoldSaveResult } from "@/components/OldGoldForm";
import { CustomerSelector, PickedCustomer } from "@/components/CustomerSelector";
import { fetchRateOn, fetchLatestRate, logOrderItemStatus, syncOrderStatus, recalcOrderItem, lineProgress } from "@/lib/orders";


const PAYMENT_METHODS = ["cash", "cheque", "advance", "bank_transfer", "esewa", "khalti", "fonepay", "credit", "old_gold", "other"];

export interface CartRow {
  inventory_item_id: string | null;
  description: string;
  metal?: string; purity?: string;
  gross_weight: number;
  stone_weight: number;
  weight: number;              // net weight
  rate: number;
  making_charge: number;       // computed money amount
  wastage_amount: number;      // computed money amount
  stone_value: number;
  quantity: number;
  line_total: number;
  making_input: number;
  making_type: "per_gram" | "fixed" | "percentage";
  wastage_input: number;
  wastage_type: "percentage" | "weight" | "fixed";
  raw_item?: any; // full inventory row for editing
  /** Rate typed by hand — never overwritten when the rate basis or order date changes. */
  rate_manual?: boolean;
  /** Effective date of the rate applied (for the caption). */
  rate_date?: string | null;
  /** No rate on or before the order date — today's rate kept. */
  rate_missing?: boolean;
}

interface PayLine { method: string; amount: number; paid_on?: string; cheque_no?: string; }

export function recompute(r: CartRow): CartRow {
  const { making, wastageAmount, lineTotal } = computeLineTotal({
    netWeight: r.weight,
    ratePerGram: r.rate,
    makingCharge: r.making_input,
    makingChargeType: r.making_type,
    wastageType: r.wastage_type,
    wastageValue: r.wastage_input,
    stoneValue: r.stone_value,
    quantity: r.quantity,
  });
  return { ...r, making_charge: making, wastage_amount: wastageAmount, line_total: lineTotal };
}

// Derive display values matching the sales invoice columns.
export function lineDisplay(r: {
  weight?: number; rate?: number; wastage_type?: string; wastage_input?: number; wastage_amount?: number;
  stone_value?: number; making_charge?: number; quantity?: number; gross_weight?: number; stone_weight?: number;
}) {
  const netWt = Number(r.weight ?? 0);
  const rate = Number(r.rate ?? 0);
  const wastageWt = r.wastage_type === "weight"
    ? Number(r.wastage_input ?? 0)
    : (rate > 0 ? Number(r.wastage_amount ?? 0) / rate : 0);
  const totalWt = netWt + wastageWt;
  const goldAmt = totalWt * rate;
  const stoneAmt = Number(r.stone_value ?? 0);
  const making = Number(r.making_charge ?? 0);
  const qty = Number(r.quantity ?? 1);
  const rowTotal = (goldAmt + stoneAmt + making) * qty;
  const grossWt = Number(r.gross_weight ?? 0);
  const stoneWt = Number(r.stone_weight ?? 0);
  return { netWt, rate, wastageWt, totalWt, goldAmt, stoneAmt, making, qty, rowTotal, grossWt, stoneWt };
}

/**
 * The counter screen. Remounted (via `reload`) when a parked bill is pulled
 * back in, so every field re-initialises from the restored draft.
 */
function PosScreen({ reload }: { reload: () => void }) {
  const { user } = useAuth();
  const { hasPermission } = usePermission();
  const canManageInventory = hasPermission("inventory_manage");
  const { settings } = useAppSettings();
  const nav = useNavigate();
  const location = useLocation();
  const quotationId: string | null = (location.state as any)?.quotationId ?? null;
  const quotationNumber: string | null = (location.state as any)?.quoteNumber ?? null;
  const orderIdFromState: string | null = (location.state as any)?.orderId ?? null;
  const canBackdate = hasPermission("invoice_cancel_refund") || hasPermission("settings_manage");

  // ---- Unsaved bill recovery -------------------------------------------------
  // The bill is mirrored into a local draft on every change, so going back,
  // reloading or hopping to inventory and returning keeps everything typed.
  const searchRef = useRef<HTMLInputElement>(null);
  const initialDraft = useRef(loadPosDraft()).current;
  const restorable = draftHasContent(initialDraft);
  const incomingSource = orderIdFromState
    ? { kind: "order" as const, id: orderIdFromState }
    : quotationId ? { kind: "quotation" as const, id: quotationId } : { kind: "none" as const, id: null };
  const sourceConflict = restorable && incomingSource.kind !== "none" &&
    !(initialDraft!.source?.kind === incomingSource.kind && initialDraft!.source?.id === incomingSource.id);
  // "draft" = show the recovered bill, "fresh" = load from the order/quotation, "ask" = let staff choose.
  const [billMode, setBillMode] = useState<"draft" | "fresh" | "ask">(
    sourceConflict ? "ask" : restorable ? "draft" : "fresh",
  );
  const [restoredBanner, setRestoredBanner] = useState(restorable && !sourceConflict);
  const d: any = restorable ? initialDraft!.state : {};

  const [customers, setCustomers] = useState<any[]>([]);
  const [customerId, setCustomerId] = useState<string | null>(d.customerId ?? null);
  const [pickedCustomer, setPickedCustomer] = useState<PickedCustomer | null>(null);
  const [categories, setCategories] = useState<any[]>([]);
  const [categoryId, setCategoryId] = useState<string>("all");
  const [todayRates, setTodayRates] = useState<any[]>([]);
  const [search, setSearch] = useState("");
  const [items, setItems] = useState<any[]>([]);
  const [weightUnit, setWeightUnit] = useWeightUnit();

  const [cart, setCart] = useState<CartRow[]>(d.cart ?? []);
  const [mobileEditRow, setMobileEditRow] = useState<number | null>(null);
  const [discount, setDiscount] = useState(d.discount ?? 0);
  // Held/restored bills may carry weights from before an approved weight adjustment: refresh and tell the user.
  const cartItemKey = cart.map((r) => r.inventory_item_id).filter(Boolean).sort().join(",");
  useEffect(() => {
    const ids = cartItemKey ? cartItemKey.split(",") : [];
    if (!ids.length) return;
    let cancelled = false;
    (async () => {
      const { data } = await supabase.from("inventory_items").select("id, sku, gross_weight, stone_weight, net_weight").in("id", ids);
      if (cancelled || !data) return;
      const byId = new Map(data.map((x) => [x.id, x]));
      const changed: string[] = [];
      setCart((rows) => rows.map((r) => {
        const cur = r.inventory_item_id ? byId.get(r.inventory_item_id) : undefined;
        if (!cur) return r;
        const same = Math.round(Number(cur.gross_weight) * 1000) === Math.round(r.gross_weight * 1000)
          && Math.round(Number(cur.stone_weight) * 1000) === Math.round(r.stone_weight * 1000);
        if (same) return r;
        changed.push(`${cur.sku}: ${r.weight.toFixed(3)} → ${Number(cur.net_weight).toFixed(3)} g`);
        return recompute({ ...r, gross_weight: Number(cur.gross_weight), stone_weight: Number(cur.stone_weight), weight: Number(cur.net_weight) });
      }));
      setTimeout(() => { if (changed.length) toast.warning(`Item weight changed since this bill was prepared (approved adjustment): ${changed.join("; ")}`, { duration: 10000 }); }, 0);
    })();
    return () => { cancelled = true; };
  }, [cartItemKey]);
  // Signed sub-rupee adjustment that lands the bill exactly on an entered target amount.
  const [roundOff, setRoundOff] = useState(d.roundOff ?? 0);
  const [oldGoldCredit, setOldGoldCredit] = useState(d.oldGoldCredit ?? 0);
  const [oldGoldPurchaseId, setOldGoldPurchaseId] = useState<string | null>(d.oldGoldPurchaseId ?? null);
  // Set only when staff deliberately override a credit that came from a purchase receipt.
  const [manualOldGold, setManualOldGold] = useState(false);
  const [oldGoldMetal, setOldGoldMetal] = useState<string>(d.oldGoldMetal ?? "gold");
  const [fineRates, setFineRates] = useState<FineRates>({});
  useEffect(() => { fetchLatestFineRates().then(setFineRates); }, []);
  const [targetTotal, setTargetTotal] = useState<string>(d.targetTotal ?? "");
  // Staff's pick between "customer pays" and "refund to customer"; null follows the bill.
  const [targetChoice, setTargetChoice] = useState<"pay" | "refund" | null>(null);
  const [payments, setPayments] = useState<PayLine[]>(d.payments ?? [{ method: "cash", amount: 0 }]);
  const [notes, setNotes] = useState(d.notes ?? "");
  const [advanceList, setAdvanceList] = useState<{ amount: number; method: string; paid_at: string }[]>([]);
  const [saving, setSaving] = useState(false);
  const [editItem, setEditItem] = useState<{ row: number; item: any } | null>(null);

  // Custom order billing
  const [order, setOrder] = useState<any>(d.order ?? null);
  const [orderLineByItem, setOrderLineByItem] = useState<Record<string, { receiptId: string; orderItemId: string }>>(d.orderLineByItem ?? {});
  const [orderDate, setOrderDate] = useState<string>(d.orderDate ?? "");
  const [rateBasis, setRateBasis] = useState<"order" | "current">(d.rateBasis ?? "current");
  const [advance, setAdvance] = useState(d.advance ?? 0);            // cash-type advances held on the order
  const [advanceOldMetal, setAdvanceOldMetal] = useState(d.advanceOldMetal ?? 0); // old-metal trade-in advances on the order
  const [applyCashAdv, setApplyCashAdv] = useState(d.applyCashAdv ?? 0);       // how much of the cash advance this bill uses
  const [applyOldMetalAdv, setApplyOldMetalAdv] = useState(d.applyOldMetalAdv ?? 0); // how much of the old metal advance this bill uses
  const [refundInput, setRefundInput] = useState<string>(d.refundInput ?? "");  // blank = refund the whole excess
  const [refundMethod, setRefundMethod] = useState<string>(d.refundMethod ?? "cash");
  const [advDialogOpen, setAdvDialogOpen] = useState(false);
  const [issueDate, setIssueDate] = useState<string>(d.issueDate ?? todayISO());
  // The bill's own date: the (possibly backdated) invoice date for staff who may
  // backdate, otherwise today. An order date after this is invalid.
  const saleDate = canBackdate && issueDate ? issueDate : todayISO();
  const orderDateInvalid = !!orderDate && orderDate > saleDate;
  const [orderPickerOpen, setOrderPickerOpen] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);
  // Where "leave" goes: back by default, or the dashboard when its button asked.
  const leaveToHome = useRef(false);
  const [held, setHeld] = useState<SharedHeldBill[]>([]);
  const [heldOpen, setHeldOpen] = useState(false);


  const [newCustOpen, setNewCustOpen] = useState(false);
  const [ogOpen, setOgOpen] = useState(false);
  const [newItemOpen, setNewItemOpen] = useState(false);
  const [locations, setLocations] = useState<any[]>([]);

  useEffect(() => { loadCustomers(); }, []);
  async function loadCustomers() {
    const { data } = await supabase.from("customers").select("id, full_name, phone").order("full_name");
    setCustomers(data ?? []);
  }
  // A restored draft, an order or a quotation only carries the customer id —
  // show the name in the picker as soon as the list is available.
  useEffect(() => {
    if (!customerId) { setPickedCustomer(null); return; }
    if (pickedCustomer?.id === customerId) return;
    const c = customers.find((x) => x.id === customerId);
    if (c) setPickedCustomer({ id: c.id, full_name: c.full_name, phone: c.phone ?? null });
  }, [customerId, customers]);
  useEffect(() => {
    supabase.from("categories").select("id, name").order("name").then(({ data }) => setCategories(data ?? []));
    supabase.from("locations").select("id, name").order("name").then(({ data }) => setLocations(data ?? []));
    const today = new Date().toISOString().slice(0, 10);
    supabase.from("metal_rates").select("metal, purity, rate_per_gram, effective_date, source")
      .eq("effective_date", today).order("metal").then(({ data }) => setTodayRates(data ?? []));
  }, []);

  // Prefill from an accepted quotation
  useEffect(() => {
    if (!quotationId || billMode !== "fresh") return;

    (async () => {
      const [{ data: q }, { data: lines }] = await Promise.all([
        supabase.from("quotations").select("*").eq("id", quotationId).maybeSingle(),
        supabase.from("quotation_items").select("*").eq("quotation_id", quotationId),
      ]);
      if (!q) return toast.error("Quotation not found");
      setCustomerId(q.customer_id);
      setDiscount(Number(q.discount ?? 0));
      setOldGoldCredit(Number(q.old_gold_credit ?? 0));
      setNotes(q.notes ?? "");
      setCart((lines ?? []).map((l: any) => recompute({
        inventory_item_id: l.inventory_item_id,
        description: l.description,
        metal: l.metal ?? undefined, purity: l.purity ?? undefined,
        gross_weight: Number(l.gross_weight ?? 0),
        stone_weight: Number(l.stone_weight ?? 0),
        weight: Number(l.weight ?? 0),
        rate: Number(l.rate ?? 0),
        making_charge: Number(l.making_charge ?? 0),
        wastage_amount: Number(l.wastage_amount ?? 0),
        stone_value: Number(l.stone_value ?? 0),
        quantity: Number(l.quantity ?? 1),
        line_total: Number(l.line_total ?? 0),
        making_input: Number(l.making_input ?? 0),
        making_type: (l.making_type ?? "per_gram") as any,
        wastage_input: Number(l.wastage_input ?? 0),
        wastage_type: (l.wastage_type ?? "percentage") as any,
      })));
      toast.success(`Loaded quotation ${q.quote_number}`);
    })();
  }, [quotationId, billMode]);



  useEffect(() => {
    if (orderIdFromState && billMode === "fresh") void loadOrder(orderIdFromState);
  }, [orderIdFromState, billMode]);


  // Customer advance balance: advances paid earlier and not yet used on any bill.
  // Staff choose how much of it this bill uses; the rest stays saved for later.
  const lastAdvCustomer = useRef<string | null>(customerId ?? null);
  useEffect(() => {
    if (order) return;
    let cancelled = false;
    const sameCustomer = lastAdvCustomer.current === customerId;
    lastAdvCustomer.current = customerId ?? null;
    if (!customerId) { setAdvance(0); setAdvanceList([]); setApplyCashAdv(0); return; }
    supabase.from("payments").select("amount, method, paid_at")
      .eq("customer_id", customerId).is("order_id", null).is("invoice_id", null)
      .eq("reference", CUSTOMER_ADVANCE_REF).order("paid_at")
      .then(({ data }) => {
        if (cancelled) return;
        const rows = ((data ?? []) as any[]).filter((p) => Number(p.amount) > 0);
        const total = round2(rows.reduce((a, p) => a + Number(p.amount ?? 0), 0));
        setAdvance(total);
        setAdvanceList(rows.map((p) => ({ amount: Number(p.amount ?? 0), method: p.method, paid_at: p.paid_at })));
        setApplyCashAdv((prev) => sameCustomer ? Math.min(prev, total) : 0);
      });
    return () => { cancelled = true; };
  }, [customerId, order]);

  async function loadOrder(id: string) {
    const [{ data: o }, { data: lines }, { data: pays }] = await Promise.all([
      supabase.from("orders").select("*, customers(full_name, phone)").eq("id", id).maybeSingle(),
      supabase.from("order_items")
        .select("*, order_item_receipts(*, inventory_items(*))")
        .eq("order_id", id)
        .neq("status", "cancelled"),
      supabase.from("payments").select("amount, method, paid_at").eq("order_id", id).is("invoice_id", null),
    ]);
    if (!o) return toast.error("Order not found");
    const billable = ((lines ?? []) as any[]).flatMap((l) =>
      ((l.order_item_receipts ?? []) as any[])
        .filter((r) => r.inventory_item_id && r.status !== "billed" && r.status !== "cancelled")
        .map((r) => ({ line: l, receipt: r })),
    );
    if (!billable.length) return toast.error("No finished pieces on this order are ready to bill");
    setOrder(o);
    setCustomerId(o.customer_id);
    setOrderDate(o.order_date);
    setRateBasis("order");
    // Split the order advances: old-metal trade-ins become an old metal credit on
    // this bill (so the SD tax base is right), cash-type advances are deducted from
    // the total to give the net payable amount. Both are adjustable — whatever is not
    // applied here stays on the order for the remaining pieces.
    const advPays = (pays ?? []) as any[];
    const oldMetalAdv = round2(advPays.filter((p) => p.method === "old_gold").reduce((a, p) => a + Number(p.amount ?? 0), 0));
    const cashAdv = round2(advPays.filter((p) => p.method !== "old_gold").reduce((a, p) => a + Number(p.amount ?? 0), 0));
    setAdvance(cashAdv);
    setAdvanceList(advPays.filter((p) => p.method !== "old_gold").map((p) => ({ amount: Number(p.amount ?? 0), method: p.method, paid_at: p.paid_at })));
    setAdvanceOldMetal(oldMetalAdv);
    setApplyCashAdv(cashAdv);
    setApplyOldMetalAdv(oldMetalAdv);
    setRefundInput("");
    // Pieces of this order that this bill does not cover — the advance may need to be kept.
    const partial = ((lines ?? []) as any[]).some((l) => {
      const inBatch = ((l.order_item_receipts ?? []) as any[])
        .filter((r) => r.inventory_item_id && r.status !== "billed" && r.status !== "cancelled")
        .reduce((a, r) => a + Number(r.quantity ?? 1), 0);
      return Number(l.quantity ?? 0) > Number(l.billed_qty ?? 0) + inBatch;
    });
    if (partial && (oldMetalAdv > 0 || cashAdv > 0)) setAdvDialogOpen(true);
    setNotes(o.notes ?? "");

    const map: Record<string, { receiptId: string; orderItemId: string }> = {};
    const rows: CartRow[] = [];
    for (const { line: l, receipt: r } of billable) {
      const inv = r.inventory_items;
      const gross = Number(r.received_gross_weight ?? inv?.gross_weight ?? 0);
      const stoneWt = Number(r.received_stone_weight ?? inv?.stone_weight ?? 0);
      const net = Number(inv?.net_weight ?? Math.max(0, gross - stoneWt));
      const lookup = await fetchRateOn(l.metal, l.purity, o.order_date);
      if (inv?.id) map[inv.id] = { receiptId: r.id, orderItemId: l.id };
      rows.push(recompute({
        inventory_item_id: inv?.id ?? null,
        description: inv?.sku ? `${l.description} (${inv.sku})` : l.description,
        metal: l.metal, purity: l.purity,
        gross_weight: gross, stone_weight: stoneWt, weight: net,
        rate: lookup.rate || Number(l.rate ?? 0),
        making_charge: 0, wastage_amount: 0,
        stone_value: Number(l.stone_value ?? 0),
        quantity: Number(r.quantity ?? 1),
        line_total: 0,
        making_input: Number(l.making_input ?? 0),
        making_type: (l.making_type ?? "per_gram") as any,
        wastage_input: Number(l.wastage_input ?? 0),
        wastage_type: (l.wastage_type ?? "percentage") as any,
        raw_item: inv ?? undefined,
      }));
    }
    setOrderLineByItem(map);
    setCart(rows);
    toast.success(`Loaded ${rows.length} finished piece(s) from order ${o.order_no}`);
  }


  /** Re-price the whole cart from the order date or from the latest rates. */
  async function applyRateBasis(basis: "order" | "current") {
    setRateBasis(basis);
    toast.success(basis === "order" ? `Priced at the ${orderDate} rate` : "Priced at today's rate");
  }

  // Keep the latest basis/date for lookups made from async handlers.
  const rateBasisRef = useRef(rateBasis); rateBasisRef.current = rateBasis;
  const orderDateRef = useRef(orderDate); orderDateRef.current = orderDate;
  const cartRef = useRef(cart); cartRef.current = cart;
  // Re-price the bill whenever the basis or the order date changes (not on first load,
  // so a restored or freshly loaded bill keeps the rates it already has).
  const repriceReady = useRef(false);
  useEffect(() => {
    if (!repriceReady.current) { repriceReady.current = true; return; }
    let cancelled = false;
    (async () => {
      const current = cartRef.current;
      if (!current.length) return;
      const updated = await repriceCart(rateBasis, orderDate, current);
      if (!cancelled) setCart(updated);
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rateBasis, orderDate]);

  /** Order date edits: a new date prices at that day's rate; clearing goes back to today's. */
  function changeOrderDate(v: string) {
    if (!orderDate && v) setRateBasis("order");
    if (!v) setRateBasis("current");
    setOrderDate(v);
  }

  useEffect(() => {
    const t = setTimeout(async () => {
      const s = search.trim();
      if (!s && categoryId === "all") { setItems([]); return; }
      let q = supabase.from("inventory_items").select("*").eq("status", "in_stock");
      if (categoryId !== "all") q = q.eq("category_id", categoryId);
      if (s) q = q.or(`name.ilike.%${s}%,sku.ilike.%${s}%,qr_code.eq.${s},barcode.eq.${s}`);
      const { data } = await q.limit(30);
      setItems(data ?? []);
    }, 200);
    return () => clearTimeout(t);
  }, [search, categoryId]);


  /** Rate for a line under the chosen basis (order-date rate or today's). */
  async function lookupRate(metal: string, purity: string, basis = rateBasisRef.current, date = orderDateRef.current) {
    if (basis === "order" && date) {
      const on = await fetchRateOn(metal, purity, date);
      if (on.rate) return { rate: on.rate, rate_date: on.effective_date, rate_missing: false };
      const now = await fetchLatestRate(metal, purity);
      return { rate: now.rate, rate_date: now.effective_date, rate_missing: true };
    }
    const now = await fetchLatestRate(metal, purity);
    return { rate: now.rate, rate_date: now.effective_date, rate_missing: false };
  }
  async function fetchRate(metal: string, purity: string): Promise<number> {
    return (await lookupRate(metal, purity)).rate;
  }

  /** Re-price every line (except hand-typed rates) for a basis and order date. */
  async function repriceCart(basis: "order" | "current", date: string, rows: CartRow[]) {
    return Promise.all(rows.map(async (r) => {
      if (!r.metal || !r.purity || r.rate_manual) return r;
      const look = await lookupRate(r.metal, r.purity, basis, date);
      return look.rate ? recompute({ ...r, rate: look.rate, rate_date: look.rate_date, rate_missing: look.rate_missing }) : { ...r, rate_missing: true };
    }));
  }

  async function addToCart(item: any) {
    const look = await lookupRate(item.metal, item.purity);
    const rate = look.rate;
    if (!rate) toast.warning(`No ${item.metal} ${item.purity} rate set — enter rate on the line or update Metal Rates.`);
    const row: CartRow = {
      inventory_item_id: item.id,
      description: `${item.name} (${item.legacy_code ? `${item.legacy_code} / ${item.sku}` : item.sku})`,
      metal: item.metal, purity: item.purity,
      gross_weight: Number(item.gross_weight ?? item.net_weight ?? 0),
      stone_weight: Number(item.stone_weight ?? 0),
      weight: Number(item.net_weight),
      rate,
      making_charge: 0,
      wastage_amount: 0,
      stone_value: Number(item.stone_value ?? 0),
      quantity: 1,
      line_total: 0,
      making_input: Number(item.making_charge ?? 0),
      making_type: (item.making_charge_type ?? "per_gram") as any,
      wastage_input: Number(item.wastage_value ?? 0),
      wastage_type: (item.wastage_type ?? "percentage") as any,
      raw_item: item,
      rate_date: look.rate_date, rate_missing: look.rate_missing,
    };
    setCart((c) => [...c, recompute(row)]);
    setSearch(""); setItems([]);
  }

  function updateRow(idx: number, patch: Partial<CartRow>) {
    setCart((c) => c.map((r, i) => i === idx ? recompute({ ...r, ...patch }) : r));
  }
  function removeRow(idx: number) { setCart((c) => c.filter((_, i) => i !== idx)); }

  async function handleScan(code: string) {
    const trimmed = code.trim();
    if (!trimmed) return;
    const { data } = await supabase.from("inventory_items")
      .select("*").eq("status", "in_stock")
      .or(`qr_code.eq.${trimmed},sku.eq.${trimmed},barcode.eq.${trimmed}`)
      .maybeSingle();
    if (!data) return toast.error("No in-stock item for: " + trimmed);
    addToCart(data);
  }

  async function refreshAllRates() {
    const updated = await repriceCart(rateBasis, orderDate, cart.map((r) => ({ ...r, rate_manual: false })));
    setCart(updated);
    toast.success("Rates refreshed");
  }

  const subtotal = useMemo(() => round2(cart.reduce((a, r) => a + r.line_total, 0)), [cart]);
  const stonesTotal = useMemo(() => round2(cart.reduce((a, r) => a + (Number(r.stone_value) || 0) * (r.quantity || 1), 0)), [cart]);

  // Old metal credit on this bill = trade-in bought during the sale + the part of the
  // order's old metal advance applied here.
  const appliedOldMetalAdv = useMemo(
    () => round2(Math.max(0, Math.min(applyOldMetalAdv, advanceOldMetal))),
    [applyOldMetalAdv, advanceOldMetal],
  );
  const totalOldGoldCredit = useMemo(
    () => round2(oldGoldCredit + appliedOldMetalAdv),
    [oldGoldCredit, appliedOldMetalAdv],
  );

  const tax = useMemo(() => computeInvoiceTaxes({
    subtotal, stonesTotal, discount, oldGoldCredit: totalOldGoldCredit, roundOff,
    vatRate: settings.vat_rate, vatEnabled: settings.vat_enabled, sdTaxRate: settings.sd_tax_rate,
  }), [subtotal, stonesTotal, discount, totalOldGoldCredit, roundOff, settings]);

  // A round-off only belongs to the amount it was solved for: drop it when the cart changes.
  const cartSignature = cart.map((r) => `${r.description}:${r.line_total}`).join("|");
  useEffect(() => { setRoundOff(0); setTargetTotal(""); setTargetChoice(null); }, [cartSignature]);
  // The mount-time signature effect above wipes the round-off; put the recovered
  // one back so a restored bill still lands on the amount it was solved for.
  useEffect(() => {
    if (billMode === "fresh" || !restorable) return;
    if (d.roundOff) setRoundOff(d.roundOff);
    if (d.targetTotal !== undefined && d.targetTotal !== "") setTargetTotal(d.targetTotal);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);


  const manualPaid = useMemo(
    () => round2(payments.reduce((a, p) => a + (Number(p.amount) || 0), 0)),
    [payments],
  );
  // Cash advance this bill draws on (staff can keep part of it on the order).
  const advanceRequested = useMemo(
    () => round2(Math.max(0, Math.min(applyCashAdv, advance))),
    [applyCashAdv, advance],
  );
  // Old metal credit the bill cannot absorb — refundable, never swallowed.
  const oldMetalSurplus = tax.creditUnused;
  // Excess coming from the cash advance drawn on the order.
  const advanceExcess = useMemo(() => refundDueOf(tax.total, advanceRequested), [tax.total, advanceRequested]);
  // Total money owed back to the customer before any payment is tendered.
  const refundDue = useMemo(() => round2(advanceExcess + oldMetalSurplus), [advanceExcess, oldMetalSurplus]);
  const refund = useMemo(() => {
    if (refundInput === "") return refundDue;
    // The old metal surplus cannot be kept back (there is no order to hold it).
    return round2(Math.max(oldMetalSurplus, Math.min(Number(refundInput) || 0, refundDue)));
  }, [refundInput, refundDue, oldMetalSurplus]);
  // Typed value exceeds what can be handed back — we clamp and warn in real time.
  const refundOver = useMemo(
    () => refundInput !== "" && (Number(refundInput) || 0) > refundDue + 0.005,
    [refundInput, refundDue],
  );
  const refundUnder = useMemo(
    () => refundInput !== "" && (Number(refundInput) || 0) < oldMetalSurplus - 0.005,
    [refundInput, oldMetalSurplus],
  );
  // Clear any typed refund once the bill no longer produces an excess (e.g. discount changed).
  useEffect(() => { if (refundDue <= 0.004 && refundInput !== "") setRefundInput(""); }, [refundDue]);

  // Part of the refund funded by the cash advance (old metal surplus is paid out first).
  const refundFromAdvance = useMemo(
    () => round2(Math.max(0, refund - oldMetalSurplus)),
    [refund, oldMetalSurplus],
  );
  // Advance rows actually consumed by this invoice; the untouched rest stays on the order.
  const advanceConsumed = useMemo(
    () => round2(advanceRequested - (advanceExcess - refundFromAdvance)),
    [advanceRequested, advanceExcess, refundFromAdvance],
  );
  // Advance value that counts as payment on this bill (consumed minus what is handed back).
  const appliedAdvance = useMemo(() => round2(advanceConsumed - refundFromAdvance), [advanceConsumed, refundFromAdvance]);
  const advanceKept = useMemo(
    () => round2(Math.max(0, advance - advanceConsumed)),
    [advance, advanceConsumed],
  );
  const oldMetalKept = useMemo(
    () => round2(Math.max(0, advanceOldMetal - appliedOldMetalAdv)),
    [advanceOldMetal, appliedOldMetalAdv],
  );
  // What the customer still has to settle now, after the cash advance is deducted.
  const netPayable = useMemo(() => netPayableOf(tax.total, appliedAdvance), [tax.total, appliedAdvance]);
  // Money tendered above the net payable is change handed straight back over the counter.
  const changeReturned = useMemo(
    () => round2(Math.max(0, manualPaid - netPayable)),
    [manualPaid, netPayable],
  );
  const paid = useMemo(() => round2(manualPaid + appliedAdvance - changeReturned), [manualPaid, appliedAdvance, changeReturned]);

  const balance = round2(Math.max(0, tax.total - paid));


  // Fine-metal equivalent of the old metal credit, at the bill's rate (or the day's rate).
  const oldGoldEq = useMemo(() => totalOldGoldCredit > 0
    ? fineEquivalentNote(totalOldGoldCredit, billFineRate(cart as any, oldGoldMetal, fineRates), oldGoldMetal)
    : null, [totalOldGoldCredit, cart, oldGoldMetal, fineRates]);


  // A refund can only come out of old metal or an advance already on the bill.
  const targetCredits = round2(totalOldGoldCredit + advanceRequested);
  const canTargetRefund = targetCredits > 0;
  const targetMode: "pay" | "refund" = !canTargetRefund ? "pay" : targetChoice ?? (refundDue > 0 ? "refund" : "pay");

  function applyTargetTotal() {
    const t = round2(Number(targetTotal));
    if (targetTotal.trim() === "" || !isFinite(t) || t < 0) {
      return toast.error(targetMode === "refund" ? "Enter the refund amount" : "Enter the amount the customer should pay (0 is allowed)");
    }
    const taxOpts = {
      subtotal, stonesTotal, oldGoldCredit: totalOldGoldCredit,
      vatRate: settings.vat_rate, vatEnabled: settings.vat_enabled, sdTaxRate: settings.sd_tax_rate,
    };
    // Handing back nothing is the same as the customer paying nothing.
    const refundMode = targetMode === "refund" && t > 0;
    // In refund mode the target is the money handed back, otherwise it is the net payable.
    // The solver snaps the discount to the paisa grid and absorbs the unreachable
    // remainder (taxes scale the discount) into a signed round-off, so the bill matches exactly.
    if (refundMode) {
      if (t > targetCredits + 0.005) {
        toast.warning(`Cannot refund ${npr(t)} — the most that can be handed back is ${npr(targetCredits)} (old metal plus advance on this bill)`);
        return;
      }
      const sol = solveTargetRefund({ ...taxOpts, advanceApplied: advanceRequested, targetRefund: t });
      if (!sol.reachable) {
        const best = refundDueOfCredits(
          computeInvoiceTaxes({ ...taxOpts, discount: sol.discount }).grossTotal,
          round2(totalOldGoldCredit + advanceRequested),
        );
        toast.warning(`Cannot reach a refund of ${npr(t)} — the closest possible is ${npr(best)}`);
        return;
      }
      setDiscount(sol.discount);
      setRoundOff(sol.roundOff);
      setRefundInput("");
      toast.success(`Discount set to ${npr(sol.discount)} to refund ${npr(sol.reached)}${sol.roundOff ? ` (incl. ${npr(Math.abs(sol.roundOff))} round-off)` : ""}`);
      return;
    }
    const sol = solveTargetTotal({ ...taxOpts, targetTotal: round2(t + advanceRequested) });
    if (!sol.reachable) {
      const bestTotal = computeInvoiceTaxes({ ...taxOpts, discount: sol.discount }).total;
      const bestNet = netPayableOf(bestTotal, Math.min(advanceRequested, bestTotal));
      toast.warning(`Cannot reach ${npr(t)} — the lowest net payable without a discount is ${npr(bestNet)}`);
      return;
    }
    setDiscount(sol.discount);
    setRoundOff(sol.roundOff);
    const reachedNet = netPayableOf(sol.reached, Math.min(advanceRequested, sol.reached));
    const roundNote = sol.roundOff ? ` (incl. ${npr(Math.abs(sol.roundOff))} round-off)` : "";
    toast.success(reachedNet <= 0.004
      ? `Discount set to ${npr(sol.discount)} — nothing left to pay${roundNote}`
      : `Discount set to ${npr(sol.discount)} for a net payable of ${npr(reachedNet)}${roundNote}`);
  }


  async function checkout(rateConfirmed = false, confirmedCreditBalance?: number) {
    if (saving) return;
    if (!customerId) return toast.error("Select a customer for this sale");
    if (cart.length === 0) return toast.error("Add at least one item");
    if (orderDateInvalid) return toast.error(`Order date cannot be after the sale date (${saleDate}).`);
    if (cart.some((r) => r.rate <= 0)) return toast.error("One or more lines have no rate. Set rate or update Metal Rates.");
    if (!rateConfirmed && rateFallbacks.length > 0) { setRateConfirmOpen(true); return; }
    setRateConfirmOpen(false);
    // Re-derive the refund from the live totals: never persist a value larger than the excess.
    const maxRefund = refundDueOfCredits(tax.grossTotal, round2(totalOldGoldCredit + advanceRequested));
    if (refund > maxRefund + 0.005) {
      return toast.error(`Refund cannot exceed ${npr(maxRefund)} — adjust the refund amount.`);
    }
    if (needsSaleCreditConfirmation(balance, confirmedCreditBalance)) {
      setCreditConfirmAmount(balance);
      return;
    }
    setCreditConfirmAmount(null);

    setSaving(true);
    let invoiceCreated = false;
    // Remember each item's status before the claim so a rollback restores it exactly
    // (a quotation/order reservation must stay reserved, not become in_stock).
    const priorStatus = new Map<string, string>();
    try {
      // Claim inventory first, atomically, before any financial record is created.
      // If another sale already took one of these items, we abort here with nothing
      // half-created, instead of silently selling the same physical item twice.
      const itemIds = cart.map((r) => r.inventory_item_id).filter(Boolean) as string[];
      if (itemIds.length) {
        const { data: before } = await supabase
          .from("inventory_items").select("id, sku, name, status").in("id", itemIds);
        (before ?? []).forEach((r: any) => priorStatus.set(r.id, r.status));

        const { data: claimed, error: claimErr } = await supabase
          .from("inventory_items")
          .update({ status: "sold" })
          .in("status", ["in_stock", "reserved"])
          .in("id", itemIds)
          .select("id");
        if (claimErr) throw claimErr;
        const claimedIds = (claimed ?? []).map((c: any) => c.id);
        if (claimedIds.length !== itemIds.length) {
          if (claimedIds.length) {
            for (const id of claimedIds) {
              await supabase.from("inventory_items")
                .update({ status: (priorStatus.get(id) ?? "in_stock") as any }).eq("id", id);
            }
          }
          const blocked = (before ?? []).filter((r: any) => !claimedIds.includes(r.id));
          const detail = blocked.length
            ? blocked.map((r: any) => `${r.sku ?? r.name} (${String(r.status).replace("_", " ")})`).join(", ")
            : "unknown item(s)";
          throw new Error(`These items are no longer available to sell: ${detail}. Please remove them and try again.`);
        }
      }


      const { data: invNumber, error: numErr } = await supabase.rpc("next_fiscal_sale_number", { _sale_date: saleDate, _pad: 5 });
      if (numErr) throw numErr;
      const status = paid >= tax.total ? "paid" : paid > 0 ? "partial" : "issued";

      const { data: inv, error } = await supabase.from("invoices").insert({
        invoice_number: invNumber,
        customer_id: customerId,
        subtotal,
        stones_total: stonesTotal,
        vat_rate: settings.vat_enabled ? settings.vat_rate : 0, vat_amount: tax.vat,
        sd_tax_rate: settings.sd_tax_rate, sd_tax: tax.sdTax,
        luxury_tax_rate: 0, luxury_tax: 0,
        discount, round_off: roundOff, old_gold_credit: tax.creditApplied, total: tax.total,
        amount_paid: paid, balance_due: balance,
        notes: notes || null, status, created_by: user?.id,
        order_date: orderDate || null,
        order_id: order?.id ?? null,
        rate_basis: rateBasis,
        issued_at: canBackdate && issueDate && issueDate !== todayISO()
          ? new Date(`${issueDate}T12:00:00+05:45`).toISOString()
          : new Date().toISOString(),
      } as any).select().single();
      if (error) throw error;
      invoiceCreated = true;

      const lines = cart.map((r) => ({
        invoice_id: inv.id,
        inventory_item_id: r.inventory_item_id,
        description: r.description,
        metal: r.metal, purity: r.purity,
        gross_weight: r.gross_weight,
        stone_weight: r.stone_weight,
        weight: r.weight, rate: r.rate,
        making_charge: r.making_charge,
        making_input: r.making_input, making_type: r.making_type,
        wastage_amount: r.wastage_amount,
        wastage_input: r.wastage_input, wastage_type: r.wastage_type,
        stone_value: r.stone_value,
        quantity: r.quantity,
        line_total: r.line_total,
      }));
      const { error: lErr } = await supabase.from("invoice_items").insert(lines as any);
      if (lErr) throw lErr;

      // From here on the bill exists: a payment line that fails to save is reported
      // after posting instead of leaving a paid bill that silently has no receipts.
      const payProblems: string[] = [];
      const validPays = payments.filter((p) => Number(p.amount) > 0);
      if (validPays.length) {
        const { error: pErr } = await supabase.from("payments").insert(buildSalePaymentRows(validPays, {
          invoiceId: inv.id, customerId, userId: user?.id ?? null,
          today: todayISO(), now: new Date().toISOString(),
        }) as any);
        if (pErr) payProblems.push(pErr.message);
      }

      if (order) {
        const refs = cart
          .map((r) => (r.inventory_item_id ? orderLineByItem[r.inventory_item_id] : null))
          .filter(Boolean) as { receiptId: string; orderItemId: string }[];
        if (refs.length) {
          await supabase.from("order_item_receipts")
            .update({ status: "billed", invoice_id: inv.id } as any)
            .in("id", refs.map((r) => r.receiptId));
          const lineIds = Array.from(new Set(refs.map((r) => r.orderItemId)));
          await supabase.from("order_items").update({ invoice_id: inv.id }).in("id", lineIds);
          await Promise.all(lineIds.map(async (lid) => {
            await recalcOrderItem(lid);
            await logOrderItemStatus({
              order_item_id: lid, status: "billed", note: `Billed on invoice ${invNumber}`, changed_by: user?.id,
            });
          }));
        }
        // Consume order advances up to the amounts applied on this bill; anything left
        // stays on the order (splitting a row when only part of it is used here).
        // Attach order advances to this bill (oldest first, splitting when only part is used).
        const consumeAdvance = async (isOldMetal: boolean, want: number) => {
          if (round2(want) <= 0.004) return;
          const { error: aErr } = await supabase.rpc("apply_advances_to_invoice" as any, {
            _invoice_id: inv.id, _amount: round2(want), _order_id: order.id, _old_metal: isOldMetal,
          });
          if (aErr) throw aErr;
        };
        await consumeAdvance(true, appliedOldMetalAdv);
        await consumeAdvance(false, advanceConsumed);

        await syncOrderStatus(order.id);
      } else if (advanceConsumed > 0.004) {
        // Draw on the customer's saved advance balance, oldest first; the rest stays saved.
        const { error: aErr } = await supabase.rpc("apply_advances_to_invoice" as any, {
          _invoice_id: inv.id, _amount: round2(advanceConsumed), _order_id: null, _old_metal: false,
        });
        if (aErr) throw aErr;
      }

      // Money handed back because credits (old metal trade-in and/or order advance)
      // exceeded the bill: a negative payment row so the ledger stays balanced.
      if (refund > 0.004) {
        const reason = oldMetalSurplus > 0.004 && refundFromAdvance > 0.004
          ? "excess old metal and advance"
          : oldMetalSurplus > 0.004 ? "excess old metal" : "excess advance";
        const { error: rErr } = await supabase.from("payments").insert({
          invoice_id: inv.id, customer_id: customerId, amount: round2(-refund),
          method: refundMethod as any, reference: "REFUND",
          notes: `${REFUND_NOTE} of ${reason} on invoice ${invNumber}`,
          created_by: user?.id,
        } as any);
        if (rErr) payProblems.push(rErr.message);
      }

      // Over-tender: money given straight back at the counter, in the mode the
      // largest tendered line used, so the payment-mode ledger nets out per mode.
      if (changeReturned > 0.004) {
        const biggest = [...validPays].sort((a, b) => Number(b.amount) - Number(a.amount))[0];
        const { error: cErr } = await supabase.from("payments").insert({
          invoice_id: inv.id, customer_id: customerId, amount: round2(-changeReturned),
          method: (biggest?.method ?? payments[0]?.method ?? "cash") as any,
          reference: "CHANGE",
          notes: `${CHANGE_NOTE} on invoice ${invNumber}`,
          created_by: user?.id,
        } as any);
        if (cErr) payProblems.push(cErr.message);
      }




      if (oldGoldPurchaseId) {
        await supabase.from("old_gold_purchases").update({ linked_invoice_id: inv.id }).eq("id", oldGoldPurchaseId);
      }

      if (balance > 0 && customerId) {
        const { data: cust } = await supabase.from("customers").select("balance").eq("id", customerId).single();
        await supabase.from("customers").update({ balance: Number(cust?.balance ?? 0) + balance }).eq("id", customerId);
      }

      if (quotationId) {
        // items are already marked sold above — remove the quotation without releasing stock
        await supabase.from("quotation_items").delete().eq("quotation_id", quotationId);
        await supabase.from("quotations").delete().eq("id", quotationId);
      }


      if (payProblems.length) {
        toast.error(`Invoice ${invNumber} was saved, but its payment lines were not recorded. Do not bill it again — report this bill number so the payment can be added.`, {
          description: payProblems[0], duration: Infinity, closeButton: true,
        });
      } else toast.success(`Invoice ${invNumber} created`);
      // The bill is posted — the local draft has served its purpose.
      clearPosDraft();
      draftDirty.current = false;
      leaveWith(() => nav(`/invoices/${inv.id}`));

    } catch (e: any) {
      // Only release claimed items if the invoice itself never got created. If the
      // invoice exists, the items are legitimately sold even if a later step failed.
      if (!invoiceCreated) {
        const itemIds = cart.map((r) => r.inventory_item_id).filter(Boolean) as string[];
        if (itemIds.length) {
          const { data: stillSold } = await supabase.from("inventory_items").select("id").eq("status", "sold").in("id", itemIds);
          for (const r of (stillSold ?? []) as any[]) {
            await supabase.from("inventory_items")
              .update({ status: (priorStatus.get(r.id) ?? "in_stock") as any }).eq("id", r.id);
          }

        }
      }
      toast.error(e.message);
    } finally { setSaving(false); }
  }

  // ---- Draft autosave + exit guard ------------------------------------------
  const dirty = !!customerId || cart.length > 0;
  const draftDirty = useRef(dirty);
  draftDirty.current = dirty;

  useEffect(() => {
    if (billMode === "ask") return;
    if (!dirty) { clearPosDraft(); return; }
    const t = setTimeout(() => savePosDraft({
      userId: user?.id ?? null,
      source: order ? { kind: "order", id: order.id }
        : quotationId ? { kind: "quotation", id: quotationId }
        : { kind: "none", id: null },
      state: {
        customerId, cart, discount, roundOff, targetTotal, oldGoldCredit, oldGoldPurchaseId, oldGoldMetal,
        payments, notes, issueDate, orderDate, rateBasis, order, orderLineByItem,
        advance, advanceOldMetal, applyCashAdv, applyOldMetalAdv, refundInput, refundMethod,
      },
    }), 300);
    return () => clearTimeout(t);
  }, [dirty, billMode, user?.id, customerId, cart, discount, roundOff, targetTotal, oldGoldCredit,
      oldGoldPurchaseId, oldGoldMetal, payments, notes, issueDate, orderDate, rateBasis, order,
      orderLineByItem, advance, advanceOldMetal, applyCashAdv, applyOldMetalAdv, refundInput,
      refundMethod, quotationId]);

  const { leaveViaBack, leaveWith } = useUnsavedGuard(dirty && !saving, () => setLeaveOpen(true));
  const leaveNow = () => {
    if (leaveToHome.current) { leaveToHome.current = false; leaveWith(() => nav("/")); }
    else leaveViaBack();
  };

  /** Wipe the bill back to an empty counter. */
  const resetBill = useCallback(() => {
    clearPosDraft();
    setCustomerId(null); setCart([]); setDiscount(0); setRoundOff(0); setTargetTotal("");
    setOldGoldCredit(0); setOldGoldPurchaseId(null); setOldGoldMetal("gold");
    setPayments([{ method: "cash", amount: 0 }]); setNotes(""); setIssueDate(todayISO());
    setOrder(null); setOrderLineByItem({}); setOrderDate(""); setRateBasis("current");
    setAdvance(0); setAdvanceList([]); setAdvanceOldMetal(0); setApplyCashAdv(0); setApplyOldMetalAdv(0);
    setRefundInput(""); setRefundMethod("cash"); setRestoredBanner(false);
  }, []);

  // Which rate each metal/purity on the bill was priced at.
  const rateNotes = useMemo(() => {
    const seen = new Map<string, { key: string; text: string; warn: boolean }>();
    for (const r of cart) {
      if (!r.metal || !r.purity) continue;
      const key = `${r.metal}|${r.purity}|${r.rate}`;
      if (seen.has(key)) continue;
      const label = `${r.metal[0].toUpperCase()}${r.metal.slice(1)} ${r.purity} at ${npr(r.rate)}/g`;
      let text: string; let warn = false;
      if (r.rate_manual) text = `${label} — typed by hand`;
      else if (rateBasis === "order" && orderDate && r.rate_missing) {
        text = `${label} — no rate on or before ${orderDate}, today's rate kept. Add a rate in Metal Rates or type one on the line.`;
        warn = true;
      } else if (rateBasis === "order" && orderDate) {
        const d = r.rate_date ?? orderDate;
        text = d === orderDate
          ? `${label} — rate of ${d} (${toBSLong(d)})`
          : `${label} — nearest earlier rate: ${d} (${toBSLong(d)})`;
      } else text = `${label} — today's rate${r.rate_date ? ` (${r.rate_date})` : ""}`;
      seen.set(key, { key, text, warn });
    }
    return Array.from(seen.values());
  }, [cart, rateBasis, orderDate]);

  // Lines priced at an earlier date's or today's rate although the order-date rate was chosen.
  const [rateConfirmOpen, setRateConfirmOpen] = useState(false);
  const [creditConfirmAmount, setCreditConfirmAmount] = useState<number | null>(null);
  const rateFallbacks = useMemo(() => {
    if (rateBasis !== "order" || !orderDate) return [];
    return cart.filter((r) => !r.rate_manual && r.metal && r.purity && (r.rate_missing || (r.rate_date && r.rate_date !== orderDate)))
      .map((r) => ({
        description: r.description, metal: r.metal, purity: r.purity, rate: r.rate,
        date: r.rate_date ?? null, today: !!r.rate_missing, amount: r.line_total,
      }));
  }, [cart, rateBasis, orderDate]);

  // ---- Draft preview (nothing is saved, no number is used) -------------------
  const [previewing, setPreviewing] = useState(false);
  const draftBill = useMemo(() => {
    const cust = customers.find((c) => c.id === customerId) ?? null;
    const now = new Date().toISOString();
    const issued = canBackdate && issueDate && issueDate !== todayISO()
      ? new Date(`${issueDate}T12:00:00`).toISOString() : now;
    const doc = {
      id: null, customers: cust, subtotal, stones_total: stonesTotal,
      vat_rate: settings.vat_enabled ? settings.vat_rate : 0, vat_amount: tax.vat,
      sd_tax_rate: settings.sd_tax_rate, sd_tax: tax.sdTax,
      discount, round_off: roundOff, old_gold_credit: tax.creditApplied, total: tax.total,
      amount_paid: paid, balance_due: balance, notes: notes || null,
      order_date: orderDate || null, rate_basis: rateBasis, issued_at: issued, created_at: now,
    };
    // Mirror checkout row for row, so the preview and the posted bill print the same payment box.
    const tendered = payments.filter((p) => Number(p.amount) > 0);
    const pays: any[] = tendered.map((p) => (p.method === "advance"
      ? { amount: Number(p.amount), method: "cash", reference: "ADVANCE",
          paid_at: new Date(`${p.paid_on || todayISO()}T12:00:00+05:45`).toISOString(),
          notes: `Advance paid on ${p.paid_on || todayISO()}` }
      : { amount: Number(p.amount), method: p.method, paid_at: now }));
    if (advanceConsumed > 0.004) {
      // Mirror checkout: advances are used oldest first, each keeping its paid date.
      let left = advanceConsumed;
      const advRows: any[] = [];
      for (const a of [...advanceList].sort((x, y) => String(x.paid_at).localeCompare(String(y.paid_at)))) {
        if (left <= 0.004) break;
        const use = round2(Math.min(a.amount, left));
        left = round2(left - use);
        advRows.push({ amount: use, method: a.method, paid_at: a.paid_at, notes: "Advance applied",
          ...(order ? { order_id: order.id } : { reference: CUSTOMER_ADVANCE_REF }) });
      }
      if (left > 0.004) advRows.push({ amount: left, method: "cash", paid_at: now, notes: "Advance applied",
        ...(order ? { order_id: order.id } : { reference: CUSTOMER_ADVANCE_REF }) });
      pays.unshift(...advRows);
    }
    if (refund > 0.004) {
      const reason = oldMetalSurplus > 0.004 && refundFromAdvance > 0.004
        ? "excess old metal and advance"
        : oldMetalSurplus > 0.004 ? "excess old metal" : "excess advance";
      pays.push({ amount: round2(-refund), method: refundMethod, reference: "REFUND",
        notes: `${REFUND_NOTE} of ${reason}`, paid_at: now });
    }
    if (changeReturned > 0.004) {
      const biggest = [...tendered].sort((a, b) => Number(b.amount) - Number(a.amount))[0];
      pays.push({ amount: -changeReturned, method: biggest?.method ?? payments[0]?.method ?? "cash",
        notes: CHANGE_NOTE, reference: "CHANGE", paid_at: now });
    }
    return { doc, items: cart.map((r) => ({ ...r })), payments: pays, keptOnOrder: order ? advanceKept : 0 };
  }, [customers, customerId, canBackdate, issueDate, subtotal, stonesTotal, settings, tax, discount, roundOff,
      paid, balance, notes, orderDate, rateBasis, payments, order, advanceConsumed, changeReturned, cart, advanceKept, advanceList,
      refund, oldMetalSurplus, refundFromAdvance, refundMethod]);

  // ---- Park & queue ----------------------------------------------------------
  // Nothing here touches the database, so no invoice number is reserved while a
  // bill waits: the next number goes to whichever bill is posted first and the
  // sequence stays unbroken.
  const snapshot = useCallback(() => ({
    userId: user?.id ?? null,
    source: (order ? { kind: "order" as const, id: order.id }
      : quotationId ? { kind: "quotation" as const, id: quotationId }
      : { kind: "none" as const, id: null }),
    state: {
      previewBill: draftBill,
      customerId, cart, discount, roundOff, targetTotal, oldGoldCredit, oldGoldPurchaseId, oldGoldMetal,
      payments, notes, issueDate, orderDate, rateBasis, order, orderLineByItem,
      advance, advanceOldMetal, applyCashAdv, applyOldMetalAdv, refundInput, refundMethod,
    },
  }), [user?.id, order, quotationId, customerId, cart, discount, roundOff, targetTotal, oldGoldCredit,
       oldGoldPurchaseId, oldGoldMetal, payments, notes, issueDate, orderDate, rateBasis,
       orderLineByItem, advance, advanceOldMetal, applyCashAdv, applyOldMetalAdv, refundInput, refundMethod, draftBill]);

  const billLabel = useCallback(() => {
    const name = customers.find((c) => c.id === customerId)?.full_name;
    return name || order?.order_no || "Walk-in bill";
  }, [customers, customerId, order]);

  const counterName =
    (user?.user_metadata as any)?.full_name || user?.email || "Counter";

  const refreshHeld = useCallback(async () => { setHeld(await fetchSharedHeldBills()); }, []);
  useEffect(() => { refreshHeld(); }, [refreshHeld]);

  /** Park the current bill and clear the counter for the next customer. */
  const [holdOpen, setHoldOpen] = useState(false);
  const [holdNote, setHoldNote] = useState("");
  const parkBill = useCallback(async (note?: string) => {
    if (!dirty) { toast.error("Nothing to hold yet"); return; }
    const snap = snapshot();
    const online = await parkBillShared({
      label: note?.trim() ? `${billLabel()} · ${note.trim()}` : billLabel(),
      ownerName: counterName,
      customerName: customers.find((c) => c.id === customerId)?.full_name ?? null,
      ...snap,
    });
    resetBill();
    await refreshHeld();
    toast.success(online
      ? "Bill held — any counter can pick it up until it is posted"
      : "Bill held on this counter (offline) — it will stay here until posted");
    setHoldOpen(false); setHoldNote("");
  }, [dirty, billLabel, snapshot, resetBill, counterName, customers, customerId, refreshHeld]);

  /** Bring a parked bill back, parking whatever is on the counter first. */
  const pullHeldBill = useCallback(async (bill: SharedHeldBill) => {
    if (dirty) {
      await parkBillShared({
        label: billLabel(), ownerName: counterName,
        customerName: customers.find((c) => c.id === customerId)?.full_name ?? null,
        ...snapshot(),
      });
    }
    if (!(await claimSharedHeldBill(bill))) {
      toast.error("That bill was already picked up at another counter");
      await refreshHeld();
      return;
    }
    setHeldOpen(false);
    reload();
  }, [dirty, billLabel, snapshot, reload, counterName, customers, customerId, refreshHeld]);




  usePosShortcuts({
    search: () => { const el = searchRef.current; if (el) { el.focus(); el.select(); } },
    hold: () => { if (dirty && !saving) setHoldOpen(true); },
    checkout: () => { if (!saving) checkout(); },
  });

  return (
    <AppLayout title="New Sale (POS)"
      onDashboard={dirty && !saving ? () => { leaveToHome.current = true; setLeaveOpen(true); } : undefined}
      actions={
      <div className="flex gap-2">
        <Button variant="outline" size="sm" onClick={() => setHoldOpen(true)} disabled={!dirty || saving}>
          <PauseCircle className="mr-1 h-4 w-4" /> Hold bill
        </Button>
        <Button variant={held.length ? "secondary" : "outline"} size="sm" onClick={() => setHeldOpen(true)}>
          <Layers className="mr-1 h-4 w-4" /> Held bills{held.length ? ` (${held.length})` : ""}
        </Button>
      </div>
    }>
      {restoredBanner && dirty && (
        <div className="mb-3 flex items-center justify-between gap-3 rounded-md border border-primary/30 bg-primary/5 px-3 py-2 text-sm">
          <span>Restored an unsaved bill from this counter — continue where you left off.</span>
          <Button variant="ghost" size="sm" onClick={resetBill}>Discard</Button>
        </div>
      )}

      {/* Parked bills waiting to be finished */}
      <Dialog open={heldOpen} onOpenChange={setHeldOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>Held bills</DialogTitle></DialogHeader>
          <p className="text-xs text-muted-foreground">
            Held bills are shared with every counter. No bill number is reserved — the next
            number goes to whichever bill is posted first, so the numbering never skips.
          </p>
          {held.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">No bills on hold.</p>
          ) : (
            <div className="max-h-[50vh] divide-y overflow-y-auto rounded-md border">
              {held.map((b) => {
                const lines = b.itemCount || (Array.isArray(b.state?.cart) ? b.state.cart.length : 0);
                const value = b.total || (b.state?.cart ?? []).reduce((a: number, r: any) => a + Number(r.line_total ?? 0), 0);
                return (
                  <div key={b.id} className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
                    <div>
                      <div className="font-medium">{b.label}</div>
                      <div className="text-xs text-muted-foreground">
                        {b.ownerName} · {lines} item{lines === 1 ? "" : "s"} · {npr(value)} · held {new Date(b.savedAt).toLocaleTimeString()}
                      </div>
                    </div>
                    <div className="flex gap-1">
                      <Button size="sm" onClick={() => pullHeldBill(b)}>Resume</Button>
                      <Button size="sm" variant="ghost"
                        onClick={async () => { await discardSharedHeldBill(b); await refreshHeld(); }}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setHeldOpen(false)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>


      {/* An order/quotation was opened while a different unfinished bill is saved. */}
      <AlertDialog open={billMode === "ask"}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>You have an unfinished bill</AlertDialogTitle>
            <AlertDialogDescription>
              A saved bill from this counter is still open. Keep working on it, or start a new bill
              for the {incomingSource.kind === "order" ? "order" : "quotation"} you just opened
              (the saved bill will be discarded).
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => { setBillMode("draft"); setRestoredBanner(true); }}>
              Keep saved bill
            </AlertDialogCancel>
            <AlertDialogAction onClick={() => { resetBill(); setBillMode("fresh"); }}>
              Start new bill
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Leaving with an unfinished bill */}
      <AlertDialog open={leaveOpen} onOpenChange={(o) => { setLeaveOpen(o); if (!o) leaveToHome.current = false; }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Leave this sale?</AlertDialogTitle>
            <AlertDialogDescription>
              This bill has not been posted yet. Keep it and it will be waiting here when you come
              back, or cancel it to clear the counter.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => { leaveToHome.current = false; setLeaveOpen(false); }}>Stay here</AlertDialogCancel>
            <Button variant="outline" onClick={() => { setLeaveOpen(false); leaveNow(); }}>
              Keep bill &amp; leave
            </Button>
            <AlertDialogAction onClick={() => { resetBill(); setLeaveOpen(false); leaveNow(); }}>
              Cancel bill
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>


      <div className="grid min-w-0 grid-cols-1 gap-4 pb-36 lg:h-[calc(100vh-10.5rem)] xl:h-[calc(100vh-8.5rem)] lg:grid-cols-[minmax(0,62fr)_minmax(0,38fr)] xl:grid-cols-[minmax(0,65fr)_minmax(0,35fr)] lg:pb-0">

        <div id="pos-items" className="min-w-0 scroll-mt-28 space-y-4 lg:overflow-y-auto lg:pr-1">
          <div className="hidden flex-wrap gap-3 rounded-md border bg-muted/40 px-3 py-1.5 text-xs text-muted-foreground [@media(hover:hover)]:lg:flex">
            <span><Kbd className="ml-0">F2</Kbd> Search / scan</span>
            <span><Kbd className="ml-0">F4</Kbd> Hold bill</span>
            <span><Kbd className="ml-0">F8</Kbd> Complete sale</span>
          </div>


          <Card id="pos-customer" className="scroll-mt-28">
            <CardHeader><CardTitle>Customer</CardTitle></CardHeader>
            <CardContent>
              {/* Same searchable picker as the rest of the app — a flat list of every
                  customer is unusable once the book grows. */}
              <CustomerSelector label="" value={pickedCustomer}
                onChange={(c) => { setPickedCustomer(c); setCustomerId(c?.id ?? null); if (c) void loadCustomers(); }} />
              {!customerId && <p className="mt-1.5 text-xs text-destructive">Every sale must be linked to a customer.</p>}
              {/* Optional on any sale: setting an order date lets the bill be priced
                  at that day's metal rate instead of today's. */}
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                <div>
                  <Label className="text-xs">Order date (optional)</Label>
                  <DateField showToggle value={orderDate} max={saleDate}
                    aria-invalid={orderDateInvalid}
                    onChange={(v) => changeOrderDate(v)} />
                  {orderDateInvalid ? (
                    <p className="mt-1 text-xs text-destructive">
                      Order date cannot be after the sale date ({saleDate}).
                    </p>
                  ) : order && orderDate && orderDate === order.order_date ? (
                    <p className="mt-1 text-xs text-muted-foreground">
                      From order {order.order_no} — set when the order was booked.
                    </p>
                  ) : orderDate ? (
                    <p className="mt-1 text-xs text-muted-foreground">
                      Entered manually — bill can be priced at this date's rate.
                    </p>
                  ) : (
                    <p className="mt-1 text-xs text-muted-foreground">
                      Left blank — bill is priced at today's rate.
                    </p>
                  )}
                </div>
                {orderDate && (
                  <div>
                    <Label className="text-xs">Rate basis</Label>
                    <Select value={rateBasis} onValueChange={(v) => applyRateBasis(v as any)}>
                      <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="order">Rate of order date</SelectItem>
                        <SelectItem value="current">Today's rate</SelectItem>
                      </SelectContent>
                    </Select>
                    {rateNotes.length > 0 && (
                      <div className="mt-1 space-y-0.5 text-[11px]">
                        {rateNotes.map((n) => (
                          <p key={n.key} className={n.warn ? "text-destructive" : "text-muted-foreground"}>{n.text}</p>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
              {canBackdate ? (
                <div className="mt-3 sm:w-1/2">
                  <Label className="text-xs">Invoice date</Label>
                  <DateField value={issueDate}
                    onChange={(v) => setIssueDate(v)} />
                </div>
              ) : (
                <p className="mt-2 text-xs text-muted-foreground">Invoice date {issueDate} · priced at today's rate.</p>
              )}
              {order && (
                <p className="mt-1.5 text-xs text-muted-foreground">
                  Billing custom order <strong>{order.order_no}</strong>
                  {advanceOldMetal > 0 && <> · old metal advance <strong>{npr(advanceOldMetal)}</strong> — {npr(appliedOldMetalAdv)} credited here</>}
                  {advance > 0 && <> · cash advance <strong>{npr(advance)}</strong> — {npr(advanceConsumed)} used here</>}
                  {(advanceKept > 0 || oldMetalKept > 0) && <> · {npr(round2(advanceKept + oldMetalKept))} kept for the remaining pieces</>}
                </p>
              )}
              {!order && (
                <Button variant="outline" size="sm" className="mt-2" onClick={() => setOrderPickerOpen(true)}>
                  <ClipboardList className="mr-1 h-4 w-4" /> Bill a custom order
                </Button>
              )}
              {quotationNumber && (
                <p className="mt-1.5 text-xs text-muted-foreground">
                  Converting quotation <strong>{quotationNumber}</strong> — it will be removed once this sale is completed.
                </p>
              )}
            </CardContent>
          </Card>
          <Card id="pos-item-list" className="scroll-mt-28">
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
              <CardTitle>Add items</CardTitle>
              <div className="flex items-center gap-2">
                {/* Weights and rates are entered in this unit everywhere in the app. */}
                <div className="flex items-center gap-1 text-xs text-muted-foreground">
                  <span>Enter weights in</span>
                  <div className="flex overflow-hidden rounded-md border border-border">
                    {(["g", "tola"] as const).map((u) => (
                      <Button key={u} type="button" size="sm" variant={weightUnit === u ? "secondary" : "ghost"}
                        className="h-6 rounded-none px-2 text-[11px]" onClick={() => setWeightUnit(u)}>{u}</Button>
                    ))}
                  </div>
                </div>
                {cart.length > 0 && (
                  <Button size="sm" variant="outline" onClick={refreshAllRates}>
                    <RefreshCw className="mr-1 h-4 w-4" /> Refresh rates
                  </Button>
                )}
              </div>
            </CardHeader>
            <CardContent>
              {todayRates.length > 0 && (
                <div
                  className="mb-2 flex items-center gap-x-3 overflow-x-auto whitespace-nowrap text-[11px] leading-5 text-muted-foreground"
                  aria-label="Today's metal rates per gram"
                  title={todayRates[0]?.source ? `Rate source: ${todayRates[0].source}` : undefined}
                >
                  <span className="shrink-0 font-medium">Today / g</span>
                  {todayRates.map((r, i) => (
                    <span key={i} className="shrink-0">
                      <span className="capitalize">{r.metal}</span> {r.purity}{" "}
                      <span className="font-medium tabular-nums text-foreground">{npr(r.rate_per_gram)}</span>
                    </span>
                  ))}
                </div>
              )}
              <div className="flex flex-col gap-2 sm:flex-row">
                <Select value={categoryId} onValueChange={setCategoryId}>
                  <SelectTrigger className="sm:w-48"><SelectValue placeholder="All categories" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All categories</SelectItem>
                    {categories.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
                  </SelectContent>
                </Select>
                <div className="relative flex-1">
                  <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                  <Input ref={searchRef} className="pl-8" placeholder="Scan QR or search name / SKU... (F2)" value={search} onChange={(e) => setSearch(e.target.value)} />
                </div>
                <QRScanButton onScan={handleScan} />
                {canManageInventory && (
                  <Button size="sm" variant="secondary" onClick={() => setNewItemOpen(true)} title="Create new item and add to sale">
                    <Plus className="mr-1 h-4 w-4" /> New item
                  </Button>
                )}
              </div>

              {items.length > 0 && (
                <div className="mt-2 max-h-48 overflow-y-auto rounded border sm:max-h-64">
                  {items.map((i) => (
                    <button key={i.id} onClick={() => addToCart(i)}
                      className="flex w-full items-center justify-between gap-2 border-b px-2 py-1.5 text-left text-sm last:border-0 hover:bg-muted sm:px-3 sm:py-2">
                      <div className="min-w-0">
                        <div className="truncate font-medium">{i.name}</div>
                        <div className="truncate text-xs text-muted-foreground">{i.sku} · {i.metal} {i.purity} · {Number(i.net_weight).toFixed(3)}g ({gramsToTola(i.net_weight).toFixed(4)} tola)</div>
                      </div>
                      <Plus className="h-4 w-4" />
                    </button>
                  ))}
                </div>
              )}

              <div className="mt-3 space-y-2 md:hidden">
                {cart.length > 0 && <p className="text-xs text-muted-foreground">Tap Edit to change description, price, weights or charges.</p>}
                {cart.length === 0 ? <p className="py-4 text-center text-sm text-muted-foreground">Cart is empty</p>
                  : cart.map((r, i) => {
                    const d = lineDisplay(r);
                    const noRate = r.rate <= 0;
                    return (
                      <div key={i} className={`rounded-md border px-2.5 py-2 ${noRate ? "border-destructive" : ""}`}>
                        <div className="flex items-start gap-1">
                          <button type="button" className="min-w-0 flex-1 py-1 text-left" onClick={() => setMobileEditRow(i)}>
                            <div className="flex items-baseline justify-between gap-2">
                              <span className="truncate text-sm font-medium">{r.description}</span>
                              <span className="shrink-0 text-sm font-semibold tabular-nums">{npr(r.line_total)}</span>
                            </div>
                            <div className="truncate text-[11px] text-muted-foreground">
                              {r.metal} {r.purity} · Net {gmsWithTola(d.netWt)} · W {gmsWithTola(d.wastageWt)} · Mk {npr(d.making)}
                              {d.stoneAmt > 0 ? ` · St ${npr(d.stoneAmt)}` : ""}{d.qty > 1 ? ` · ×${d.qty}` : ""}
                            </div>
                          </button>
                          <Button size="sm" variant="outline" className="h-9 px-3 text-xs" onClick={() => setMobileEditRow(i)} aria-label={`Edit ${r.description}`}>
                            {noRate ? "Set rate" : "Edit"}
                          </Button>
                          <Button size="icon" variant="ghost" className="h-9 w-9" aria-label="Remove item" onClick={() => { removeRow(i); setMobileEditRow(null); }}><Trash2 className="h-4 w-4" /></Button>
                        </div>
                      </div>
                    );
                  })}
              </div>

              <Table className="mt-3 hidden md:table">
                <TableHeader><TableRow>
                  <TableHead>Item</TableHead>
                  <TableHead className="text-right">Net Wt ({weightUnit})</TableHead>
                  <TableHead className="text-right">Rate/{weightUnit === "tola" ? "tola" : "g"}</TableHead>
                  <TableHead className="text-right">Stone</TableHead>
                  <TableHead className="text-right">Line</TableHead>
                  <TableHead />
                </TableRow></TableHeader>
                <TableBody>
                  {cart.length === 0 ? <TableRow><TableCell colSpan={6} className="text-center text-muted-foreground py-6">Cart is empty</TableCell></TableRow>
                    : cart.map((r, i) => {
                      const d = lineDisplay(r);
                      return (
                      <Fragment key={i}>
                      <TableRow key={i}>
                        <TableCell>
                          <div className="font-medium">{r.description}</div>
                          <div className="text-xs text-muted-foreground">{r.metal} {r.purity}</div>
                        </TableCell>
                        <TableCell className="text-right">
                          <UnitNumberField className="w-24" inputClassName="h-8 text-right" hideToggle value={r.weight}
                            onChange={(v) => updateRow(i, { weight: v })} />
                        </TableCell>
                        <TableCell className="text-right">
                          <UnitNumberField mode="rate" className="w-28" hideToggle
                            inputClassName={`h-8 text-right ${r.rate <= 0 ? "border-destructive" : ""}`}
                            value={r.rate} onChange={(v) => updateRow(i, { rate: v, rate_manual: true, rate_missing: false })} />
                        </TableCell>
                        <TableCell className="text-right">
                          <NumberField className="h-8 w-24 text-right" value={r.stone_value}
                            onChange={(v) => updateRow(i, { stone_value: v })} />
                        </TableCell>
                        <TableCell className="text-right font-medium">{npr(r.line_total)}</TableCell>
                        <TableCell className="flex gap-0.5">
                          {r.raw_item && canManageInventory && (
                            <Button size="icon" variant="ghost" title="Edit inventory details"
                              onClick={() => setEditItem({ row: i, item: r.raw_item })}>
                              <Pencil className="h-4 w-4" />
                            </Button>
                          )}
                          <Button size="icon" variant="ghost" onClick={() => removeRow(i)}><Trash2 className="h-4 w-4" /></Button>
                        </TableCell>
                      </TableRow>
                      <TableRow key={`${i}-d`} className="border-b bg-muted/30 hover:bg-muted/30">
                        <TableCell colSpan={6} className="py-2">
                          {/* Everything you can change sits together, everything the
                              bill works out sits below it. */}
                          <div className="space-y-2 text-[11px]">
                            <div className="grid grid-cols-2 items-end gap-x-4 gap-y-2 sm:grid-cols-3 lg:grid-cols-5">
                              <div className="space-y-0.5">
                                <div className="text-muted-foreground">Gross wt</div>
                                <UnitNumberField className="w-24" inputClassName="h-8 text-right" hideToggle
                                  value={d.grossWt} onChange={(v) => updateRow(i, {
                                    gross_weight: v, weight: computeNetWeight(v, Number(r.stone_weight || 0)),
                                  })} />
                              </div>
                              <div className="space-y-0.5">
                                <div className="text-muted-foreground">Stone wt</div>
                                <UnitNumberField className="w-24" inputClassName="h-8 text-right" hideToggle
                                  value={d.stoneWt} onChange={(v) => updateRow(i, {
                                    stone_weight: v, weight: computeNetWeight(Number(r.gross_weight || 0), v),
                                  })} />
                              </div>
                              <LineChargeFields
                                wastageInput={Number(r.wastage_input ?? 0)} wastageType={r.wastage_type ?? "percentage"}
                                makingInput={Number(r.making_input ?? 0)} makingType={r.making_type ?? "per_gram"} metal={r.metal}
                                onChange={(patch) => updateRow(i, patch as Partial<CartRow>)} />
                              <div className="space-y-0.5">
                                <div className="text-muted-foreground">Qty</div>
                                <NumberField decimals={0} className="h-8 w-20 text-right" value={d.qty}
                                  onChange={(v) => updateRow(i, { quantity: Math.max(1, Number(v) || 1) })} />
                              </div>
                            </div>
                            <div className="grid grid-cols-2 gap-x-4 gap-y-1 border-t pt-2 sm:grid-cols-4 lg:grid-cols-6">
                              <Detail label="Purity" value={r.purity ?? "-"} />
                              <Detail label="Net wt" value={gmsWithTola(d.netWt)} />
                              <Detail label="Wastage wt" value={gmsWithTola(d.wastageWt)} />
                              <Detail label="Total wt" value={gmsWithTola(d.totalWt)} />
                              <Detail label="Gold amt" value={npr(d.goldAmt)} />
                              <Detail label="Stone amt" value={npr(d.stoneAmt)} />
                              <Detail label="Making amt" value={npr(d.making)} />
                            </div>
                          </div>
                        </TableCell>
                      </TableRow>
                      </Fragment>
                      );
                    })}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </div>

        <div id="pos-payment" className="min-w-0 scroll-mt-28 space-y-4 lg:overflow-y-auto lg:pr-1">
        <Card className="h-fit min-w-0">
          <CardHeader><CardTitle className="flex items-center gap-2"><ShoppingCart className="h-4 w-4" /> Summary</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <Row label="Subtotal" value={npr(subtotal)} />
            <Row label={settings.vat_enabled ? "  Stones (VAT-able)" : "  Stones"} value={npr(stonesTotal)} />
            <Row label="  Gold + Making + Wastage" value={npr(tax.nonStoneTotal)} />
            <div className="flex items-center justify-between text-sm">
              <span className="text-muted-foreground">Discount</span>
              <NumberField className="h-8 w-28 text-right" value={discount}
                onChange={(v) => { setDiscount(v); setRoundOff(0); setTargetTotal(""); }} />
            </div>
            {settings.vat_enabled && <Row label={`VAT ${settings.vat_rate}% (stones only)`} value={npr(tax.vat)} />}
            <Row label={`SD tax ${settings.sd_tax_rate}% (gold+making − old metal)`} value={npr(tax.sdTax)} />
            <div className="flex items-center justify-between text-sm">
              <span className="text-muted-foreground">Old metal credit</span>
              <div className="flex gap-1">
                <Button size="sm" variant="outline" onClick={() => setOgOpen(true)} title="New old metal purchase">
                  <Coins className="h-3.5 w-3.5" />
                </Button>
                {/* Once a purchase receipt exists the credit belongs to that document;
                    it can only be typed over after an explicit override. */}
                {oldGoldPurchaseId && !manualOldGold ? (
                  <Input readOnly className="h-8 w-28 bg-muted text-right" value={npr(oldGoldCredit)} />
                ) : (
                  <NumberField className="h-8 w-28 text-right" value={oldGoldCredit} onChange={(v) => setOldGoldCredit(v)} />
                )}
              </div>
            </div>
            {oldGoldPurchaseId && (
              <div className="-mt-1 text-right text-[11px] text-muted-foreground">
                {manualOldGold ? (
                  <>Typed by hand — this no longer matches the purchase receipt.{" "}
                    <button type="button" className="underline"
                      onClick={() => setManualOldGold(false)}>Lock to receipt</button>
                  </>
                ) : (
                  <>From the recorded purchase.{" "}
                    <button type="button" className="underline"
                      onClick={() => setManualOldGold(true)}>Enter manually</button>
                  </>
                )}
              </div>
            )}
            {oldGoldEq && <div className="-mt-1 text-right text-xs text-muted-foreground">{oldGoldEq}</div>}
            {appliedOldMetalAdv > 0 && (
              <div className="-mt-1 text-right text-xs text-muted-foreground">
                incl. old metal advance of {npr(appliedOldMetalAdv)} from the order
                {oldMetalKept > 0 && <> · {npr(oldMetalKept)} saved for the remaining items</>}
              </div>
            )}

            {roundOff !== 0 && (
              <Row label="Round-off" value={`${roundOff < 0 ? "− " : "+ "}${npr(Math.abs(roundOff))}`} />
            )}

            <div className="flex justify-between border-t pt-3 text-base font-semibold"><span>Total</span><span>{npr(tax.total)}</span></div>

            {(advance > 0 || advanceOldMetal > 0) && (
              <div className="rounded-md border p-2 text-sm">
                <div className="mb-1 flex items-center justify-between">
                  <span className="font-medium">{order ? "Order advances" : "Saved advance balance"}</span>
                  <Button size="sm" variant="ghost" className="h-6 px-2 text-xs" onClick={() => setAdvDialogOpen(true)}>Adjust</Button>
                </div>
                {advanceOldMetal > 0 && (
                  <div className="flex justify-between text-xs text-muted-foreground">
                    <span>Old metal advance {npr(advanceOldMetal)}</span>
                    <span>applied {npr(appliedOldMetalAdv)}</span>
                  </div>
                )}
                {advance > 0 && (
                  <div className="flex justify-between text-xs text-muted-foreground">
                    <span>Cash advance {npr(advance)}</span>
                    <span>applied {npr(advanceRequested)}</span>
                  </div>
                )}
                {(advanceKept > 0 || oldMetalKept > 0) && (
                  <div className="mt-1 text-xs text-muted-foreground">
                    Saved for the remaining items: {npr(round2(advanceKept + oldMetalKept))}
                  </div>
                )}
              </div>
            )}

            {(advance > 0 || appliedAdvance > 0) && (
              <>
                <Row label="Less: cash advance applied" value={`− ${npr(appliedAdvance)}`} />
                <div className="flex justify-between border-t pt-2 text-base font-semibold">
                  <span>Net payable</span><span>{npr(netPayable)}</span>
                </div>
              </>
            )}

            {refundDue > 0 && (
              <div className="space-y-1 rounded-md border border-amber-500/40 bg-amber-500/5 p-2">
                <div className="flex items-center justify-between text-sm">
                  <span className="text-muted-foreground">Refund to customer</span>
                  <NumberField className="h-8 w-28 text-right" value={refund}
                    onChange={(v) => setRefundInput(String(v))} />
                </div>
                {refundOver && (
                  <p className="text-[11px] font-medium text-destructive">
                    Maximum refundable is {npr(refundDue)} — clamped.
                  </p>
                )}
                {refundUnder && (
                  <p className="text-[11px] font-medium text-destructive">
                    At least {npr(oldMetalSurplus)} must be refunded — the surplus old metal value
                    cannot be held on this bill.
                  </p>
                )}
                <div className="flex items-center justify-between text-xs">
                  <span className="text-muted-foreground">Refund mode</span>
                  <Select value={refundMethod} onValueChange={setRefundMethod}>
                    <SelectTrigger className="h-8 w-32"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {PAYMENT_METHODS.filter((m) => m !== "old_gold" && m !== "credit").map((m) => (
                        <SelectItem key={m} value={m} className="capitalize">{m.replace("_", " ")}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                {/* Only the figures that explain where the refund comes from — the bill
                    totals themselves are already shown once, above. */}
                <div className="mt-1 space-y-0.5 border-t pt-1 text-[11px] text-muted-foreground">
                  <div className="flex justify-between"><span>Max refundable</span><span>{npr(refundDue)}</span></div>
                  {oldMetalSurplus > 0 && (
                    <div className="flex justify-between"><span>From surplus old metal</span><span>{npr(oldMetalSurplus)}</span></div>
                  )}
                  {advanceExcess > 0 && (
                    <div className="flex justify-between"><span>From excess advance</span><span>{npr(advanceExcess)}</span></div>
                  )}
                  {refund < refundDue && advance > 0 && (
                    <div className="flex justify-between">
                      <span>Stays on the order</span><span>{npr(round2(refundDue - refund))}</span>
                    </div>
                  )}
                </div>
              </div>
            )}


            <div className="rounded-md border bg-muted/40 p-2">
              <Label className="text-xs" htmlFor="target-amount">
                {targetMode === "refund" ? "Refund should come to" : "Bill should come to"}
              </Label>
              {canTargetRefund && (
                <div className="mt-1 grid grid-cols-2 gap-1" role="group" aria-label="What the amount means">
                  <Button type="button" size="sm" className="h-8 text-xs" aria-pressed={targetMode === "pay"}
                    variant={targetMode === "pay" ? "default" : "outline"}
                    onClick={() => { setTargetChoice("pay"); setTargetTotal(""); }}>Customer pays</Button>
                  <Button type="button" size="sm" className="h-8 text-xs" aria-pressed={targetMode === "refund"}
                    variant={targetMode === "refund" ? "default" : "outline"}
                    onClick={() => { setTargetChoice("refund"); setTargetTotal(""); }}>Refund to customer</Button>
                </div>
              )}
              <div className="mt-1 flex gap-2">
                <Input id="target-amount" inputMode="decimal"
                  placeholder={targetMode === "refund" ? "e.g. 500" : "e.g. 150000 or 0"}
                  value={targetTotal}
                  onChange={(e) => {
                    const [int, ...frac] = e.target.value.replace(/[^0-9.]/g, "").split(".");
                    setTargetTotal(frac.length ? `${int}.${frac.join("").slice(0, 2)}` : int);
                  }}
                  onKeyDown={(e) => { if (e.key === "Enter") applyTargetTotal(); }} />
                <Button size="sm" variant="secondary" onClick={applyTargetTotal}>Apply</Button>
              </div>
              <p className="mt-1 text-[11px] text-muted-foreground">
                {targetMode === "refund"
                  ? `Sets the discount so this amount is handed back to the customer. Most possible: ${npr(targetCredits)}.`
                  : appliedAdvance > 0
                    ? `Sets the discount so the customer pays this amount now, after the ${npr(appliedAdvance)} cash advance. Enter 0 to write off the remainder.`
                    : "Sets the discount so the customer pays exactly this amount. Enter 0 to write off the remainder."}
              </p>
              {(discount > 0 || roundOff !== 0) && (
                <Button size="sm" variant="ghost" className="mt-1 h-7 px-2 text-[11px]"
                  onClick={() => { setDiscount(0); setRoundOff(0); setTargetTotal(""); setTargetChoice(null); }}>
                  Undo — clear discount &amp; round-off
                </Button>
              )}
            </div>

            <div>
              <Label>Notes</Label>
              <Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
            </div>

            <div>
              <div className="flex items-center justify-between">
                <Label>Payments</Label>
                <Button size="sm" variant="ghost"
                  onClick={() => setPayments((p) => [...p, { method: "cash", amount: round2(Math.max(0, netPayable - manualPaid)) }])}>
                  <Plus className="mr-1 h-3 w-3" /> Add
                </Button>
              </div>
              {advanceList.length > 0 && (order || appliedAdvance > 0) && (
                <div className="mt-1 rounded-md border bg-muted/30 p-2 text-xs">
                  <div className="mb-1 font-medium">{order ? `Advance paid on order ${order.order_no}` : "Customer's saved advances"}</div>
                  {advanceList.map((a, i) => (
                    <div key={i} className="flex justify-between text-muted-foreground">
                      <span><DateText value={a.paid_at?.slice(0, 10)} /> · <span className="capitalize">{a.method.replace("_", " ")}</span></span>
                      <span>{npr(a.amount)}</span>
                    </div>
                  ))}
                  <div className="mt-1 flex justify-between border-t pt-1"><span>Applied on this bill</span><span>{npr(appliedAdvance)}</span></div>
                </div>
              )}
              <div className="mt-1 space-y-2">
                {payments.map((p, i) => (
                  <div key={i} className="min-w-0 space-y-1">
                    <div className="flex min-w-0 gap-1">
                    <Select value={p.method} onValueChange={(v) => setPayments((arr) => arr.map((x, j) => j === i ? { ...x, method: v } : x))}>
                      <SelectTrigger className="h-9 min-w-0 flex-1"><SelectValue /></SelectTrigger>
                      <SelectContent>{PAYMENT_METHODS.map((m) => <SelectItem key={m} value={m} className="capitalize">{m.replace("_", " ")}</SelectItem>)}</SelectContent>
                    </Select>
                    <NumberField aria-label="Payment amount" className="h-9 w-28 shrink-0 text-right" value={p.amount}
                      onChange={(v) => setPayments((arr) => arr.map((x, j) => j === i ? { ...x, amount: v } : x))} />
                    {payments.length > 1 && (
                      <Button size="icon" variant="ghost" className="h-9 w-9 shrink-0" aria-label="Remove payment"
                        onClick={() => setPayments((arr) => arr.filter((_, j) => j !== i))}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    )}
                    </div>
                    {p.method === "cheque" && (
                      <Input aria-label="Cheque number" className="h-8" placeholder="Cheque no. and bank" value={p.cheque_no ?? ""}
                        onChange={(e) => setPayments((arr) => arr.map((x, j) => j === i ? { ...x, cheque_no: e.target.value } : x))} />
                    )}
                    {p.method === "advance" && (
                      <div className="min-w-0 pb-1">
                        <Label className="text-xs">Date paid</Label>
                        <DateField showToggle value={p.paid_on ?? todayISO()} max={todayISO()} clearable={false}
                          onChange={(v) => setPayments((arr) => arr.map((x, j) => j === i ? { ...x, paid_on: v } : x))} />
                      </div>
                    )}
                  </div>
                ))}
              </div>
              <div className="mt-1 flex justify-between text-xs text-muted-foreground">
                <span>Paid: {npr(paid)}{appliedAdvance > 0 ? ` (incl. advance ${npr(appliedAdvance)})` : ""}</span>
                <span>Balance: {npr(balance)}</span>
              </div>
              {changeReturned > 0 && (
                <div className="mt-1 flex justify-between rounded-md bg-amber-500/10 px-2 py-1 text-xs font-medium">
                  <span>Change returned to customer</span><span>{npr(changeReturned)}</span>
                </div>
              )}

            </div>
            <div className="grid grid-cols-2 gap-2">
              <Button variant="outline" onClick={() => setPreviewing(true)} disabled={cart.length === 0 || previewing}>
                <Eye className="mr-1 h-4 w-4" /> {previewing ? "Preparing…" : "Preview bill"}
              </Button>
              <Button variant="outline" onClick={() => setHoldOpen(true)} disabled={!dirty || saving}>
                <PauseCircle className="mr-1 h-4 w-4" /> Hold bill<Kbd>F4</Kbd>
              </Button>
            </div>
            <Button className="w-full" onClick={() => checkout()} disabled={saving}>
              {saving ? "Processing..."
                : !customerId ? "Select a customer to complete sale"
                : cart.length === 0 ? "Add items to complete sale"
                : orderDateInvalid ? "Fix order date to complete sale"
                : <>Complete Sale<Kbd className="border-primary-foreground/30 bg-primary-foreground/10 text-primary-foreground">F8</Kbd></>}
            </Button>
            <AlertDialog open={creditConfirmAmount !== null} onOpenChange={(open) => { if (!open) setCreditConfirmAmount(null); }}>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Complete sale with credit due?</AlertDialogTitle>
                  <AlertDialogDescription>
                    {npr(creditConfirmAmount ?? 0)} is still unpaid. Do you want to complete this sale and leave this amount due from the customer?
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Back to payment</AlertDialogCancel>
                  <Button disabled={saving} onClick={() => {
                    if (creditConfirmAmount === null) return;
                    void checkout(true, creditConfirmAmount);
                  }}>Complete with credit</Button>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
            <Dialog open={rateConfirmOpen} onOpenChange={setRateConfirmOpen}>
              <DialogContent className="max-w-lg">
                <DialogHeader><DialogTitle>Confirm rates used on this bill</DialogTitle></DialogHeader>
                <p className="text-sm text-muted-foreground">
                  No rate was recorded for the order date {orderDate} ({orderDate ? toBSLong(orderDate) : ""}) for these lines.
                </p>
                <div className="space-y-2 text-sm">
                  {rateFallbacks.map((f, i) => (
                    <div key={i} className="rounded-md border p-2">
                      <div className="font-medium">{f.description}</div>
                      <div className="text-xs text-muted-foreground">{f.metal} {f.purity}</div>
                      <div className="mt-1 text-xs">
                        {f.today ? "Using today's rate" : "Using nearest earlier rate"} — rate date{" "}
                        <strong>{f.date ? `${f.date} (${toBSLong(f.date)})` : "unknown"}</strong>
                      </div>
                      <div className="text-xs">
                        Rate <strong>{npr(f.rate)}/g</strong> · {npr(round2(f.rate * 11.6638))}/tola · Line amount <strong>{npr(f.amount)}</strong>
                      </div>
                    </div>
                  ))}
                </div>
                <DialogFooter>
                  <Button variant="outline" onClick={() => setRateConfirmOpen(false)}>Cancel</Button>
                  <Button onClick={() => checkout(true)} disabled={saving}>Confirm &amp; complete sale</Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
            <p className="text-center text-[11px] text-muted-foreground">
              Preview and Hold don't post the bill or use an invoice number.
            </p>
            {previewing && (
              <DraftBillPreview doc={draftBill.doc} items={draftBill.items} payments={draftBill.payments}
                keptOnOrder={draftBill.keptOnOrder} onDone={() => setPreviewing(false)} />
            )}
            <Dialog open={holdOpen} onOpenChange={setHoldOpen}>
              <DialogContent>
                <DialogHeader><DialogTitle>Hold this bill</DialogTitle></DialogHeader>
                <p className="text-sm text-muted-foreground">
                  The bill is saved on the Counter page for any counter to resume, preview or print later. It isn't posted and no invoice number is used.
                </p>
                <Input autoFocus placeholder="Optional note, e.g. back at 5pm for necklace" value={holdNote}
                  onChange={(e) => setHoldNote(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") parkBill(holdNote); }} />
                <DialogFooter>
                  <Button variant="outline" onClick={() => setHoldOpen(false)}>Cancel</Button>
                  <Button onClick={() => parkBill(holdNote)}>Hold bill</Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </CardContent>
        </Card>
        </div>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-20 space-y-2 border-t bg-card/95 px-3 py-2 backdrop-blur lg:hidden">
        <div className="grid grid-cols-3 gap-1 text-xs">
          <Button size="sm" variant="ghost" className="h-8" onClick={() => document.getElementById("pos-customer")?.scrollIntoView({ behavior: "smooth" })}>Customer</Button>
          <Button size="sm" variant="ghost" className="h-8" onClick={() => document.getElementById("pos-item-list")?.scrollIntoView({ behavior: "smooth" })}>Items ({cart.length})</Button>
          <Button size="sm" variant="ghost" className="h-8" onClick={() => document.getElementById("pos-payment")?.scrollIntoView({ behavior: "smooth" })}>Payment</Button>
        </div>
        <div className="flex items-center gap-2">
          <div className="min-w-0 flex-1 text-sm"><div className="text-xs text-muted-foreground">Net payable</div><strong className="truncate">{npr(netPayable)}</strong></div>
          <Button size="icon" variant="outline" className="h-11 w-11" aria-label="Preview bill" onClick={() => setPreviewing(true)} disabled={cart.length === 0 || previewing}><Eye className="h-4 w-4" /></Button>
          <Button size="icon" variant="outline" className="h-11 w-11" aria-label="Hold bill" onClick={() => setHoldOpen(true)} disabled={!dirty || saving}><PauseCircle className="h-4 w-4" /></Button>
          <Button className="h-11" onClick={() => checkout()} disabled={saving}>{saving ? "Processing..." : "Complete Sale"}</Button>
        </div>
      </div>

      <NewCustomerDialog open={newCustOpen} onOpenChange={setNewCustOpen}
        onSaved={async (id) => { setNewCustOpen(false); await loadCustomers(); setCustomerId(id); }} />
      <OldGoldPurchaseDialog open={ogOpen} onOpenChange={setOgOpen}
        initialCustomer={customers.find((c) => c.id === customerId) ? { id: customerId!, full_name: customers.find((c) => c.id === customerId)!.full_name, phone: customers.find((c) => c.id === customerId)!.phone ?? null } : null}
        onSaved={(result) => { setOgOpen(false); setOldGoldCredit(result.total); setOldGoldPurchaseId(result.id); setOldGoldMetal(result.metal ?? "gold"); toast.success(`Old metal credit set to ${npr(result.total)}`); }} />
      <Dialog open={advDialogOpen} onOpenChange={setAdvDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>{order ? "Adjust order advances" : "Use saved advance"}</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">
            {order
              ? "This bill covers only part of the order. Choose how much of the advance to settle here — the rest stays on the order for the remaining items."
              : "Choose how much of the customer's saved advance to use on this bill — the rest stays saved for later bills."}
          </p>
          {advanceOldMetal > 0 && (
            <div className="space-y-1">
              <Label className="text-xs">Old metal advance to adjust on this bill (of {npr(advanceOldMetal)})</Label>
              <NumberField value={applyOldMetalAdv} onChange={(v) => setApplyOldMetalAdv(Math.max(0, Math.min(Number(v) || 0, advanceOldMetal)))} />
              <div className="flex gap-2">
                <Button size="sm" variant="outline" onClick={() => setApplyOldMetalAdv(advanceOldMetal)}>Apply all</Button>
                <Button size="sm" variant="outline" onClick={() => setApplyOldMetalAdv(0)}>Save all for later</Button>
              </div>
            </div>
          )}
          {advance > 0 && (
            <div className="space-y-1">
              <Label className="text-xs">Cash advance to adjust on this bill (of {npr(advance)})</Label>
              <NumberField value={applyCashAdv} onChange={(v) => setApplyCashAdv(Math.max(0, Math.min(Number(v) || 0, advance)))} />
              <div className="flex gap-2">
                <Button size="sm" variant="outline" onClick={() => setApplyCashAdv(advance)}>Apply all</Button>
                <Button size="sm" variant="outline" onClick={() => setApplyCashAdv(0)}>Save all for later</Button>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button onClick={() => setAdvDialogOpen(false)}>Done</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <OrderPickerDialog open={orderPickerOpen} onOpenChange={setOrderPickerOpen} customerId={customerId}
        onPick={(id) => { setOrderPickerOpen(false); void loadOrder(id); }} />
      <SaleItemEditor
        open={mobileEditRow !== null}
        row={mobileEditRow !== null ? cart[mobileEditRow] ?? null : null}
        onOpenChange={(open) => { if (!open) setMobileEditRow(null); }}
        onSave={(row) => {
          if (mobileEditRow !== null) updateRow(mobileEditRow, row);
          setMobileEditRow(null);
        }}
      />
      <ItemDialog open={newItemOpen} onOpenChange={setNewItemOpen}
        editing={null} cats={categories as any} locs={locations as any}
        onSaved={(created) => {
          setNewItemOpen(false);
          if (created) { addToCart(created); toast.success(`${created.sku} added to sale`); }
        }} />
      <ItemDialog open={!!editItem} onOpenChange={(v) => !v && setEditItem(null)}
        editing={editItem?.item ?? null} cats={categories as any} locs={locations as any}
        onSaved={async () => {
          if (!editItem) return;
          const { data } = await supabase.from("inventory_items").select("*").eq("id", editItem.item.id).maybeSingle();
          if (data) {
            setCart((c) => c.map((r, i) => i === editItem.row ? recompute({
              ...r,
              description: `${data.name} (${data.legacy_code ? `${data.legacy_code} / ${data.sku}` : data.sku})`,
              metal: data.metal, purity: data.purity,
              gross_weight: Number(data.gross_weight ?? data.net_weight ?? 0),
              stone_weight: Number(data.stone_weight ?? 0),
              weight: Number(data.net_weight),
              stone_value: Number(data.stone_value ?? 0),
              making_input: Number(data.making_charge ?? 0),
              making_type: (data.making_charge_type ?? "per_gram") as any,
              wastage_input: Number(data.wastage_value ?? 0),
              wastage_type: (data.wastage_type ?? "percentage") as any,
              raw_item: data,
            }) : r));
            toast.success("Item updated");
          }
          setEditItem(null);
        }} />
    </AppLayout>
  );
}

function NewCustomerDialog({ open, onOpenChange, onSaved }: {
  open: boolean; onOpenChange: (v: boolean) => void; onSaved: (id: string) => void;
}) {
  const [full_name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [address, setAddress] = useState("");
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (open) { setName(""); setPhone(""); setEmail(""); setAddress(""); } }, [open]);
  async function save() {
    if (!full_name.trim()) return toast.error("Name required");
    setSaving(true);
    const { data, error } = await supabase.from("customers").insert({
      full_name: full_name.trim(), phone: phone || null, email: email || null, address: address || null,
    } as any).select("id").single();
    setSaving(false);
    if (error) {
      if (error.code === "23505") return toast.error("A customer with this phone number already exists — search for them instead of adding a new one.");
      return toast.error(error.message);
    }
    onSaved(data.id);
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader><DialogTitle>New Customer</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div><Label>Full name *</Label><Input value={full_name} onChange={(e) => setName(e.target.value)} /></div>
          <div><Label>Phone</Label><Input value={phone} onChange={(e) => setPhone(e.target.value)} /></div>
          <div><Label>Email</Label><Input value={email} onChange={(e) => setEmail(e.target.value)} /></div>
          <div><Label>Address</Label><Input value={address} onChange={(e) => setAddress(e.target.value)} /></div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={save} disabled={saving}>{saving ? "Saving..." : "Save"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function OldGoldPurchaseDialog({ open, onOpenChange, initialCustomer, onSaved }: {
  open: boolean; onOpenChange: (v: boolean) => void;
  initialCustomer: PickedCustomer | null; onSaved: (r: OldGoldSaveResult) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader><DialogTitle className="flex items-center gap-2"><Coins className="h-5 w-5" /> Old Metal Purchase</DialogTitle></DialogHeader>
        <p className="text-xs text-muted-foreground">Applies as credit toward this sale. ID document and photo are required for every gold purchase.</p>
        {open && <OldGoldForm compact initialCustomer={initialCustomer} submitLabel="Create & Apply to Sale" onSaved={onSaved} />}
      </DialogContent>
    </Dialog>
  );
}

export function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-2 border-b border-border/50 pb-0.5 sm:justify-start sm:gap-1 sm:border-0">
      <span className="text-muted-foreground">{label}:</span>
      <span className="font-medium">{value}</span>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return <div className="flex justify-between text-sm"><span className="text-muted-foreground">{label}</span><span>{value}</span></div>;
}


function OrderPickerDialog({ open, onOpenChange, customerId, onPick }: {
  open: boolean; onOpenChange: (v: boolean) => void; customerId: string | null; onPick: (orderId: string) => void;
}) {
  const [rows, setRows] = useState<any[]>([]);
  useEffect(() => {
    if (!open) return;
    let q = supabase.from("orders")
      .select("id, order_no, order_date, promised_date, estimated_total, advance_paid, customers(full_name), order_items(id, status, quantity, received_qty, stocked_qty, billed_qty)")
      .in("status", ["open", "in_production", "ready"])
      .order("order_date", { ascending: false });
    if (customerId) q = q.eq("customer_id", customerId);
    q.then(({ data }) => setRows((data ?? []).filter((o: any) => (o.order_items ?? []).some((i: any) => lineProgress(i).billable > 0))));
  }, [open, customerId]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader><DialogTitle>Bill a custom order</DialogTitle></DialogHeader>
        {rows.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            No orders with finished items ready to bill{customerId ? " for this customer" : ""}.
          </p>
        ) : (
          <div className="max-h-96 overflow-y-auto rounded border">
            {rows.map((o) => (
              <button key={o.id} onClick={() => onPick(o.id)}
                className="flex w-full items-center justify-between border-b px-3 py-2 text-left text-sm last:border-0 hover:bg-muted">
                <div>
                  <div className="font-medium">{o.order_no} · {o.customers?.full_name}</div>
                  <div className="text-xs text-muted-foreground">
                    Ordered {o.order_date}{o.promised_date ? ` · promised ${o.promised_date}` : ""} ·
                    {" "}{(o.order_items ?? []).reduce((a: number, i: any) => a + lineProgress(i).billable, 0)} pc ready
                  </div>
                </div>
                <div className="text-right text-xs">
                  <div>{npr(o.estimated_total)}</div>
                  {Number(o.advance_paid) > 0 && <div className="text-muted-foreground">adv {npr(o.advance_paid)}</div>}
                </div>
              </button>
            ))}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

export default function POS() {
  // Bumped when a parked bill is resumed: a fresh mount re-reads the draft.
  const [mountKey, setMountKey] = useState(0);
  return <PosScreen key={mountKey} reload={() => setMountKey((k) => k + 1)} />;
}

import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { AppLayout } from "@/components/AppLayout";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NumberField } from "@/components/ui/number-field";
import { UnitNumberField } from "@/components/ui/unit-number-field";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { Plus, Search, Package, Printer, MoreHorizontal, Pencil, Scale, List, LayoutGrid, SlidersHorizontal, X, ChevronLeft, ChevronRight } from "lucide-react";
import { DateField } from "@/components/DateField";
import { todayISO } from "@/lib/orders";
import { usePermission } from "@/hooks/usePermission";
import { computeNetWeight, computeFineWeight, npr, gms, gramsToTola } from "@/lib/format";
import { TagPrintDialog } from "@/components/inventory/TagPrintDialog";
import { StatStrip } from "@/components/StatStrip";
import { inventoryTotals } from "@/lib/listTotals";
import { uploadImage, getSignedUrls } from "@/lib/storage";
import { Switch } from "@/components/ui/switch";
import { QRScanButton } from "@/components/QRScanButton";
import { ImageCaptureButton } from "@/components/ImageCapture";
import { WeightAdjustmentDialog } from "@/components/inventory/WeightAdjustmentDialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { filterAndSortInventory, paginateInventory, type InventorySort } from "@/lib/inventoryList";
import { cn } from "@/lib/utils";

interface Category { id: string; name: string; }
interface Location_ { id: string; name: string; }
interface Item {
  id: string; sku: string; name: string; metal: string; purity: string;
  gross_weight: number; net_weight: number; fine_weight: number; stone_weight: number;
  making_charge: number; making_charge_type: string; wastage_type: string; wastage_value: number;
  status: string; category_id: string | null; location_id: string | null; image_urls: string[];
  description: string | null; stone_value: number; qr_code: string | null;
  received_at?: string | null; legacy_code?: string | null; barcode?: string | null;
}

const PRINT_AFTER_KEY = "jm.tag.printAfterSave";
const METALS = ["gold", "silver", "diamond", "other"];
const PURITIES = ["24K", "22K", "18K", "14K", "999", "925"];
const STATUSES = ["in_stock", "reserved", "sold", "returned", "melted", "transferred"];
function InventoryItemActions({ item, canWrite, onEdit, onPrint, onAdjust }: {
  item: Item;
  canWrite: boolean;
  onEdit: (item: Item) => void;
  onPrint: (item: Item) => void;
  onAdjust: (item: Item) => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="h-9 w-9 shrink-0" aria-label={`Actions for ${item.name}`}><MoreHorizontal className="h-4 w-4" /></Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem asChild><Link to={`/inventory/${item.id}`}><Package className="mr-2 h-4 w-4" /> View details</Link></DropdownMenuItem>
        <DropdownMenuItem onSelect={() => onPrint(item)}><Printer className="mr-2 h-4 w-4" /> Print tag</DropdownMenuItem>
        {canWrite && <DropdownMenuItem onSelect={() => onEdit(item)}><Pencil className="mr-2 h-4 w-4" /> Edit item</DropdownMenuItem>}
        {canWrite && ["in_stock", "reserved"].includes(item.status) && (
          <DropdownMenuItem onSelect={() => onAdjust(item)}><Scale className="mr-2 h-4 w-4" /> Adjust weight</DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export default function Inventory() {
  const { hasPermission } = usePermission();
  const canWrite = hasPermission("inventory_manage");
  const [params, setParams] = useSearchParams();
  const [items, setItems] = useState<Item[]>([]);
  const [cats, setCats] = useState<Category[]>([]);
  const [locs, setLocs] = useState<Location_[]>([]);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Item | null>(null);
  const [tagItem, setTagItem] = useState<Item | null>(null);
  const [tagOpen, setTagOpen] = useState(false);
  const [adjustItem, setAdjustItem] = useState<Item | null>(null);
  const [adjustOpen, setAdjustOpen] = useState(false);
  const [pureRates, setPureRates] = useState<{ gold?: number; silver?: number }>({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [tileImages, setTileImages] = useState<Record<string, string>>({});
  const [savedView, setSavedView] = useState<"list" | "tiles">(() => {
    try { return localStorage.getItem("jm.inventory.view") === "tiles" ? "tiles" : "list"; } catch { return "list"; }
  });

  const q = params.get("q") ?? "";
  const filterCat = params.get("cat") ?? "all";
  const requestedStatus = params.get("status") ?? "in_stock";
  const filterStatus = requestedStatus === "all" || STATUSES.includes(requestedStatus) ? requestedStatus : "in_stock";
  const filterMetal = params.get("metal") ?? "all";
  const filterLocation = params.get("loc") ?? "all";
  const requestedSort = params.get("sort");
  const sort: InventorySort = ["code", "name", "net_weight"].includes(requestedSort ?? "") ? requestedSort as InventorySort : "newest";
  const viewParam = params.get("view");
  const view: "list" | "tiles" = viewParam ? (viewParam === "tiles" ? "tiles" : "list") : savedView;
  const unit = params.get("unit") === "tola" ? "tola" : "g";
  const requestedPage = Number(params.get("page") ?? 1);
  const pageSize = Number(params.get("per")) === 100 ? 100 : 50;

  const updateUrl = (updates: Record<string, string>, resetPage = true) => {
    const next = new URLSearchParams(params);
    Object.entries(updates).forEach(([key, value]) => value ? next.set(key, value) : next.delete(key));
    if (resetPage) next.delete("page");
    setParams(next, { replace: true });
  };
  const setFilter = (key: string, value: string, defaultValue = "") => updateUrl({ [key]: value === defaultValue ? "" : value });
  const changeView = (nextView: "list" | "tiles") => {
    setSavedView(nextView);
    try { localStorage.setItem("jm.inventory.view", nextView); } catch { /* Device storage is optional. */ }
    updateUrl({ view: nextView }, false);
  };

  useEffect(() => {
    void supabase.from("metal_rates").select("metal, purity, rate_per_gram").in("purity", ["24K", "999"])
      .order("effective_date", { ascending: false }).limit(10).then(({ data }) => {
        const out: { gold?: number; silver?: number } = {};
        for (const r of data ?? []) {
          if (r.metal === "gold" && r.purity === "24K" && out.gold == null) out.gold = Number(r.rate_per_gram);
          if (r.metal === "silver" && r.purity === "999" && out.silver == null) out.silver = Number(r.rate_per_gram);
        }
        setPureRates(out);
      });
  }, []);

  useEffect(() => { void load(); }, []);
  async function load() {
    setLoading(true);
    setLoadError("");
    try {
      const all: Item[] = [];
      for (let from = 0; ; from += 1000) {
        const { data, error } = await supabase.from("inventory_items").select("*")
          .order("created_at", { ascending: false }).range(from, from + 999);
        if (error) throw error;
        all.push(...((data as any[]) ?? []));
        if (!data || data.length < 1000) break;
      }
      const [c, l] = await Promise.all([
        supabase.from("categories").select("id, name").order("name"),
        supabase.from("locations").select("id, name").order("name"),
      ]);
      if (c.error) throw c.error;
      if (l.error) throw l.error;
      setItems(all);
      setCats(c.data ?? []);
      setLocs(l.data ?? []);
    } catch (error: any) {
      setLoadError(error?.message ?? "Could not load inventory.");
    } finally {
      setLoading(false);
    }
  }

  const catName = useMemo(() => Object.fromEntries(cats.map((c) => [c.id, c.name])), [cats]);
  const locationName = useMemo(() => Object.fromEntries(locs.map((l) => [l.id, l.name])), [locs]);
  const filtered = useMemo(() => filterAndSortInventory(items, {
    q, category: filterCat, status: filterStatus, metal: filterMetal, location: filterLocation, sort,
  }), [items, q, filterCat, filterStatus, filterMetal, filterLocation, sort]);
  const totals = useMemo(() => inventoryTotals(filtered, pureRates), [filtered, pureRates]);
  const paged = useMemo(() => paginateInventory(filtered, requestedPage, pageSize), [filtered, requestedPage, pageSize]);

  useEffect(() => {
    if (view !== "tiles") return;
    let cancelled = false;
    const paths = paged.items.map((item) => item.image_urls?.[0]).filter(Boolean) as string[];
    if (!paths.length) { setTileImages({}); return; }
    void getSignedUrls("product-images", paths).then((urls) => {
      if (cancelled) return;
      const next: Record<string, string> = {};
      paged.items.forEach((item) => {
        const path = item.image_urls?.[0];
        if (path && urls[path]) next[item.id] = urls[path];
      });
      setTileImages(next);
    });
    return () => { cancelled = true; };
  }, [view, paged.items]);

  const weight = (value: number) => unit === "tola" ? `${gramsToTola(value).toFixed(4)} tola` : gms(value);
  const openEdit = (item: Item) => { setEditing(item); setOpen(true); };
  const openTag = (item: Item) => { setTagItem(item); setTagOpen(true); };
  const hasFilters = Boolean(q) || filterCat !== "all" || filterStatus !== "in_stock" || filterMetal !== "all" || filterLocation !== "all";
  const advancedFilterCount = [filterCat, filterMetal, filterLocation].filter((value) => value !== "all").length + (["in_stock", "reserved", "all"].includes(filterStatus) ? 0 : 1);
  const activeChips = [
    q && { key: "q", label: `Search: ${q}` },
    filterStatus !== "in_stock" && { key: "status", label: filterStatus === "all" ? "All statuses" : filterStatus.replace("_", " ") },
    filterCat !== "all" && { key: "cat", label: catName[filterCat] ?? "Category" },
    filterMetal !== "all" && { key: "metal", label: filterMetal },
    filterLocation !== "all" && { key: "loc", label: locationName[filterLocation] ?? "Location" },
  ].filter(Boolean) as { key: string; label: string }[];
  const clearFilters = () => updateUrl({ q: "", status: "", cat: "", metal: "", loc: "" });
  const actionsFor = (item: Item) => <InventoryItemActions item={item} canWrite={canWrite} onEdit={openEdit} onPrint={openTag} onAdjust={(selected) => { setAdjustItem(selected); setAdjustOpen(true); }} />;

  return (
    <AppLayout title="Inventory" actions={canWrite && (
      <Button size="sm" onClick={() => { setEditing(null); setOpen(true); }}><Plus className="mr-1 h-4 w-4" /> New Item</Button>
    )}>
      <div className="mb-3 space-y-2">
        <div className="flex gap-2">
          <div className="relative min-w-0 flex-1">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input className="pl-8" placeholder="Name, item code, old record, QR or barcode" value={q} onChange={(e) => setFilter("q", e.target.value)} />
          </div>
          <QRScanButton onScan={(code) => setFilter("q", code)} />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-md border bg-card p-0.5" role="group" aria-label="Stock status">
            {[{ value: "in_stock", label: "In stock" }, { value: "reserved", label: "Reserved" }, { value: "all", label: "All" }].map((option) => (
              <button key={option.value} type="button" aria-pressed={filterStatus === option.value} onClick={() => setFilter("status", option.value, "in_stock")}
                className={cn("min-h-8 rounded px-2.5 text-xs font-medium transition-colors", filterStatus === option.value ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-accent hover:text-accent-foreground")}>
                {option.label}
              </button>
            ))}
          </div>

          <Popover>
            <PopoverTrigger asChild>
              <Button variant="outline" size="sm"><SlidersHorizontal className="mr-1.5 h-4 w-4" /> Filters{advancedFilterCount > 0 && <Badge variant="secondary" className="ml-1.5 px-1.5">{advancedFilterCount}</Badge>}</Button>
            </PopoverTrigger>
            <PopoverContent align="start" className="w-[min(20rem,calc(100vw-2rem))]">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5"><Label>Category</Label>
                  <Select value={filterCat} onValueChange={(value) => setFilter("cat", value, "all")}>
                    <SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All categories</SelectItem>{cats.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5"><Label>Metal</Label>
                  <Select value={filterMetal} onValueChange={(value) => setFilter("metal", value, "all")}>
                    <SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All metals</SelectItem>{METALS.map((metal) => <SelectItem key={metal} value={metal} className="capitalize">{metal}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5"><Label>Location</Label>
                  <Select value={filterLocation} onValueChange={(value) => setFilter("loc", value, "all")}>
                    <SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All locations</SelectItem>{locs.map((location) => <SelectItem key={location.id} value={location.id}>{location.name}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5"><Label>Detailed status</Label>
                  <Select value={filterStatus} onValueChange={(value) => setFilter("status", value, "in_stock")}>
                    <SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All statuses</SelectItem>{STATUSES.map((status) => <SelectItem key={status} value={status} className="capitalize">{status.replace("_", " ")}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
              </div>
            </PopoverContent>
          </Popover>

          <Select value={sort} onValueChange={(value) => setFilter("sort", value, "newest")}>
            <SelectTrigger className="w-[140px]" aria-label="Sort items"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="newest">Newest first</SelectItem><SelectItem value="code">Item code</SelectItem><SelectItem value="name">Item name</SelectItem><SelectItem value="net_weight">Net weight</SelectItem></SelectContent>
          </Select>

          <div className="ml-auto flex items-center gap-2">
            <ToggleGroup type="single" value={unit} onValueChange={(value) => value && updateUrl({ unit: value === "g" ? "" : value }, false)} variant="outline" size="sm" aria-label="Weight unit">
              <ToggleGroupItem value="g" aria-label="Show grams">g</ToggleGroupItem><ToggleGroupItem value="tola" aria-label="Show tola">Tola</ToggleGroupItem>
            </ToggleGroup>
            <ToggleGroup type="single" value={view} onValueChange={(value) => value && changeView(value as "list" | "tiles")} variant="outline" size="sm" aria-label="Inventory layout">
              <ToggleGroupItem value="list" aria-label="List view"><List className="h-4 w-4" /><span className="ml-1 hidden sm:inline">List</span></ToggleGroupItem>
              <ToggleGroupItem value="tiles" aria-label="Photo tile view"><LayoutGrid className="h-4 w-4" /><span className="ml-1 hidden sm:inline">Tiles</span></ToggleGroupItem>
            </ToggleGroup>
          </div>
        </div>

        {activeChips.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            {activeChips.map((chip) => (
              <button key={chip.key} type="button" className="inline-flex max-w-full items-center gap-1 rounded-full bg-secondary px-2.5 py-1 text-xs capitalize text-secondary-foreground" onClick={() => setFilter(chip.key, "", chip.key === "status" ? "in_stock" : "")} aria-label={`Remove ${chip.label} filter`}>
                <span className="truncate">{chip.label}</span><X className="h-3 w-3 shrink-0" />
              </button>
            ))}
            <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={clearFilters}>Clear filters</Button>
          </div>
        )}
      </div>

      <StatStrip items={[
        { label: "Items", value: String(totals.count), sub: loading ? "Updating full stock list…" : `${items.length} stock records loaded` },
        { label: "Est. value", value: npr(totals.value), sub: "fine wt × today's pure rate + stones" },
        { label: "Net weight", value: weight(totals.weight), sub: unit === "g" ? `${gramsToTola(totals.weight).toFixed(3)} tola` : gms(totals.weight) },
        { label: "Fine weight", value: weight(totals.fine), sub: unit === "g" ? `${gramsToTola(totals.fine).toFixed(3)} tola` : gms(totals.fine) },
      ]} />

      {loadError && <div role="alert" className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-md border border-destructive p-3 text-sm text-destructive"><span>Could not update stock. {loadError}</span><Button variant="outline" size="sm" onClick={() => void load()}>Retry</Button></div>}

      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
        <span>{filtered.length} matching item{filtered.length === 1 ? "" : "s"}{hasFilters ? " with current filters" : ""}</span>
        {filtered.length > 0 && filtered.length <= 200 && (
          <TagPrintDialog items={filtered as any} trigger={<Button variant="outline" size="sm"><Printer className="mr-1 h-4 w-4" /> Print {filtered.length} tags</Button>} />
        )}
      </div>

      {loading && items.length === 0 ? (
        <Card><CardContent className="py-12 text-center text-sm text-muted-foreground">Loading inventory…</CardContent></Card>
      ) : filtered.length === 0 ? (
        <Card><CardContent className="flex flex-col items-center gap-3 py-12 text-muted-foreground">
          <Package className="h-10 w-10 opacity-40" /><p>{items.length ? "No items match these filters." : "No inventory items found."}</p>
          {hasFilters && <Button variant="outline" size="sm" onClick={clearFilters}>Clear filters</Button>}
        </CardContent></Card>
      ) : view === "list" ? (
        <>
          <div className="hidden max-h-[65vh] overflow-auto rounded-md border bg-card lg:block">
            <table className="w-full min-w-[980px] caption-bottom text-sm">
              <thead className="sticky top-0 z-10 bg-card text-muted-foreground"><tr className="border-b">
                <th className="h-10 px-3 text-left font-medium">Item / code</th><th className="h-10 px-3 text-left font-medium">Category</th><th className="h-10 whitespace-nowrap px-3 text-left font-medium">Metal / purity</th>
                <th className="h-10 px-3 text-right font-medium">Gross ({unit})</th><th className="h-10 px-3 text-right font-medium">Net ({unit})</th><th className="h-10 px-3 text-right font-medium">Fine ({unit})</th>
                <th className="h-10 px-3 text-right font-medium">Making</th><th className="h-10 px-3 text-left font-medium">Location</th><th className="h-10 px-3 text-left font-medium">Status</th><th className="w-12" />
              </tr></thead>
              <tbody>{paged.items.map((item) => (
                <tr key={item.id} className="border-b transition-colors last:border-0 hover:bg-muted/50">
                  <td className="min-w-44 px-3 py-2"><Link to={`/inventory/${item.id}`} className="block truncate font-medium hover:underline">{item.name}</Link><div className="font-mono text-xs text-muted-foreground">{item.sku}{item.legacy_code && <span className="font-sans"> · {item.legacy_code}</span>}</div></td>
                  <td className="px-3 py-2">{catName[item.category_id ?? ""] ?? "—"}</td><td className="whitespace-nowrap px-3 py-2 capitalize">{item.metal} {item.purity}</td>
                  <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">{weight(item.gross_weight)}</td><td className="whitespace-nowrap px-3 py-2 text-right font-medium tabular-nums">{weight(item.net_weight)}</td><td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">{weight(item.fine_weight)}</td>
                  <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">{npr(item.making_charge, { withSymbol: false })}</td><td className="px-3 py-2">{locationName[item.location_id ?? ""] ?? "—"}</td>
                  <td className="px-3 py-2"><Badge variant={item.status === "in_stock" ? "default" : "outline"} className="whitespace-nowrap capitalize">{item.status.replace("_", " ")}</Badge></td><td className="px-1 py-1">{actionsFor(item)}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
          <div className="divide-y rounded-md border bg-card lg:hidden">{paged.items.map((item) => (
            <div key={item.id} className="flex min-h-20 items-start gap-2 p-3">
              <Link to={`/inventory/${item.id}`} className="min-w-0 flex-1 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                <div className="flex items-start justify-between gap-2"><span className="truncate text-sm font-medium">{item.name}</span><Badge variant={item.status === "in_stock" ? "default" : "outline"} className="shrink-0 capitalize">{item.status.replace("_", " ")}</Badge></div>
                <div className="mt-0.5 font-mono text-xs text-muted-foreground">{item.sku}{item.legacy_code && <span className="font-sans"> · {item.legacy_code}</span>}</div>
                <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-xs"><span className="capitalize text-muted-foreground">{item.metal} {item.purity}</span><span className="tabular-nums">Net <strong>{weight(item.net_weight)}</strong></span></div>
              </Link>
              {actionsFor(item)}
            </div>
          ))}</div>
        </>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{paged.items.map((item) => (
          <Card key={item.id} className="overflow-hidden transition hover:shadow-md">
            <div className="relative flex aspect-[4/3] items-center justify-center bg-muted text-muted-foreground"><Package className="h-10 w-10 opacity-30" />{tileImages[item.id] && <img src={tileImages[item.id]} alt={item.name} className="absolute inset-0 h-full w-full object-cover" onError={(event) => { event.currentTarget.style.display = "none"; }} />}</div>
            <CardContent className="p-3">
              <div className="flex items-start justify-between gap-2"><div className="min-w-0"><Link to={`/inventory/${item.id}`} className="block truncate font-medium hover:underline">{item.name}</Link><div className="text-xs text-muted-foreground">{item.sku}{item.legacy_code && ` · ${item.legacy_code}`}</div></div>{actionsFor(item)}</div>
              <div className="mt-2 flex items-center justify-between gap-2"><Badge variant={item.status === "in_stock" ? "default" : "outline"} className="capitalize">{item.status.replace("_", " ")}</Badge><span className="text-sm capitalize">{item.metal} {item.purity}</span></div>
              <div className="mt-2 grid grid-cols-2 gap-1 text-xs"><span className="text-muted-foreground">Gross</span><span className="text-right tabular-nums">{weight(item.gross_weight)}</span><span className="text-muted-foreground">Net</span><span className="text-right font-medium tabular-nums">{weight(item.net_weight)}</span><span className="text-muted-foreground">Fine</span><span className="text-right tabular-nums">{weight(item.fine_weight)}</span><span className="text-muted-foreground">Making</span><span className="text-right tabular-nums">{npr(item.making_charge, { withSymbol: false })}</span></div>
            </CardContent>
          </Card>
        ))}</div>
      )}

      {filtered.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-md border bg-card p-2 text-sm">
          <span className="px-1 text-muted-foreground">Showing {paged.start}–{paged.end} of {filtered.length}</span>
          <div className="flex flex-wrap items-center gap-2">
            <Select value={String(pageSize)} onValueChange={(value) => updateUrl({ per: value === "50" ? "" : value })}><SelectTrigger className="h-9 w-[110px]" aria-label="Items per page"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="50">50 / page</SelectItem><SelectItem value="100">100 / page</SelectItem></SelectContent></Select>
            <Button variant="outline" size="icon" className="h-9 w-9" disabled={paged.page <= 1} onClick={() => updateUrl({ page: String(paged.page - 1) }, false)} aria-label="Previous page"><ChevronLeft className="h-4 w-4" /></Button>
            <span className="min-w-20 text-center tabular-nums">Page {paged.page} / {paged.pageCount}</span>
            <Button variant="outline" size="icon" className="h-9 w-9" disabled={paged.page >= paged.pageCount} onClick={() => updateUrl({ page: String(paged.page + 1) }, false)} aria-label="Next page"><ChevronRight className="h-4 w-4" /></Button>
          </div>
        </div>
      )}

      <ItemDialog open={open} onOpenChange={setOpen} editing={editing} cats={cats} locs={locs}
        onSaved={(created) => {
          setOpen(false); void load();
          if (!created) return;
          if (localStorage.getItem(PRINT_AFTER_KEY) === "1") openTag(created);
          else toast(`Item created (${created.sku})`, { description: "Print a tag for this item now?", action: { label: "Print tag", onClick: () => openTag(created) }, duration: 12000 });
        }} />
      {adjustItem && <WeightAdjustmentDialog item={adjustItem} trigger={null} open={adjustOpen} onOpenChange={setAdjustOpen} onDone={() => void load()} />}
      {tagItem && <TagPrintDialog key={tagItem.id} items={[tagItem as any]} trigger={null} open={tagOpen} onOpenChange={setTagOpen}
        onPrinted={async () => {
          const { data: u } = await supabase.auth.getUser();
          if (u.user) await supabase.from("inventory_tag_prints").insert({ item_id: tagItem.id, copies: 1, printed_by: u.user.id });
        }} />}
    </AppLayout>
  );
}

export function ItemDialog({ open, onOpenChange, editing, cats, locs, onSaved }: {
  open: boolean; onOpenChange: (v: boolean) => void;
  editing: Item | null; cats: Category[]; locs: Location_[]; onSaved: (created?: any) => void;
}) {
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<any>({});
  const [imageFiles, setImageFiles] = useState<File[]>([]);
  const [previews, setPreviews] = useState<string[]>([]);
  const [useLegacy, setUseLegacy] = useState(false);
  const [existing, setExisting] = useState<string[]>([]);
  const [existingUrls, setExistingUrls] = useState<Record<string, string>>({});

  useEffect(() => {
    if (editing) setForm({ ...editing });
    else setForm({
      name: "", description: "", category_id: null, location_id: null,
      metal: "gold", purity: "22K", gross_weight: 0, stone_weight: 0,
      making_charge: 0, making_charge_type: "per_gram",
      wastage_type: "percentage", wastage_value: 0, stone_value: 0, status: "in_stock",
    });
    setImageFiles([]);
    setPreviews([]);
    setUseLegacy(!!editing?.legacy_code);
    const paths = (editing as any)?.image_urls ?? [];
    setExisting(paths);
    setExistingUrls({});
    if (open && paths.length) getSignedUrls("product-images", paths).then(setExistingUrls).catch(() => {});
  }, [editing, open]);

  function addFile(f: File) {
    setImageFiles((a) => [...a, f]);
    setPreviews((a) => [...a, URL.createObjectURL(f)]);
  }
  function removePending(i: number) {
    setImageFiles((a) => a.filter((_, idx) => idx !== i));
    setPreviews((a) => a.filter((_, idx) => idx !== i));
  }

  const [printAfter, setPrintAfter] = useState(() => localStorage.getItem(PRINT_AFTER_KEY) === "1");
  const netWeight = computeNetWeight(Number(form.gross_weight || 0), Number(form.stone_weight || 0));
  const fineWeight = computeFineWeight(netWeight, form.purity || "");

  async function save() {
    if (!form.name?.trim()) return toast.error("Name is required");
    setSaving(true);
    try {
      let imagePaths = [...existing];
      for (const f of imageFiles) {
        const path = await uploadImage("product-images", f, "items/");
        imagePaths = [...imagePaths, path];
      }

      const payload: any = {
        name: form.name.trim(),
        description: form.description || null,
        category_id: form.category_id || null,
        location_id: form.location_id || null,
        metal: form.metal,
        purity: form.purity,
        gross_weight: Number(form.gross_weight) || 0,
        stone_weight: Number(form.stone_weight) || 0,
        net_weight: netWeight,
        fine_weight: fineWeight,
        making_charge: Number(form.making_charge) || 0,
        making_charge_type: form.making_charge_type,
        wastage_type: form.wastage_type,
        wastage_value: Number(form.wastage_value) || 0,
        stone_value: Number(form.stone_value) || 0,
        status: form.status,
        image_urls: imagePaths,
        received_at: form.received_at ? `${String(form.received_at).slice(0, 10)}T12:00:00+05:45` : null,
        legacy_code: useLegacy ? (form.legacy_code?.trim() || null) : null,
      };

      if (editing) {
        // Weights, metal and purity change only via approved weight adjustments.
        for (const k of ["metal", "purity", "gross_weight", "stone_weight", "net_weight", "fine_weight"]) delete payload[k];
        const { error } = await supabase.from("inventory_items").update(payload).eq("id", editing.id);
        if (error) throw error;
        toast.success("Item updated");
        onSaved();
      } else {
        // Auto-generate SKU using category prefix + sequence
        let sku = `JM-${Date.now().toString().slice(-8)}`;
        if (form.category_id) {
          const { data: skuData } = await supabase.rpc("next_category_sku", { _category_id: form.category_id });
          if (skuData) sku = skuData as string;
        }
        const qr = `JM-QR-${crypto.randomUUID().slice(0, 12).toUpperCase()}`;
        const { data: created, error } = await supabase
          .from("inventory_items")
          .insert({ ...payload, sku, qr_code: qr, barcode: sku })
          .select()
          .single();
        if (error) throw error;
        toast.success(`Item created (${sku})`);
        onSaved(created as any);
      }
    } catch (e: any) {
      toast.error(e.message || "Failed to save");
    } finally { setSaving(false); }
  }



  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
        <DialogHeader><DialogTitle>{editing ? `Edit ${editing.sku}` : "New Inventory Item"}</DialogTitle></DialogHeader>
        <div className="grid gap-3 md:grid-cols-2">
          <div className="md:col-span-2">
            <Label>Name</Label>
            <Input value={form.name ?? ""} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Lotus Pendant" />
          </div>
          <div>
            <Label>Category</Label>
            <Select value={form.category_id ?? undefined} onValueChange={(v) => setForm({ ...form, category_id: v })}>
              <SelectTrigger><SelectValue placeholder="Select category" /></SelectTrigger>
              <SelectContent>{cats.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div>
            <Label>Location</Label>
            <Select value={form.location_id ?? undefined} onValueChange={(v) => setForm({ ...form, location_id: v })}>
              <SelectTrigger><SelectValue placeholder="Select location" /></SelectTrigger>
              <SelectContent>{locs.map((l) => <SelectItem key={l.id} value={l.id}>{l.name}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div>
            <Label>Metal</Label>
            <Select disabled={!!editing} value={form.metal} onValueChange={(v) => setForm({ ...form, metal: v })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>{METALS.map((m) => <SelectItem key={m} value={m} className="capitalize">{m}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div>
            <Label>Purity</Label>
            <Select disabled={!!editing} value={form.purity} onValueChange={(v) => setForm({ ...form, purity: v })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>{PURITIES.map((p) => <SelectItem key={p} value={p}>{p}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div>
            <Label>Gross weight</Label>
            {editing ? <Input readOnly value={Number(form.gross_weight ?? 0).toFixed(3)} className="bg-muted" />
              : <UnitNumberField value={form.gross_weight ?? 0} onChange={(v) => setForm({ ...form, gross_weight: v })} />}
          </div>
          <div>
            <Label>Stone weight</Label>
            {editing ? <Input readOnly value={Number(form.stone_weight ?? 0).toFixed(3)} className="bg-muted" />
              : <UnitNumberField value={form.stone_weight ?? 0} onChange={(v) => setForm({ ...form, stone_weight: v })} />}
          </div>
          {editing && (
            <p className="md:col-span-2 rounded bg-muted/50 p-2 text-xs text-muted-foreground">
              Metal, purity and weights are locked. Use “Adjust weight” — changes within tolerance apply at once, larger ones need manager approval.
            </p>
          )}
          {editing && ["in_stock", "reserved"].includes(editing.status) && (
            <div className="md:col-span-2 md:max-w-xs">
              <WeightAdjustmentDialog item={editing} onDone={() => { onOpenChange(false); onSaved(); }} />
            </div>
          )}
          <div>
            <Label>Net (auto)</Label>
            <Input readOnly value={netWeight.toFixed(3)} className="bg-muted" />
            <p className="text-[10px] text-muted-foreground mt-1">{gramsToTola(netWeight).toFixed(4)} tola</p>
          </div>
          <div>
            <Label>Fine (auto)</Label>
            <Input readOnly value={fineWeight.toFixed(3)} className="bg-muted" />
            <p className="text-[10px] text-muted-foreground mt-1">{gramsToTola(fineWeight).toFixed(4)} tola</p>
          </div>

          <div>
            <Label>Received date</Label>
            <DateField value={form.received_at ? String(form.received_at).slice(0, 10) : ""} max={todayISO()} showToggle
              onChange={(v) => setForm({ ...form, received_at: v || null })} />
          </div>
          <div>
            <label className="flex items-center gap-2 text-sm font-medium">
              <Switch checked={useLegacy} onCheckedChange={setUseLegacy} /> Use old record number
            </label>
            {useLegacy && (
              <>
                <Input className="mt-1" placeholder="Old record number" value={form.legacy_code ?? ""} onChange={(e) => setForm({ ...form, legacy_code: e.target.value })} />
                <p className="text-[10px] text-muted-foreground mt-1">Printed on bills as "old no. / item no."</p>
              </>
            )}
          </div>
          <div>
            <Label>Stone value (रू)</Label>
            <NumberField value={form.stone_value ?? 0} onChange={(v) => setForm({ ...form, stone_value: v })} />
          </div>
          {/* Value first, then how it is charged — the same order as the sale and quote lines. */}
          <div className="md:col-span-2">
            <Label>Making charge</Label>
            <div className="flex gap-1">
              <NumberField className="text-right" value={form.making_charge ?? 0} onChange={(v) => setForm({ ...form, making_charge: v })} />
              <Select value={form.making_charge_type} onValueChange={(v) => setForm({ ...form, making_charge_type: v })}>
                <SelectTrigger className="w-36"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="per_gram">Per gram</SelectItem>
                  <SelectItem value="percentage">Percentage</SelectItem>
                  <SelectItem value="fixed">Fixed</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="md:col-span-2">
            <Label>Wastage</Label>
            <div className="flex items-start gap-1">
              {form.wastage_type === "weight"
                ? <UnitNumberField className="flex-1" inputClassName="text-right" value={form.wastage_value ?? 0} onChange={(v) => setForm({ ...form, wastage_value: v })} />
                : <NumberField decimals={3} className="text-right" value={form.wastage_value ?? 0} onChange={(v) => setForm({ ...form, wastage_value: v })} />}
              <Select value={form.wastage_type} onValueChange={(v) => setForm({ ...form, wastage_type: v })}>
                <SelectTrigger className="w-36"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="percentage">Percentage (%)</SelectItem>
                  <SelectItem value="weight">Weight (g / tola)</SelectItem>
                  <SelectItem value="fixed">Fixed (रू)</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <div>
            <Label>Status</Label>
            <Select value={form.status} onValueChange={(v) => setForm({ ...form, status: v })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>{STATUSES.map((s) => <SelectItem key={s} value={s} className="capitalize">{s.replace("_", " ")}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="md:col-span-2">
            <Label>Description</Label>
            <Textarea rows={2} value={form.description ?? ""} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          </div>
          <div className="md:col-span-2">
            <Label>Photos</Label>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              {existing.map((path) => (
                <div key={path} className="relative h-16 w-16 overflow-hidden rounded border bg-muted">
                  {existingUrls[path] && <img src={existingUrls[path]} alt="" className="h-full w-full object-cover" />}
                  <button type="button" onClick={() => setExisting((a) => a.filter((x) => x !== path))}
                    className="absolute right-0 top-0 rounded-bl bg-destructive px-1 text-[10px] text-destructive-foreground">×</button>
                </div>
              ))}
              {previews.map((p, i) => (
                <div key={i} className="relative h-16 w-16 overflow-hidden rounded border">
                  <img src={p} alt="" className="h-full w-full object-cover" />
                  <button type="button" onClick={() => removePending(i)}
                    className="absolute right-0 top-0 rounded-bl bg-destructive px-1 text-[10px] text-destructive-foreground">×</button>
                </div>
              ))}
              <ImageCaptureButton onCapture={addFile} label={previews.length || existing.length ? "Add another" : "Take / upload photo"} title="Add Product Photo" />
            </div>
          </div>
        </div>
        <DialogFooter className="items-center gap-2 sm:justify-between">
          {!editing ? (
            <label className="flex items-center gap-2 text-sm">
              <Switch checked={printAfter} onCheckedChange={(v) => { setPrintAfter(v); localStorage.setItem(PRINT_AFTER_KEY, v ? "1" : "0"); }} />
              <span>
                Print tag after saving
                <span className="block text-xs text-muted-foreground">
                  {printAfter ? "Opens the print window automatically" : "Off — you can print from the prompt after saving"}
                </span>
              </span>
            </label>
          ) : <span />}
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button onClick={save} disabled={saving}>{saving ? "Saving..." : "Save"}</Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

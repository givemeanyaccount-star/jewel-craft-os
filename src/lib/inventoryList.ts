export interface InventoryListItem {
  id: string;
  sku: string;
  name: string;
  description?: string | null;
  qr_code?: string | null;
  legacy_code?: string | null;
  barcode?: string | null;
  status: string;
  category_id: string | null;
  location_id: string | null;
  metal: string;
  net_weight: number;
  created_at?: string | null;
}

export type InventorySort = "newest" | "code" | "name" | "net_weight";

export interface InventoryListFilter {
  q: string;
  category: string;
  status: string;
  metal: string;
  location: string;
  sort: InventorySort;
}

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
const codes = (item: InventoryListItem) => [item.sku, item.qr_code, item.barcode, item.legacy_code]
  .map((code) => (code ?? "").trim().toLowerCase());

/** Filter stock and keep exact code/QR/barcode/old-record matches ahead of partial matches. */
export function filterAndSortInventory<T extends InventoryListItem>(items: T[], filter: InventoryListFilter): T[] {
  const q = filter.q.trim().toLowerCase();
  const out = items.filter((item) => {
    if (filter.status !== "all" && item.status !== filter.status) return false;
    if (filter.category !== "all" && item.category_id !== filter.category) return false;
    if (filter.metal !== "all" && item.metal !== filter.metal) return false;
    if (filter.location !== "all" && item.location_id !== filter.location) return false;
    if (!q) return true;
    return [...codes(item), item.name.toLowerCase(), (item.description ?? "").toLowerCase()]
      .some((value) => value.includes(q));
  });

  out.sort((a, b) => {
    if (filter.sort === "code") return collator.compare(a.sku, b.sku);
    if (filter.sort === "name") return collator.compare(a.name, b.name);
    if (filter.sort === "net_weight") return Number(b.net_weight) - Number(a.net_weight) || collator.compare(a.sku, b.sku);
    return new Date(b.created_at ?? 0).getTime() - new Date(a.created_at ?? 0).getTime() || collator.compare(a.sku, b.sku);
  });

  if (!q) return out;
  return [...out.filter((item) => codes(item).includes(q)), ...out.filter((item) => !codes(item).includes(q))];
}

/** Clamp page navigation and return a stable 50/100-row window. */
export function paginateInventory<T>(items: T[], requestedPage: number, requestedSize: number) {
  const pageSize = requestedSize === 100 ? 100 : 50;
  const pageCount = Math.max(1, Math.ceil(items.length / pageSize));
  const parsed = Math.floor(Number(requestedPage));
  const page = Math.min(pageCount, Math.max(1, Number.isFinite(parsed) && parsed > 0 ? parsed : 1));
  const startIndex = (page - 1) * pageSize;
  return {
    items: items.slice(startIndex, startIndex + pageSize),
    page,
    pageSize,
    pageCount,
    start: items.length ? startIndex + 1 : 0,
    end: Math.min(startIndex + pageSize, items.length),
  };
}

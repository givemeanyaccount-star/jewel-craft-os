import { describe, expect, it } from "vitest";
import { filterAndSortInventory, paginateInventory, type InventoryListFilter } from "@/lib/inventoryList";

const items = [
  { id: "1", sku: "RG-002", name: "Plain ring", description: "Daily wear", qr_code: "QR-2", legacy_code: "OLD-8", barcode: null, status: "in_stock", category_id: "rings", location_id: "safe", metal: "gold", net_weight: 3.2, created_at: "2026-12-01" },
  { id: "2", sku: "RG-001", name: "Stone ring", description: "Ruby set", qr_code: "QR-1", legacy_code: null, barcode: "BAR-9", status: "reserved", category_id: "rings", location_id: "counter", metal: "gold", net_weight: 5.1, created_at: "2026-12-03" },
  { id: "3", sku: "CH-001", name: "Chain", description: null, qr_code: null, legacy_code: null, barcode: null, status: "in_stock", category_id: "chains", location_id: "safe", metal: "silver", net_weight: 8.4, created_at: "2026-12-02" },
];
const filter: InventoryListFilter = { q: "", category: "all", status: "all", metal: "all", location: "all", sort: "newest" };

describe("inventory list filtering", () => {
  it("puts an exact old-record or QR match before partial matches", () => {
    expect(filterAndSortInventory(items, { ...filter, q: "OLD-8" })[0].id).toBe("1");
    const withPartial = [
      { ...items[0], description: "Daily wear QR-1 style" },
      items[1],
    ];
    expect(filterAndSortInventory(withPartial, { ...filter, q: "QR-1", sort: "name" }).map((item) => item.id)).toEqual(["2", "1"]);
  });

  it("searches descriptions and combines category, metal, status and location filters", () => {
    expect(filterAndSortInventory(items, { ...filter, q: "ruby" }).map((item) => item.id)).toEqual(["2"]);
    expect(filterAndSortInventory(items, { ...filter, category: "rings", metal: "gold", status: "in_stock", location: "safe" }).map((item) => item.id)).toEqual(["1"]);
  });

  it("sorts by code, name, newest and descending net weight", () => {
    expect(filterAndSortInventory(items, { ...filter, sort: "code" }).map((item) => item.sku)).toEqual(["CH-001", "RG-001", "RG-002"]);
    expect(filterAndSortInventory(items, { ...filter, sort: "name" }).map((item) => item.name)).toEqual(["Chain", "Plain ring", "Stone ring"]);
    expect(filterAndSortInventory(items, filter).map((item) => item.id)).toEqual(["2", "3", "1"]);
    expect(filterAndSortInventory(items, { ...filter, sort: "net_weight" }).map((item) => item.id)).toEqual(["3", "2", "1"]);
  });
});

describe("inventory list pagination", () => {
  it("shows fifty rows by default and clamps out-of-range pages", () => {
    const many = Array.from({ length: 121 }, (_, index) => index + 1);
    expect(paginateInventory(many, 1, 25).items).toHaveLength(50);
    const last = paginateInventory(many, 99, 50);
    expect(last.page).toBe(3);
    expect(last.items).toEqual([101, ...Array.from({ length: 20 }, (_, index) => index + 102)]);
    expect(last.start).toBe(101);
    expect(last.end).toBe(121);
  });

  it("supports one hundred rows and an empty result", () => {
    expect(paginateInventory(Array.from({ length: 105 }, (_, i) => i), 2, 100).items).toHaveLength(5);
    expect(paginateInventory([], 2, 50)).toMatchObject({ page: 1, pageCount: 1, start: 0, end: 0, items: [] });
  });
});

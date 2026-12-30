/**
 * What changed on an order, in plain words, and the rules for when a change is allowed.
 * Shared by the order page and its change log.
 */

export interface FieldChange { field: string; label: string; from: string; to: string }

type Kind = "text" | "weight" | "money" | "number" | "int";

const LINE_FIELDS: Array<[string, string, Kind]> = [
  ["description", "Item", "text"],
  ["notes", "Design notes", "text"],
  ["metal", "Metal", "text"],
  ["purity", "Purity", "text"],
  ["quantity", "Qty", "int"],
  ["expected_gross_weight", "Gross wt (g)", "weight"],
  ["expected_stone_weight", "Stone wt (g)", "weight"],
  ["rate", "Rate/g", "money"],
  ["making_input", "Making", "number"],
  ["making_type", "Making basis", "text"],
  ["wastage_input", "Wastage", "number"],
  ["wastage_type", "Wastage basis", "text"],
  ["stone_value", "Stone value", "money"],
  ["karigar_name", "Karigar", "text"],
  ["category_id", "Category", "text"],
];

const HEADER_FIELDS: Array<[string, string, Kind]> = [
  ["order_date", "Order date", "text"],
  ["promised_date", "Promised delivery", "text"],
  ["notes", "Notes", "text"],
];

function show(v: unknown, kind: Kind): string {
  if (kind === "text") return String(v ?? "").trim();
  const n = Number(v ?? 0) || 0;
  if (kind === "weight") return n.toFixed(3);
  if (kind === "money") return n.toFixed(2);
  if (kind === "int") return String(Math.round(n));
  return String(Number(n.toFixed(4)));
}

function diff(fields: Array<[string, string, Kind]>, before: any, after: any): FieldChange[] {
  const out: FieldChange[] = [];
  for (const [field, label, kind] of fields) {
    const from = show(before?.[field], kind);
    const to = show(after?.[field], kind);
    if (from === to) continue;
    // A category is stored as an id, which means nothing to a reader.
    out.push(field === "category_id"
      ? { field, label, from: from ? "set" : "none", to: to ? (from ? "changed" : "set") : "none" }
      : { field, label, from: from.slice(0, 120) || "blank", to: to.slice(0, 120) || "blank" });
  }
  return out;
}

/** Changes between a saved order item and its edited values. `photos` are compared by count. */
export function diffOrderLine(before: any, after: any): FieldChange[] {
  const out = diff(LINE_FIELDS, before, after);
  const a = (before?.photos ?? []) as string[];
  const b = (after?.photos ?? []) as string[];
  if (a.length !== b.length || a.some((p, i) => p !== b[i])) {
    out.push({ field: "photos", label: "Photos", from: String(a.length), to: String(b.length) });
  }
  return out;
}

export function diffOrderHeader(before: any, after: any): FieldChange[] {
  return diff(HEADER_FIELDS, before, after);
}

export function describeChanges(changes: FieldChange[] = []): string {
  return changes.map((c) => `${c.label}: ${c.from} → ${c.to}`).join("; ");
}

/** Why an item edit cannot be saved, or null when it can. */
export function orderLineEditProblem(input: {
  changes: FieldChange[]; status?: string; issued: boolean; receivedQty: number; reason?: string;
}): string | null {
  if (input.status === "billed" || input.status === "cancelled") return "A billed or cancelled item cannot be changed.";
  if (!input.changes.length) return "Nothing was changed.";
  if (input.receivedQty > 0 && input.changes.some((c) => c.field === "metal" || c.field === "purity")) {
    return "Metal and purity cannot be changed after pieces have been received from the karigar.";
  }
  if (input.issued && (input.reason ?? "").trim().length < 3) {
    return "Enter a reason — metal has already been issued for this item.";
  }
  return null;
}

/** Why an order's dates cannot be saved, or null when they can. Dates are YYYY-MM-DD. */
export function orderHeaderEditProblem(input: {
  changes: FieldChange[]; order_date: string; promised_date?: string | null; today: string;
}): string | null {
  if (!input.changes.length) return "Nothing was changed.";
  if (!input.order_date) return "Order date is required.";
  if (input.order_date > input.today) return "Order date cannot be in the future.";
  if (input.promised_date && input.promised_date < input.order_date) return "Promised delivery cannot be before the order date.";
  return null;
}

/** An advance can be changed or removed only while it is not on a bill; receipted old metal follows its receipt. */
export function advanceEditable(p: any): boolean {
  if (!p || p.invoice_id || !(Number(p.amount) > 0)) return false;
  return p.method !== "old_gold" || p.reference === "OG-PENDING";
}

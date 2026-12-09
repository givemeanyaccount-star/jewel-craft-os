import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { loadAllPages } from "@/lib/dayClose";
import type { CashBookEntry, PartyPurchase } from "@/lib/cashBook";

export const CASH_BOOK_KEY = ["cash-book"] as const;

export interface Party {
  id: string;
  name: string;
  phone?: string | null;
  contact_person?: string | null;
  city?: string | null;
  address?: string | null;
  pan_vat_number?: string | null;
}

/** Every hand-written cash book entry, cancelled ones included so the audit trail stays visible. */
export function useCashEntries() {
  return useQuery({
    queryKey: [...CASH_BOOK_KEY, "entries"],
    queryFn: () => loadAllPages<CashBookEntry>((from, to) => supabase.from("cash_book_entries")
      .select("*").order("entry_date", { ascending: true }).order("created_at", { ascending: true }).range(from, to) as any),
  });
}

export function useParties() {
  return useQuery({
    queryKey: [...CASH_BOOK_KEY, "parties"],
    queryFn: () => loadAllPages<Party>((from, to) => supabase.from("suppliers")
      .select("id, name, phone, contact_person, city, address, pan_vat_number").order("name").range(from, to) as any),
  });
}

export function usePartyPurchases() {
  return useQuery({
    queryKey: [...CASH_BOOK_KEY, "purchases"],
    queryFn: () => loadAllPages<PartyPurchase>((from, to) => supabase.from("purchases")
      .select("id, purchase_no, purchase_date, invoice_no, supplier_id, total_amount, payment_status")
      .order("purchase_date", { ascending: true }).range(from, to) as any),
  });
}

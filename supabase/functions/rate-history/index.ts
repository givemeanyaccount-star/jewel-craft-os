// Daily gold/silver rates exactly as FENEGOSIDA publishes them, for the dashboard
// trend chart. Months are copied into public.fenegosida_rates once and only the
// current month is re-read, so the chart still opens when FENEGOSIDA is unreachable.
// Reference only — billing always uses metal_rates.
import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { z } from "npm:zod@3";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

const Body = z.object({ from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) });
const API = "https://api.fenegosida.org/api/website/v1/Dashboard/monthwisehistory";
const MAX_DAYS_BACK = 800;
const CURRENT_MONTH_MAX_AGE_MIN = 30;
const NEPAL_OFFSET_MS = (5 * 60 + 45) * 60_000;

interface Row { rate_date: string; gold_per_tola: number | null; gold_per_10g: number | null; silver_per_tola: number | null; silver_per_10g: number | null; fetched_at: string }

async function fetchMonth(month: string): Promise<Row[]> {
  const res = await fetch(`${API}?date=${month}-01`, {
    headers: { "user-agent": "Mozilla/5.0 JewelMasterOS/1.0", accept: "application/json" },
    signal: AbortSignal.timeout(12000),
  });
  if (!res.ok) throw new Error(`FENEGOSIDA answered ${res.status} for ${month}`);
  const list = await res.json();
  if (!Array.isArray(list)) throw new Error("Unexpected FENEGOSIDA answer");
  const byDate = new Map<string, Row>();
  const now = new Date().toISOString();
  for (const r of list) {
    const date = String(r?.todayDate ?? "").slice(0, 10);
    const type = String(r?.rateType ?? "");
    const value = Number(r?.baseRatePerGram);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !date.startsWith(month) || !Number.isFinite(value) || value <= 0) continue;
    const row = byDate.get(date) ?? { rate_date: date, gold_per_tola: null, gold_per_10g: null, silver_per_tola: null, silver_per_10g: null, fetched_at: now };
    const tola = type.includes("तोला");
    // "छापावाल सुन" = fine (hallmark) gold, "चाँदी" = silver.
    if (type.includes("छापावाल")) { if (tola) row.gold_per_tola = value; else row.gold_per_10g = value; }
    else if (type.includes("चाँदी")) { if (tola) row.silver_per_tola = value; else row.silver_per_10g = value; }
    byDate.set(date, row);
  }
  return [...byDate.values()];
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    const url = Deno.env.get("SUPABASE_URL")!;
    const auth = req.headers.get("Authorization") ?? "";
    if (!auth) return json({ error: "Missing authorization" }, 401);
    const userClient = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } } });
    const { data: u } = await userClient.auth.getUser();
    if (!u?.user) return json({ error: "Invalid session" }, 401);
    const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const { data: allowed } = await admin.rpc("user_has_permission", { _uid: u.user.id, _perm: "view_dashboard" });
    if (!allowed) return json({ error: "Not allowed" }, 403);

    const parsed = Body.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) return json({ error: parsed.error.flatten().fieldErrors }, 400);

    const nepalNow = new Date(Date.now() + NEPAL_OFFSET_MS);
    const today = nepalNow.toISOString().slice(0, 10);
    const earliest = new Date(nepalNow.getTime() - MAX_DAYS_BACK * 864e5).toISOString().slice(0, 10);
    const from = parsed.data.from < earliest ? earliest : parsed.data.from > today ? today : parsed.data.from;

    // Months from `from` to the current Nepal month.
    const months: string[] = [];
    for (let y = Number(from.slice(0, 4)), m = Number(from.slice(5, 7)); ; m++) {
      if (m > 12) { m = 1; y++; }
      const key = `${y}-${String(m).padStart(2, "0")}`;
      if (key > today.slice(0, 7)) break;
      months.push(key);
    }

    const { data: have, error: haveErr } = await admin.from("fenegosida_rates")
      .select("rate_date, fetched_at").gte("rate_date", `${months[0]}-01`).limit(1000);
    if (haveErr) throw new Error(haveErr.message);
    const lastFetched: Record<string, number> = {};
    for (const r of have ?? []) {
      const k = String(r.rate_date).slice(0, 7);
      lastFetched[k] = Math.max(lastFetched[k] ?? 0, new Date(r.fetched_at).getTime());
    }
    const needs = months.filter((k) => {
      const at = lastFetched[k];
      if (!at) return true;
      if (k === today.slice(0, 7)) return Date.now() - at > CURRENT_MONTH_MAX_AGE_MIN * 60_000;
      // A past month is complete once it was read after it ended.
      const [y, m] = k.split("-").map(Number);
      return at < Date.UTC(y, m, 2);
    });

    let stale = false;
    await Promise.all(needs.map(async (k) => {
      try {
        const rows = await fetchMonth(k);
        if (rows.length) {
          const { error } = await admin.from("fenegosida_rates").upsert(rows);
          if (error) throw new Error(error.message);
        }
      } catch (e) {
        stale = true;
        console.error(`rate-history ${k} failed: ${e instanceof Error ? e.message : String(e)}`);
      }
    }));

    const { data: rows, error } = await admin.from("fenegosida_rates")
      .select("rate_date, gold_per_tola, gold_per_10g, silver_per_tola, silver_per_10g")
      .gte("rate_date", from).lte("rate_date", today).order("rate_date", { ascending: true }).limit(1000);
    if (error) throw new Error(error.message);
    return json({ rows: rows ?? [], stale });
  } catch (e) {
    console.error("rate-history failed", e);
    return json({ error: e instanceof Error ? e.message : "Unexpected error" }, 500);
  }
});

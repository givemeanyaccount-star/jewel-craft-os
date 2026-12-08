// Dashboard market information: world gold/silver prices, USD→NPR, bullion news
// and jewellery trend articles. Results are cached in public.market_feed so the
// dashboard opens instantly and outside sources are only called when stale.
// Reference only — never used for billing (billing uses metal_rates).
import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { z } from "npm:zod@3";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

const Body = z.object({ force: z.boolean().optional() });
const KINDS = ["spot", "news", "designs"] as const;
type Kind = (typeof KINDS)[number];
const MAX_AGE_MIN: Record<Kind, number> = { spot: 15, news: 360, designs: 360 };
const FORCE_MIN_AGE_MIN = 2;
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126 Safari/537.36";

async function get(url: string, accept = "application/json"): Promise<Response> {
  const res = await fetch(url, { headers: { "user-agent": UA, accept }, signal: AbortSignal.timeout(9000) });
  if (!res.ok) throw new Error(`${new URL(url).hostname} answered ${res.status}`);
  return res;
}

const ENT: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
function clean(s: string | undefined): string {
  if (!s) return "";
  return s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/<[^>]+>/g, " ")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (m, n) => ENT[n.toLowerCase()] ?? m)
    .replace(/\s+/g, " ").trim().slice(0, 220);
}
function httpsUrl(s: string | undefined): string | null {
  const v = clean(s).replace(/^http:\/\//i, "https://");
  try { const u = new URL(v); return u.protocol === "https:" ? u.toString() : null; } catch { return null; }
}
const tag = (xml: string, name: string) => xml.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, "i"))?.[1];

interface Article { title: string; url: string; source: string; published_at: string | null; image: string | null }

async function rss(url: string, fallbackSource: string): Promise<Article[]> {
  const xml = await (await get(url, "application/rss+xml, application/xml, text/xml")).text();
  const out: Article[] = [];
  for (const m of xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)) {
    const it = m[1];
    const link = httpsUrl(tag(it, "link"));
    let title = clean(tag(it, "title"));
    if (!link || !title) continue;
    let source = clean(tag(it, "source")) || clean(tag(it, "News:Source")) || fallbackSource;
    // Google News appends " - Publisher" to the headline.
    if (source && title.endsWith(` - ${source}`)) title = title.slice(0, -(source.length + 3));
    const d = new Date(clean(tag(it, "pubDate")));
    const img = httpsUrl(tag(it, "News:Image")) ?? httpsUrl(it.match(/<media:(?:content|thumbnail)[^>]*url="([^"]+)"/i)?.[1])
      ?? httpsUrl(it.match(/<enclosure[^>]*url="([^"]+)"[^>]*type="image/i)?.[1]);
    out.push({ title, url: link, source: source.slice(0, 60), published_at: isNaN(d.getTime()) ? null : d.toISOString(), image: img });
  }
  return out;
}

const NEWS_SKIP = /\b(crypto|token|coin price|nft|bitcoin|casino|slot)\b|\(AU\d+\)/i;
const DESIGN_KEEP = /jewel|gold|silver|diamond|gem|necklace|ring\b|rings\b|earring|bangle|bracelet|pendant|bridal|pearl/i;

function pickLatest(lists: Article[][], limit: number, perSource = 2): Article[] {
  const seen = new Set<string>(); const bySource: Record<string, number> = {};
  const all = lists.flat().sort((a, b) => (b.published_at ?? "").localeCompare(a.published_at ?? ""));
  const out: Article[] = [];
  for (const a of all) {
    const key = a.title.toLowerCase().replace(/[^a-z0-9]+/g, " ").slice(0, 60);
    if (seen.has(key)) continue;
    if ((bySource[a.source] ?? 0) >= perSource) continue;
    seen.add(key); bySource[a.source] = (bySource[a.source] ?? 0) + 1;
    out.push(a);
    if (out.length >= limit) break;
  }
  return out;
}

async function settle<T>(ps: Promise<T>[]): Promise<T[]> {
  const r = await Promise.allSettled(ps);
  const ok = r.filter((x): x is PromiseFulfilledResult<T> => x.status === "fulfilled").map((x) => x.value);
  if (!ok.length) throw new Error((r[0] as PromiseRejectedResult).reason?.message ?? "No source answered");
  return ok;
}

const gn = (q: string, region: "NP" | "US") =>
  `https://news.google.com/rss/search?q=${encodeURIComponent(q)}&hl=en-${region}&gl=${region}&ceid=${region}:en`;
const bing = (q: string) => `https://www.bing.com/news/search?q=${encodeURIComponent(q)}&format=rss`;

const FETCHERS: Record<Kind, () => Promise<unknown>> = {
  async spot() {
    const price = async (sym: string) => {
      const j = await (await get(`https://api.gold-api.com/price/${sym}`)).json();
      const p = Number(j?.price);
      if (!Number.isFinite(p) || p <= 0) throw new Error(`No ${sym} price`);
      return { usd_per_oz: Math.round(p * 100) / 100, updated_at: typeof j?.updatedAt === "string" ? j.updatedAt : null };
    };
    const usdNpr = async () => {
      const day = (offset: number) => new Date(Date.now() + offset * 864e5).toISOString().slice(0, 10);
      const j = await (await get(`https://www.nrb.org.np/api/forex/v1/rates?page=1&per_page=10&from=${day(-7)}&to=${day(0)}`)).json();
      const days: any[] = j?.data?.payload ?? [];
      days.sort((a, b) => String(b.date).localeCompare(String(a.date)));
      for (const d of days) {
        const usd = (d.rates ?? []).find((r: any) => r?.currency?.iso3 === "USD");
        const buy = Number(usd?.buy), sell = Number(usd?.sell);
        if (buy > 0 && sell > 0) return { buy, sell, date: String(d.date) };
      }
      throw new Error("No USD rate from Nepal Rastra Bank");
    };
    const [gold, silver, fx] = await Promise.allSettled([price("XAU"), price("XAG"), usdNpr()]);
    const val = <T>(r: PromiseSettledResult<T>) => (r.status === "fulfilled" ? r.value : null);
    if (!val(gold) && !val(silver) && !val(fx)) throw new Error("No price source answered");
    return { gold: val(gold), silver: val(silver), usd_npr: val(fx) };
  },
  async news() {
    const lists = await settle([
      rss(gn("Nepal gold silver price when:5d", "NP"), "Google News"),
      rss(gn("gold OR silver OR bullion price market when:2d", "US"), "Google News"),
    ]);
    // Three Nepal + three world headlines, newest first within each.
    const ok = (l: Article[] | undefined) => (l ?? []).filter((a) => !NEWS_SKIP.test(a.title));
    const items = [...pickLatest([ok(lists[0])], 3), ...pickLatest([ok(lists[1])], lists.length > 1 ? 3 : 0)];
    if (!items.length) throw new Error("No headlines found");
    return { items: items.map((a) => ({ ...a, image: null })) };
  },
  async designs() {
    const lists = await settle([
      rss(bing("jewellery design trends"), "Bing News"),
      rss(bing("gold jewellery collection new designs"), "Bing News"),
      rss("https://www.thejewelleryeditor.com/feed/", "The Jewellery Editor"),
    ]);
    const items = pickLatest(lists.map((l) => l.filter((a) => DESIGN_KEEP.test(a.title) && !/\bwatch(es)?\b/i.test(a.title))), 6, 3);
    if (!items.length) throw new Error("No articles found");
    return { items };
  },
};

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

    const parsed = Body.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) return json({ error: parsed.error.flatten().fieldErrors }, 400);
    let force = parsed.data.force === true;
    if (force) {
      const { data: allowed } = await admin.rpc("user_has_permission", { _uid: u.user.id, _perm: "metal_rate_manage" });
      if (!allowed) force = false;
    }

    const { data: rows } = await admin.from("market_feed").select("kind, payload, fetched_at, last_error");
    const have = Object.fromEntries((rows ?? []).map((r) => [r.kind, r])) as Record<string, any>;
    const ageMin = (k: Kind) => (have[k] ? (Date.now() - new Date(have[k].fetched_at).getTime()) / 60000 : Infinity);
    const stale = KINDS.filter((k) => ageMin(k) > (force ? FORCE_MIN_AGE_MIN : MAX_AGE_MIN[k]) || (!force && have[k]?.last_error && ageMin(k) > 15));

    await Promise.all(stale.map(async (k) => {
      try {
        const payload = await FETCHERS[k]();
        const row = { kind: k, payload, fetched_at: new Date().toISOString(), last_error: null };
        const { error } = await admin.from("market_feed").upsert(row);
        if (error) throw new Error(error.message);
        have[k] = row;
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        console.error(`market-feed ${k} refresh failed: ${msg}`);
        // Keep the last good list; remember the failure and wait before retrying.
        const row = { kind: k, payload: have[k]?.payload ?? {}, fetched_at: have[k]?.payload ? have[k].fetched_at : new Date().toISOString(), last_error: msg.slice(0, 300) };
        await admin.from("market_feed").upsert(row);
        have[k] = { ...row, retry_failed: true };
      }
    }));

    const out = Object.fromEntries(KINDS.map((k) => [k, have[k]
      ? { ...have[k].payload, fetched_at: have[k].fetched_at, stale: !!have[k].last_error }
      : { fetched_at: null, stale: true }]));
    return json(out);
  } catch (e) {
    console.error("market-feed failed", e);
    return json({ error: e instanceof Error ? e.message : "Unexpected error" }, 500);
  }
});

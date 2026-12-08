// Dashboard market information: world gold/silver prices, USD→NPR, bullion news
// and jewellery trend articles. Results are cached in public.market_feed so the
// dashboard opens instantly and outside sources are only called when stale.
// Reference only — never used for billing (billing uses metal_rates).
import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { z } from "npm:zod@3";
import { pickAlerts } from "./breaking.ts";
import { carriedPrevClose, withDayChange } from "./spot.ts";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

const KINDS = ["spot", "news", "designs"] as const;
const Body = z.object({ force: z.boolean().optional(), only: z.array(z.enum(KINDS)).min(1).optional() });
type Kind = (typeof KINDS)[number];
const MAX_AGE_MIN: Record<Kind, number> = { spot: 0.75, news: 30, designs: 30 };
const FORCE_MIN_AGE_MIN = 1;
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126 Safari/537.36";

async function get(url: string, accept = "application/json"): Promise<Response> {
  const res = await fetch(url, { headers: { "user-agent": UA, accept }, signal: AbortSignal.timeout(9000) });
  if (!res.ok) throw new Error(`${new URL(url).hostname} answered ${res.status}`);
  return res;
}

const ENT: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
function clean(s: string | undefined, max = 220): string {
  if (!s) return "";
  return s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/<[^>]+>/g, " ")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (m, n) => ENT[n.toLowerCase()] ?? m)
    .replace(/\s+/g, " ").trim().slice(0, max);
}
function httpsUrl(s: string | undefined): string | null {
  // Links are never shortened: a cut-off address opens a broken page.
  const v = clean(s, 2000).replace(/^http:\/\//i, "https://");
  try {
    const u = new URL(v);
    if (u.protocol !== "https:") return null;
    // Bing wraps the article address in a tracking link; use the article itself.
    const inner = /(^|\.)bing\.com$/i.test(u.hostname) ? u.searchParams.get("url") : null;
    if (inner) { const i = new URL(inner.replace(/^http:\/\//i, "https://")); return i.protocol === "https:" ? i.toString() : null; }
    return u.toString();
  } catch { return null; }
}
const tag = (xml: string, name: string) => xml.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, "i"))?.[1];

interface Article { title: string; url: string; source: string; published_at: string | null; image: string | null }

async function rss(url: string, fallbackSource: string): Promise<Article[]> {
  const xml = await (await get(url, "application/rss+xml, application/xml, text/xml")).text();
  const out: Article[] = [];
  for (const m of xml.matchAll(/<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi)) {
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

const NEWS_SKIP = /\b(crypto|token|coin price|nft|bitcoin|casino|slot)\b|\(AU\d+\)|gold rate in india/i;
const METAL = /\b(gold|silver|bullion|precious metals?)\b/i;
// World headlines must be about the market, not a mining company's operations.
const MARKET = /\b(prices?|rates?|market|fed|central banks?|reserves?|rally|record|high|low|demand|etfs?|ounce|imports?|duty|safe[- ]haven|falls?|rises?|gains?|slips?|retreats?|steady|subdued|surges?|plunges?|jumps?|drops?|dollar|inflation)\b/i;
const DESIGN_KEEP = /jewel|gold|silver|diamond|gem|necklace|ring\b|rings\b|earring|bangle|bracelet|pendant|bridal|pearl/i;
const DESIGN_TREND = /\b(trends?|trending|designs?|designers?|collections?|bridal|launch(es)?|unveils?|debuts?|lookbook|styles?)\b/i;
// Crime and human-interest stories mention jewellery but say nothing about designs.
const DESIGN_SKIP = /\b(caught|theft|thief|stolen|steals?|robber(y|s)?|heist|arrest(ed)?|police|scam|fraud|cctv|smuggl\w*|lost|murder|raid)\b/i;
const WATCH = /\bwatch(es)?\b|timepiece/i;

const fresh = (l: Article[], days: number) =>
  l.filter((a) => !a.published_at || Date.now() - new Date(a.published_at).getTime() <= days * 864e5);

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

/** True when the article page actually opens (not missing, not sent back to a home page). */
async function alive(url: string): Promise<boolean> {
  try {
    const res = await fetch(url, { headers: { "user-agent": UA, accept: "text/html,*/*" }, redirect: "follow", signal: AbortSignal.timeout(7000) });
    await res.body?.cancel();
    // These sites turn away automated checks but open normally in a browser.
    if ([401, 403, 429].includes(res.status)) return true;
    if (!res.ok) return false;
    const from = new URL(url), to = new URL(res.url);
    if (from.pathname.length > 1 && to.pathname.replace(/\/+$/, "") === "") return false;
    return true;
  } catch { return false; }
}

/** Checks candidates in order of preference and keeps the first `limit` whose links open. */
async function verified<T extends { url: string }>(cands: T[], limit: number): Promise<T[]> {
  const seen = new Set<string>();
  const pool = cands.filter((a) => !seen.has(a.url) && !!seen.add(a.url)).slice(0, limit * 2 + 2);
  const ok = await Promise.all(pool.map((a) => alive(a.url)));
  return pool.filter((_, i) => ok[i]).slice(0, limit);
}

/** Runs every source; a failing source is skipped, and it only fails when none answered. */
async function gather(ps: Promise<Article[]>[]): Promise<Article[][]> {
  const r = await Promise.allSettled(ps);
  if (r.every((x) => x.status === "rejected")) throw new Error((r[0] as PromiseRejectedResult).reason?.message ?? "No source answered");
  return r.map((x) => (x.status === "fulfilled" ? x.value : []));
}

const gn = (q: string, region: "NP" | "US") =>
  `https://news.google.com/rss/search?q=${encodeURIComponent(q)}&hl=en-${region}&gl=${region}&ceid=${region}:en`;
const bing = (q: string, newest = false) =>
  `https://www.bing.com/news/search?q=${encodeURIComponent(q)}&format=rss${newest ? "&qft=" + encodeURIComponent('sortbydate="1"') : ""}`;

const FETCHERS: Record<Kind, (prev?: any) => Promise<unknown>> = {
  async spot(prev) {
    const now = Date.now();
    // Live spot quote from Swissquote Bank (mid of bid/ask); gold-api.com is the stand-by.
    const live = async (sym: "XAU" | "XAG") => {
      try {
        const j = await (await get(`https://forex-data-feed.swissquote.com/public-quotes/bboquotes/instrument/${sym}/USD`)).json();
        const q = j?.[0]?.spreadProfilePrices?.[0];
        const mid = (Number(q?.bid) + Number(q?.ask)) / 2;
        if (!Number.isFinite(mid) || mid <= 0) throw new Error(`No ${sym} quote`);
        const ts = Number(j?.[0]?.ts);
        return { usd_per_oz: Math.round(mid * 100) / 100, updated_at: ts > 0 ? new Date(ts).toISOString() : new Date(now).toISOString(), source: "Swissquote" };
      } catch {
        const j = await (await get(`https://api.gold-api.com/price/${sym}`)).json();
        const p = Number(j?.price);
        if (!Number.isFinite(p) || p <= 0) throw new Error(`No ${sym} price`);
        return { usd_per_oz: Math.round(p * 100) / 100, updated_at: typeof j?.updatedAt === "string" ? j.updatedAt : null, source: "gold-api.com" };
      }
    };
    // Only needed when no earlier price can serve as the previous close.
    const futuresDayPct = async (ticker: string): Promise<number | null> => {
      try {
        const j = await (await get(`https://query1.finance.yahoo.com/v8/finance/chart/${ticker}?interval=1d&range=1d`)).json();
        const m = j?.chart?.result?.[0]?.meta;
        const last = Number(m?.regularMarketPrice), prevClose = Number(m?.chartPreviousClose);
        return last > 0 && prevClose > 0 ? ((last - prevClose) / prevClose) * 100 : null;
      } catch { return null; }
    };
    const price = async (sym: "XAU" | "XAG", key: "gold" | "silver", futures: string) => {
      const quote = await live(sym);
      const seed = carriedPrevClose(prev?.[key], now) == null ? await futuresDayPct(futures) : null;
      return withDayChange(prev?.[key], quote, now, seed);
    };
    const usdNpr = async () => {
      // Nepal Rastra Bank publishes once a day; ask again at most hourly.
      if (prev?.usd_npr?.checked_at && now - new Date(prev.usd_npr.checked_at).getTime() < 3600_000) return prev.usd_npr;
      const day = (offset: number) => new Date(Date.now() + offset * 864e5).toISOString().slice(0, 10);
      const j = await (await get(`https://www.nrb.org.np/api/forex/v1/rates?page=1&per_page=10&from=${day(-7)}&to=${day(0)}`)).json();
      const days: any[] = j?.data?.payload ?? [];
      days.sort((a, b) => String(b.date).localeCompare(String(a.date)));
      const usable = days.map((d) => {
        const usd = (d.rates ?? []).find((r: any) => r?.currency?.iso3 === "USD");
        return { buy: Number(usd?.buy), sell: Number(usd?.sell), date: String(d.date) };
      }).filter((d) => d.buy > 0 && d.sell > 0);
      if (usable.length) return { ...usable[0], prev_sell: usable[1]?.sell ?? null, checked_at: new Date(now).toISOString() };
      throw new Error("No USD rate from Nepal Rastra Bank");
    };
    const [gold, silver, fx] = await Promise.allSettled([price("XAU", "gold", "GC=F"), price("XAG", "silver", "SI=F"), usdNpr()]);
    const val = <T>(r: PromiseSettledResult<T>) => (r.status === "fulfilled" ? r.value : null);
    if (!val(gold) && !val(silver) && !val(fx)) throw new Error("No price source answered");
    // A source that fails this minute keeps its last figure rather than blanking the line.
    return { gold: val(gold) ?? prev?.gold ?? null, silver: val(silver) ?? prev?.silver ?? null, usd_npr: val(fx) ?? prev?.usd_npr ?? null };
  },
  async news() {
    const [npBing, npLocal, npGoogle, mGold, mSilver, et, hbl, wBing] = await gather([
      rss(bing("Nepal gold silver price tola", true), "Bing News"),
      rss("https://myrepublica.nagariknetwork.com/feeds", "myRepublica"),
      rss(gn("Nepal gold silver price when:5d", "NP"), "Google News"),
      rss("https://www.mining.com/commodity/gold/feed/", "MINING.COM"),
      rss("https://www.mining.com/commodity/silver/feed/", "MINING.COM"),
      rss("https://economictimes.indiatimes.com/markets/commodities/rssfeeds/1808152121.cms", "Economic Times"),
      rss("https://www.thehindubusinessline.com/markets/gold/feeder/default.rss", "BusinessLine"),
      rss(bing("gold silver bullion price market", true), "Bing News"),
    ]);
    const ok = (l: Article[]) => l.filter((a) => METAL.test(a.title) && !NEWS_SKIP.test(a.title));
    // Nepal: publisher links first; Google News only fills gaps (its links cannot be checked as closely).
    const nepal = [...pickLatest([fresh(ok(npBing), 5), fresh(ok(npLocal), 5)], 6), ...pickLatest([fresh(ok(npGoogle), 5)], 4)];
    const worldAll = [mGold, mSilver, et, hbl, wBing].map((l) => fresh(ok(l), 3));
    const world = pickLatest(worldAll.map((l) => l.filter((a) => MARKET.test(a.title))), 8);
    const alertPool = [npBing, npLocal, mGold, mSilver, et, hbl, wBing].flat().filter((a) => !NEWS_SKIP.test(a.title));
    const [nepalOk, worldOk, alerts] = await Promise.all([
      verified(nepal, 3), verified(world, 3), verified(pickAlerts(alertPool, Date.now()), 2),
    ]);
    const items = [...nepalOk, ...worldOk];
    if (!items.length) throw new Error("No headlines with working links found");
    return { items: items.map((a) => ({ ...a, image: null })), alerts };
  },
  async designs() {
    const lists = await gather([
      rss("https://www.instoremag.com/feed/", "INSTORE"),
      rss("https://jewelleryfocus.co.uk/feed", "Jewellery Focus"),
      rss("https://www.retail-jeweller.com/feed/", "Retail Jeweller"),
      rss("https://www.thejewelleryeditor.com/feed/", "The Jewellery Editor"),
      rss(bing("jewellery design trends", true), "Bing News"),
      rss(bing("gold jewellery collection new designs", true), "Bing News"),
    ]);
    const ok = lists.map((l) => fresh(l, 45).filter((a) => DESIGN_KEEP.test(a.title) && !WATCH.test(a.title) && !DESIGN_SKIP.test(a.title)));
    // Articles about designs, trends and collections come before general trade news.
    const cands = [
      ...pickLatest(ok.map((l) => l.filter((a) => DESIGN_TREND.test(a.title))), 10),
      ...pickLatest(ok.map((l) => l.filter((a) => !DESIGN_TREND.test(a.title))), 4),
    ];
    const items = await verified(cands, 6);
    if (!items.length) throw new Error("No articles with working links found");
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
    const wanted = parsed.data.only ?? KINDS;
    const stale = wanted.filter((k) => ageMin(k) > (force ? FORCE_MIN_AGE_MIN : MAX_AGE_MIN[k]) || (!force && have[k]?.last_error && ageMin(k) > 15));

    await Promise.all(stale.map(async (k) => {
      try {
        const payload = await FETCHERS[k](have[k]?.payload);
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

    const out = Object.fromEntries(wanted.map((k) => [k, have[k]
      ? { ...have[k].payload, fetched_at: have[k].fetched_at, stale: !!have[k].last_error }
      : { fetched_at: null, stale: true }]));
    return json(out);
  } catch (e) {
    console.error("market-feed failed", e);
    return json({ error: e instanceof Error ? e.message : "Unexpected error" }, 500);
  }
});

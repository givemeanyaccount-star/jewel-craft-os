import { ReactNode, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { BellRing, ChevronDown, ExternalLink, RefreshCw, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { usePermission } from "@/hooks/usePermission";
import { cn } from "@/lib/utils";

export interface MarketArticle { title: string; url: string; source: string; published_at: string | null; image: string | null }
export interface MarketAlert { title: string; url: string; source: string; published_at: string | null; reason: string }
export interface SpotQuote { usd_per_oz: number; updated_at?: string | null; source?: string; change?: number | null; change_pct?: number | null }
interface Block { fetched_at: string | null; stale: boolean }
export interface MarketFeed {
  spot: Block & {
    gold?: SpotQuote | null;
    silver?: SpotQuote | null;
    usd_npr?: { buy: number; sell: number; date: string; prev_sell?: number | null } | null;
  };
  news: Block & { items?: MarketArticle[]; alerts?: MarketAlert[] };
  designs: Block & { items?: MarketArticle[] };
}

const KEY = ["market-feed"];
const OZ_GRAMS = 31.1035;
const TOLA_GRAMS = 11.6638;

async function loadFeed(force = false, only?: ("spot" | "news" | "designs")[]): Promise<MarketFeed> {
  const { data, error } = await supabase.functions.invoke("market-feed", { body: only ? { force, only } : { force } });
  if (error) throw error;
  return data as MarketFeed;
}

/** Cached market information; refetches quietly every 15 minutes while the dashboard is open (news and designs renew every 30). */
export function useMarketFeed() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: KEY, queryFn: () => loadFeed(), staleTime: 5 * 60_000, refetchInterval: 15 * 60_000, retry: 1 });
  const [refreshing, setRefreshing] = useState(false);
  const refresh = async () => {
    setRefreshing(true);
    try { qc.setQueryData(KEY, await loadFeed(true)); } catch { /* keep what is shown */ } finally { setRefreshing(false); }
  };
  return { feed: q.data, loading: q.isLoading, failed: q.isError, refresh, refreshing };
}
/** Live world prices only, renewed every minute while the app is open and in view. */
export function useLiveSpot() {
  const q = useQuery({ queryKey: ["market-spot"], queryFn: () => loadFeed(false, ["spot"]), staleTime: 30_000, refetchInterval: 60_000, retry: 1 });
  return q.data?.spot;
}
export type MarketFeedState = ReturnType<typeof useMarketFeed>;

/** "5 min ago", "3 h ago", "2 d ago". */
export function timeAgo(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return "";
  const mins = Math.max(0, Math.round((now - new Date(iso).getTime()) / 60000));
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  if (mins < 60 * 24) return `${Math.round(mins / 60)} h ago`;
  return `${Math.round(mins / 1440)} d ago`;
}

/** World price converted to rupees per tola (before duty and local premium). */
export function worldPerTolaNpr(usdPerOz: number | null | undefined, usdNpr: number | null | undefined): number | null {
  if (!usdPerOz || !usdNpr) return null;
  return Math.round((usdPerOz / OZ_GRAMS) * TOLA_GRAMS * usdNpr);
}

const usd = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const rs = (n: number) => `Rs ${n.toLocaleString("en-IN")}`;

function useCollapsed(id: string) {
  const key = `jm.dash.collapsed.${id}`;
  const [collapsed, setCollapsed] = useState(() => { try { return localStorage.getItem(key) === "1"; } catch { return false; } });
  const toggle = () => setCollapsed((c) => { try { localStorage.setItem(key, c ? "0" : "1"); } catch { /* ignore */ } return !c; });
  return { collapsed, toggle };
}

function Panel({ id, title, state, block, children }: { id: string; title: string; state: MarketFeedState; block?: Block; children: ReactNode }) {
  const { collapsed, toggle } = useCollapsed(id);
  const { hasPermission } = usePermission();
  const note = state.failed || block?.stale ? "Could not update" : block?.fetched_at ? `Updated ${timeAgo(block.fetched_at)}` : "";
  return (
    <section aria-label={title} className="flex h-full flex-col rounded-lg border bg-card">
      <div className="flex items-center gap-2 border-b px-4 py-2">
        <button type="button" onClick={toggle} aria-expanded={!collapsed} className="flex flex-1 items-center gap-1.5 text-left text-sm font-semibold">
          <ChevronDown className={cn("h-3.5 w-3.5 text-muted-foreground transition-transform", collapsed && "-rotate-90")} />
          {title}
        </button>
        <span className="text-[11px] text-muted-foreground">{note}</span>
        {hasPermission("metal_rate_manage") && (
          <button type="button" onClick={state.refresh} disabled={state.refreshing} aria-label={`Refresh ${title.toLowerCase()}`}
            className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-50">
            <RefreshCw className={cn("h-3.5 w-3.5", state.refreshing && "animate-spin")} />
          </button>
        )}
      </div>
      {!collapsed && <div className="flex-1">{children}</div>}
    </section>
  );
}

const Empty = ({ loading }: { loading: boolean }) => (
  <p className="px-4 py-3 text-sm text-muted-foreground">{loading ? "Loading…" : "Nothing to show right now."}</p>
);

export function WorldRates({ state }: { state: MarketFeedState }) {
  const s = state.feed?.spot;
  const fx = s?.usd_npr?.sell ?? null;
  const cells: { label: string; value: string; sub?: string }[] = [
    { label: "World gold", value: s?.gold ? usd(s.gold.usd_per_oz) : "—", sub: (() => { const v = worldPerTolaNpr(s?.gold?.usd_per_oz, fx); return v ? `≈ ${rs(v)} / tola` : "per ounce"; })() },
    { label: "World silver", value: s?.silver ? usd(s.silver.usd_per_oz) : "—", sub: (() => { const v = worldPerTolaNpr(s?.silver?.usd_per_oz, fx); return v ? `≈ ${rs(v)} / tola` : "per ounce"; })() },
    { label: "US dollar", value: s?.usd_npr ? `Rs ${s.usd_npr.sell.toFixed(2)}` : "—", sub: s?.usd_npr ? `Buy ${s.usd_npr.buy.toFixed(2)} · NRB ${s.usd_npr.date}` : "Nepal Rastra Bank" },
  ];
  return (
    <Panel id="world" title="World prices" state={state} block={s}>
      <div className="grid grid-cols-1 divide-y sm:grid-cols-3 sm:divide-x sm:divide-y-0">
        {cells.map((c) => (
          <div key={c.label} className="px-4 py-2.5">
            <div className="text-[11px] uppercase tracking-wide text-muted-foreground">{c.label}</div>
            <div className="text-base font-semibold tabular-nums">{c.value}</div>
            <div className="text-xs text-muted-foreground">{c.sub}</div>
          </div>
        ))}
      </div>
      <p className="border-t px-4 py-1.5 text-[11px] text-muted-foreground">
        For reference only, before duty and local premium. Bills always use your Nepal rate.
      </p>
    </Panel>
  );
}

export function MarketNews({ state }: { state: MarketFeedState }) {
  const items = state.feed?.news?.items ?? [];
  return (
    <Panel id="news" title="Market news" state={state} block={state.feed?.news}>
      {items.length === 0 ? <Empty loading={state.loading} /> : (
        <ul className="divide-y">
          {items.map((a) => (
            <li key={a.url}>
              <a href={a.url} target="_blank" rel="noopener noreferrer" className="group flex items-start gap-2 px-4 py-2 hover:bg-muted/50">
                <div className="min-w-0 flex-1">
                  <div className="line-clamp-2 text-sm leading-snug">{a.title}</div>
                  <div className="mt-0.5 truncate text-[11px] text-muted-foreground">{a.source}{a.published_at ? ` · ${timeAgo(a.published_at)}` : ""}</div>
                </div>
                <ExternalLink className="mt-1 h-3 w-3 shrink-0 text-muted-foreground opacity-0 group-hover:opacity-100" />
              </a>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function Thumb({ src }: { src: string | null }) {
  const [bad, setBad] = useState(false);
  if (!src || bad) return null;
  return <img src={src} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setBad(true)}
    className="h-12 w-12 shrink-0 rounded-md border object-cover opacity-90" />;
}

export function TrendingDesigns({ state }: { state: MarketFeedState }) {
  const items = state.feed?.designs?.items ?? [];
  return (
    <Panel id="designs" title="Trending designs" state={state} block={state.feed?.designs}>
      {items.length === 0 ? <Empty loading={state.loading} /> : (
        <ul className="divide-y">
          {items.map((a) => (
            <li key={a.url}>
              <a href={a.url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-3 px-4 py-2 hover:bg-muted/50">
                <Thumb src={a.image} />
                <div className="min-w-0 flex-1">
                  <div className="line-clamp-2 text-sm leading-snug">{a.title}</div>
                  <div className="mt-0.5 truncate text-[11px] text-muted-foreground">{a.source}{a.published_at ? ` · ${timeAgo(a.published_at)}` : ""}</div>
                </div>
              </a>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

const DISMISSED_KEY = "jm.dash.alerts.dismissed";
const readDismissed = (): string[] => { try { return JSON.parse(localStorage.getItem(DISMISSED_KEY) ?? "[]"); } catch { return []; } };

/** Quiet strip for big news that can move bullion prices; each alert can be dismissed on this device. */
export function MarketAlerts({ state }: { state: MarketFeedState }) {
  const [dismissed, setDismissed] = useState<string[]>(readDismissed);
  const alerts = (state.feed?.news?.alerts ?? []).filter((a) => !dismissed.includes(a.url));
  if (!alerts.length) return null;
  const dismiss = (url: string) => setDismissed((d) => {
    const next = [...d, url].slice(-30);
    try { localStorage.setItem(DISMISSED_KEY, JSON.stringify(next)); } catch { /* ignore */ }
    return next;
  });
  return (
    <section aria-label="Market alerts" className="divide-y rounded-lg border border-l-4 border-l-accent bg-card">
      {alerts.map((a) => (
        <div key={a.url} className="flex items-start gap-3 px-4 py-2.5">
          <BellRing className="mt-0.5 h-4 w-4 shrink-0 text-accent" aria-hidden />
          <a href={a.url} target="_blank" rel="noopener noreferrer" className="min-w-0 flex-1 hover:underline">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Market alert · {a.reason}</div>
            <div className="text-sm font-medium leading-snug">{a.title}</div>
            <div className="mt-0.5 truncate text-[11px] text-muted-foreground">{a.source}{a.published_at ? ` · ${timeAgo(a.published_at)}` : ""}</div>
          </a>
          <button type="button" onClick={() => dismiss(a.url)} aria-label="Dismiss alert"
            className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
    </section>
  );
}

import { TrendingDown, TrendingUp, Minus } from "lucide-react";
import { useLiveSpot, worldPerTolaNpr } from "@/components/dashboard/MarketPanels";
import { cn } from "@/lib/utils";

interface Item { label: string; value: string; change?: number | null; pct?: number | null; note?: string }

const usd = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const signed = (n: number, digits = 2) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n).toLocaleString("en-IN", { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;

function Move({ change, pct }: { change?: number | null; pct?: number | null }) {
  if (change == null) return null;
  const dir = change > 0 ? "up" : change < 0 ? "down" : "flat";
  const Icon = dir === "up" ? TrendingUp : dir === "down" ? TrendingDown : Minus;
  return (
    <span className={cn("inline-flex items-center gap-1 font-medium tabular-nums",
      dir === "up" && "text-[hsl(var(--success))]", dir === "down" && "text-destructive", dir === "flat" && "text-muted-foreground")}>
      <Icon className="h-3.5 w-3.5" aria-hidden />
      <span className="sr-only">{dir === "up" ? "up" : dir === "down" ? "down" : "unchanged"}</span>
      {signed(change)}{pct != null ? ` (${signed(pct)}%)` : ""}
    </span>
  );
}

/** Scrolling line of live world gold and silver prices with the day's movement. Reference only, never used for bills. */
export function LiveTicker({ className }: { className?: string }) {
  const s = useLiveSpot();
  if (!s || (!s.gold && !s.silver)) return null;
  const fx = s.usd_npr?.sell ?? null;
  const tola = (q: typeof s.gold) => {
    const now = worldPerTolaNpr(q?.usd_per_oz, fx);
    if (!q || !now) return null;
    const before = q.change != null ? worldPerTolaNpr(q.usd_per_oz - q.change, fx) : null;
    return { now, change: before != null ? now - before : null };
  };
  const items: Item[] = [];
  for (const [name, q] of [["Gold", s.gold], ["Silver", s.silver]] as const) {
    if (!q) continue;
    items.push({ label: `World ${name.toLowerCase()}`, value: `${usd(q.usd_per_oz)} / oz`, change: q.change, pct: q.change_pct });
    const t = tola(q);
    if (t) items.push({ label: `${name} ≈`, value: `Rs ${t.now.toLocaleString("en-IN")} / tola`, change: t.change, note: "before duty" });
  }
  if (s.usd_npr) {
    const ch = s.usd_npr.prev_sell ? Math.round((s.usd_npr.sell - s.usd_npr.prev_sell) * 100) / 100 : null;
    items.push({ label: "US dollar", value: `Rs ${s.usd_npr.sell.toFixed(2)}`, change: ch, note: "NRB" });
  }
  const at = s.gold?.updated_at ?? s.silver?.updated_at ?? s.fetched_at;
  const ageMin = at ? (Date.now() - new Date(at).getTime()) / 60000 : Infinity;
  const time = at ? new Date(at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "";

  const Row = ({ hidden }: { hidden?: boolean }) => (
    <div className="flex shrink-0 items-center" aria-hidden={hidden || undefined}>
      {items.map((it) => (
        <span key={it.label} className="flex items-center gap-1.5 whitespace-nowrap border-r px-4">
          <span className="text-muted-foreground">{it.label}</span>
          <strong className="font-semibold tabular-nums">{it.value}</strong>
          <Move change={it.change} pct={it.pct} />
          {it.note && <span className="text-[10px] text-muted-foreground">{it.note}</span>}
        </span>
      ))}
      <span className="whitespace-nowrap px-4 text-muted-foreground">
        {ageMin > 10 ? "Delayed" : "Live"}{time ? ` · ${time}` : ""}{s.gold?.source ? ` · ${s.gold.source}` : ""} · movement since previous close
      </span>
    </div>
  );

  return (
    <div role="region" aria-label="Live world prices" className={cn("ticker overflow-hidden border-b bg-muted/30 py-1 text-xs", className)}>
      <div className="ticker-track">
        <Row />
        <Row hidden />
      </div>
    </div>
  );
}

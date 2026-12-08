import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Minus, Plus } from "lucide-react";
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { npr } from "@/lib/format";
import { todayIsoDate } from "@/components/DailyRateDialog";
import { cn } from "@/lib/utils";
import {
  RATE_RANGES,
  addDays,
  buildRateSeries,
  parseRateRange,
  rateStats,
  recordedDays,
  stepRateRange,
  type RatePoint,
  type RateRow,
  type RateStats,
} from "@/lib/rateTrend";
import { ChartTooltipRow, ChartTooltipShell, formatFullDate } from "./ChartTooltip";

const GOLD = "hsl(var(--primary))";
const SILVER = "hsl(var(--accent))";
const MUTED = "hsl(var(--muted-foreground))";
const PARAM = "rates";

type Unit = "tola" | "10g";

interface PublishedRow {
  rate_date: string;
  gold_per_tola: number | null;
  gold_per_10g: number | null;
  silver_per_tola: number | null;
  silver_per_10g: number | null;
}

/** Daily rates exactly as FENEGOSIDA published them (per tola and per 10 g). */
async function loadRates(days: number, today: string) {
  // A little extra before the period so its first days can show the rate then in force.
  const from = addDays(today, -(days + 20));
  const { data, error } = await supabase.functions.invoke("rate-history", { body: { from } });
  if (error) throw error;
  return data as { rows: PublishedRow[]; stale: boolean };
}

function points(rows: PublishedRow[] | undefined, key: keyof PublishedRow): RatePoint[] {
  return (rows ?? []).filter((r) => Number(r[key]) > 0).map((r) => ({ date: String(r.rate_date).slice(0, 10), rate: Number(r[key]) }));
}

const shortDate = (key: string, withWeekday: boolean) =>
  new Date(`${key}T00:00:00`).toLocaleDateString(undefined, withWeekday ? { weekday: "short" } : { day: "numeric", month: "short" });

export function RateTrendChart() {
  const [params, setParams] = useSearchParams();
  const range = parseRateRange(params.get(PARAM));
  const { days, label } = RATE_RANGES.find((r) => r.key === range)!;
  const [unit, setUnit] = useState<Unit>("tola");
  const [show, setShow] = useState({ gold: true, silver: true });
  const [showAvg, setShowAvg] = useState(false);
  const today = todayIsoDate();

  const setRange = (key: string) =>
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set(PARAM, key);
      return next;
    }, { replace: true });

  const { data, isLoading, isError } = useQuery({
    queryKey: ["rate-trend", days, today],
    queryFn: () => loadRates(days, today),
    staleTime: 5 * 60 * 1000,
    placeholderData: (prev) => prev,
  });

  const gold = useMemo(() => points(data?.rows, unit === "tola" ? "gold_per_tola" : "gold_per_10g"), [data, unit]);
  const silver = useMemo(() => points(data?.rows, unit === "tola" ? "silver_per_tola" : "silver_per_10g"), [data, unit]);
  const rows = useMemo(() => buildRateSeries(gold, silver, days, today), [gold, silver, days, today]);
  const goldStats = useMemo(() => rateStats(rows, "gold"), [rows]);
  const silverStats = useMemo(() => rateStats(rows, "silver"), [rows]);
  const saved = Math.max(recordedDays(gold, days, today), recordedDays(silver, days, today));
  const hasData = !!goldStats || !!silverStats;

  // Values are already in the chosen unit, as published.
  const conv = (v: number) => v;
  const unitLabel = unit === "tola" ? "tola" : "10 g";
  const idx = RATE_RANGES.findIndex((r) => r.key === range);

  const toggle = (metal: "gold" | "silver") =>
    setShow((s) => {
      const next = { ...s, [metal]: !s[metal] };
      return next.gold || next.silver ? next : s; // keep at least one line
    });

  const chip = (active: boolean) =>
    cn(
      "rounded-md border px-2 py-1 text-[11px] font-medium transition-colors",
      active ? "border-border bg-muted text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
    );

  return (
    <Card className="min-w-0">
      <CardHeader className="space-y-3 pb-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="text-sm font-semibold uppercase tracking-[0.14em] text-muted-foreground">
            Rate trend · {label.toLowerCase()}
          </CardTitle>
          <div className="flex items-center gap-1" role="group" aria-label="Chart period">
            <Button
              variant="ghost" size="icon" className="h-7 w-7"
              aria-label="Shorter period" disabled={idx === 0}
              onClick={() => setRange(stepRateRange(range, -1))}
            >
              <Minus className="h-3.5 w-3.5" />
            </Button>
            {RATE_RANGES.map((r) => (
              <button key={r.key} type="button" aria-pressed={r.key === range} title={r.label} className={chip(r.key === range)} onClick={() => setRange(r.key)}>
                {r.key}
              </button>
            ))}
            <Button
              variant="ghost" size="icon" className="h-7 w-7"
              aria-label="Longer period" disabled={idx === RATE_RANGES.length - 1}
              onClick={() => setRange(stepRateRange(range, 1))}
            >
              <Plus className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <div className="flex items-center gap-1">
            <button type="button" aria-pressed={show.gold} className={chip(show.gold)} onClick={() => toggle("gold")}>
              <span className="mr-1.5 inline-block h-2 w-2 rounded-sm" style={{ background: GOLD, opacity: show.gold ? 1 : 0.35 }} />
              Fine gold
            </button>
            <button type="button" aria-pressed={show.silver} className={chip(show.silver)} onClick={() => toggle("silver")}>
              <span className="mr-1.5 inline-block h-2 w-2 rounded-sm" style={{ background: SILVER, opacity: show.silver ? 1 : 0.35 }} />
              Silver
            </button>
            <button type="button" aria-pressed={showAvg} className={chip(showAvg)} onClick={() => setShowAvg((v) => !v)}>
              Average line
            </button>
          </div>
          <div className="flex items-center gap-1" role="group" aria-label="Price unit">
            <button type="button" aria-pressed={unit === "tola"} className={chip(unit === "tola")} onClick={() => setUnit("tola")}>Per tola</button>
            <button type="button" aria-pressed={unit === "10g"} className={chip(unit === "10g")} onClick={() => setUnit("10g")}>Per 10 g</button>
          </div>
        </div>
      </CardHeader>
      <CardContent className="pt-2">
        <div className="h-[240px]">
          {hasData ? (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                <XAxis
                  dataKey="date"
                  tickLine={false}
                  axisLine={false}
                  minTickGap={28}
                  tick={{ fontSize: 11, fill: MUTED }}
                  tickFormatter={(v: string) => shortDate(v, days <= 7)}
                />
                <YAxis
                  yAxisId="gold" hide={!show.gold}
                  tickLine={false} axisLine={false} width={54}
                  domain={["auto", "auto"]}
                  tick={{ fontSize: 10, fill: MUTED }}
                  tickFormatter={(v: number) => (conv(v) / 1000).toFixed(conv(v) >= 100000 ? 0 : 1) + "k"}
                />
                <YAxis
                  yAxisId="silver" orientation="right" hide={!show.silver}
                  tickLine={false} axisLine={false} width={48}
                  domain={["auto", "auto"]}
                  tick={{ fontSize: 10, fill: MUTED }}
                  tickFormatter={(v: number) => Math.round(conv(v)).toString()}
                />
                <Tooltip
                  cursor={{ stroke: "hsl(var(--border))", strokeWidth: 1 }}
                  wrapperStyle={{ outline: "none" }}
                  isAnimationActive={false}
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null;
                    const row = payload[0].payload as RateRow;
                    const vsStart = (v: number, s: RateStats | null) => {
                      if (!s || !s.first) return "";
                      const pct = ((v - s.first) / s.first) * 100;
                      return `${pct >= 0 ? "+" : ""}${pct.toFixed(2)}% since start`;
                    };
                    return (
                      <ChartTooltipShell title={formatFullDate(row.date)}>
                        {show.gold && row.gold != null && (
                          <>
                            <ChartTooltipRow color={GOLD} label="Fine gold" value={`${npr(conv(row.gold))} / ${unitLabel}`} />
                            <ChartTooltipRow label="" value={vsStart(row.gold, goldStats)} muted />
                          </>
                        )}
                        {show.silver && row.silver != null && (
                          <>
                            <ChartTooltipRow color={SILVER} label="Silver" value={`${npr(conv(row.silver))} / ${unitLabel}`} />
                            <ChartTooltipRow label="" value={vsStart(row.silver, silverStats)} muted />
                          </>
                        )}
                      </ChartTooltipShell>
                    );
                  }}
                />
                {showAvg && show.gold && goldStats && (
                  <ReferenceLine yAxisId="gold" y={goldStats.average} stroke={GOLD} strokeDasharray="4 4" strokeOpacity={0.6} />
                )}
                {showAvg && show.silver && silverStats && (
                  <ReferenceLine yAxisId="silver" y={silverStats.average} stroke={SILVER} strokeDasharray="4 4" strokeOpacity={0.6} />
                )}
                <Line
                  yAxisId="gold" type="monotone" dataKey="gold" hide={!show.gold}
                  stroke={GOLD} strokeWidth={2}
                  dot={days <= 7 ? { r: 2, fill: GOLD } : false} activeDot={{ r: 4 }}
                  connectNulls isAnimationActive={false}
                />
                <Line
                  yAxisId="silver" type="monotone" dataKey="silver" hide={!show.silver}
                  stroke={SILVER} strokeWidth={2}
                  dot={days <= 7 ? { r: 2, fill: SILVER } : false} activeDot={{ r: 4 }}
                  connectNulls isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          ) : (
            <div className="flex h-full items-center justify-center text-center text-sm text-muted-foreground">
              {isLoading ? "Loading rates…" : isError ? "Could not load rate history. Please try again." : "No published rates found for this period."}
            </div>
          )}
        </div>

        {hasData && (
          <div className="mt-3 overflow-x-auto border-t border-border pt-3">
            <table className="w-full min-w-[600px] whitespace-nowrap text-xs" aria-label="Rate summary for the period">
              <thead>
                <tr className="text-left text-[10px] uppercase tracking-wider text-muted-foreground">
                  <th className="pb-1.5 font-medium">रू per {unitLabel}</th>
                  <th className="pb-1.5 text-right font-medium">Now</th>
                  <th className="pb-1.5 text-right font-medium">Change</th>
                  <th className="pb-1.5 text-right font-medium">Highest</th>
                  <th className="pb-1.5 text-right font-medium">Lowest</th>
                  <th className="pb-1.5 text-right font-medium">Average</th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {([["Fine gold", goldStats, show.gold], ["Silver", silverStats, show.silver]] as const).map(([name, s, visible]) =>
                  s && visible ? (
                    <tr key={name} className="border-t border-border/60">
                      <td className="py-1.5 pr-3 font-medium">{name}</td>
                      <td className="py-1.5 text-right font-medium">{npr(conv(s.last), { withSymbol: false })}</td>
                      <td className={cn("py-1.5 text-right", s.change < 0 ? "text-destructive" : "text-foreground")}>
                        {s.change === 0 ? "No change" : (
                          <>
                            {s.change > 0 ? "▲" : "▼"} {npr(Math.abs(conv(s.change)), { withSymbol: false })}
                            <span className="ml-1 text-muted-foreground">({s.changePct >= 0 ? "+" : ""}{s.changePct.toFixed(2)}%)</span>
                          </>
                        )}
                      </td>
                      <td className="py-1.5 text-right">
                        {npr(conv(s.high), { withSymbol: false })}
                        <span className="ml-1 text-muted-foreground">{shortDate(s.highDate, false)}</span>
                      </td>
                      <td className="py-1.5 text-right">
                        {npr(conv(s.low), { withSymbol: false })}
                        <span className="ml-1 text-muted-foreground">{shortDate(s.lowDate, false)}</span>
                      </td>
                      <td className="py-1.5 text-right">{npr(conv(s.average), { withSymbol: false })}</td>
                    </tr>
                  ) : null,
                )}
              </tbody>
            </table>
            <p className="mt-2 text-[11px] text-muted-foreground">
              Source: FENEGOSIDA published rates · published on {saved} of {days} days; other days show the last published rate.
              {data?.stale ? " Could not reach FENEGOSIDA just now, so the latest days may be missing." : ""}
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

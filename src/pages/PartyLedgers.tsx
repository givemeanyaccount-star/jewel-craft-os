import { useMemo } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { AppLayout } from "@/components/AppLayout";
import { StatStrip } from "@/components/StatStrip";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { useCashEntries, useParties, usePartyPurchases } from "@/hooks/useCashBook";
import { usePermission } from "@/hooks/usePermission";
import { partyBalances } from "@/lib/cashBook";
import { npr } from "@/lib/format";
import { ChevronRight, Search } from "lucide-react";

export default function PartyLedgers() {
  const { hasPermission } = usePermission();
  const canView = hasPermission("cashbook_view") || hasPermission("cashbook_manage");
  const [searchParams, setSearchParams] = useSearchParams();
  const q = searchParams.get("q") ?? "";
  const dueOnly = searchParams.get("due") === "1";
  const parties = useParties();
  const purchases = usePartyPurchases();
  const entries = useCashEntries();

  function setParam(key: string, value: string) {
    setSearchParams((prev) => {
      const params = new URLSearchParams(prev);
      if (!value) params.delete(key); else params.set(key, value);
      return params;
    }, { replace: true });
  }

  const balances = useMemo(() => partyBalances(parties.data ?? [], purchases.data ?? [], entries.data ?? [])
    .sort((a, b) => b.due - a.due || a.party.name.localeCompare(b.party.name)), [parties.data, purchases.data, entries.data]);
  const needle = q.trim().toLowerCase();
  const shown = balances.filter((row) => (!dueOnly || row.due > 0.004)
    && (!needle || row.party.name.toLowerCase().includes(needle) || (row.party.phone ?? "").includes(needle)));
  const totalDue = balances.reduce((sum, row) => sum + Math.max(0, row.due), 0);
  const failure = (parties.error ?? purchases.error ?? entries.error) as Error | null;

  if (!canView) {
    return <AppLayout title="Party Ledgers"><Alert><AlertTitle>No access</AlertTitle><AlertDescription>Ask an admin to allow the cash book for your role.</AlertDescription></Alert></AppLayout>;
  }

  return (
    <AppLayout title="Party Ledgers" actions={hasPermission("supplier_manage")
      ? <Button size="sm" variant="outline" asChild><Link to="/suppliers">Add or edit parties</Link></Button> : undefined}>
      <StatStrip items={[
        { label: "Parties", value: String(balances.length) },
        { label: "Total purchased", value: npr(balances.reduce((sum, row) => sum + row.billed, 0)) },
        { label: "Total paid", value: npr(balances.reduce((sum, row) => sum + row.paid, 0)) },
        { label: "Total due to parties", value: npr(totalDue), sub: `${balances.filter((row) => row.due > 0.004).length} with dues` },
      ]} />

      <div className="mb-3 flex flex-wrap items-center gap-3">
        <div className="relative min-w-[220px] flex-1">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input className="pl-8" placeholder="Search party or phone…" value={q} onChange={(e) => setParam("q", e.target.value)} />
        </div>
        <div className="flex items-center gap-2">
          <Switch id="due-only" checked={dueOnly} onCheckedChange={(checked) => setParam("due", checked ? "1" : "")} />
          <Label htmlFor="due-only">With dues only</Label>
        </div>
      </div>

      {failure && <Alert variant="destructive" className="mb-3"><AlertTitle>Could not load party ledgers</AlertTitle><AlertDescription>{failure.message}</AlertDescription></Alert>}

      <Card>
        <CardContent className="p-0">
          {parties.isLoading ? <p className="p-4 text-sm text-muted-foreground">Loading…</p>
            : shown.length === 0 ? (
              <p className="p-4 text-sm text-muted-foreground">
                {balances.length === 0 ? "No parties yet. Add the people you buy gold, items and stones from under Suppliers." : "No party matches."}
              </p>
            ) : (
            <div className="divide-y">
              {shown.map(({ party, billed, paid, due }) => (
                <Link key={party.id} to={`/cash-book/parties/${party.id}`} className="flex items-center justify-between gap-3 px-3 py-2.5 text-sm hover:bg-accent/50">
                  <div className="min-w-0">
                    <div className="truncate font-medium">{party.name}</div>
                    <div className="truncate text-xs text-muted-foreground">{[party.contact_person, party.phone, party.city].filter(Boolean).join(" · ") || "—"}</div>
                  </div>
                  <div className="flex shrink-0 items-center gap-4 text-xs tabular-nums">
                    <span className="hidden sm:inline">Purchased {npr(billed)}</span>
                    <span className="hidden sm:inline">Paid {npr(paid)}</span>
                    <span className={`text-sm font-semibold ${due > 0.004 ? "text-destructive" : ""}`}>
                      {due < -0.004 ? `Advance ${npr(-due)}` : `Due ${npr(due)}`}
                    </span>
                    <ChevronRight className="h-4 w-4 text-muted-foreground" />
                  </div>
                </Link>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </AppLayout>
  );
}

import { useRef } from "react";
import { NumberField } from "@/components/ui/number-field";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { makingBasisOptions, makingDisplayValue, makingStoredValue } from "@/lib/makingCharges";

/** Two silver choices with per-tola entry and canonical per-gram storage. */
export function MakingChargeFields({ metal, value, basis, onChange, compact = false, large = false, fixedBasis = "fixed" }: {
  metal?: string; value: number; basis: string;
  onChange: (value: number, basis: string) => void;
  compact?: boolean; large?: boolean; fixedBasis?: string;
}) {
  const typed = useRef<{ value: number; shown: number; basis: string; metal?: string } | null>(null);
  const t = typed.current;
  const shown = t && t.value === value && t.basis === basis && t.metal === metal
    ? t.shown : makingDisplayValue(value, basis, metal);
  const legacySilver = metal === "silver" && basis === "percentage";
  return <div className="min-w-0 space-y-1">
    <div className="flex min-w-0 gap-1">
      <NumberField aria-label="Making charge value" value={shown} disabled={legacySilver}
        className={compact ? "h-8 w-20 text-right" : large ? "h-11 min-w-0 flex-1 text-right text-base" : "min-w-0 flex-1 text-right"}
        onChange={(amount) => {
          const canonical = makingStoredValue(amount, basis, metal);
          typed.current = { value: canonical, shown: amount, basis, metal };
          onChange(canonical, basis);
        }} />
      <Select value={basis} onValueChange={(next) => {
        const amount = metal === "silver" ? makingStoredValue(shown, next, metal) : value;
        typed.current = { value: amount, shown, basis: next, metal };
        onChange(amount, next);
      }}>
        <SelectTrigger aria-label="Making charge basis"
          className={compact ? "h-8 w-[86px] text-[11px]" : large ? "h-11 w-28 shrink-0" : "w-28 shrink-0"}>
          <SelectValue>{legacySilver ? "Legacy %" : basis === "per_gram" ? (metal === "silver" ? "Per tola" : "Per gram") : basis === "percentage" ? "Percent" : "Fixed"}</SelectValue>
        </SelectTrigger>
        <SelectContent>{makingBasisOptions(metal, fixedBasis).map((option) =>
          <SelectItem key={option} value={option}>{option === "per_gram" ? (metal === "silver" ? "Per tola" : "Per gram") : option === "percentage" ? "Percent" : "Fixed"}</SelectItem>)}</SelectContent>
      </Select>
    </div>
    {legacySilver && <p className="text-[10px] text-muted-foreground">Existing percentage kept. Choose Per tola or Fixed to change it.</p>}
  </div>;
}
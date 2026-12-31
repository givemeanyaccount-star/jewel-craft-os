import { ratePerGramFromTola, ratePerTola, round2 } from "@/lib/format";

/** Silver is entered per tola; records continue to use the existing per-gram basis. */
export function makingDisplayValue(value: number, basis: string, metal?: string) {
  return metal === "silver" && basis === "per_gram" ? ratePerTola(value) : value;
}

export function makingStoredValue(value: number, basis: string, metal?: string) {
  return metal === "silver" && basis === "per_gram" ? ratePerGramFromTola(value) : value;
}

export function makingBasisOptions(metal?: string, fixedBasis = "fixed") {
  return metal === "silver" ? ["per_gram", fixedBasis] : ["per_gram", fixedBasis, "percentage"];
}

/** Purchases store the making amount per piece, not a rate or basis. */
export function purchaseMakingAmount(value: number, basis: string | undefined, netWeight: number) {
  return basis === "per_gram" ? round2(value * netWeight) : value;
}
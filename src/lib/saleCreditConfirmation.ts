import { round2 } from "@/lib/format";

/** Confirmation applies only to the current unpaid balance, never a later amount. */
export function needsSaleCreditConfirmation(balance: number, confirmedBalance?: number): boolean {
  const due = round2(balance);
  return due > 0 && (confirmedBalance === undefined || round2(confirmedBalance) !== due);
}
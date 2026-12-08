# Set the bill to zero, or to a refund, from the New Sale screen

## What changes for you
The "Bill should come to" box on the New Sale screen gets two choices whenever the bill has old metal or an advance on it:

- **Customer pays** — type the amount the customer should pay now. This will now accept 0, so a small leftover after old metal, advances, or both is written off as a discount and the net payable shows 0.00.
- **Refund to customer** — type the amount you want to hand back. The discount is worked out so the bill drops below the old metal and advance by exactly that amount. Example: net payable is 10 and you enter a refund of 500; the discount becomes about 510 and the bill shows 500 to return.

After Apply, the bill, the invoice screen and the printed bill all show the same discount, net payable and return amount. "Undo — clear discount & round-off" still reverses it. Amounts above zero under "Customer pays" work as they do today.

A refund is only possible on bills with old metal or an advance, because there is nothing to hand back on a plain cash sale; on those bills only "Customer pays" is shown. The largest refund you can set is the old metal value plus the advance applied (a fully discounted bill), and the screen will say so if you enter more.

## Why zero fails today
Two checks on the sale screen treat 0 as "nothing entered":
- the amount box clears itself when 0 is typed;
- Apply stops with "Enter target net payable amount" for any amount that is not above zero.

The refund target already exists, but the box only switches to "Refund should come to" once the bill already owes the customer money, so it cannot be reached from a bill that still has something to pay.

## Steps
1. Let the amount box keep a typed 0, and keep an empty box distinct from 0.
2. Make Apply accept 0 under "Customer pays" (still rejecting an empty box and negative amounts).
3. When the target is 0, write off only the remainder the customer would have paid, never more:
   - with an advance: the bill lands exactly on the advance applied;
   - with old metal only: the bill lands exactly on the old metal value;
   - with both: the bill lands on old metal plus the advance applied.
4. Add the "Customer pays / Refund to customer" choice to the box, shown when the bill has old metal or an advance. It starts on "Refund to customer" when money is already due back, otherwise on "Customer pays".
5. Under "Refund to customer", Apply sets the discount for the entered refund using the existing refund calculation, regardless of whether the bill currently has an amount to pay. The existing refund section (refund mode, where the refund comes from) then appears as it does today.
6. Refund of 0 under "Refund to customer" behaves the same as "Customer pays 0".
7. Show a clear message after Apply, e.g. "Discount set to Rs 350.00 — nothing left to pay" or "Discount set to Rs 510.00 to refund Rs 500.00".
8. Confirm a zero-payable sale and a refund sale can each be completed, and that the invoice and printed bill match the sale screen.

## Checks
- Tests for the zero target: old metal only, advance only, both, and a bill with stones; each ends at net payable 0.00 with the smallest possible discount.
- Tests for a refund target starting from a bill with an amount to pay (your example: payable 10, refund 500), with old metal, with an advance, and with both; and that a refund above the limit is refused.
- Run the existing calculation tests.
- Try both on the sale screen at phone size, then complete one test sale at zero and one with a refund, and cancel them afterwards.

## Technical details
- `src/pages/POS.tsx`: `applyTargetTotal` guard `if (!t || t <= 0)` becomes an empty/negative check; the `NumberField` `onChange` `v ? String(v) : ""` must preserve 0 (check how `NumberField` reports empty versus 0). Replace `const refundMode = refundDue > 0` with a `targetMode` state ("pay" | "refund") defaulting from `refundDue > 0`, offered when `totalOldGoldCredit + advanceRequested > 0`; persist it with the draft alongside `targetTotal`. Labels and helper text at the box follow `targetMode` instead of `refundDue`.
- `src/lib/format.ts`: `discountForTargetTotal` solves on `total`, which is floored at 0 once the old metal credit exceeds the gross, so for a target of 0 with old metal the binary search can stop early in that flat region and over-discount. Solve on `grossTotal` against `oldGoldCredit + targetTotal` when an old metal credit is present (the shape `discountForTargetRefund` already uses) and derive the round-off from the gross residual in `solveTargetTotal`.
- `solveTargetRefund` is reused as is; confirm it handles a start state with `refundDue === 0` and reports unreachable above `credits`.
- Verify `checkout` in `POS.tsx` with `netPayable === 0` and no payment rows, and with a refund created by discount on a non-order bill with old metal only.
- Tests go beside the existing paisa-grid tests for `solveTargetTotal` / `solveTargetRefund`.

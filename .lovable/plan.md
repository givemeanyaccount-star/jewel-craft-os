# Allow "Bill should come to" zero on a sale

## What changes for you
On the New Sale screen, the "Bill should come to" box will accept 0. When a customer's old metal, advances, or both leave only a small amount to pay, you type 0, press Apply, and the small remainder is written off as a discount so the net payable shows 0.00. The bill, the invoice screen and the printed bill will all show the same discount and a net payable of zero.

Nothing else on the sale screen changes: any amount above zero works as it does today, and the "Undo — clear discount & round-off" button still reverses it.

## Why it fails today
Two checks on the sale screen treat 0 as "nothing entered":
- the amount box clears itself when 0 is typed;
- Apply stops with "Enter target net payable amount" for any amount that is not above zero.

## Steps
1. Let the amount box keep a typed 0, and keep an empty box distinct from 0.
2. Make Apply accept 0 (still rejecting an empty box and negative amounts).
3. When the target is 0, write off only the remainder the customer would have paid, never more:
   - with an advance: the bill lands exactly on the advance applied;
   - with old metal only: the bill lands exactly on the old metal value;
   - with both: the bill lands on old metal plus the advance applied.
4. Show a clear message after Apply, e.g. "Discount set to Rs 350.00 — nothing left to pay".
5. If the old metal or advance is already larger than the bill (money is due back to the customer), the box keeps its current "Refund should come to" behaviour; 0 there stays out of scope.
6. Confirm a zero-payable sale can be completed with no payment row, and that the invoice and printed bill show net payable 0.00 without a stray "Paid 0.00" line caused by this change.

## Checks
- Add tests for the zero target: old metal only, advance only, both, and a bill with stones; each must end at net payable 0.00 with the smallest possible discount.
- Run the existing calculation tests.
- Try it on the sale screen at phone size: type 0, Apply, see 0.00, Undo, then complete a test sale at zero.

## Technical details
- `src/pages/POS.tsx`: `applyTargetTotal` guard `if (!t || t <= 0)` becomes an empty/negative check; the `NumberField` `onChange` `v ? String(v) : ""` must preserve 0 (check how `NumberField` reports an empty value versus 0).
- `src/lib/format.ts`: `discountForTargetTotal` solves on `total`, which is floored at 0 once the old metal credit exceeds the gross. For a target of 0 with old metal, the binary search can stop early inside that flat region and over-discount. Fix by solving on `grossTotal` against `oldGoldCredit + targetTotal` whenever the old metal credit is present (the same shape `discountForTargetRefund` already uses), and derive the round-off from the gross residual in `solveTargetTotal`.
- Verify the `checkout` path in `POS.tsx` with `netPayable === 0` and an empty payments list before relying on it.
- Tests go beside the existing paisa-grid tests for `solveTargetTotal`.

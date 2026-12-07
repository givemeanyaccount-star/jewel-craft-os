# Print the order-date gold rate at the bottom of the sales bill

## What changes for you
- The small line at the very bottom of the printed bill ("24 क्यारेट 1 तोला सुनको मुल्य: …") will show the 24 carat gold rate of the **order date** whenever the bill has an order date and was priced at the order-date rate.
- The line will also say which date the rate belongs to, in Nepali date, so the customer can see it is the ordered day's rate.
- If no rate was recorded on that exact order date, the nearest earlier recorded rate is used, the same rule the sale itself uses when pricing.
- Bills without an order date, and bills with an order date that were priced at the sale-day rate, will show the rate of the bill's own date.

## What I found
- The bottom line today always shows the newest recorded gold rate, whatever the bill's date or order date is. So an old bill reprinted later shows the rate of the day you reprint it.
- The bill already stores its order date and whether it was priced at the order-date or sale-date rate, so no new information needs to be saved.

## Steps
1. Work out the "rate date" for a bill: the order date when the bill was priced at the order-date rate, otherwise the bill date.
2. Load the 24 carat gold rate on or before that date and show it in the bottom line with its date.
3. Leave draft previews, quotations and every other part of the bill unchanged, except that they follow the same date rule.
4. Add a small test for the date rule and check a printed bill with an order date on screen.

## Technical details
- File: `src/components/PrintDocument.tsx` only (footer rate effect around lines 186-194 and the footer text at line 572).
- Add a pure helper `footerRateDate(doc)` returning `order_date` when `rate_basis === "order"` and `order_date` is set, else `issued_at` (date part), else today; put it in `src/lib/orders.ts` beside `fetchRateOn`, with a test.
- Change the effect to query `metal_rates` for gold with `effective_date <= rateDate`, newest first, keeping the existing preference for the 24/fine purity row; re-run when the rate date changes.
- Footer text: `24 क्यारेट 1 तोला सुनको मुल्य (<BS date>): <rate>`.
- No database change.

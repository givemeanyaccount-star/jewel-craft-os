# Fix: deleting a user still fails

## What I found

Your two attempts today (deleting matrikaghimire26@gmail.com) reached the server and were refused both times. The confirmation box and the earlier karigar fix are working; the refusal comes from somewhere else.

When a user is removed, every bill they created is kept and only the "created by" link on it is cleared. Clearing that link counts as a change to the bill, so the database re-checks the bill against the rule "all amounts have at most 2 decimals". One of this user's bills, INV-26-67409, has an SD tax stored as 5794.307368413736, so the check fails and the whole deletion is cancelled.

This is not limited to one user:

- 21 of the 144 bills carry such an over-long tax figure (15 in the old luxury tax field, 6 in SD tax). All were saved in July and August, before the 2-decimal rule was added.
- 4 stock items carry an over-long figure of the same kind.
- Every staff member who created one of these bills or items cannot be deleted today. Users with no such records can.

Two further blocks would appear later, even after the figures are fixed:

- Once a fiscal year is closed, its bills, payments, old metal purchases, purchases, karigar payments, karigar earnings and returns refuse any change, including clearing the staff link.
- Imported past bills refuse any change. There are none yet.

## What I will change

1. Round the over-long figures on the 21 bills to 2 decimals (for example 5794.307368413736 becomes 5794.31). Totals, paid and due amounts are already stored at 2 decimals and stay as they are, so nothing changes on screen or in print.
2. Round the over-long figure on the 4 stock items the same way. I will first check which field it is; if it is a weight, the change is under 0.0005 g and will be written to the weight adjustment history, as all weight changes are.
3. Let the closed-year lock and the imported-bill lock allow one specific change: clearing the staff link when that staff member is removed. Any other change to locked records stays refused.
4. Show a plain message if a deletion is ever refused again, instead of the raw database text.
5. Add a line to the delete confirmation: bills and other records stay, but no longer show who created them.

## How I will check it

- Run the deletion for each staff member who has records inside a test that is undone afterwards, so nobody is really removed, and confirm it now succeeds.
- Repeat with a closed year and an imported bill in the same undone test.
- Confirm the 21 bills show the same totals before and after.
- You then delete the user yourself from Users & Permissions.

## Technical details

- Auth log, 11:31 UTC: `DELETE /admin/users/ad61c5fc…` → 500, `new row for relation "invoices" violates check constraint "invoices_amounts_scale"`. The constraint is `NOT VALID`, so old rows were never checked, but the `ON DELETE SET NULL` update on `invoices.created_by` re-evaluates it.
- Migration: `UPDATE invoices SET luxury_tax = round(luxury_tax,2), sd_tax = round(sd_tax,2)` for the violating rows; same for the violating `inventory_items` columns (using the approved-adjustment path if a weight is involved); then `VALIDATE CONSTRAINT` on both scale constraints so this cannot recur silently.
- `guard_closed_fiscal_book`, `guard_closed_fiscal_other_books`, `guard_closed_fiscal_payments`, `guard_imported_invoice`: return `NEW` early when the only difference between OLD and NEW is a user-link column (`created_by`, `processed_by`, `voided_by`, `changed_by`) going to NULL, plus `updated_at`.
- Verify `enforce_sales_status_only_update` and `guard_inventory_weights` do not reject the same link-clearing update on `inventory_items`; apply the same exemption if they do.
- `admin-users` edge function: map a database refusal on delete to a readable message and log the original.
- `RoleManagement.tsx`: one extra sentence in the confirmation dialog.
- Add a rule to AGENTS.md: record locks must exempt clearing staff links on user removal.

# Fine-silver net weight
- [x] Preserve entered net weight as fine weight for silver 999 across intake, orders, imports and adjustments; keep other purities and rates unchanged.
- [x] Match server adjustment validation and risk guidance; undone server trial passed. No silver stock/old-metal records need correction; two historical silver bill lines use 925 and remain unchanged.
- [x] Weight regression tests and desktop/phone inventory, old-metal, order issue, receipt-later and printed-estimate checks passed (order sample browser-only; nothing posted).

# User deletion
- [x] Restore user deletion confirmation and clear failure messages; verified cancellation, server refusal, simulated success and phone layout with all delete requests intercepted. Karigar history constraints now preserve transactions on account removal; 241 tests passed.

# Cash book
- [x] Add cheque as a payment method and the cash book records (entries, cancel with reason, audit, permissions); rules checked against the database with everything undone afterwards.
- [x] Day Book page: cash/cheque in and out, expected cash with cheques in hand, sales with payment due, manual entries, entry audit, CSV and print.
- [x] Expenses ledger for petty cash (tea/coffee, stationery, advertisement, other).
- [x] Party ledgers with purchases, payments and dues; purchases record amount paid now.
- [x] Manual inflow/outflow entries apart from sale and purchase bills.
- [x] 237 tests pass; signed-in desktop and phone check of the pages with saving intercepted so no test entry was left.
- [ ] Not done: Day Close still counts only customer payments and old-metal payouts; fiscal-year books do not yet include cash book entries.

# Date entry redesign
- [x] Add customer sales ledger with credit balances and dated payment history; 50 focused tests passed, real customer sales/payments and unpaid filter matched stored balances, and bill navigation/phone overflow checked without changing records.
- [x] Confirm unpaid credit before sale completion; 53 focused tests passed and signed-in cancellation/F8/confirmation checked with saving blocked to avoid posting a test bill.
- [x] Add bill-specific print diagnostics and enlarge photos within the remarks area; verified real bill preview and simulated image/print failures.
- [x] Replace inline BS selectors with a compact accessible calendar popup.
- [x] Separate advance dates from payment amount controls.
- [x] Add calendar regression tests and verify live phone/desktop flows.
# Customer advances
- [x] Save customer advance balance (dated) and apply on future bills.
- [x] Show each advance's paid date on printed bills.
- [x] Recognize dated sale-time advances on existing bills and previews without double-counting; 71 focused tests pass and bill INV-2083-84-00049 shows its Rs 1,99,000 advance, paid date and zero net payable in print preview.

# Shop reset & import
- [x] Reset: password + phrase (emailed code not done — no sender email), backup download, server-side wipe, setup checklist
- [x] Go-live date setting
- [x] Import stock items (file + received date by hand)
- [x] Import past sales bills (file + by hand), legacy numbers, locked

# Fiscal-year books
- [x] Define Nepali fiscal years and automatic rollover without deleting history.
- [x] Archive year-end books and carry opening stock, credits and advances forward.
- [x] Restart sale bill numbers each fiscal year and protect closed-year records.
- [x] Add fiscal-year controls; tested boundary simulation with rollback, calendar rules, archive download and yearly sales filters.

# Live stock report
- [x] Add category and purity balances, stock filters, gram/tola display and export.
- [x] Test weight totals and verify the signed-in report on desktop and mobile (207 live items, CSV download, no page overflow or runtime errors; seven tests passed).

# Day close
- [x] Add a live daily cash, wallet, bank and held-advance reconciliation screen.
- [x] Add counted/statement inputs, differences, print/CSV export and payment details.
- [x] Test totals and verify desktop/mobile flows with signed-in data (161 tests; real 19 Nov cash and advance totals; saved actuals, CSV and phone layout verified).

# Inventory navigation redesign
- [x] Add a responsive list-first layout with optional photo tiles, weight units and consistent item actions.
- [x] Add URL-backed search, filters, exact-code sorting and 50/100-item pagination over the full accessible inventory.
- [x] Remove Choose tags from Inventory and Tag design from Print Tags while preserving sidebar destinations.
- [x] Run focused tests, typecheck and desktop/tablet/phone workflow checks (204 tests; search/back, filters, sorting, pagination, dialogs and saved views verified).

# Staff removal with existing records
- [x] Round over-long tax figures on 21 old bills; let closed-year and imported-bill locks allow clearing the staff link; untie stock items from the account.
- [x] Verified by removing every account in an undone test with all years closed and all bills locked (all succeeded; other edits still refused).
- [ ] Owner to correct 4 stock items whose stone weight exceeds gross weight (NOS-00003, NOS-00010, NOS-00018, NOS-00020).

## Lost payment lines on sales bills
- [x] Checkout saves a dated advance together with other payment modes and reports any payment line that fails to save.
- [x] Restore twelve missing receipts as cash on their sale dates per the owner's instruction; Rs 43,62,500 restored with twelve audit records, verified one matching receipt per bill and unchanged balances.
- [x] Restore bill INV-2083-84-00058's Rs 1,44,500 original cash receipt as confirmed by the owner; existing Rs 1,43,781.09 refund preserved, net Rs 718.91 matches the bill, with an audit record.

## Order handling changes
- [x] New Order no longer asks for an advance; item entry shows fewer fields (category, karigar, design notes under one button — confirmed by owner).
- [x] Old metal as order advance: write the receipt now, or agree a value and add the receipt later.
- [x] Order estimate deducts old metal before SD tax, like the sales bill (summary and printed estimate).
- [x] Verified in the running app: new order form, order summary totals and both old metal options (5 tests; nothing was saved).

## Order workflow review (desktop and phone)
- [x] Estimate printed straight after saving waits for the shop details and tax settings (it could show a stand-in shop name and add VAT).
- [x] Printed estimate: amount in words matches Net Estimate; rate to 2 decimals, stone weight to 3; status in plain words.
- [x] Phone: order page no longer spills sideways, its buttons sit on the page, orders list shows one card per order, New Order totals sit above the buttons.
- [x] Order page dates follow the AD/BS choice; advance receipt is offered only after an advance is added; old metal advance form no longer speaks of cash paid out.
- [x] Verified with a temporary order on desktop and phone (create, cash advance, old metal value, receipt later, estimate preview); test records removed.

## Order editing, deletion and wastage units
- [x] Item and order detail edits are logged with old and new values; reason needed after metal is issued; metal/purity lock after receipt.
- [x] Advances not on a bill can be changed or removed by manager/admin with a reason (server-checked, logged).
- [x] Completed orders can be deleted by an admin with a reason; bills and receipts kept (server-checked in an undone trial).
- [x] Wastage by weight accepts grams or tola on orders and new stock items.
- [x] Verified on desktop and phone with saving held back (7 rule tests; nothing was changed in real orders).

## Silver making charges
- [x] Offer only Per tola and Fixed making charges for silver across inventory, sales, orders, quotations, purchases and production issue; keep legacy percentage amounts until explicitly changed.
- [x] Convert per-tola entry into existing two-decimal per-gram records; purchases store the calculated per-piece making amount. Gold and historical records unchanged.
- [x] Conversion/selection regression tests and desktop/phone inventory, sale editor, order, quotation and purchase entry checks passed. All 266 tests pass; build OK. No business records saved.

# Project architecture
- Keep print failure diagnostics browser-local and bill-keyed, excluding image URLs; browser APIs cannot report physical printer failures.
- Keep date-entry behavior in the shared DateField and BS calendar, emitting AD date-only strings; this gives every form consistent conversion and validation without changing storage.- Scheduled jobs authenticate to edge functions with a token stored in private.cron_config (checked via verify_cron_token), so no secret is written into job definitions.
- Shop reset runs only through the shop-reset edge function (admin + fresh password check) calling service-role-only reset_shop_data(); past bills enter only via import_past_invoice() and are locked by a trigger, so history cannot be altered from the client.
- Fiscal books close transactionally through rollover_fiscal_books with BS-derived AD boundaries and immutable operational snapshots; retain live balances rather than duplicate them, since this app has no general ledger.
- New POS sales use next_fiscal_sale_number with the sale date; retain legacy numbering for other document types and existing records to avoid changing historical references.
- Live stock reports page through inventory under existing RLS and aggregate stored weights by category, metal and purity; this avoids truncated totals and preserves recorded fine weights.
- Stock weights, metal and purity are locked by trg_inventory_weight_guard after intake; only review_inventory_weight_adjustment (approved request, approver ≠ requester except admin, audit_logs) changes them, keeping a reviewable trail.
- Weight adjustments within app_settings.weight_tolerance_grams auto-apply; larger ones stay pending for approval. AI risk review runs only in the weight-adjustment-review edge function (server-loaded facts, advisory, saved on the request); applied adjustments are included in capture_fiscal_books.
- POS uses a docked two-column layout on wide screens with F2 search, F4 hold, F8 checkout via usePosShortcuts (paused while dialogs are open); keeps checkout always visible.
- Navigation lives in src/lib/navConfig.ts (sections, permissions, badge keys); AppLayout renders sidebar, phone bottom bar, rate strip, Ctrl+K search and a Dashboard button (no global New menu; pages own their New buttons) from it so every entry point stays permission-filtered.

- Tag printing lives at /tags (Stock nav) using TagPrintDialog; prints are logged to inventory_tag_prints when sent, so "not yet printed" filtering works even though physical output can't be confirmed.
- Tag label sizes live in TAG_STOCKS (tagTemplate.ts); the template stores the chosen stock and reuses the same two field zones, so layouts work on every label type.
- POS target amounts solve on the bill value before old metal credit (solveTargetTotal / solveTargetRefund); the net total is floored at zero, so solving on it over-discounts a zero target.
- Dashboard market info (world prices, USD/NPR, news, design articles) is fetched only by the market-feed edge function from free public feeds and cached in market_feed; it is reference-only and never feeds billing rates.
- Dashboard rate trend (RateTrendChart) loads its own shop rates from metal_rates for the chosen period and derives series/statistics in src/lib/rateTrend.ts; days without a saved rate carry the last saved rate forward, so gaps never read as price moves.
